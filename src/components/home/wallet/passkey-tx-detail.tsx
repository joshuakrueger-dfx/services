import { useWalletApi } from '@dfx.swiss/react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useSettingsContext } from '../../../contexts/settings.context';
import {
  bitcoinBlockchain,
  bitcoinExplorerTxUrl,
  bitcoinLabel,
  discoverAccount,
  formatBtc,
  formatSignedBtc,
  HISTORY_TITLES,
  type PasskeyBitcoinHistoryRow,
} from './passkey-bitcoin';
import {
  PASSKEY_CARD,
  PASSKEY_ICON_BUTTON,
  PASSKEY_SECONDARY_BUTTON,
  PASSKEY_SMALL_BUTTON,
  PASSKEY_TEXT_BUTTON,
  PasskeyIcon,
} from './passkey-login-frame';
import { getOpenPasskey, subscribeOpenPasskey } from './passkey-session';

export const TX_NOT_FOUND = 'Transaction not found';
export const TX_NOT_FOUND_BODY = 'This transaction is not in the history of this wallet.';
// wallet-api capped the history (historyComplete: false): an older transaction may exist but not be loaded.
export const TX_NOT_LOADED_BODY =
  'This transaction is not in the loaded history. Only your most recent transactions are loaded.';
export const TX_LOAD_ERROR = 'Could not load the transaction.';

type View =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'missing'; capped?: boolean }
  | { status: 'found'; row: PasskeyBitcoinHistoryRow };

// One entry of the passkey Bitcoin history. Everything shown comes from the wallet-api account
// answer (POST /v1/wallet/bitcoin/:blockchain/account); the page only picks the row by its txid.
export default function PasskeyTxDetail({ txid, onBack }: { txid: string; onBack: () => void }): JSX.Element {
  const { translate, locale } = useSettingsContext();
  const open = useSyncExternalStore(subscribeOpenPasskey, getOpenPasskey, getOpenPasskey);
  const walletApi = useWalletApi(open?.token);
  const walletApiRef = useRef(walletApi);
  walletApiRef.current = walletApi;
  const [view, setView] = useState<View>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [copied, setCopied] = useState<string>();
  const heading = useRef<HTMLHeadingElement>(null);
  const t = (key: string, values?: Record<string, string | number>) => translate('screens/home', key, values);

  const token = open?.token;
  const keys = open?.keys;

  useEffect(() => {
    const session = getOpenPasskey();
    if (!session) return;
    // A new token, key ring or txid re-runs this effect, which cancels the answer of the old one.
    let cancelled = false;
    setView({ status: 'loading' });
    (async () => {
      const api = walletApiRef.current;
      const config = await api.getConfig();
      if (cancelled) return;
      if (config.families.bitcoin !== true || !session.keys) {
        setView({ status: 'missing' });
        return;
      }
      const blockchain = bitcoinBlockchain(session.bitcoinNetwork);
      const found = await discoverAccount(session.keys, session.receiveIndex ?? 0, (addresses) =>
        api.getBitcoinAccount(blockchain, { addresses }),
      );
      if (cancelled) return;
      // The receive index stays the wallet screen's business; this page only reads the history.
      const rows: PasskeyBitcoinHistoryRow[] = found.account.history;
      const row = rows.find((candidate) => candidate.txid === txid);
      // A capped history cannot say a txid is not this wallet's, only that it is not among the loaded rows.
      const capped = 'historyComplete' in found.account && found.account.historyComplete === false;
      setView(row ? { status: 'found', row } : { status: 'missing', capped });
    })().catch(() => {
      if (!cancelled) setView({ status: 'error' });
    });
    return () => {
      cancelled = true;
    };
  }, [token, keys, txid, attempt]);

  // Moves focus to the page heading once the answer is in, so a screen reader starts on the new page.
  useEffect(() => {
    if (view.status !== 'loading') heading.current?.focus();
  }, [view.status]);

  async function copyTxid(value: string): Promise<void> {
    try {
      if (!navigator.clipboard?.writeText) throw new Error();
      await navigator.clipboard.writeText(value);
      setCopied('Transaction ID copied');
    } catch {
      setCopied('Clipboard is not available.');
    }
  }

  const network = open?.bitcoinNetwork ?? 'mainnet';
  const title =
    view.status === 'found'
      ? t(HISTORY_TITLES[view.row.direction])
      : view.status === 'missing'
        ? t(TX_NOT_FOUND)
        : t('Transaction');

  // A bar with Back and the title, then the amount large in the middle with its state under it, the facts as a
  // card of rows and the explorer as the quieter action at the end.
  return (
    <main className="mx-auto w-full max-w-[520px] pb-10 text-left text-dfxBlue-800 [font-family:var(--passkey-font)]">
      <div className="flex min-h-[52px] items-center gap-1 pt-1">
        <button type="button" className={`${PASSKEY_TEXT_BUTTON} -ml-3`} onClick={onBack}>
          <PasskeyIcon path="M15 6l-6 6 6 6" className="h-5 w-5" />
          {t('Back')}
        </button>
      </div>
      <h1
        ref={heading}
        tabIndex={-1}
        className={`mt-1 px-1 text-xl font-bold leading-tight focus:outline-none ${view.status === 'found' ? 'text-center' : ''}`}
      >
        {title}
      </h1>
      {view.status === 'loading' && (
        <p role="status" className="px-1 py-5 text-base font-medium text-dfxGray-800">
          {t('Loading transaction…')}
        </p>
      )}
      {view.status === 'error' && (
        <div className="grid justify-items-start gap-3 px-1 py-5">
          <p role="alert" className="text-base font-semibold text-dfxRedBlue-400">
            {t(TX_LOAD_ERROR)}
          </p>
          <button type="button" className={PASSKEY_SMALL_BUTTON} onClick={() => setAttempt((n) => n + 1)}>
            {t('Try again')}
          </button>
        </div>
      )}
      {view.status === 'missing' && (
        <div className="px-1 py-5">
          <p className="text-base font-medium leading-normal text-dfxGray-800">
            {t(view.capped ? TX_NOT_LOADED_BODY : TX_NOT_FOUND_BODY)}
          </p>
          <button type="button" className={`${PASSKEY_SECONDARY_BUTTON} mt-6`} onClick={onBack}>
            {t('Back to wallet')}
          </button>
        </div>
      )}
      {view.status === 'found' && (
        <TxFacts
          row={view.row}
          network={network}
          locale={locale}
          t={t}
          copied={copied}
          onCopy={(value) => void copyTxid(value)}
        />
      )}
    </main>
  );
}

type Translate = (key: string, values?: Record<string, string | number>) => string;

interface Fact {
  label: string;
  value: string;
  pending?: boolean;
}

// Pending or confirmed, with the confirmation count wallet-api reports. The count is not derived here.
export function txStatus(row: PasskeyBitcoinHistoryRow, t: Translate): string {
  if (!row.confirmed) return t('Unconfirmed');
  if (typeof row.confirmations !== 'number') return t('Confirmed');
  if (row.confirmations === 1) return t('Confirmed (1 confirmation)');
  return t('Confirmed ({{count}} confirmations)', { count: row.confirmations });
}

function TxFacts({
  row,
  network,
  locale,
  t,
  copied,
  onCopy,
}: {
  row: PasskeyBitcoinHistoryRow;
  network: Parameters<typeof bitcoinLabel>[0];
  locale: string;
  t: Translate;
  copied?: string;
  onCopy: (txid: string) => void;
}): JSX.Element {
  const explorer = bitcoinExplorerTxUrl(network, row.txid);
  const facts: Fact[] = [
    { label: t('Status'), value: txStatus(row, t), pending: !row.confirmed },
    {
      label: t('Date'),
      value:
        typeof row.time === 'number'
          ? new Date(row.time * 1000).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })
          : t('Not yet in a block'),
    },
    { label: t('Amount'), value: formatSignedBtc(row.netAmount) },
  ];
  // wallet-api reports the fee of a payment this wallet paid; a received payment's fee is the sender's.
  if (row.direction !== 'incoming' && typeof row.fee === 'number') {
    facts.push({ label: t('Network fee'), value: formatBtc(row.fee) });
  }
  facts.push({ label: t('Network'), value: t(bitcoinLabel(network)) });
  if (typeof row.height === 'number') facts.push({ label: t('Block height'), value: String(row.height) });

  return (
    <>
      <p
        className={`mt-4 text-center text-4xl font-bold leading-tight [font-variant-numeric:tabular-nums] ${
          !row.confirmed ? 'text-dfxYellow-700' : row.direction === 'incoming' ? 'text-dfxGreen-300' : ''
        }`}
      >
        {formatSignedBtc(row.netAmount)}
      </p>
      <dl className={`${PASSKEY_CARD} mt-7`}>
        {facts.map((fact) => (
          <div
            key={fact.label}
            className="mx-4 flex min-h-[52px] items-center justify-between gap-3 border-t border-dfxGray-400 py-3 first:border-t-0"
          >
            <dt className="text-sm font-medium text-dfxGray-800">{fact.label}</dt>
            <dd
              className={`text-right text-sm font-semibold [font-variant-numeric:tabular-nums] ${fact.pending ? 'text-dfxYellow-700' : ''}`}
            >
              {fact.value}
            </dd>
          </div>
        ))}
        <div className="mx-4 border-t border-dfxGray-400 py-3">
          <dt className="text-sm font-medium text-dfxGray-800">{t('Transaction ID')}</dt>
          <dd className="mt-1 flex items-start justify-between gap-2">
            <span className="min-w-0 break-all pt-2.5 font-mono text-sm leading-snug [font-feature-settings:'calt'_0]">
              {row.txid}
            </span>
            <button
              type="button"
              className={`${PASSKEY_ICON_BUTTON} -mr-2`}
              aria-label={t('Copy transaction ID')}
              onClick={() => onCopy(row.txid)}
            >
              <PasskeyIcon path="M9 9h10v10H9zM5 15V5h10" className="h-5 w-5" />
            </button>
          </dd>
        </div>
      </dl>
      <p role="status" className="min-h-[1.5rem] px-1 pt-2 text-sm font-semibold text-dfxGray-800">
        {copied ? t(copied) : ''}
      </p>
      {explorer && (
        <a href={explorer} target="_blank" rel="noopener noreferrer" className={`${PASSKEY_SECONDARY_BUTTON} mt-3`}>
          {t('View in block explorer')}
          <PasskeyIcon
            path="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 01-1 1H5a1 1 0 01-1-1V7a1 1 0 011-1h5"
            className="h-4 w-4"
          />
        </a>
      )}
    </>
  );
}
