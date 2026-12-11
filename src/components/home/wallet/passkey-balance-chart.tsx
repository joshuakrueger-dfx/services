import type { JSX } from 'react';
import { useSettingsContext } from '../../../contexts/settings.context';
import {
  CHART_HEIGHT,
  CHART_WIDTH,
  PERIOD_LABELS,
  WALLET_PERIODS,
  chartPaths,
  type WalletChart,
  type WalletPeriod,
} from './passkey-chart';
import {
  PASSKEY_CHART_HEADER,
  PASSKEY_CHART_LABEL,
  PASSKEY_CHART_MESSAGE,
  PASSKEY_CHART_SKELETON,
  PasskeyCardSegments,
} from './passkey-login-frame';
import { formatMoney, type WalletCurrency } from './passkey-price';

interface PasskeyBalanceChartProps {
  // The wallet-api answer for `currency` and `period`; undefined while it loads or after it failed.
  chart?: WalletChart;
  failed?: boolean;
  currency: WalletCurrency;
  period: WalletPeriod;
  onPeriodChange: (period: WalletPeriod) => void;
}

// A light sparkline on the balance card. Every part has a fixed height, so loading, failing and the
// drawn chart take the same space and the card does not shift. It shows no change over the period:
// that figure is wallet logic and appears once wallet-api names it.
export default function PasskeyBalanceChart({
  chart,
  failed,
  currency,
  period,
  onPeriodChange,
}: PasskeyBalanceChartProps): JSX.Element {
  const { translate, locale } = useSettingsContext();
  const t = (key: string, values?: Record<string, string>) => translate('screens/home', key, values);
  const periodLabel = (value: WalletPeriod) => (value === 'all' ? t('All') : PERIOD_LABELS[value]);
  const paths = chart && chartPaths(chart.values);
  const box = 'relative h-16 w-full';

  let header: JSX.Element;
  let body: JSX.Element;
  if (chart && paths) {
    const first = chart.values[0];
    const last = chart.values[chart.values.length - 1];
    const label = t(chart.kind === 'price' ? 'Bitcoin price' : 'Balance');
    const summary = t('{{label}} over {{period}}: from {{start}} to {{end}}.', {
      label,
      period: periodLabel(period),
      start: formatMoney(first, currency, locale),
      end: formatMoney(last, currency, locale),
    });
    header = (
      <>
        <span className={PASSKEY_CHART_LABEL}>{label}</span>
        <span className="whitespace-nowrap font-semibold">{formatMoney(last, currency, locale)}</span>
      </>
    );
    body = (
      <svg
        role="img"
        aria-label={summary}
        data-testid="passkey-chart"
        data-kind={chart.kind}
        className={`${box} overflow-visible`}
        viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
        preserveAspectRatio="none"
        focusable="false"
      >
        <defs>
          <linearGradient id="passkey-chart-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#FFFFFF" stopOpacity="0.28" />
            <stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={paths.area} fill="url(#passkey-chart-fill)" />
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
  } else if (failed || chart) {
    header = <span className={PASSKEY_CHART_LABEL}>{t('Balance')}</span>;
    body = (
      <p data-testid="passkey-chart-error" className={`${box} ${PASSKEY_CHART_MESSAGE}`}>
        {t('Chart not available')}
      </p>
    );
  } else {
    header = <span aria-hidden="true" className="h-3 w-24 animate-pulse rounded bg-white/20" />;
    body = (
      <div data-testid="passkey-chart-skeleton" aria-busy="true" className={`${box} ${PASSKEY_CHART_SKELETON}`}>
        <span className="sr-only">{t('Loading chart')}</span>
      </div>
    );
  }

  return (
    <div className="grid gap-3 pb-3">
      <div className={PASSKEY_CHART_HEADER}>{header}</div>
      {body}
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
