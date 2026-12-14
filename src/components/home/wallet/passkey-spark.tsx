import type { SparkWalletSession, SparkWalletStopReason } from '@dfx.swiss/core';
import { useSparkWallet } from '@dfx.swiss/react';
import type { SparkWalletInterface } from '@dfx.swiss/react';
import type { KeyRing } from '@dfx.swiss/wallet';
import { createContext, useContext, useEffect, useState, type JSX, type ReactNode } from 'react';
import { FeatureFlags } from '../../../config/feature-flags';
import { useSettingsContext } from '../../../contexts/settings.context';
import type { OpenPasskey } from './passkey-session';
import { createWalletClient, type SparkSessionConfig } from './wallet-client';

// Spark (Lightning) in the passkey wallet, behind the switch walletSpark and only while GET /v1/wallet/config has the
// spark family on. The device only signs: the session, the balance and every receive go through wallet-api
// (/v1/wallet/spark/*), in the protocol of SparkDeviceSession (@dfx.swiss/wallet) and useSparkWallet
// (@dfx.swiss/react). This file opens the session of the unlocked wallet, closes it again and shows what the package
// reports; it decides nothing about a payment and computes no amount.

declare global {
  interface Window {
    // Handbook and visual gate only (never in a production build): a Spark session of the shape the package's hook
    // takes, shown instead of the device's own. It cannot switch Spark on: the switch walletSpark and the spark family
    // of wallet-api's config still decide whether anything of Spark renders.
    __dfxHandbookSpark?: SparkWalletSession;
  }
}

function handbookSession(): SparkWalletSession | undefined {
  return process.env.NODE_ENV !== 'production' ? window.__dfxHandbookSpark : undefined;
}

// Spark is on only when both say so: the app's switch and wallet-api's config.
export function sparkOn(config: SparkSessionConfig | undefined): boolean {
  return FeatureFlags.walletSpark && config?.families.spark === true;
}

// `unavailable`: the session could not be built or started on this device (for example a network wallet-api names
// that this environment does not allow, or the signer module that did not load).
export type PasskeySpark = { status: 'unavailable' } | { status: 'open'; wallet: SparkWalletInterface };

const SparkContext = createContext<PasskeySpark | undefined>(undefined);

// The Spark wallet of the open passkey; undefined while Spark is off, so nothing of it renders.
export function usePasskeySpark(): PasskeySpark | undefined {
  return useContext(SparkContext);
}

export const SPARK_CONNECTING = 'Connecting to Lightning…';
export const SPARK_PAUSED = 'Lightning is paused while this page is in the background or offline.';
export const SPARK_RETRYING = 'Lightning is not reachable right now. Trying again…';
export const SPARK_UNAVAILABLE = 'Lightning could not be started for this wallet.';
export const SPARK_BALANCE_FAILED = 'The Lightning balance could not be updated.';
export const SPARK_UPDATED = 'Updated {{time}}';

// The reasons the session names when it stopped for good (`stopReason` of the package), in the words of the wallet.
// Every reason without a sentence of its own shows SPARK_UNAVAILABLE.
export const SPARK_STOP_TEXTS: Partial<Record<SparkWalletStopReason, string>> = {
  disabled: 'Lightning is switched off.',
  'family-disabled': 'Lightning is switched off.',
  locked: 'The wallet is locked. Open it again to use Lightning.',
  unauthorized: 'Your wallet session has ended. Open the wallet again to use Lightning.',
  'identity-in-use': 'Lightning of this wallet is open in another account. Close it there first.',
};

// What the wallet says about the session instead of the balance; undefined while it runs.
export function sparkStatusText(spark: PasskeySpark): string | undefined {
  if (spark.status === 'unavailable') return SPARK_UNAVAILABLE;
  const { status, stopReason } = spark.wallet.session;
  if (status === 'running') return undefined;
  if (status === 'stopped') return (stopReason && SPARK_STOP_TEXTS[stopReason]) ?? SPARK_UNAVAILABLE;
  if (status === 'paused') return SPARK_PAUSED;
  if (status === 'retrying') return SPARK_RETRYING;
  return SPARK_CONNECTING;
}

type UnlockedPasskey = OpenPasskey & { keys: KeyRing };

// Opens the Spark session of the unlocked wallet and closes it when the wallet locks, signs out or the desk unmounts
// (each of them unmounts this component). It renders nothing; the state goes to the scope below.
function SparkLink({
  open,
  sparkNetwork,
  onChange,
}: {
  open: UnlockedPasskey;
  sparkNetwork: unknown;
  onChange: (spark: PasskeySpark | undefined) => void;
}): null {
  const [session, setSession] = useState<SparkWalletSession>();
  const [unavailable, setUnavailable] = useState(false);
  // "Passkey before every payment" of the session: the device session asks it before a send is signed, and the
  // hook reads the setting with the same object.
  const { token, accountId, keys, paymentConfirmation } = open;

  useEffect(() => {
    const shown = handbookSession();
    if (shown) {
      setSession(shown);
      return undefined;
    }
    let current = true;
    const fail = (): void => {
      if (current) setUnavailable(true);
    };
    let device: ReturnType<ReturnType<typeof createWalletClient>['sparkSession']>;
    try {
      device = createWalletClient().sparkSession(open, { families: { spark: true }, sparkNetwork });
    } catch {
      fail();
      return undefined;
    }
    setSession(device);
    device.connect(keys).catch(fail);
    return () => {
      current = false;
      setSession(undefined);
      setUnavailable(false);
      device.disconnect().catch(() => undefined);
    };
  }, [token, accountId, keys, sparkNetwork, paymentConfirmation]);

  const wallet = useSparkWallet(session, {
    sessionToken: token,
    ...(paymentConfirmation ? { paymentConfirmation } : {}),
  });

  useEffect(() => {
    onChange(unavailable ? { status: 'unavailable' } : { status: 'open', wallet });
  }, [wallet, unavailable]);
  useEffect(() => () => onChange(undefined), []);

  return null;
}

// Wraps the desk. With the switch off, the family off or a wallet without keys it only renders its children: no
// session is built, no Spark request is sent and the signer module is not loaded.
export function PasskeySparkScope({
  open,
  config,
  children,
}: {
  open: OpenPasskey;
  config?: SparkSessionConfig;
  children: ReactNode;
}): JSX.Element {
  const [spark, setSpark] = useState<PasskeySpark>();
  const on = sparkOn(config) && open.keys !== undefined;
  return (
    <SparkContext.Provider value={on ? spark : undefined}>
      {on ? <SparkLink open={open as UnlockedPasskey} sparkNetwork={config?.sparkNetwork} onChange={setSpark} /> : null}
      {children}
    </SparkContext.Provider>
  );
}

const NO_BALANCE: Pick<SparkWalletInterface['balance'], 'sats' | 'syncedAt' | 'errorCode'> = {
  sats: null,
  syncedAt: null,
};

// The Lightning balance as wallet-api holds it, with how fresh it is there (`syncedAt`), or what the session says
// instead. Sats only: wallet-api names no fiat value for it, and the app prices nothing itself.
export function PasskeySparkBalance(): JSX.Element | null {
  const { translate, locale } = useSettingsContext();
  const spark = usePasskeySpark();
  if (!spark) return null;
  const t = (key: string, values?: Record<string, string>) => translate('screens/home', key, values);
  const status = sparkStatusText(spark);
  // The last balance the screen read stays beside a session that paused or stopped.
  const balance = spark.status === 'open' ? spark.wallet.balance : NO_BALANCE;
  let detail: string;
  if (status !== undefined) detail = t(status);
  else if (balance.errorCode !== undefined) detail = t(SPARK_BALANCE_FAILED);
  else if (balance.syncedAt !== null) {
    detail = t(SPARK_UPDATED, { time: new Date(balance.syncedAt).toLocaleString(locale) });
  } else detail = t('Syncing…');
  return (
    <section className="mt-6" aria-label={t('Lightning (Spark)')} data-testid="passkey-spark-balance">
      <div className="flex min-h-[60px] items-center justify-between gap-2 overflow-hidden rounded-[16px] bg-dfxGray-300 px-4 py-3">
        <div className="min-w-0">
          <b className="font-semibold">{t('Lightning (Spark)')}</b>
          <p className="text-sm leading-[1.43] text-dfxBlue-400" role="status">
            {detail}
          </p>
        </div>
        {balance.sats !== null ? (
          <div className="shrink-0 text-right" data-testid="passkey-spark-sats">
            {balance.sats} {t('sats')}
          </div>
        ) : null}
      </div>
    </section>
  );
}
