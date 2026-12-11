import { useEffect, useRef, type JSX, type ReactNode } from 'react';
import { useSettingsContext } from '../../../contexts/settings.context';
import PasskeyDfxLogo from './passkey-dfx-logo';
import {
  PASSKEY_BADGE,
  PASSKEY_CARD_FACE,
  PASSKEY_CARD_FACE_STYLE,
  PASSKEY_ON_CARD,
  PasskeyIcon,
} from './passkey-login-frame';
import { currencySymbol, formatWalletAmount, type WalletCurrency } from './passkey-price';

export { PASSKEY_CARD_BACKGROUND } from './passkey-login-frame';

export const TEST_VALUE_HINT = 'Test value at the Bitcoin price';

interface PasskeyWalletCardProps {
  // Total in `currency` as wallet-api returns it; undefined while it loads or after it failed.
  total?: number;
  currency: WalletCurrency;
  // wallet-api marks the total of a test network valued at the mainnet BTC price.
  testValue?: boolean;
  // Balance chart. The collapsed card leaves it out; Show wallet mounts it under the total.
  chart?: ReactNode;
  // The portfolio chart shows at once, also on the collapsed card.
  chartAlways?: boolean;
  // wallet-api names no total while a wallet syncs: the card says so instead of "Not available yet".
  syncing?: boolean;
  expanded: boolean;
  busy?: boolean;
  onExpandedChange: (expanded: boolean) => void;
  onSettings: () => void;
  // The user just came back from a page the settings opened; Settings takes the focus again.
  focusSettings?: boolean;
  onHome: () => void;
}

const GEAR =
  'M12 9a3 3 0 110 6 3 3 0 010-6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z';
// The whole part of the total gets smaller as it gets longer, so that a large balance keeps every digit on a
// 320px phone; what still does not fit wraps the cents and the currency under it instead of being cut.
export function totalSize(wholeLength: number): string {
  if (wholeLength <= 6) return 'text-5xl';
  if (wholeLength <= 9) return 'text-4xl';
  if (wholeLength <= 12) return 'text-3xl';
  return 'text-2xl';
}

const FOCUS_ON_CARD =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white';

// The head of the wallet, on the DFX wallet card: the DFX mark and "Wallet" with the settings at the right,
// then the total in the middle, large, with the test-value line under it where wallet-api marks one, and "Show
// wallet", which opens the chart on the card and the assets and addresses under it.
export default function PasskeyWalletCard({
  total,
  currency,
  testValue,
  chart,
  chartAlways,
  syncing,
  expanded,
  busy,
  onExpandedChange,
  onSettings,
  focusSettings,
  onHome,
}: PasskeyWalletCardProps): JSX.Element {
  const { translate, locale } = useSettingsContext();
  const settings = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    // The Settings button is mounted when this runs.
    if (focusSettings) (settings.current as HTMLButtonElement).focus();
  }, []);

  const t = (key: string) => translate('screens/home', key);
  const formatted = total === undefined ? undefined : formatWalletAmount(total, locale);
  const lastSeparator = formatted ? Math.max(formatted.lastIndexOf('.'), formatted.lastIndexOf(',')) : -1;
  return (
    <header className={`${PASSKEY_CARD_FACE} p-5`} style={PASSKEY_CARD_FACE_STYLE}>
      <div className="flex items-center gap-3">
        <h1 className="flex min-w-0 items-center gap-3 text-lg font-semibold">
          <a
            href="/"
            aria-label={t('DFX home')}
            onClick={(event) => {
              if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
                event.preventDefault();
                if (!busy) onHome();
              }
            }}
            className={`flex min-h-11 items-center rounded-md ${FOCUS_ON_CARD}`}
          >
            <PasskeyDfxLogo className="h-5 w-auto" idPrefix="dfxw" />
          </a>
          <span className="h-4 w-px shrink-0 bg-white/20" aria-hidden="true" />
          <span>{t('Wallet')}</span>
        </h1>
        <button
          ref={settings}
          className={`ml-auto inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-full text-sm font-semibold sm:px-4 ${PASSKEY_ON_CARD} disabled:cursor-not-allowed disabled:opacity-50`}
          disabled={busy}
          onClick={onSettings}
        >
          <PasskeyIcon path={GEAR} />
          <span className="sr-only sm:not-sr-only">{t('Settings')}</span>
        </button>
      </div>
      <div className="mt-6 grid justify-items-center text-center">
        <p className="text-sm leading-snug text-white/80">{t('Total balance')}</p>
        <button
          className={`mt-1 block min-h-11 max-w-full rounded-lg px-2 ${FOCUS_ON_CARD}`}
          onClick={() => onExpandedChange(!expanded)}
        >
          <span className="sr-only">{t('Total balance')} </span>
          {formatted === undefined ? (
            <span className="block py-3 text-lg font-semibold text-white/80">
              {t(syncing ? 'Syncing…' : 'Not available yet')}
            </span>
          ) : (
            <span
              data-testid="passkey-total"
              className="flex flex-wrap items-baseline gap-x-1 [font-variant-numeric:tabular-nums] [justify-content:safe_center]"
            >
              <span className={`${totalSize(lastSeparator)} whitespace-nowrap font-bold leading-tight`}>
                {formatted.slice(0, lastSeparator)}
              </span>
              <span className="whitespace-nowrap text-xl font-semibold leading-normal">
                <span>{formatted.slice(lastSeparator)}</span> <span>{currencySymbol(currency)}</span>
              </span>
            </span>
          )}
          {formatted !== undefined && testValue && (
            <span data-testid="passkey-test-value" className="mt-1 block text-sm leading-snug text-white/80">
              {t(TEST_VALUE_HINT)}
            </span>
          )}
        </button>
        {(expanded || chartAlways) && chart ? <div className="mt-5 w-full text-left">{chart}</div> : null}
        <button
          aria-expanded={expanded}
          aria-controls="passkey-wallet-details"
          className={`${PASSKEY_BADGE} ${PASSKEY_ON_CARD} mt-4 min-h-11`}
          onClick={() => onExpandedChange(!expanded)}
        >
          {t(expanded ? 'Hide wallet' : 'Show wallet')}
          <span
            aria-hidden="true"
            className={`grid h-4 w-4 place-items-center motion-safe:transition-transform motion-safe:duration-300 ${
              expanded ? 'rotate-180' : ''
            }`}
          >
            <PasskeyIcon path="M6 9l6 6 6-6" className="h-4 w-4" />
          </span>
        </button>
      </div>
    </header>
  );
}
