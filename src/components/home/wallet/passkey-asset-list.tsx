import type { JSX } from 'react';
import { useSettingsContext } from '../../../contexts/settings.context';
import {
  PASSKEY_CARD,
  PASSKEY_CASH_ICON,
  PASSKEY_COIN_ICON,
  PASSKEY_NOTE,
  PASSKEY_TITLE,
  PasskeyHoldingRow,
} from './passkey-login-frame';
import {
  formatAssetBalance,
  formatFiatHolding,
  isFiatHoldingRow,
  type FiatHoldingCurrency,
  type PortfolioRow,
} from './passkey-portfolio';
import { SYNCING } from './passkey-portfolio-chart';
import { formatMoney, type WalletCurrency } from './passkey-price';

interface PasskeyAssetListProps {
  // The holdings as `assetRows` reads them (registry assets and fiat balances); undefined while loading or after a
  // failure.
  rows?: PortfolioRow[];
  failed?: boolean;
  currency: WalletCurrency;
}

const FIAT_NAMES: Record<FiatHoldingCurrency, string> = { EUR: 'Euro', CHF: 'Swiss franc' };

// The assets of the central registry and the fiat balances with their balance and value, as wallet-api names them. A
// holding that is still syncing says so instead of showing a zero.
export default function PasskeyAssetList({ rows, failed, currency }: PasskeyAssetListProps): JSX.Element {
  const { translate, locale } = useSettingsContext();
  const t = (key: string) => translate('screens/home', key);

  let body: JSX.Element;
  if (rows && rows.length > 0) {
    body = (
      <ul>
        {rows.map((row) => {
          const { holding } = row;
          let fiat: FiatHoldingCurrency | undefined;
          let title: string;
          let subtitle: string;
          let balance: string;
          if (isFiatHoldingRow(row)) {
            fiat = row.fiat;
            title = t(FIAT_NAMES[row.fiat]);
            subtitle = t('Cash balance');
            balance = holding.balance === null ? t(SYNCING) : formatFiatHolding(holding.balance, row.fiat, locale);
          } else {
            title = row.asset.name;
            subtitle = row.network?.name ?? row.asset.network;
            balance = holding.balance === null ? t(SYNCING) : formatAssetBalance(holding.balance, row.asset);
          }
          // A fiat balance shown in its own currency already is its value: no second line with the same amount.
          const showValue = holding.value !== null && fiat !== currency;
          return (
            <PasskeyHoldingRow
              key={`${holding.assetId}:${holding.source}`}
              as="li"
              data-testid="passkey-asset-row"
              data-state={holding.state}
              data-source={holding.source}
              icon={fiat ? PASSKEY_CASH_ICON : PASSKEY_COIN_ICON}
              title={title}
              subtitle={subtitle}
              balance={balance}
              value={showValue ? formatMoney(holding.value as number, currency, locale) : undefined}
            />
          );
        })}
      </ul>
    );
  } else if (rows) {
    body = <p className={`px-4 py-4 ${PASSKEY_NOTE}`}>{t('No assets yet')}</p>;
  } else if (failed) {
    body = (
      <p data-testid="passkey-assets-error" className={`px-4 py-4 ${PASSKEY_NOTE}`}>
        {t('Assets not available')}
      </p>
    );
  } else {
    body = (
      <div data-testid="passkey-assets-skeleton" aria-busy="true" className="h-[60px] animate-pulse bg-dfxGray-300">
        <span className="sr-only">{t('Loading assets')}</span>
      </div>
    );
  }

  return (
    <section aria-labelledby="passkey-assets-heading" className="mt-8">
      <h2 id="passkey-assets-heading" className={`${PASSKEY_TITLE} mb-2.5 px-1`}>
        {t('Your assets')}
      </h2>
      <div className={PASSKEY_CARD}>{body}</div>
    </section>
  );
}
