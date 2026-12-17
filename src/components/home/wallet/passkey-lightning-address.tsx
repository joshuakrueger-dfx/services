import type { WalletLightningAddress } from '@dfx.swiss/core';
import { useWalletApi } from '@dfx.swiss/react';
import { useEffect, useState, type JSX } from 'react';
import { FeatureFlags } from '../../../config/feature-flags';
import { useSettingsContext } from '../../../contexts/settings.context';
import { useClipboard } from '../../../hooks/clipboard.hook';
import { QrBasic } from '../../payment/qr-code';
import { PASSKEY_ERROR_FALLBACK } from './passkey-error-text';
import { sparkOn } from './passkey-spark';
import { FIELD, LABEL, PRIMARY, QUIET } from './passkey-spark-receive';
import { DangerNotice, RECEIVE_TILE, TILE_ICON } from './passkey-transfer';
import type { SparkSessionConfig } from './wallet-client';

// The account's own Lightning address (steps L1 and L2 of wallet-api's docs/lightning-address.md): wallet-api claims,
// answers and releases the username and makes the address from the domain of its deployment. Nothing is decided on
// the device: whether a username can be claimed, which names are reserved and what the address is, wallet-api says.
// The address cannot receive a payment yet (step L3 of that document waits for a decision), so the receive view says so.

// Shown only with the app's switch walletLightningAddress, Spark on (switch walletSpark and wallet-api's spark family)
// and wallet-api's feature lightningAddress.
export function lightningAddressOn(
  config: (SparkSessionConfig & { features?: Record<string, boolean | undefined> }) | undefined,
): boolean {
  return FeatureFlags.walletLightningAddress && sparkOn(config) && config?.features?.lightningAddress === true;
}

export const LIGHTNING_ADDRESS_TEXTS = {
  loading: 'Loading your Lightning address…',
  failed: 'Your Lightning address could not be loaded',
  none: 'You have no Lightning address yet.',
  claimHint: '3 to 32 lower-case letters and digits.',
  noDomain: 'The address is not set up on this server yet.',
  notYet: 'Payments to this address are not possible yet.',
  noneReceive: 'You have no Lightning address yet. Claim one in Settings.',
  releaseQuestion: 'Release this Lightning address? The name stays yours and you can claim it again.',
};

// wallet-api's codes of a refused claim, each with the sentence the screen shows; any other refusal shows wallet-api's
// own sentence (`userMessage`), else the general one.
export const LIGHTNING_ADDRESS_ERRORS: Record<string, string> = {
  LightningAddressInvalid: 'This name cannot be used. Use 3 to 32 lower-case letters and digits.',
  LightningAddressTaken: 'This name is taken.',
  LightningAddressExists: 'You already have a Lightning address. Release it first.',
  SparkAddressMissing: 'Open Lightning first, so the wallet has a Spark address.',
};

export function lightningAddressError(error: unknown): string {
  const failure = error as { code?: unknown; userMessage?: unknown } | null;
  const code = typeof failure?.code === 'string' ? failure.code : '';
  if (Object.prototype.hasOwnProperty.call(LIGHTNING_ADDRESS_ERRORS, code)) return LIGHTNING_ADDRESS_ERRORS[code];
  const message = failure?.userMessage;
  return typeof message === 'string' && message.trim() !== '' ? message : PASSKEY_ERROR_FALLBACK;
}

type Loaded = { status: 'loading' } | { status: 'failed' } | { status: 'ready'; value: WalletLightningAddress | null };

// Reads the account's address from wallet-api once per mount and again on `reload`, with the session of the open
// wallet (the routes of the address answer 401 SessionRequired without it).
function useOwnLightningAddress(sessionToken: string | undefined): {
  loaded: Loaded;
  reload: () => void;
  set: (value: WalletLightningAddress | null) => void;
} {
  const { getLightningAddress } = useWalletApi(sessionToken);
  const [loaded, setLoaded] = useState<Loaded>({ status: 'loading' });
  const [round, setRound] = useState(0);
  useEffect(() => {
    let current = true;
    setLoaded({ status: 'loading' });
    getLightningAddress().then(
      (answer) => {
        if (current) setLoaded({ status: 'ready', value: answer.lightningAddress });
      },
      () => {
        if (current) setLoaded({ status: 'failed' });
      },
    );
    return () => {
      current = false;
    };
  }, [round, sessionToken]);
  return {
    loaded,
    reload: () => setRound((value) => value + 1),
    set: (value) => setLoaded({ status: 'ready', value }),
  };
}

function CopyIcon(): JSX.Element {
  return (
    <svg
      viewBox="0 0 24 24"
      className={TILE_ICON}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M9 9h10v10H9zM5 15V5h10" />
    </svg>
  );
}

function ShareIcon(): JSX.Element {
  return (
    <svg
      viewBox="0 0 24 24"
      className={TILE_ICON}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 3v12M8 7l4-4 4 4M5 12v7a1 1 0 001 1h12a1 1 0 001-1v-7" />
    </svg>
  );
}

function LoadFailed({ onRetry }: { onRetry: () => void }): JSX.Element {
  const { translate } = useSettingsContext();
  const t = (key: string) => translate('screens/home', key);
  return (
    <div className="grid gap-3" data-testid="passkey-lightning-address-failed">
      <DangerNotice title={t(LIGHTNING_ADDRESS_TEXTS.failed)} />
      <button type="button" className={PRIMARY} onClick={onRetry}>
        {t('Try again')}
      </button>
    </div>
  );
}

// The group "Lightning address" of the settings: claim a username, see and copy the address, release it.
export function PasskeyLightningAddressSettings({
  busy,
  sessionToken,
}: {
  busy: boolean;
  // The session of the open wallet: every route of the address is one of the account.
  sessionToken?: string;
}): JSX.Element {
  const { translate } = useSettingsContext();
  const t = (key: string) => translate('screens/home', key);
  const { claimLightningAddress, releaseLightningAddress } = useWalletApi(sessionToken);
  const { copy, isCopying } = useClipboard();
  const { loaded, reload, set } = useOwnLightningAddress(sessionToken);
  const [username, setUsername] = useState('');
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string>();
  const [asking, setAsking] = useState(false);
  const disabled = busy || working;

  async function act(action: () => Promise<WalletLightningAddress | null>): Promise<void> {
    setWorking(true);
    setError(undefined);
    try {
      set(await action());
      setAsking(false);
      setUsername('');
    } catch (caught) {
      setError(lightningAddressError(caught));
    } finally {
      setWorking(false);
    }
  }

  let body: JSX.Element;
  if (loaded.status === 'loading') {
    body = (
      <p role="status" className="text-dfxGray-800" data-testid="passkey-lightning-address-loading">
        {t(LIGHTNING_ADDRESS_TEXTS.loading)}
      </p>
    );
  } else if (loaded.status === 'failed') {
    body = <LoadFailed onRetry={reload} />;
  } else if (loaded.value === null) {
    const name = username.trim();
    body = (
      // No <form>: a wallet file loads nothing from a URL of its own (passkey-wallet-api-only.test.ts).
      <div className="grid gap-3" data-testid="passkey-lightning-address-claim">
        <p className="text-base">{t(LIGHTNING_ADDRESS_TEXTS.none)}</p>
        <label className={LABEL}>
          {t('Name')}
          <input
            type="text"
            value={username}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            onChange={(event) => setUsername(event.target.value)}
            className={FIELD}
          />
          <small className="font-normal text-dfxBlue-400">{t(LIGHTNING_ADDRESS_TEXTS.claimHint)}</small>
        </label>
        <button
          type="button"
          className={PRIMARY}
          disabled={disabled || name === ''}
          onClick={() => void act(() => claimLightningAddress(name))}
        >
          {t('Claim address')}
        </button>
      </div>
    );
  } else {
    const { address, username: claimed } = loaded.value;
    body = (
      <div className="grid gap-3" data-testid="passkey-lightning-address-claimed">
        <p className="break-all text-base font-semibold" data-testid="passkey-lightning-address-value">
          {address ?? claimed}
        </p>
        {address === null ? (
          <p className="text-sm text-dfxBlue-400">{t(LIGHTNING_ADDRESS_TEXTS.noDomain)}</p>
        ) : (
          <>
            <p className="text-sm text-dfxBlue-400">{t(LIGHTNING_ADDRESS_TEXTS.notYet)}</p>
            <button type="button" className={QUIET} onClick={() => copy(address)}>
              {t(isCopying ? 'Copied' : 'Copy address')}
            </button>
          </>
        )}
        {asking ? (
          <div className="grid gap-2" data-testid="passkey-lightning-address-release-confirm">
            <p className="text-sm">{t(LIGHTNING_ADDRESS_TEXTS.releaseQuestion)}</p>
            <button
              type="button"
              className={PRIMARY}
              disabled={disabled}
              onClick={() =>
                void act(async () => {
                  await releaseLightningAddress();
                  return null;
                })
              }
            >
              {t('Release')}
            </button>
            <button type="button" className={QUIET} disabled={disabled} onClick={() => setAsking(false)}>
              {t('Keep')}
            </button>
          </div>
        ) : (
          <button type="button" className={QUIET} disabled={disabled} onClick={() => setAsking(true)}>
            {t('Release address')}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="grid gap-3 px-4 py-3" data-testid="passkey-lightning-address">
      {error ? (
        <p role="alert" className="break-words text-dfxRedBlue-400">
          {t(error)}
        </p>
      ) : null}
      {body}
    </div>
  );
}

// The method "Lightning address" of Receive: the address as a QR code, to copy and to share.
export function PasskeyLightningAddressReceive({ sessionToken }: { sessionToken?: string }): JSX.Element {
  const { translate } = useSettingsContext();
  const t = (key: string) => translate('screens/home', key);
  const { copy, isCopying } = useClipboard();
  const { loaded, reload } = useOwnLightningAddress(sessionToken);
  const share = (navigator as Partial<Pick<Navigator, 'share'>>).share;

  if (loaded.status === 'loading') {
    return (
      <p role="status" className="py-4 text-center text-dfxGray-800" data-testid="passkey-lightning-address-loading">
        {t(LIGHTNING_ADDRESS_TEXTS.loading)}
      </p>
    );
  }
  if (loaded.status === 'failed') return <LoadFailed onRetry={reload} />;
  const address = loaded.value?.address ?? null;
  if (address === null) {
    return (
      <p className="py-4 text-center text-dfxBlue-800" data-testid="passkey-lightning-address-none">
        {t(loaded.value === null ? LIGHTNING_ADDRESS_TEXTS.noneReceive : LIGHTNING_ADDRESS_TEXTS.noDomain)}
      </p>
    );
  }
  return (
    <div className="grid gap-3" data-testid="passkey-lightning-address-receive">
      <div className="grid justify-items-center gap-3 rounded-[16px] bg-dfxGray-300 p-4">
        <div className="aspect-square w-[200px] max-w-full rounded-[12px] bg-white p-[10px]">
          <QrBasic data={address} frame={false} />
        </div>
        <p className="max-w-full break-all text-center text-base font-semibold text-dfxBlue-800">{address}</p>
        <p role="note" className="text-center text-sm leading-[1.43] text-dfxBlue-400">
          {t(LIGHTNING_ADDRESS_TEXTS.notYet)}
        </p>
      </div>
      <div className="passkey-receive-tiles justify-center" data-columns={typeof share === 'function' ? 3 : 2}>
        <button
          type="button"
          aria-label={t(isCopying ? 'Copied' : 'Copy address')}
          onClick={() => copy(address)}
          className={`passkey-receive-tile ${RECEIVE_TILE}`}
        >
          <CopyIcon />
          {t(isCopying ? 'Copied' : 'Copy')}
        </button>
        {typeof share === 'function' ? (
          <button
            type="button"
            onClick={() => void share.call(navigator, { text: address }).catch(() => undefined)}
            className={`passkey-receive-tile ${RECEIVE_TILE}`}
          >
            <ShareIcon />
            {t('Share')}
          </button>
        ) : null}
      </div>
    </div>
  );
}
