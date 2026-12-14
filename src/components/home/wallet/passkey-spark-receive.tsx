import { useState, type JSX } from 'react';
import { useSettingsContext } from '../../../contexts/settings.context';
import { useClipboard } from '../../../hooks/clipboard.hook';
import { QrBasic } from '../../payment/qr-code';
import { parseSats, shortMiddle } from './passkey-bitcoin';
import { PASSKEY_ERROR_FALLBACK } from './passkey-error-text';
import type { WalletCurrency } from './passkey-price';
import { PasskeySparkBalance, sparkStatusText, usePasskeySpark } from './passkey-spark';
import { DangerNotice, RECEIVE_TILE, TILE_ICON } from './passkey-transfer';

// Receiving over Lightning and Spark: the user asks for a Lightning invoice (BOLT11) or the wallet's Spark address,
// wallet-api answers the payment request (`receive` of the package: pending, then ready or failed), and this screen
// shows it. Nothing is derived or decoded on the device: the Spark address is the one of wallet-api's answer, on the
// network wallet-api runs on, and an amount or a description goes to wallet-api as the user typed it. The package
// follows an invoice until wallet-api has stored its payment or it ran out (`paid`, `paidAt`, `invoiceExpiresAt`,
// `expired` of `receiving`); this screen shows that. A payment to the Spark address shows in the Lightning balance
// above the request, which the package reads again by itself.

export type SparkReceiveMethod = 'bolt11' | 'sparkAddress';
const METHODS: SparkReceiveMethod[] = ['bolt11', 'sparkAddress'];

interface MethodTexts {
  label: string;
  pending: string;
  failed: string;
  copy: string;
}

export const SPARK_RECEIVE_TEXTS: Record<SparkReceiveMethod, MethodTexts> = {
  bolt11: {
    label: 'Lightning invoice',
    pending: 'Creating the invoice…',
    failed: 'The invoice could not be created',
    copy: 'Copy invoice',
  },
  sparkAddress: {
    label: 'Spark address',
    pending: 'Loading the Spark address…',
    failed: 'The Spark address could not be loaded',
    copy: 'Copy address',
  },
};

export const PILL = 'min-h-[44px] rounded-full px-4 py-2 text-sm';
export const PILL_ON = `${PILL} bg-dfxBlue-800 text-white`;
export const PILL_OFF = `${PILL} border border-dfxGray-500 bg-white text-dfxBlue-800`;
export const FIELD =
  'h-[52px] w-full rounded-[12px] border border-dfxGray-500 bg-white px-4 text-base font-normal leading-[1.5] text-dfxBlue-800 focus-visible:border-dfxBlue-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dfxBlue-800';
export const LABEL = 'grid gap-2 text-sm font-semibold leading-[1.43] text-dfxBlue-800';
export const PRIMARY =
  'min-h-[52px] w-full rounded-[12px] border border-[transparent] bg-dfxBlue-800 px-4 py-2 text-base font-semibold leading-[1.5] text-white disabled:border-dfxGray-400 disabled:bg-dfxGray-400 disabled:text-dfxGray-800';
export const QUIET =
  'min-h-[44px] w-full rounded-[12px] border-0 bg-[transparent] px-4 py-1 text-sm font-semibold leading-[1.43] text-dfxBlue-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-dfxBlue-800';

// The amount field takes whole sats, as the send page does; an empty field asks for an invoice without an amount.
// Anything else is not sent: whether an amount can be received is wallet-api's decision.
export function invoiceAmount(input: string): { sats?: number; valid: boolean } {
  if (input.trim() === '') return { valid: true };
  const sats = parseSats(input);
  return sats === undefined ? { valid: false } : { sats: Number(sats), valid: true };
}

// What wallet-api says about the invoice on screen, read by the package while it follows the receive: when it runs
// out, that it was paid and when, or that it ran out unpaid. The app reads no invoice itself.
export const SPARK_RECEIVE_EXPIRES = 'Expires {{time}}';
export const SPARK_RECEIVE_PAID = 'Payment received';
export const SPARK_RECEIVE_PAID_AT = 'Received {{time}}';
export const SPARK_RECEIVE_EXPIRED = 'This invoice has expired.';

export default function PasskeySparkReceive({ currency }: { currency: WalletCurrency }): JSX.Element | null {
  const { translate, locale } = useSettingsContext();
  const { copy, isCopying } = useClipboard();
  const spark = usePasskeySpark();
  const [method, setMethod] = useState<SparkReceiveMethod>('bolt11');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  if (!spark) return null;
  const t = (key: string, values?: Record<string, string>) => translate('screens/home', key, values);
  const time = (iso: string) => new Date(iso).toLocaleString(locale);
  // Without a running session the device cannot sign a receive: the balance row says why.
  if (spark.status !== 'open' || sparkStatusText(spark) !== undefined) {
    return (
      <div className="min-h-0 flex-1 overflow-y-auto" data-testid="passkey-spark-receive">
        <PasskeySparkBalance currency={currency} />
      </div>
    );
  }
  const { wallet } = spark;
  const texts = SPARK_RECEIVE_TEXTS[method];
  // Only the answer to the method on screen is shown.
  const receiving =
    wallet.receiving.status !== 'idle' && wallet.receiving.request.method === method ? wallet.receiving : undefined;
  const requested = invoiceAmount(amount);
  const share = (navigator as Partial<Pick<Navigator, 'share'>>).share;

  function choose(next: SparkReceiveMethod): void {
    if (next === method) return;
    wallet.resetReceive();
    setMethod(next);
    // The Spark address has nothing to enter: choosing it asks wallet-api for it.
    if (next === 'sparkAddress') void wallet.receive('sparkAddress');
  }

  function createInvoice(): void {
    const text = description.trim();
    void wallet.receive('bolt11', requested.sats, text === '' ? undefined : text);
  }

  let body: JSX.Element;
  if (receiving === undefined && method === 'bolt11') {
    body = (
      <div className="grid gap-3" data-testid="passkey-spark-invoice-form">
        <label className={LABEL}>
          {t('Amount (sats)')}
          <input
            type="text"
            inputMode="numeric"
            value={amount}
            placeholder={t('Optional')}
            onChange={(event) => setAmount(event.target.value)}
            className={FIELD}
          />
        </label>
        <label className={LABEL}>
          {t('Description')}
          <input
            type="text"
            value={description}
            placeholder={t('Optional')}
            onChange={(event) => setDescription(event.target.value)}
            className={FIELD}
          />
        </label>
        <button type="button" className={PRIMARY} disabled={!requested.valid} onClick={createInvoice}>
          {t('Create invoice')}
        </button>
      </div>
    );
  } else if (receiving === undefined || receiving.status === 'pending') {
    // The Spark address has no form: until wallet-api answered, the screen waits.
    body = (
      <p role="status" className="py-4 text-center text-dfxGray-800" data-testid="passkey-spark-receive-pending">
        {t(texts.pending)}
      </p>
    );
  } else if (receiving.status === 'failed') {
    const { request } = receiving;
    body = (
      <div className="grid gap-3" data-testid="passkey-spark-receive-failed">
        <DangerNotice title={t(texts.failed)} hint={t(receiving.userMessage ?? PASSKEY_ERROR_FALLBACK)} />
        {receiving.retryable !== false ? (
          <button
            type="button"
            className={PRIMARY}
            onClick={() => void wallet.receive(request.method, request.amountSats, request.description)}
          >
            {t('Try again')}
          </button>
        ) : null}
        {method === 'bolt11' ? (
          <button type="button" className={QUIET} onClick={wallet.resetReceive}>
            {t('Back')}
          </button>
        ) : null}
      </div>
    );
  } else if (receiving.paid === true || receiving.expired) {
    // wallet-api stored the payment of this invoice, or the invoice ran out unpaid (`paid` and `expired` of the
    // package, which follows the receive): the invoice is no longer offered, neither as a QR code nor to copy.
    const { receive, paid, paidAt } = receiving;
    body = (
      <div
        className="grid gap-3"
        data-testid={paid === true ? 'passkey-spark-receive-paid' : 'passkey-spark-receive-expired'}
      >
        <div className="grid justify-items-center gap-3 rounded-[16px] bg-dfxGray-300 p-4">
          <p role="status" className="text-center text-base font-semibold text-dfxBlue-800">
            {t(paid === true ? SPARK_RECEIVE_PAID : SPARK_RECEIVE_EXPIRED)}
          </p>
          {receive.amountSats !== null ? (
            <p className="text-base font-semibold text-dfxBlue-800" data-testid="passkey-spark-receive-amount">
              {receive.amountSats} {t('sats')}
            </p>
          ) : null}
          {receive.description ? (
            <p className="max-w-full break-words text-center text-sm text-dfxBlue-800">{receive.description}</p>
          ) : null}
          {paid === true && paidAt !== null ? (
            <p className="text-sm leading-[1.43] text-dfxBlue-400" data-testid="passkey-spark-receive-paid-at">
              {t(SPARK_RECEIVE_PAID_AT, { time: time(paidAt) })}
            </p>
          ) : null}
        </div>
        <button type="button" className={QUIET} onClick={wallet.resetReceive}>
          {t('New invoice')}
        </button>
      </div>
    );
  } else {
    const { paymentRequest, receive, invoiceExpiresAt } = receiving;
    body = (
      <div className="grid gap-3" data-testid="passkey-spark-receive-ready">
        <div className="grid justify-items-center gap-3 rounded-[16px] bg-dfxGray-300 p-4">
          <div className="aspect-square w-[200px] max-w-full rounded-[12px] bg-white p-[10px]">
            <QrBasic data={paymentRequest} frame={false} />
          </div>
          {receive.amountSats !== null ? (
            <p className="text-base font-semibold text-dfxBlue-800" data-testid="passkey-spark-receive-amount">
              {receive.amountSats} {t('sats')}
            </p>
          ) : null}
          {receive.description ? (
            <p className="max-w-full break-words text-center text-sm text-dfxBlue-800">{receive.description}</p>
          ) : null}
          {invoiceExpiresAt !== null ? (
            <p className="text-sm leading-[1.43] text-dfxBlue-400" data-testid="passkey-spark-receive-expiry">
              {t(SPARK_RECEIVE_EXPIRES, { time: time(invoiceExpiresAt) })}
            </p>
          ) : null}
          <p
            className="max-w-full break-all text-center font-mono text-sm leading-[1.43] text-dfxBlue-400"
            data-testid="passkey-spark-receive-request"
            aria-label={paymentRequest}
          >
            {shortMiddle(paymentRequest, 16, 12)}
          </p>
        </div>
        <div className="passkey-receive-tiles justify-center" data-columns={typeof share === 'function' ? 3 : 2}>
          <button
            type="button"
            aria-label={t(isCopying ? 'Copied' : texts.copy)}
            onClick={() => copy(paymentRequest)}
            className={`passkey-receive-tile ${RECEIVE_TILE}`}
          >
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
            {t(isCopying ? 'Copied' : 'Copy')}
          </button>
          {typeof share === 'function' ? (
            <button
              type="button"
              onClick={() => void share.call(navigator, { text: paymentRequest }).catch(() => undefined)}
              className={`passkey-receive-tile ${RECEIVE_TILE}`}
            >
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
              {t('Share')}
            </button>
          ) : null}
        </div>
        {method === 'bolt11' ? (
          <button type="button" className={QUIET} onClick={wallet.resetReceive}>
            {t('New invoice')}
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <div className="grid min-h-0 flex-1 content-start gap-3 overflow-y-auto" data-testid="passkey-spark-receive">
      <div className="flex shrink-0 items-center justify-center gap-2">
        {METHODS.map((item) => (
          <button
            key={item}
            type="button"
            aria-pressed={method === item}
            onClick={() => choose(item)}
            className={method === item ? PILL_ON : PILL_OFF}
          >
            {t(SPARK_RECEIVE_TEXTS[item].label)}
          </button>
        ))}
      </div>
      <PasskeySparkBalance currency={currency} />
      {body}
    </div>
  );
}
