import { useEffect, useSyncExternalStore } from 'react';
import { useSettingsContext } from '../../../contexts/settings.context';
import { shortMiddle } from './passkey-bitcoin';
import { pendingSellConfirm, subscribeSellConfirm } from './passkey-sell-confirm';
import PasskeySheet from './passkey-sheet';

// The sell screen renders this. It shows nothing until a sell payment of this tab waits for its confirming click
// ("passkey before every payment" is on, see passkey-sell-confirm.ts); then it shows what the device signs
// (destination, amount and network fee of the prepared payment). The click handler of Confirm and send answers the
// package's confirm() directly, so the passkey prompt follows the click. Back, Close and Escape answer no.
export default function PasskeySellConfirmSheet(): JSX.Element | null {
  const { translate } = useSettingsContext();
  const request = useSyncExternalStore(subscribeSellConfirm, pendingSellConfirm, pendingSellConfirm);
  // A screen that goes away while the payment is shown answers no, so the package releases the prepared payment.
  useEffect(() => () => pendingSellConfirm()?.decide(false), []);
  if (!request) return null;
  const t = (text: string) => translate('screens/home', text);
  const { review } = request;
  const rows: [string, JSX.Element][] = [
    [
      t('To'),
      <span key="to" className="font-mono text-sm leading-[1.43] text-dfxBlue-800" aria-label={review.destination}>
        {shortMiddle(review.destination, 14, 10)}
      </span>,
    ],
    [t('Network fee'), <span key="fee">{`${review.fee} ${t('sats')}`}</span>],
  ];
  return (
    <PasskeySheet title={t('Check the payment')} onClose={() => request.decide(false)}>
      <div data-testid="passkey-sell-confirm" className="grid gap-4">
        <p className="pb-2 pt-4 text-center text-[32px] font-bold leading-[1.1] tabular-nums text-dfxBlue-800">
          {review.amount} {t('sats')}
        </p>
        <dl className="overflow-hidden rounded-[16px] bg-dfxGray-300">
          {rows.map(([label, value]) => (
            <div
              key={label}
              className="grid min-h-[44px] grid-cols-[auto_minmax(0,1fr)] items-center gap-3 border-t border-dfxGray-400 px-4 py-2 first:border-t-0"
            >
              <dt className="text-base text-dfxBlue-400">{label}</dt>
              <dd className="min-w-0 text-right text-base font-semibold text-dfxBlue-800">{value}</dd>
            </div>
          ))}
        </dl>
        <div className="grid gap-2 pt-4">
          <button
            type="button"
            className="min-h-[52px] w-full rounded-[12px] border border-[transparent] bg-dfxBlue-800 px-4 py-2 text-base font-semibold leading-[1.5] text-white"
            onClick={() => {
              // First statement of the click: the passkey prompt opens inside the user's gesture.
              request.approve();
              request.decide(true);
            }}
          >
            {t('Confirm and send')}
          </button>
          <button
            type="button"
            className="min-h-[44px] w-full rounded-[12px] border-0 bg-[transparent] px-4 py-1 text-sm font-semibold leading-[1.43] text-dfxBlue-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-dfxBlue-800"
            onClick={() => request.decide(false)}
          >
            {t('Back')}
          </button>
        </div>
      </div>
    </PasskeySheet>
  );
}
