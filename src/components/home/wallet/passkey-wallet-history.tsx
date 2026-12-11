import { useEffect, useRef, useState, type JSX } from 'react';
import { useSettingsContext } from '../../../contexts/settings.context';
import {
  PASSKEY_CARD,
  PASSKEY_ROW,
  PASSKEY_ROW_BODY,
  PASSKEY_ROW_HOVER,
  PASSKEY_ROW_SUB,
  PASSKEY_ROW_TITLE,
  PASSKEY_SMALL_BUTTON,
  PASSKEY_TITLE,
  PasskeyChevron,
  PasskeyDisc,
  PasskeyIcon,
} from './passkey-login-frame';

export interface PasskeyTx {
  // On-chain transaction id; a row with one opens its detail page.
  txid?: string;
  type: 'buy' | 'sell' | 'swap' | 'send' | 'receive' | 'pay';
  title: string;
  date: string;
  amount: string;
  direction: 'in' | 'out';
  fiatValue: string;
  pending?: boolean;
  // Text under a pending row; DFX payouts say "Payout pending", own on-chain rows "Unconfirmed".
  pendingLabel?: string;
}
export interface PasskeyHistory {
  items: PasskeyTx[];
  hasMore: boolean;
  // Absent when the source has no further pages (wallet-api returns a capped history).
  loadMore?: () => Promise<void>;
  // True when the source cut the list (wallet-api historyComplete: false); older rows exist but are not shown.
  truncated?: boolean;
}

export const HISTORY_TRUNCATED = 'Only your most recent transactions are shown.';

const icons: Record<PasskeyTx['type'] | 'clock', string> = {
  buy: 'M12 5v14M5 12h14',
  sell: 'M3 8a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2zM12 9.5a2.5 2.5 0 110 5 2.5 2.5 0 010-5z',
  swap: 'M5 8h13l-3-3M19 16H6l3 3',
  send: 'M7 17L17 7M9 7h8v8',
  receive: 'M17 7L7 17M15 17H7V9',
  pay: 'M4 8V5a1 1 0 011-1h3M16 4h3a1 1 0 011 1v3M20 16v3a1 1 0 01-1 1h-3M8 20H5a1 1 0 01-1-1v-3M7 12h10',
  clock: 'M12 7v5l3 2M12 3a9 9 0 110 18 9 9 0 010-18z',
};

export default function PasskeyWalletHistory({
  history,
  onOpen,
}: {
  history?: PasskeyHistory;
  onOpen?: (txid: string) => void;
}): JSX.Element {
  const { translate } = useSettingsContext();
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const marker = useRef<HTMLDivElement>(null);
  const pending = useRef(false);
  useEffect(() => {
    if (
      !expanded ||
      loading ||
      error ||
      !history?.hasMore ||
      !history.loadMore ||
      !marker.current ||
      typeof IntersectionObserver === 'undefined'
    )
      return;
    const loadMore = history.loadMore;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting) || pending.current) return;
        pending.current = true;
        setLoading(true);
        setError(false);
        void loadMore()
          .catch(() => setError(true))
          .finally(() => {
            pending.current = false;
            setLoading(false);
          });
      },
      { rootMargin: '300px' },
    );
    observer.observe(marker.current);
    return () => observer.disconnect();
  }, [expanded, history, loading, error]);
  const shown = history ? (expanded ? history.items : history.items.slice(0, 5)) : [];
  return (
    <section className="mt-8 grid text-left text-dfxBlue-800" aria-label={translate('screens/home', 'History')}>
      <h2 className={`${PASSKEY_TITLE} mb-2.5 px-1`}>{translate('screens/home', 'History')}</h2>
      {!history ? (
        <p className="px-1 py-4 text-base font-medium text-dfxGray-800">
          {translate('screens/home', 'Not available yet')}
        </p>
      ) : (
        <>
          {history.items.length === 0 && !history.hasMore && (
            <p className="px-1 py-4 text-base font-medium text-dfxGray-800">
              {translate('screens/home', 'No transactions yet.')}
            </p>
          )}
          {shown.length > 0 && (
            <div className={PASSKEY_CARD}>
              {shown.map((tx, i) => {
                const key = `${tx.type}:${tx.txid ?? tx.date}:${i}`;
                const txid = tx.txid;
                const content = (
                  <>
                    <PasskeyDisc tone={tx.pending ? 'warning' : 'neutral'}>
                      <PasskeyIcon path={icons[tx.pending ? 'clock' : tx.type]} />
                    </PasskeyDisc>
                    {/* Spans, not divs: the row may be a button, which only takes phrasing content. */}
                    <span className={PASSKEY_ROW_BODY}>
                      <span className="block min-w-0 flex-1">
                        <span className={PASSKEY_ROW_TITLE}>{tx.title}</span>
                        <span className={PASSKEY_ROW_SUB}>
                          {tx.date}
                          {tx.pending && (
                            <span className="block font-semibold text-dfxYellow-700">
                              {translate('screens/home', tx.pendingLabel ?? 'Payout pending')}
                            </span>
                          )}
                        </span>
                      </span>
                      <span className="block text-right [font-variant-numeric:tabular-nums]">
                        <span
                          className={`block whitespace-nowrap text-base font-semibold leading-tight ${
                            tx.pending ? 'text-dfxYellow-700' : tx.direction === 'in' ? 'text-dfxGreen-300' : ''
                          }`}
                        >
                          {tx.amount}
                        </span>
                        <span className="mt-0.5 block whitespace-nowrap text-sm font-semibold leading-snug text-dfxBlue-400">
                          {tx.fiatValue}
                        </span>
                      </span>
                      {onOpen && txid ? <PasskeyChevron /> : null}
                    </span>
                  </>
                );
                // An entry with a transaction id opens its own page; the button carries keyboard and focus.
                return onOpen && txid ? (
                  <button
                    key={key}
                    type="button"
                    data-testid="passkey-history-row"
                    className={`${PASSKEY_ROW} ${PASSKEY_ROW_HOVER} cursor-pointer`}
                    onClick={() => onOpen(txid)}
                  >
                    {content}
                  </button>
                ) : (
                  <div key={key} data-testid="passkey-history-row" className={PASSKEY_ROW}>
                    {content}
                  </div>
                );
              })}
            </div>
          )}
          {!expanded && (history.items.length > 5 || history.hasMore) && (
            <button className={`${PASSKEY_SMALL_BUTTON} mt-3 w-full`} onClick={() => setExpanded(true)}>
              {translate('screens/home', 'Show more')}
            </button>
          )}
          {expanded && loading && (
            <div aria-label={translate('screens/home', 'Loading more transactions')}>
              {[0, 1, 2].map((i) => (
                <div key={i} className="my-3 h-[60px] animate-pulse rounded-lg bg-dfxGray-300" />
              ))}
            </div>
          )}
          {expanded && error && (
            <div className="mt-3 grid justify-items-start gap-2 px-1 text-dfxRedBlue-400">
              <p className="text-sm font-semibold">{translate('screens/home', 'Could not load transactions.')}</p>
              <button className={PASSKEY_SMALL_BUTTON} onClick={() => setError(false)}>
                {translate('screens/home', 'Try again')}
              </button>
            </div>
          )}
          {expanded && history.hasMore && <div ref={marker} className="h-px" />}
          {expanded && !history.hasMore && history.items.length > 0 && (
            <p className="pb-1 pt-5 text-center text-sm font-medium text-dfxGray-800">
              {translate('screens/home', history.truncated ? HISTORY_TRUNCATED : 'That is all your transactions.')}
            </p>
          )}
        </>
      )}
    </section>
  );
}
