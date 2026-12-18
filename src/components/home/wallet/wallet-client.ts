import { DfxHttpClient, WalletApi, type WalletSessionReloadSecret } from '@dfx.swiss/core';
import {
  BitcoinSend,
  createDefaultKeyValueStore,
  CredentialCache,
  fetchSparkLnurlInvoice,
  fetchSparkLnurlPayRequest,
  forgetSparkSendRecords,
  IMPORT_SEND_SCAN,
  ImportedWallets,
  KeyRing,
  PasskeyCeremonies,
  PasswordWallet,
  PAYMENT_CONFIRMATION_DISABLED,
  PaymentConfirmation,
  RP_IDS,
  SparkDeviceSession,
  sparkLocalOperatorsOf,
  sparkLocalSspOf,
  sparkNetworkOf,
  WalletApiAuth,
  rpIdFor,
  walletApiBitcoinNetwork,
  WalletManagement,
  type KeyValueStore,
  type OpenedImportedWallet,
  type SparkLnurlPayRequest,
} from '@dfx.swiss/wallet';
import { Api } from '../../../config/api';
import { FeatureFlags } from '../../../config/feature-flags';
import { bitcoinBlockchain, type PasskeyBitcoinNetwork } from './passkey-bitcoin';
import { credentialBytes } from './passkey-bytes';
import {
  browserStorage,
  credentialCacheStorageKey,
  dropLegacyCredentialEntries,
  moveCredentialEntries,
} from './passkey-cache-legacy';
import { PASSKEY_SEED_MISMATCH, walletEnvForHost } from './passkey-host';
import { lnurlDirectGet } from './passkey-lnurl-direct';
import { setPaymentPrompt } from './passkey-payment-prompt';
import type { SparkLnurlDevice } from './passkey-spark-device-lnurl';
import type { OpenPasskey } from './passkey-session';
import type { WalletSelector, WalletSlotKey } from './passkey-wallet-management';

// What WalletApiAuth.login() and register() hand back (WalletApiAuthResult). Taking the session fields
// from the SDK type makes a shape change in the package a compile error here instead of a silent
// undefined at runtime.
type WalletApiAuthResult = Awaited<ReturnType<WalletApiAuth['login']>> | Awaited<ReturnType<WalletApiAuth['register']>>;
// The slot key (unlocked login of a passkey with PRF) comes with the further wallets' types; the imported seeds use the
// same key.
type ImportedWalletsSession = ConstructorParameters<typeof ImportedWallets>[1];
type WalletApiLogin = Pick<WalletApiAuthResult, 'token' | 'accountId' | 'keys' | 'state'> & { slotKey?: WalletSlotKey };

// GET /v1/wallet/seed: how the account protects its seed (`prf` or `password`) and the stored ciphertext, null until
// a password account stored its seed.
export type WalletSeedState = Awaited<ReturnType<PasswordWallet['state']>>;

// wallet-api answers register/finish and authenticate/finish with only the session token and the account
// id; it does not name the passkey that opened the session. A result that does carry a non-empty
// credentialId keeps it, any other result opens the session without one. Revoke and the recovery-word
// export then pass no id and the SDK pins the only allowed (revoke) or only active (export) credential.
function credentialIdOf(result: WalletApiAuthResult): string | undefined {
  const id: unknown = 'credentialId' in result ? result.credentialId : undefined;
  return typeof id === 'string' && id ? id : undefined;
}

function credentialBytesOf(session: OpenPasskey): Uint8Array | undefined {
  return session.credentialId ? credentialBytes(session.credentialId) : undefined;
}

const CREDENTIAL_CACHE_PREFIX = 'dfx.wallet.credentials.v1';

// Where a password wallet stays unlocked on this device: the package's IndexedDB store (an in-memory store where the
// browser has no IndexedDB). It holds the non-extractable data key of the wallet seed with its expiry, never the
// password, the password key, the seed or key bytes. One store per tab, made on first use. The same store keeps the
// open session for a reload (passkey-reload.ts): its token and, for a PRF wallet, its words encrypted under a
// non-extractable key of that session.
let deviceStore: KeyValueStore | undefined;

function passwordDeviceStore(): KeyValueStore {
  deviceStore ??= createDefaultKeyValueStore();
  return deviceStore;
}

// Removes the device's records of the Lightning payments of every wallet (`forgetSparkSendRecords` of the package):
// at the sign-out and when another passkey is used on this device, not at the idle lock (the same wallet resumes
// after it). A failure leaves the records to their own end, a week after the last activity.
export function forgetSparkPayments(): Promise<void> {
  return forgetSparkSendRecords(passwordDeviceStore()).catch(() => undefined);
}

// How long a password wallet stays unlocked on this device after the password was entered: the longest time the
// package allows (its DEVICE_UNLOCK_MAX_DAYS; rememberOnDevice refuses more). Opening it from the device still needs
// the passkey sign-in of the account first.
export const PASSWORD_DEVICE_UNLOCK_DAYS = 7;

type DiagnosticPayload = Parameters<WalletApi['diagnostics']>[0];
export type BitcoinSendParams = Parameters<BitcoinSend['send']>[0];
export type BitcoinSendConfirm = NonNullable<Parameters<BitcoinSend['send']>[1]>;
// What BitcoinSend hands to confirm(): the wallet-api prepare response plus the verified summary.
export type PreparedBitcoinSend = Parameters<BitcoinSendConfirm>[0];
// The approval of one payment: `approve()` in the confirming click opens the passkey prompt when one is required.
export type BitcoinSendApproval = Parameters<BitcoinSendConfirm>[1];
// What a BitcoinSubmitError keeps after a failed submit: its code and the payment to submit() again.
export interface BitcoinSubmitFailure {
  code: 'submit-unknown' | 'submit-refused';
  prepared: PreparedBitcoinSend;
  signed: Parameters<BitcoinSend['submit']>[1];
  /** wallet-api's refusal, when it sent one: show `userMessage`; submit again only when `retryable`. */
  refusal?: { userMessage: string; retryable: boolean };
}

// What the Spark session reads from GET /v1/wallet/config: the family switch and the network wallet-api's sync service
// runs on (`sparkNetwork`; absent means mainnet), and the Spark service provider of a local Spark network
// (`sparkLocalSsp: { identityPublicKey }`): only a wallet-api that runs locally on Spark regtest (ENVIRONMENT=loc, the
// full-stack test with its own operators and SSP) names one, every deployed wallet-api leaves the field out. The same
// holds for the Spark operators of that local network (`sparkLocalOperators: { threshold, operators: [{ id,
// identifier, identityPublicKey }] }`): their keys exist only in that run, so they come from that wallet-api alone.
export interface SparkSessionConfig {
  families: { spark?: boolean };
  sparkNetwork?: unknown;
  sparkLocalSsp?: unknown;
  sparkLocalOperators?: unknown;
}

// With the switch walletSpark off, the address sync leaves the Spark family out: no Spark address is derived for
// registration, no identity challenge is asked and the Spark signer is not loaded. The package can only narrow the
// families of wallet-api's config with this, never turn one on.
const FAMILIES_WITHOUT_SPARK = { bitcoin: true, evm: true, spark: false };

// wallet-api sits behind front-api at <api>/v1/wallet/*. The client carries no DFX customer token:
// WalletApi keeps the wallet session token itself and sends nothing on the public routes.
export function createWalletApi(): WalletApi {
  const http = new DfxHttpClient({ apiUrl: `${Api.url.replace(/\/$/, '')}/${Api.version}` });
  return new WalletApi(http);
}

// What the reload entry (passkey-reload.ts) needs to be written and removed, without the whole client: the device store,
// the sign-out of a session (`POST wallet/logout`) and the session's reload secret (`POST wallet/session/reload-secret`,
// wallet-api switch `sessionReloadSecret`), which passkey-reload.ts holds in memory only, and until when a password
// account stays unlocked on this device ("Keep the wallet unlocked"), read from the device store without a request.
export function reloadDevice(): {
  store: KeyValueStore;
  logout: (token: string) => Promise<void>;
  reloadSecret: (token: string) => Promise<WalletSessionReloadSecret>;
  deviceUnlockUntil: (token: string, accountId: string) => Promise<Date | undefined>;
} {
  return {
    store: passwordDeviceStore(),
    logout: (token: string) => createWalletApi().logout(token),
    reloadSecret: (token: string) => createWalletApi().sessionReloadSecret(token),
    deviceUnlockUntil: (token: string, accountId: string) => {
      const env = walletEnvForHost(window.location.hostname);
      return new PasswordWallet(
        { api: createWalletApi(), bitcoinNetwork: walletApiBitcoinNetwork(env), env },
        { token, walletAccountId: accountId },
      ).deviceUnlockUntil(passwordDeviceStore());
    },
  };
}

export function createWalletClient() {
  const env = walletEnvForHost(window.location.hostname);
  const api = createWalletApi();
  // The RP ID every ceremony of this page uses (PasskeyCeremonies asks rpIdFor too): `localhost` for a STG or DEV
  // build served from localhost, the environment's app host otherwise. A STG or DEV build on localhost shares that RP ID
  // with the loc app on the same address but not its wallet-api, so its cache gets a key of its own.
  const rpId = rpIdFor(env, window.location.hostname);
  const cachePrefix = rpId === RP_IDS[env] ? CREDENTIAL_CACHE_PREFIX : `${CREDENTIAL_CACHE_PREFIX}.${env}`;
  // Before that, such a build kept its cache under the key of the environment's app host; those entries move over.
  if (cachePrefix !== CREDENTIAL_CACHE_PREFIX) {
    moveCredentialEntries(
      browserStorage(),
      credentialCacheStorageKey(CREDENTIAL_CACHE_PREFIX, RP_IDS[env]),
      credentialCacheStorageKey(cachePrefix, rpId),
    );
  }
  // Entries the earlier backend-passkey app left under the same key break registration; they go first.
  dropLegacyCredentialEntries(browserStorage(), credentialCacheStorageKey(cachePrefix, rpId));
  const cache = new CredentialCache(undefined, cachePrefix, rpId);
  const ceremonies = new PasskeyCeremonies(env);
  const auth = new WalletApiAuth({ api, ceremonies, env, cache });
  const bitcoinNetwork: PasskeyBitcoinNetwork = walletApiBitcoinNetwork(env);

  // The imported seeds of a session (M-03 part B), in memory only. The slot key is the passkey's second PRF output for an
  // account with PRF, and the password key (`PasswordWallet.slotKey()`, a `passphrase` slot) for a password account:
  // both open the same feature (CONTRIBUTING.md, "Password wallets are equal to PRF wallets").
  function importedWallets(
    token: string,
    walletAccountId: ImportedWalletsSession['walletAccountId'],
    slotKey: ImportedWalletsSession['slotKey'],
  ): ImportedWallets {
    return new ImportedWallets(
      { api, blockchain: bitcoinBlockchain(bitcoinNetwork), bitcoinNetwork, env },
      { token, walletAccountId, slotKey },
    );
  }

  // Only an `unlocked` result opens the wallet: the SDK hands back keys also for a seed mismatch (the account holds
  // addresses of another seed) and for the other states, and those keys are wiped here, never kept. A `locked`
  // session (a passkey without PRF) keeps its token and account: a password account opens with its password.
  function open(result: WalletApiAuthResult): OpenPasskey {
    const credentialId = credentialIdOf(result);
    const session: WalletApiLogin = result;
    if (typeof session.token !== 'string' || !session.token) {
      session.keys?.wipe();
      throw new Error('wallet-api returned no session token');
    }
    const accountId = typeof session.accountId === 'string' && session.accountId ? session.accountId : undefined;
    if (session.state !== 'unlocked') {
      session.keys?.wipe();
      if (session.state === 'seed-mismatch') {
        // The session never opens a wallet and the caller never sees it, so wallet-api ends it right away (a failure
        // leaves its 12-hour lifetime).
        api.logout(session.token).catch(() => undefined);
        throw new Error(PASSKEY_SEED_MISMATCH);
      }
      // A locked session (a passkey without PRF) has no slot key yet: a password account gets its imported wallets once
      // its password opens the wallet (openWithPassword).
      return { token: session.token, credentialId, accountId, bitcoinNetwork };
    }
    // Imported seeds (M-03 part B, switch walletSeedImport): opened with the slot key of this passkey's second PRF
    // output, in memory only. Off, nothing is built and no request of it is sent.
    const imports = FeatureFlags.walletSeedImport
      ? importedWallets(session.token, session.accountId, session.slotKey)
      : undefined;
    // Further wallets of the account (wallet-api walletManagement), only while the switch is on: off, nothing is
    // built and no request of it is sent. Private keys are encrypted with this passkey's slot key in memory only. The
    // wallets belong to the account wallet-api names; a session without one gets none.
    const wallets =
      FeatureFlags.walletManagement && accountId
        ? new WalletManagement(
            { api, blockchain: bitcoinBlockchain(bitcoinNetwork), bitcoinNetwork },
            { token: session.token, walletAccountId: accountId, slotKey: session.slotKey },
          )
        : undefined;
    return {
      token: session.token,
      credentialId,
      accountId,
      keys: session.keys,
      bitcoinNetwork,
      ...(imports ? { imports } : {}),
      // A login's slot key is a passkey slot key, which names its passkey (the type also allows a passphrase key).
      slotCredentialId: (session.slotKey as { credentialId?: string } | undefined)?.credentialId,
      ...(wallets ? { wallets } : {}),
    };
  }

  // The password wallet of a session: its seed is a ciphertext on wallet-api that only this device opens with the
  // password. The package draws, encrypts, stores and opens it; this app only passes the password through.
  function passwordWallet(session: OpenPasskey): PasswordWallet {
    return new PasswordWallet(
      { api, bitcoinNetwork, env },
      { token: session.token, walletAccountId: accountIdOf(session) },
    );
  }

  // The wallet account of a password session; the password wallet and its imported seeds are bound to it.
  function accountIdOf(session: OpenPasskey): string {
    if (!session.accountId) throw new Error('wallet-api returned no account id');
    return session.accountId;
  }

  // Registers the addresses of a ring the password wallet opened, as after a PRF login: a stored address of another
  // seed is a seed mismatch, and then the ring is wiped and the data key dropped. The session itself stays the
  // caller's, which holds it as its locked session: the login screen ends it on wallet-api when it never opens the
  // wallet (connect-passkey.tsx), for a seed mismatch as for every other reason.
  // Registers the addresses of the families GET /v1/wallet/config enables; nothing else is derived. A Spark address
  // is stored with the proof of its identity, which names the session's account; with the switch walletSpark off the
  // Spark family is left out.
  function syncRing(session: OpenPasskey, keys: KeyRing) {
    return auth.syncAddresses(
      session.token,
      keys,
      FeatureFlags.walletSpark ? undefined : FAMILIES_WITHOUT_SPARK,
      session.accountId,
    );
  }

  async function syncPasswordRing(session: OpenPasskey, wallet: PasswordWallet, keys: KeyRing): Promise<void> {
    try {
      await syncRing(session, keys);
    } catch (error) {
      keys.wipe();
      wallet.lock();
      if ((error as { code?: unknown })?.code === 'seed-mismatch') throw new Error(PASSKEY_SEED_MISMATCH);
      throw error;
    }
  }

  // Opens the wallet with the key ring the password wallet returned after the password was entered. The password
  // wallet stays with the session so the lock can drop its data key. With `remember`, the data key then stays on this
  // device for PASSWORD_DEVICE_UNLOCK_DAYS days; a store that refuses it leaves the wallet open, and the next sign-in
  // asks for the password again.
  async function openWithPassword(
    session: OpenPasskey,
    remember: boolean,
    action: (wallet: PasswordWallet) => Promise<KeyRing>,
  ): Promise<OpenPasskey> {
    const wallet = passwordWallet(session);
    const keys = await action(wallet);
    await syncPasswordRing(session, wallet, keys);
    const store = passwordDeviceStore();
    if (remember) {
      await wallet.rememberOnDevice({ store, days: PASSWORD_DEVICE_UNLOCK_DAYS }).catch(() => undefined);
    } else {
      await wallet.forgetOnDevice(store).catch(() => undefined);
    }
    // The password key opens the imported seeds as the passkey's slot key does after a PRF sign-in.
    return {
      ...session,
      keys,
      password: wallet,
      ...(FeatureFlags.walletSeedImport
        ? { imports: importedWallets(session.token, accountIdOf(session), wallet.slotKey()) }
        : {}),
    };
  }

  // Opens a password wallet with the data key this device kept (rememberOnDevice), without the password. Runs only
  // after the passkey sign-in of the account; undefined when there is no usable entry (none, ended, another seed).
  // The device keeps no password key, so the session carries no imported seeds: their screen asks for the password
  // (openImportsWithPassword).
  async function openFromDevice(session: OpenPasskey): Promise<OpenPasskey | undefined> {
    const wallet = passwordWallet(session);
    const keys = await wallet.unlockOnDevice(passwordDeviceStore());
    if (!keys) return undefined;
    await syncPasswordRing(session, wallet, keys);
    return { ...session, keys, password: wallet };
  }

  return {
    bitcoinNetwork,
    // The device store where a reload finds the open session (passkey-reload.ts).
    reloadStore: passwordDeviceStore,
    // The key ring of the words a reload kept, derived as WalletApiAuth derives the ring of a PRF login.
    keysFromWords: (words: string): KeyRing => KeyRing.fromMnemonic(words, { bitcoinNetwork, env }),
    login: async (): Promise<OpenPasskey> => open(await auth.login()),
    // The welcome step hands over the wallet name the customer chose; the SDK sets it as the WebAuthn user
    // name and display name of the new passkey. An invalid name throws a WalletError before the ceremony.
    // With `allowPassword` (switch passwordWallet), a passkey without PRF registers a password account
    // (seedProtection "password") and comes back locked, without keys: the customer then sets the password.
    register: async (walletName: string, allowPassword = false): Promise<OpenPasskey> =>
      open(await auth.register(allowPassword ? { walletName, allowPassword: true } : { walletName })),
    // GET /v1/wallet/seed of the session's account.
    seedState: (session: OpenPasskey): Promise<WalletSeedState> => passwordWallet(session).state(),
    // A new password account: the package draws the seed, encrypts it under the password and stores the ciphertext.
    createPasswordWallet: (session: OpenPasskey, password: string, remember: boolean): Promise<OpenPasskey> =>
      openWithPassword(session, remember, (wallet) => wallet.create(password)),
    // A password account with a stored seed: the package opens it with the password on this device.
    unlockWithPassword: (session: OpenPasskey, password: string, remember: boolean): Promise<OpenPasskey> =>
      openWithPassword(session, remember, (wallet) => wallet.unlock(password)),
    // A password account with a stored seed, opened with the data key this device kept; undefined asks for the password.
    unlockFromDevice: openFromDevice,
    // Until when the open password wallet stays unlocked on this device; undefined when it does not.
    deviceUnlockUntil: (session: OpenPasskey): Promise<Date | undefined> =>
      session.password ? session.password.deviceUnlockUntil(passwordDeviceStore()) : Promise.resolve(undefined),
    // Removes the data key this device kept for the session's password wallet: the next sign-in asks for the password.
    forgetOnDevice: (session: OpenPasskey): Promise<void> =>
      session.password ? session.password.forgetOnDevice(passwordDeviceStore()) : Promise.resolve(),
    // The recovery words of a password wallet, after its password is entered again (as the passkey confirms the words of
    // a PRF wallet). A wallet of its own opens the seed on this device, gives the words and is wiped and locked at once,
    // so the open session's wallet and ring are not touched. A wrong password fails like the unlock (`slot-auth-failed`).
    passwordWords: async (session: OpenPasskey, password: string): Promise<string[]> => {
      const wallet = passwordWallet(session);
      const ring = await wallet.unlock(password);
      try {
        return ring.mnemonic().split(' ');
      } finally {
        ring.wipe();
        wallet.lock();
      }
    },
    // Re-wraps every passphrase slot of the account under the new password after a passkey step-up. The password wallet
    // then holds the new password key; the imported seeds of the session need it too (renewImports).
    changePassword: (session: OpenPasskey, currentPassword: string, newPassword: string): Promise<void> => {
      if (!session.password) throw new Error('The wallet is not a password wallet');
      return session.password.changePassword({
        currentPassword,
        newPassword,
        assert: (options) => auth.seedPasswordAssertion(options),
      });
    },
    // The imported seeds of a password session after its password key changed (a password change) or came back (the
    // password entered on the imports screen after a device unlock); undefined while the key is not in memory.
    renewImports: (session: OpenPasskey): ImportedWallets | undefined => {
      const slotKey = FeatureFlags.walletSeedImport ? session.password?.slotKey() : undefined;
      return slotKey ? importedWallets(session.token, accountIdOf(session), slotKey) : undefined;
    },
    // A password session opened from the device holds no password key: the password entered on the imports screen
    // brings it back into the session's password wallet. The ring this opens again is wiped at once; the session keeps
    // its own. A wrong password fails like the unlock (`slot-auth-failed`).
    openImportsWithPassword: async (session: OpenPasskey, password: string): Promise<ImportedWallets> => {
      if (!session.password) throw new Error('The wallet is not a password wallet');
      (await session.password.unlock(password)).wipe();
      return importedWallets(session.token, accountIdOf(session), session.password.slotKey());
    },
    syncAddresses: syncRing,
    // The Spark (Lightning) session of an unlocked wallet: the device only signs, every request goes to wallet-api
    // (/v1/wallet/spark/*). It runs only with the switch walletSpark on and the spark family on in wallet-api's config,
    // on the network that config names; otherwise connect() ends at once (`disabled`), loads nothing and sends nothing.
    // The session signs Lightning transfers only to the SSP the package pins for that network. Only where the config
    // names the SSP of a local Spark network does the session pin that one instead, and the package decides whether
    // this build may take it: `sparkLocalSspOf` and the session both refuse it (`network-not-allowed`) in every build
    // that is not a loc build on regtest, so no server moves the SSP of a deployed build. A refusal throws here and no
    // session is built. Without the field the option is not passed and nothing changes.
    // The Spark operators are pinned by the package per network in the same way, and the operators of a local Spark
    // network come the same way: only from the config (`sparkLocalOperators`), through `sparkLocalOperatorsOf`, which
    // takes them only in a loc build on regtest and throws for every other build and for a malformed set.
    sparkSession: (session: OpenPasskey, config: SparkSessionConfig) => {
      const localSsp = sparkLocalSspOf(config, { env });
      const localOperators = sparkLocalOperatorsOf(config, { env });
      return new SparkDeviceSession({
        enabled: FeatureFlags.walletSpark && config.families.spark === true,
        api,
        token: session.token,
        accountId: session.accountId,
        network: sparkNetworkOf(config, { env }),
        env,
        ...(localSsp === undefined ? {} : { localSspIdentityPublicKey: localSsp }),
        ...(localOperators === undefined ? {} : { localOperators }),
        // "Passkey before every payment": the package prepares the passkey before a send is confirmed.
        paymentConfirmation: paymentConfirmationOf(session),
        // Scan to pay, owner decision D1 of 17.12. (docs/spark-scan-to-pay.md of wallet-api, section 3): after the
        // user's yes and before it signs, the device asks the DFX API itself for the invoice of the scanned link and
        // signs only exactly the invoice of the package. The package chooses the URL (its own host list per
        // environment, host and link id from the scanned text); this page sends the one GET (passkey-lnurl-direct.ts,
        // the named exception of the wallet client rule). Required for every send of a lookup.
        lnurlDirectCheck: { get: (url: string) => lnurlDirectGet(url) },
        // The device's own record of each payment started here, per wallet identity: a payment taken up again (after a
        // reload) is bound to it, never to wallet-api's row; without it the payment can only be declined. A payment
        // this device signed is marked there and never signed again. The records go at the sign-out
        // (forgetSparkPayments) and at the latest a week after the last activity.
        sendRecords: passwordDeviceStore(),
      });
    },
    // Scan to pay of a Lightning address or an LNURL-pay of a third-party server (owner decision D2, reversed flow):
    // the device fetches the pay request and then the invoice of the entered amount from the scanned server itself and
    // checks it for the environment and the Spark network of the session (the same config as `sparkSession`). The
    // package chooses each URL from the scanned text; this page sends each GET (passkey-lnurl-direct.ts). The invoice
    // it answers is the one the send pays (`send({ lnurlInvoice })`).
    sparkLnurl: (config: SparkSessionConfig): SparkLnurlDevice => {
      const direct = { get: (url: string) => lnurlDirectGet(url) };
      const network = sparkNetworkOf(config, { env });
      return {
        payRequest: (scanned: string) => fetchSparkLnurlPayRequest(scanned, direct, env),
        invoice: (payRequest: SparkLnurlPayRequest, amountSats: number) =>
          fetchSparkLnurlInvoice(payRequest, amountSats, direct, { env, network }),
      };
    },
    // "Passkey before every payment" of the session's account, on the same wallet-api and with the passkey
    // ceremonies of this page. Built once per unlocked wallet (see passkey-desk.tsx) and only while the switch
    // walletPaymentConfirmation and wallet-api's feature are on.
    paymentConfirmation: (session: OpenPasskey) =>
      new PaymentConfirmation({ api, token: session.token, ceremonies, enabled: true }),
    // confirmLast only after the sheet showed that this is the last passkey; while its switch lastPasskeyConfirmation
    // is on, wallet-api refuses the last passkey otherwise.
    revoke: (session: OpenPasskey, options: { confirmLast: boolean }) =>
      auth.revoke(session.token, credentialBytesOf(session), options),
    credentials: (session: OpenPasskey) => auth.credentials(session.token),
    // The reload secret of the session (passkey-reload.ts opens the kept words with it), only while it is live.
    reloadSecret: (session: OpenPasskey) => api.sessionReloadSecret(session.token),
    exportMnemonic: (session: OpenPasskey) => auth.exportMnemonic(credentialBytesOf(session)),
    diagnostics: (session: OpenPasskey, payload: DiagnosticPayload) => api.diagnostics(payload, session.token),
    // Prepare, verify, confirm, sign and submit run inside the SDK; the seed never leaves this ring.
    // "Passkey before every payment": the option is required. The package reads the account's setting for each
    // payment and prepares the passkey before it asks confirm(); the confirming click opens the prompt
    // (`approval.approve()`), and the package reports the prompt (`onPasskeyPrompt`: 'open', then 'closed'), which
    // the send page shows. While the feature is off the explicit "off" of the package stands in and nothing is read.
    bitcoinSend: (session: OpenPasskey, keys: KeyRing) =>
      new BitcoinSend({
        api,
        keys,
        token: session.token,
        paymentConfirmation: paymentConfirmationOf(session),
        onPasskeyPrompt: (state) => setPaymentPrompt(state === 'open'),
      }),
    // The same send for an opened import: its own ring, its own BIP-84 addresses (the caller passes them), and the
    // wider key search an existing wallet may need.
    importSend: (session: OpenPasskey, opened: OpenedImportedWallet) =>
      new BitcoinSend({
        api,
        keys: opened.keys,
        token: session.token,
        scan: IMPORT_SEND_SCAN,
        paymentConfirmation: paymentConfirmationOf(session),
        onPasskeyPrompt: (state) => setPaymentPrompt(state === 'open'),
      }),
    // Signs out: wallet-api ends this session, so its token is refused from then on.
    logout: (session: OpenPasskey) => api.logout(session.token),
    // The balance of one further wallet of the list, as wallet-api answers it for that wallet (`importId`).
    walletAccount: (session: OpenPasskey, walletId: string) => {
      const wallet: WalletSelector = { importId: walletId };
      return api.bitcoinAccount(bitcoinBlockchain(bitcoinNetwork), { ...wallet, historyLimit: 1 }, session.token);
    },
  };
}

export type WalletClient = ReturnType<typeof createWalletClient>;

// "Passkey before every payment" of an unlocked wallet, as every payment object of the package requires it: the
// session's PaymentConfirmation while the switch walletPaymentConfirmation and wallet-api's feature are on (see
// passkey-desk.tsx), else the package's explicit "feature off", which reads nothing and asks nothing.
export function paymentConfirmationOf(session: Pick<OpenPasskey, 'paymentConfirmation'>) {
  return session.paymentConfirmation ?? PAYMENT_CONFIRMATION_OFF;
}

// The package's explicit "feature off", member by member, so the package's own object stays in this file (wallet
// client rule): it reads nothing, prepares nothing, and a payment built with it asks no passkey.
const PAYMENT_CONFIRMATION_OFF = {
  get disabled() {
    return PAYMENT_CONFIRMATION_DISABLED.disabled;
  },
  required: () => PAYMENT_CONFIRMATION_DISABLED.required(),
  prepare: (...payment: Parameters<PaymentConfirmation['prepare']>) =>
    PAYMENT_CONFIRMATION_DISABLED.prepare(...payment),
  setting: () => PAYMENT_CONFIRMATION_DISABLED.setting(),
  prepareChange: () => PAYMENT_CONFIRMATION_DISABLED.prepareChange(),
};
