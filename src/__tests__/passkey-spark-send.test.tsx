const mockUsePasskeySpark = jest.fn();
const mockGetPrices = jest.fn();

jest.mock('@dfx.swiss/react', () => ({ useWalletApi: () => ({ getPrices: () => mockGetPrices() }) }));
// The scope has its own tests (passkey-spark.test.tsx). Here the session only runs or does not.
jest.mock('../components/home/wallet/passkey-spark', () => ({
  usePasskeySpark: () => mockUsePasskeySpark(),
  sparkStatusText: (spark: { status: string; wallet?: { session: { status: string } } }) => {
    if (spark.status !== 'open') return 'Lightning could not be started for this wallet.';
    return spark.wallet?.session.status === 'running' ? undefined : 'Connecting to Lightning…';
  },
}));
jest.mock('../components/home/wallet/passkey-host', () => ({
  PASSKEY_GENERIC_ERROR: 'Something went wrong. Please try again.',
}));
jest.mock('../components/home/wallet/passkey-spark-receive', () => ({
  FIELD: 'field',
  LABEL: 'label',
  PILL_ON: 'on',
  PILL_OFF: 'off',
  PRIMARY: 'primary',
  QUIET: 'quiet',
}));
jest.mock('../components/home/wallet/passkey-transfer', () => ({
  DESTINATION_UNSUPPORTED: 'This destination cannot be paid from this wallet.',
  DangerNotice: ({ title, hint }: { title: string; hint?: string }) => (
    <div role="alert">
      <strong>{title}</strong>
      {hint ? <p>{hint}</p> : null}
    </div>
  ),
}));
jest.mock('../contexts/settings.context', () => ({
  useSettingsContext: () => ({
    locale: 'en-US',
    translate: (_namespace: string, text: string, values?: Record<string, string | number>) =>
      text.replace(/{{(\w+)}}/g, (_match, key: string) => String(values?.[key])),
  }),
}));

import type { WalletDestination } from '@dfx.swiss/core';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import type { PasskeySpark } from '../components/home/wallet/passkey-spark';
import {
  SPARK_SEND_KEY,
  readSparkSend,
  writeSparkSend,
  type SparkSendRecord,
} from '../components/home/wallet/passkey-spark-progress';
import PasskeySparkSend, {
  SPARK_SEND_FAILED,
  SPARK_SEND_INCOMPLETE,
  preparedShown,
  SPARK_SEND_RENEWED,
  SPARK_SEND_UNKNOWN,
  sparkSendRequest,
} from '../components/home/wallet/passkey-spark-send';

type Wallet = Extract<PasskeySpark, { status: 'open' }>['wallet'];
type Sending = Wallet['sending'];

const INVOICE = `lnbcrt210u1p${'q'.repeat(120)}`;
const SPARK_ADDRESS = `sparkrt1${'p'.repeat(62)}`;
const ID = '3f2b0c9e-6d55-4c57-9a55-0d1f6f1f2a01';
const ACCOUNT = 'account-1';
const when = (iso: string) => new Date(iso).toLocaleString('en-US');

const invoice: WalletDestination = {
  kind: 'bolt11',
  family: 'spark',
  normalized: INVOICE,
  amountSats: 21000,
  expiresAt: '2026-12-01T11:00:00.000Z',
};
const openInvoice: WalletDestination = { kind: 'bolt11', family: 'spark', normalized: INVOICE };
const address: WalletDestination = { kind: 'sparkAddress', family: 'spark', normalized: SPARK_ADDRESS };

const actions = {
  send: jest.fn(),
  confirmSend: jest.fn(),
  declineSend: jest.fn(),
  renewSend: jest.fn(),
  retrySend: jest.fn(),
  followSend: jest.fn(),
  resetSend: jest.fn(),
};
const onBack = jest.fn();
const onDone = jest.fn();

function spark(sending: Sending = { stage: 'idle' }, status = 'running'): PasskeySpark {
  return { status: 'open', wallet: { session: { status, attempt: 0 }, sending, ...actions } as unknown as Wallet };
}

function prepared(patch: Record<string, unknown> = {}) {
  return {
    id: 'send-1',
    clientRequestId: ID,
    destination: { kind: 'bolt11', invoice: INVOICE, amountSats: 21000 },
    amountSat: 21000,
    feeSat: 12,
    totalSat: 21012,
    amountFiat: null,
    rate: null,
    invoiceExpiresAt: '2026-12-01T11:00:00.000Z',
    expiresAt: '2026-12-01T10:05:00.000Z',
    renewals: 0,
    ...patch,
  };
}

function confirming(patch: Record<string, unknown> = {}): Sending {
  return {
    stage: 'confirming',
    request: { destination: INVOICE },
    clientRequestId: ID,
    sendId: 'send-1',
    prepared: prepared(patch),
  } as Sending;
}

function done(outcome: string, patch: Record<string, unknown> = {}): Sending {
  const final = ['published', 'failed', 'refused', 'expired'].includes(outcome);
  return {
    stage: 'done',
    request: { destination: INVOICE },
    clientRequestId: ID,
    sendId: 'send-1',
    result: {
      outcome,
      final,
      mayPayAgain: final && outcome !== 'published',
      send: { id: 'send-1', amountSat: 21000, feeSat: 12, ...patch },
    },
  } as unknown as Sending;
}

// A send that was only followed (after a reload): the hook names its id and result, not its request.
function followed(outcome: string): Sending {
  const { result } = done(outcome) as unknown as { result: unknown };
  return { stage: 'done', sendId: 'send-1', result } as unknown as Sending;
}

async function show(state: PasskeySpark | undefined, destination?: WalletDestination) {
  const account = ACCOUNT;
  mockUsePasskeySpark.mockReturnValue(state);
  const view = render(
    <PasskeySparkSend destination={destination} account={account} currency="CHF" onBack={onBack} onDone={onDone} />,
  );
  await act(async () => undefined);
  return view;
}

function rerender(view: ReturnType<typeof render>, state: PasskeySpark, destination?: WalletDestination): void {
  mockUsePasskeySpark.mockReturnValue(state);
  view.rerender(
    <PasskeySparkSend destination={destination} account={ACCOUNT} currency="CHF" onBack={onBack} onDone={onDone} />,
  );
}

function row(label: string): HTMLElement {
  return screen.getByText(label, { selector: 'dt' }).parentElement as HTMLElement;
}

beforeEach(() => {
  window.sessionStorage.clear();
  mockGetPrices.mockResolvedValue({ bitcoin: { chf: 72514.31, eur: 77810.2, usd: 90233.5 } });
  actions.send.mockResolvedValue(undefined);
  actions.followSend.mockResolvedValue(undefined);
  actions.retrySend.mockResolvedValue(undefined);
});

describe('sparkSendRequest', () => {
  const entry = { fixed: false, unit: 'sats' as const, amount: '', currency: 'CHF' as const };

  it('names only the destination for an invoice with its own amount: no amount and no upper bound', () => {
    expect(sparkSendRequest(INVOICE, { ...entry, fixed: true })).toEqual({ destination: INVOICE });
    expect(sparkSendRequest(INVOICE, { ...entry, fixed: true, amount: '5' })).toEqual({ destination: INVOICE });
    // The fiat unit does not apply to an amount the invoice fixes.
    expect(sparkSendRequest(INVOICE, { ...entry, fixed: true, unit: 'fiat', amount: '7' })).toEqual({
      destination: INVOICE,
    });
  });

  it('sends whole sats as typed, and never an upper bound of its own', () => {
    expect(sparkSendRequest(INVOICE, entry)).toBeUndefined();
    expect(sparkSendRequest(INVOICE, { ...entry, amount: '10.5' })).toBeUndefined();
    const request = sparkSendRequest(INVOICE, { ...entry, amount: ' 1000 ' });
    expect(request).toEqual({ destination: INVOICE, amountSats: 1000 });
    expect(request).not.toHaveProperty('maxTotalSats');
  });

  it('sends a fiat amount as typed, in the display currency, and converts nothing', () => {
    expect(sparkSendRequest(INVOICE, { ...entry, unit: 'fiat' })).toBeUndefined();
    expect(sparkSendRequest(INVOICE, { ...entry, unit: 'fiat', amount: ' 10.50 ' })).toEqual({
      destination: INVOICE,
      amountFiat: { amount: '10.50', currency: 'chf' },
    });
    expect(sparkSendRequest(INVOICE, { ...entry, unit: 'fiat', amount: '7', currency: 'USD' })).toEqual({
      destination: INVOICE,
      amountFiat: { amount: '7', currency: 'usd' },
    });
  });
});

describe('preparedShown', () => {
  it('is true only when amount, fee and total are numbers of sats', () => {
    expect(preparedShown({ amountSat: 21000, feeSat: 12, totalSat: 21012 })).toBe(true);
    expect(preparedShown({ amountSat: 21000, feeSat: 0, totalSat: 21000 })).toBe(true);
    expect(preparedShown({ amountSat: 21000, feeSat: 12 })).toBe(false);
    expect(preparedShown({ amountSat: 21000, totalSat: 21012 })).toBe(false);
    expect(preparedShown({ feeSat: 12, totalSat: 21012 })).toBe(false);
    expect(preparedShown({ amountSat: '21000', feeSat: 12, totalSat: 21012 })).toBe(false);
    expect(preparedShown({ amountSat: 21000, feeSat: null, totalSat: 21012 })).toBe(false);
    expect(preparedShown({ amountSat: 21000, feeSat: 12, totalSat: Number.POSITIVE_INFINITY })).toBe(false);
    expect(preparedShown({})).toBe(false);
  });
});

describe('PasskeySparkSend without a running Lightning session', () => {
  it('shows the destination as unsupported while Spark is off, and tries nothing', async () => {
    await show(undefined, invoice);

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('This destination cannot be paid from this wallet.');
    expect(within(alert).queryByText(/Lightning/)).not.toBeInTheDocument();
    expect(actions.send).not.toHaveBeenCalled();
    expect(actions.resetSend).not.toHaveBeenCalled();
    expect(mockGetPrices).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it.each([
    [
      'could not be built',
      { status: 'unavailable' } as PasskeySpark,
      'Lightning could not be started for this wallet.',
    ],
    ['does not run yet', spark({ stage: 'idle' }, 'starting'), 'Connecting to Lightning…'],
  ])('says why when the session %s, and tries nothing', async (_name, state, reason) => {
    await show(state, invoice);

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('This destination cannot be paid from this wallet.');
    expect(alert).toHaveTextContent(reason);
    expect(actions.send).not.toHaveBeenCalled();
  });
});

describe('PasskeySparkSend: what is asked before the payment', () => {
  it('shows an invoice with its amount and expiry, asks for nothing, and reads no price', async () => {
    await show(spark(), invoice);

    expect(actions.resetSend).toHaveBeenCalledTimes(1);
    expect(row('Payment')).toHaveTextContent('Lightning invoice');
    expect(row('To')).toHaveTextContent(`${INVOICE.slice(0, 14)}…${INVOICE.slice(-10)}`);
    expect(row('Amount')).toHaveTextContent('21000 sats');
    expect(row('Expires')).toHaveTextContent(when('2026-12-01T11:00:00.000Z'));
    expect(screen.queryByLabelText('Amount (sats)')).not.toBeInTheDocument();
    expect(mockGetPrices).not.toHaveBeenCalled();
    // Nothing to enter: no amount and no upper bound. The fee and the total come with the prepared payment.
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByText(/Most you pay/)).not.toBeInTheDocument();
    expect(screen.getByText('The amount in sats and the fee are shown before you confirm.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    expect(actions.send).toHaveBeenCalledTimes(1);
    expect(actions.send).toHaveBeenCalledWith({ destination: INVOICE });
  });

  it('asks for the amount of an invoice without one, in sats', async () => {
    await show(spark(), openInvoice);

    expect(screen.queryByText('Expires', { selector: 'dt' })).not.toBeInTheDocument();
    expect(screen.queryByText('Amount', { selector: 'dt' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Amount (sats)'), { target: { value: '1.5' } });
    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Amount (sats)'), { target: { value: '1000' } });
    // The amount is the only field.
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    expect(actions.send).toHaveBeenCalledWith({ destination: INVOICE, amountSats: 1000 });
  });

  it('requires the amount for a Spark address and names it as such', async () => {
    await show(spark(), address);

    expect(row('Payment')).toHaveTextContent('Spark address');
    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Amount (sats)'), { target: { value: '500' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    expect(actions.send).toHaveBeenCalledWith({ destination: SPARK_ADDRESS, amountSats: 500 });
  });

  it('shows a kind this app has no name for without one', async () => {
    await show(spark(), { kind: 'bolt12', family: 'spark', normalized: 'lno1offer' });

    expect(screen.queryByText('Payment', { selector: 'dt' })).not.toBeInTheDocument();
    expect(row('To')).toHaveTextContent('lno1offer');
  });

  it('offers an amount in the display currency while wallet-api names its price, and sends it for wallet-api to convert', async () => {
    await show(spark(), openInvoice);

    expect(mockGetPrices).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'sats' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.change(screen.getByLabelText('Amount (sats)'), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: 'CHF' }));

    // The other unit starts empty: the app converts nothing.
    const field = screen.getByLabelText('Amount (CHF)');
    expect(field).toHaveValue('');
    expect(screen.getByText('The amount in sats and the fee are shown before you confirm.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled();
    fireEvent.change(field, { target: { value: '10.50' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    expect(actions.send).toHaveBeenCalledWith({
      destination: INVOICE,
      amountFiat: { amount: '10.50', currency: 'chf' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'sats' }));
    expect(screen.getByLabelText('Amount (sats)')).toHaveValue('');
  });

  it.each([
    ['names no price of the display currency', () => Promise.resolve({ bitcoin: { eur: 1 } })],
    ['names no Bitcoin price', () => Promise.resolve({})],
    ['answers nothing', () => Promise.resolve(null)],
    ['has no prices (503 PricesNotSynced)', () => Promise.reject(Object.assign(new Error('x'), { statusCode: 503 }))],
  ])('offers sats only while wallet-api %s', async (_name, answer) => {
    mockGetPrices.mockImplementation(answer);
    await show(spark(), openInvoice);

    expect(screen.getByLabelText('Amount (sats)')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'CHF' })).not.toBeInTheDocument();
  });

  it('ignores a price that arrives after the page is gone', async () => {
    let answer: (prices: unknown) => void = () => undefined;
    mockGetPrices.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const view = await show(spark(), openInvoice);
    view.unmount();

    await act(async () => answer({ bitcoin: { chf: 1 } }));
    expect(screen.queryByRole('button', { name: 'CHF' })).not.toBeInTheDocument();
  });

  it('goes back to the camera and leaves no send behind', async () => {
    await show(spark(), invoice);
    actions.resetSend.mockClear();

    fireEvent.click(screen.getByRole('button', { name: 'Back' }));

    expect(actions.resetSend).toHaveBeenCalledTimes(1);
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(actions.send).not.toHaveBeenCalled();
  });
});

describe('PasskeySparkSend: the stages of the payment', () => {
  it.each(['checking', 'preparing'])('says that the payment is being prepared while %s', async (stage) => {
    await show(spark({ stage, request: { destination: INVOICE } } as Sending), invoice);

    expect(screen.getByTestId('passkey-spark-send-preparing')).toHaveTextContent('Preparing the payment…');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('asks to confirm with the passkey while the package verifies, with nothing to press', async () => {
    await show(
      spark({ stage: 'verifying', request: { destination: INVOICE }, clientRequestId: ID } as Sending),
      invoice,
    );

    expect(screen.getByTestId('passkey-spark-send-verifying')).toHaveTextContent('Confirm with your passkey…');
    expect(screen.queryByTestId('passkey-spark-send-sending')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    // Not signed yet: the kept payment is taken up, not only followed.
    expect(readSparkSend(ACCOUNT)).toMatchObject({ clientRequestId: ID, signed: false });
  });

  it.each(['signing', 'following'])('says Sending… while %s, with nothing to press', async (stage) => {
    await show(spark({ stage, request: { destination: INVOICE }, clientRequestId: ID } as Sending), invoice);

    expect(screen.getByTestId('passkey-spark-send-sending')).toHaveTextContent('Sending…');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('shows amount, fee and total of the prepared send with the expiries, and signs only on Confirm and send', async () => {
    await show(spark(confirming()), invoice);

    expect(row('Amount')).toHaveTextContent('21000 sats');
    expect(row('Fee')).toHaveTextContent('12 sats');
    expect(row('Total')).toHaveTextContent('21012 sats');
    expect(row('Expires')).toHaveTextContent(when('2026-12-01T11:00:00.000Z'));
    expect(row('Offer valid until')).toHaveTextContent(when('2026-12-01T10:05:00.000Z'));
    expect(screen.queryByText('Amount you entered', { selector: 'dt' })).not.toBeInTheDocument();
    expect(screen.queryByText('Price of 1 BTC', { selector: 'dt' })).not.toBeInTheDocument();
    expect(screen.queryByText(SPARK_SEND_RENEWED)).not.toBeInTheDocument();
    expect(actions.confirmSend).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Confirm and send' }));
    expect(actions.confirmSend).toHaveBeenCalledTimes(1);
    expect(actions.declineSend).not.toHaveBeenCalled();
  });

  it("shows the fiat amount the user entered and wallet-api's price of it, and computes neither", async () => {
    await show(
      spark(
        confirming({
          amountSat: 14481,
          totalSat: 14493,
          amountFiat: { amount: '10.50', currency: 'chf' },
          rate: { currency: 'chf', price: 72514.31, time: '2026-12-01T10:00:00.000Z' },
          invoiceExpiresAt: null,
        }),
      ),
      openInvoice,
    );

    expect(row('Amount')).toHaveTextContent('14481 sats');
    expect(row('Total')).toHaveTextContent('14493 sats');
    expect(row('Amount you entered')).toHaveTextContent('10.50 CHF');
    expect(row('Price of 1 BTC')).toHaveTextContent(`72514.31 CHF (${when('2026-12-01T10:00:00.000Z')})`);
    expect(screen.queryByText('Expires', { selector: 'dt' })).not.toBeInTheDocument();
  });

  it('says that amount or fee changed when the package asks again after a renewal', async () => {
    await show(spark(confirming({ renewals: 1, feeSat: 15, totalSat: 21015 })), invoice);

    expect(screen.getByRole('status')).toHaveTextContent(SPARK_SEND_RENEWED);
    expect(row('Fee')).toHaveTextContent('15 sats');
  });

  it.each([
    ['the amount', { amountSat: undefined }],
    ['the fee', { feeSat: undefined }],
    ['the total', { totalSat: undefined }],
    ['the fee (null)', { feeSat: null }],
    ['a total that is no number', { totalSat: '21012' }],
    ['a fee that is no finite number', { feeSat: Number.NaN }],
  ])('cannot be confirmed while the prepared send lacks %s', async (_name, patch) => {
    await show(spark(confirming(patch)), invoice);

    // The user confirms exactly the sats on the screen; without all three there is nothing to confirm.
    const confirm = screen.getByRole('button', { name: 'Confirm and send' });
    expect(confirm).toBeDisabled();
    fireEvent.click(confirm);
    expect(actions.confirmSend).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(SPARK_SEND_INCOMPLETE);
    // No partial figures are shown as if they were the payment.
    expect(screen.queryByText('Amount', { selector: 'dt' })).not.toBeInTheDocument();
    expect(screen.queryByText('Fee', { selector: 'dt' })).not.toBeInTheDocument();
    expect(screen.queryByText('Total', { selector: 'dt' })).not.toBeInTheDocument();
    // A current offer can still be asked for, and the payment declined.
    fireEvent.click(screen.getByRole('button', { name: 'Refresh the offer' }));
    expect(actions.renewSend).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(actions.declineSend).toHaveBeenCalledTimes(1);
  });

  it('can be confirmed once amount, fee and total are on the screen, also with a fee of zero', async () => {
    await show(spark(confirming({ feeSat: 0, totalSat: 21000 })), invoice);

    expect(row('Amount')).toHaveTextContent('21000 sats');
    expect(row('Fee')).toHaveTextContent('0 sats');
    expect(row('Total')).toHaveTextContent('21000 sats');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    const confirm = screen.getByRole('button', { name: 'Confirm and send' });
    expect(confirm).toBeEnabled();
    fireEvent.click(confirm);
    expect(actions.confirmSend).toHaveBeenCalledTimes(1);
  });

  it("asks for a current offer through the hook's renewSend", async () => {
    await show(spark(confirming()), invoice);

    fireEvent.click(screen.getByRole('button', { name: 'Refresh the offer' }));

    expect(actions.renewSend).toHaveBeenCalledTimes(1);
    expect(actions.confirmSend).not.toHaveBeenCalled();
  });

  it('declines on Back, keeps nothing of the payment and returns to the camera', async () => {
    await show(spark(confirming()), invoice);
    expect(readSparkSend(ACCOUNT)).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Back' }));

    expect(actions.declineSend).toHaveBeenCalledTimes(1);
    expect(readSparkSend(ACCOUNT)).toBeUndefined();
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});

describe('PasskeySparkSend: the final status', () => {
  it('shows a published send as paid, with what was sent, and offers no new payment of it', async () => {
    await show(spark(done('published')), invoice);

    expect(screen.getByRole('status')).toHaveTextContent('Payment sent');
    expect(row('Amount')).toHaveTextContent('21000 sats');
    expect(row('Fee')).toHaveTextContent('12 sats');
    expect(screen.queryByRole('button', { name: 'New payment' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(actions.resetSend).toHaveBeenCalled();
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['failed', 'The payment failed. Nothing was sent.'],
    ['refused', 'The payment was refused. Nothing was sent.'],
    ['expired', 'The payment expired. Nothing was sent.'],
  ])('says that a %s send was not paid and allows a new payment, as the package says', async (outcome, sentence) => {
    await show(spark(done(outcome, { amountSat: null, feeSat: null })), invoice);

    expect(screen.getByRole('alert')).toHaveTextContent(sentence);
    expect(screen.queryByText('Amount', { selector: 'dt' })).not.toBeInTheDocument();
    actions.resetSend.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'New payment' }));
    expect(actions.resetSend).toHaveBeenCalledTimes(1);
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('offers no new payment for a send that was not paid when the package does not allow one', async () => {
    const sending = done('failed');
    (sending as unknown as { result: { mayPayAgain: boolean } }).result.mayPayAgain = false;
    await show(spark(sending), invoice);

    expect(screen.queryByRole('button', { name: 'New payment' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();
  });

  it.each(['unknown', 'pending', 'something-new'])(
    'shows a send whose outcome is %s as not known yet, reads it again on request and never offers to pay again',
    async (outcome) => {
      await show(spark(done(outcome)), invoice);

      expect(screen.getByRole('status')).toHaveTextContent(SPARK_SEND_UNKNOWN);
      expect(screen.queryByRole('button', { name: 'New payment' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Continue this payment' })).not.toBeInTheDocument();
      expect(screen.queryByText('Payment sent')).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
      expect(actions.followSend).toHaveBeenCalledWith('send-1');
      expect(actions.send).not.toHaveBeenCalled();

      // Leaving keeps the payment: it is neither reset nor forgotten.
      actions.resetSend.mockClear();
      fireEvent.click(screen.getByRole('button', { name: 'Done' }));
      expect(onDone).toHaveBeenCalledTimes(1);
      expect(actions.resetSend).not.toHaveBeenCalled();
      expect(readSparkSend(ACCOUNT)).toMatchObject({ sendId: 'send-1', signed: true });
    },
  );
});

describe('PasskeySparkSend: a failed payment', () => {
  const failed = (patch: Record<string, unknown> = {}): Sending =>
    ({
      stage: 'failed',
      request: { destination: INVOICE },
      clientRequestId: ID,
      code: 'unknown',
      ...patch,
    }) as Sending;

  it("shows wallet-api's sentence, never its code, and repeats the same payment intent on Try again", async () => {
    await show(
      spark(failed({ code: 'PricesNotSynced', userMessage: 'Prices are not available right now.', retryable: true })),
      invoice,
    );

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(SPARK_SEND_FAILED);
    expect(alert).toHaveTextContent('Prices are not available right now.');
    expect(alert).not.toHaveTextContent('PricesNotSynced');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(actions.retrySend).toHaveBeenCalledTimes(1);
    expect(actions.send).not.toHaveBeenCalled();
  });

  it('says that the passkey was not confirmed and nothing was sent, and starts the same payment again on Try again', async () => {
    await show(spark(failed({ code: 'passkey-declined', sendId: 'send-1' })), invoice);

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('The passkey was not confirmed');
    expect(alert).toHaveTextContent('The passkey was not confirmed. Nothing was sent.');
    expect(alert).not.toHaveTextContent(SPARK_SEND_FAILED);
    expect(alert).not.toHaveTextContent('passkey-declined');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(actions.retrySend).toHaveBeenCalledTimes(1);
    // The payment intent is kept unsigned, with its request id.
    expect(readSparkSend(ACCOUNT)).toMatchObject({ clientRequestId: ID, signed: false });
  });

  it('shows the general sentence for a failure without one', async () => {
    await show(spark(failed({ code: 'spark-send-mismatch', detail: 'amount' })), invoice);

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Something went wrong. Please try again.');
    expect(alert).not.toHaveTextContent('spark-send-mismatch');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('offers no Try again for a refusal wallet-api calls final, and forgets the payment', async () => {
    writeSparkSend({ account: ACCOUNT, request: { destination: INVOICE }, clientRequestId: ID, signed: false });
    await show(
      spark(failed({ code: 'InsufficientFunds', userMessage: 'Your balance is not enough.', retryable: false })),
      invoice,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Your balance is not enough.');
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
    expect(readSparkSend(ACCOUNT)).toBeUndefined();
    actions.resetSend.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(actions.resetSend).toHaveBeenCalledTimes(1);
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('offers no Try again for a failure that names no request (a followed send)', async () => {
    await show(spark({ stage: 'failed', sendId: 'send-1', code: 'unknown' } as Sending), invoice);

    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Back' })).toBeInTheDocument();
  });

  it('follows the send that is already on its way instead of paying the invoice again', async () => {
    await show(spark(failed({ code: 'spark-send-open', openSendId: 'send-7' })), invoice);

    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show the payment that is on its way' }));

    expect(actions.followSend).toHaveBeenCalledWith('send-7');
    expect(actions.send).not.toHaveBeenCalled();
    expect(actions.retrySend).not.toHaveBeenCalled();
  });
});

describe('PasskeySparkSend: a payment that survives a remount or a reload', () => {
  const request = { destination: INVOICE };
  const kept = (patch: Partial<SparkSendRecord> = {}): SparkSendRecord => ({
    account: ACCOUNT,
    request,
    clientRequestId: ID,
    signed: false,
    ...patch,
  });

  it('keeps request id and send id of a running send for the account, in the session storage of the tab', async () => {
    const view = await show(spark({ stage: 'checking', request } as Sending), invoice);
    // Until the package named the request id, nothing is kept.
    expect(window.sessionStorage.getItem(SPARK_SEND_KEY)).toBeNull();

    rerender(view, spark({ stage: 'preparing', request, clientRequestId: ID } as Sending), invoice);
    expect(readSparkSend(ACCOUNT)).toEqual(kept());

    rerender(view, spark({ stage: 'signing', request, clientRequestId: ID, sendId: 'send-1' } as Sending), invoice);
    expect(readSparkSend(ACCOUNT)).toEqual(kept({ sendId: 'send-1', signed: true }));
    expect(window.localStorage.getItem(SPARK_SEND_KEY)).toBeNull();

    rerender(view, spark(done('published')), invoice);
    expect(window.sessionStorage.getItem(SPARK_SEND_KEY)).toBeNull();
  });

  it('keeps nothing without a wallet account', async () => {
    mockUsePasskeySpark.mockReturnValue(
      spark({ stage: 'signing', request, clientRequestId: ID, sendId: 'send-1' } as Sending),
    );
    render(<PasskeySparkSend destination={invoice} currency="CHF" onBack={onBack} onDone={onDone} />);
    await act(async () => undefined);

    expect(window.sessionStorage.getItem(SPARK_SEND_KEY)).toBeNull();
  });

  it('only follows a kept send that may be signed, and pays nothing again', async () => {
    writeSparkSend(kept({ sendId: 'send-1', signed: true }));
    await show(spark());

    expect(actions.followSend).toHaveBeenCalledTimes(1);
    expect(actions.followSend).toHaveBeenCalledWith('send-1');
    expect(actions.send).not.toHaveBeenCalled();
    expect(actions.resetSend).not.toHaveBeenCalled();
  });

  it('takes a kept unsigned send up with its own request id, so wallet-api answers the same send', async () => {
    writeSparkSend(kept({ sendId: 'send-1' }));
    await show(spark());

    expect(actions.send).toHaveBeenCalledTimes(1);
    expect(actions.send).toHaveBeenCalledWith({ ...request, clientRequestId: ID });
    expect(actions.followSend).not.toHaveBeenCalled();
  });

  it('takes a send up that was marked signed before wallet-api named its id', async () => {
    writeSparkSend(kept({ signed: true }));
    await show(spark());

    expect(actions.send).toHaveBeenCalledWith({ ...request, clientRequestId: ID });
    expect(actions.followSend).not.toHaveBeenCalled();
  });

  it('starts nothing a second time when the page renders again', async () => {
    writeSparkSend(kept({ sendId: 'send-1', signed: true }));
    const view = await show(spark());
    rerender(view, spark({ stage: 'following', sendId: 'send-1' } as Sending));
    rerender(view, spark());

    expect(actions.followSend).toHaveBeenCalledTimes(1);
  });

  it('shows the send the wallet still holds instead of starting the kept one again', async () => {
    writeSparkSend(kept({ sendId: 'send-1', signed: true }));
    await show(spark({ stage: 'following', request, clientRequestId: ID, sendId: 'send-1' } as Sending));

    expect(screen.getByTestId('passkey-spark-send-sending')).toBeInTheDocument();
    expect(actions.followSend).not.toHaveBeenCalled();
    expect(actions.send).not.toHaveBeenCalled();
  });

  it('offers to continue a followed send that is not signed yet, with its own request id', async () => {
    writeSparkSend(kept({ sendId: 'send-1', signed: true }));
    const view = await show(spark());
    rerender(view, spark(followed('open')));

    expect(screen.getByRole('status')).toHaveTextContent('This payment was started but not confirmed yet.');
    expect(readSparkSend(ACCOUNT)).toEqual(kept({ sendId: 'send-1', signed: false }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue this payment' }));

    expect(actions.send).toHaveBeenCalledTimes(1);
    expect(actions.send).toHaveBeenCalledWith({ ...request, clientRequestId: ID });
  });

  it('shows an open send this tab kept nothing of as not known yet', async () => {
    await show(spark(followed('open')));

    expect(screen.getByRole('status')).toHaveTextContent(SPARK_SEND_UNKNOWN);
    expect(screen.queryByRole('button', { name: 'Continue this payment' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
    expect(actions.followSend).toHaveBeenCalledWith('send-1');
    expect(actions.send).not.toHaveBeenCalled();
  });

  it('has nothing to continue when this tab kept no payment', async () => {
    await show(spark());

    expect(screen.getByTestId('passkey-spark-send-empty')).toBeInTheDocument();
    expect(actions.send).not.toHaveBeenCalled();
    expect(actions.followSend).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('does not continue the payment of another account', async () => {
    writeSparkSend(kept({ account: 'account-2', sendId: 'send-1', signed: true }));
    await show(spark());

    expect(actions.followSend).not.toHaveBeenCalled();
    expect(actions.send).not.toHaveBeenCalled();
    expect(screen.getByTestId('passkey-spark-send-empty')).toBeInTheDocument();
  });
});
