import type { WalletPortfolioHistory } from '@dfx.swiss/react';
import type { JSX } from 'react';
import { useSettingsContext } from '../../../contexts/settings.context';
import { CHART_HEIGHT, CHART_WIDTH, PERIOD_LABELS, WALLET_PERIODS, type WalletPeriod } from './passkey-chart';
import { formatSyncedAt, historyPaths, historyValues } from './passkey-portfolio';
import {
  PASSKEY_CHART_HEADER,
  PASSKEY_CHART_LABEL,
  PASSKEY_CHART_MESSAGE,
  PASSKEY_CHART_NOTE,
  PASSKEY_CHART_SKELETON,
  PasskeyCardSegments,
} from './passkey-login-frame';
import { formatMoney, type WalletCurrency } from './passkey-price';

interface PasskeyPortfolioChartProps {
  // The wallet-api history for `currency` and `period`; undefined while it loads or after it failed.
  history?: WalletPortfolioHistory;
  failed?: boolean;
  currency: WalletCurrency;
  period: WalletPeriod;
  onPeriodChange: (period: WalletPeriod) => void;
}

export const SYNCING = 'Syncing…';

// The history of the total value of every wallet of the account, in the middle of the wallet card. Every
// part has a fixed height, so loading, syncing, failing and the drawn chart take the same space. While a
// wallet syncs, wallet-api names no value: the chart says so and never draws a zero. A stale answer keeps
// its values and says since when they are not current.
export default function PasskeyPortfolioChart({
  history,
  failed,
  currency,
  period,
  onPeriodChange,
}: PasskeyPortfolioChartProps): JSX.Element {
  const { translate, locale } = useSettingsContext();
  const t = (key: string, values?: Record<string, string>) => translate('screens/home', key, values);
  const periodLabel = (value: WalletPeriod) => (value === 'all' ? t('All') : PERIOD_LABELS[value]);
  const values = history ? historyValues(history) : [];
  const paths = history && historyPaths(history.points);
  const box = 'relative h-24 w-full';

  let header: JSX.Element;
  let body: JSX.Element;
  if (history && paths) {
    const first = values[0];
    const last = values[values.length - 1];
    const label = t('Total balance');
    header = (
      <>
        <span className={PASSKEY_CHART_LABEL}>{label}</span>
        <span className="whitespace-nowrap font-semibold">
          {history.state === 'syncing' ? t(SYNCING) : formatMoney(last, currency, locale)}
        </span>
      </>
    );
    body = (
      <svg
        role="img"
        aria-label={t('{{label}} over {{period}}: from {{start}} to {{end}}.', {
          label,
          period: periodLabel(period),
          start: formatMoney(first, currency, locale),
          end: formatMoney(last, currency, locale),
        })}
        data-testid="passkey-portfolio-chart"
        data-state={history.state}
        className={`${box} overflow-visible`}
        viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
        preserveAspectRatio="none"
        focusable="false"
      >
        <defs>
          <linearGradient id="passkey-portfolio-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#FFFFFF" stopOpacity="0.28" />
            <stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={paths.area} fill="url(#passkey-portfolio-fill)" />
        <path
          d={paths.line}
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="2"
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    );
  } else if (history?.state === 'syncing') {
    header = <span className={PASSKEY_CHART_LABEL}>{t('Total balance')}</span>;
    body = (
      <p data-testid="passkey-portfolio-syncing" aria-busy="true" className={`${box} ${PASSKEY_CHART_MESSAGE}`}>
        {t(SYNCING)}
      </p>
    );
  } else if (history?.points.length === 0) {
    // An account without any wallet: wallet-api answers no points.
    header = <span className={PASSKEY_CHART_LABEL}>{t('Total balance')}</span>;
    body = (
      <p data-testid="passkey-portfolio-empty" className={`${box} ${PASSKEY_CHART_MESSAGE}`}>
        {t('No history yet')}
      </p>
    );
  } else if (failed || history) {
    header = <span className={PASSKEY_CHART_LABEL}>{t('Total balance')}</span>;
    body = (
      <p data-testid="passkey-portfolio-error" className={`${box} ${PASSKEY_CHART_MESSAGE}`}>
        {t('Chart not available')}
      </p>
    );
  } else {
    header = <span aria-hidden="true" className="h-3 w-24 animate-pulse rounded bg-white/20" />;
    body = (
      <div data-testid="passkey-portfolio-skeleton" aria-busy="true" className={`${box} ${PASSKEY_CHART_SKELETON}`}>
        <span className="sr-only">{t('Loading chart')}</span>
      </div>
    );
  }

  const notes: string[] = [];
  if (history?.state === 'stale' && history.syncedAt) {
    notes.push(t('Not current: last synchronized {{time}}.', { time: formatSyncedAt(history.syncedAt, locale) }));
  }
  if (history?.pricesStale) notes.push(t('Prices are not current.'));

  return (
    <div className="grid gap-3 pb-3">
      <div className={PASSKEY_CHART_HEADER}>{header}</div>
      {body}
      {notes.length > 0 && (
        <p data-testid="passkey-portfolio-note" className={PASSKEY_CHART_NOTE}>
          {notes.join(' ')}
        </p>
      )}
      <PasskeyCardSegments
        label={t('Period')}
        options={WALLET_PERIODS}
        selected={period}
        optionLabel={periodLabel}
        onChange={onPeriodChange}
      />
    </div>
  );
}
