jest.mock('../contexts/settings.context', () => ({
  useSettingsContext: () => ({
    translate: (_namespace: string, text: string, values?: Record<string, string | number>) =>
      text.replace(/{{(\w+)}}/g, (match, key: string) => (values?.[key] === undefined ? match : String(values[key]))),
  }),
}));
jest.mock('../hooks/clipboard.hook', () => ({ useClipboard: () => ({ copy: jest.fn(), isCopying: false }) }));
jest.mock('@dfx.swiss/react-components', () => ({ CopyButton: () => null }));
jest.mock('@dfx.swiss/wallet', () => ({
  RP_IDS: { prd: 'app.dfx.swiss', dev: 'dev.app.dfx.swiss', stg: 'stg.app.dfx.swiss', loc: 'localhost' },
}));

import { act, fireEvent, render, screen, within } from '@testing-library/react';
import {
  PASSKEY_NOT_CONFIRMED,
  PASSKEY_NOT_CONFIRMED_KEPT,
  PASSKEY_NOT_CONFIRMED_TITLE,
  PASSKEY_PROMPT,
  PASSKEY_REQUIRED_HINT,
  PASSKEY_RESTART,
  setPaymentPrompt,
} from '../components/home/wallet/passkey-payment-prompt';
import {
  PasskeySendPanel,
  type SendFees,
  type SendInput,
  type SendPayment,
  type SendProgress,
  type SendResult,
  type SendReview,
} from '../components/home/wallet/passkey-transfer';
import { FeatureFlags } from '../config/feature-flags';

// The cases reach the amount step in sats only (switch walletBtcAmount off);
// passkey-send-amount-unit.test.tsx covers the amount step with it on.
const btcAmountDefault = FeatureFlags.walletBtcAmount;
beforeAll(() => {
  FeatureFlags.walletBtcAmount = false;
});
afterAll(() => {
  FeatureFlags.walletBtcAmount = btcAmountDefault;
});

// The Bitcoin send page with "passkey before every payment": the package asks the passkey between the confirming
// click and the signature (BitcoinSend with the session's PaymentConfirmation). The page only shows that the prompt
// is open and what a prompt that gave nothing left behind.

const ADDR = `bcrt1q${'q'.repeat(38)}`;
const FEES: SendFees = { rates: { fast: 9, normal: 4, slow: 1 } };
const INPUT: SendInput = { destination: ADDR, amount: '15000', feeRate: 'normal' };
const REVIEW: SendReview = { destination: ADDR, amount: 15000, fee: 141, feeRate: 4, change: 84859 };

const declined = () => Object.assign(new Error('The passkey did not confirm'), { code: 'passkey-declined' });

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void; reject: (error: unknown) => void } {
  let resolve: (value: T) => void = () => undefined;
  let reject: (error: unknown) => void = () => undefined;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

// A send as the desk runs it: the review is shown, and after the confirming click the payment goes on to `outcome`.
function sender(outcomes: Array<() => Promise<SendResult>>): jest.MockedFunction<SendPayment> {
  return jest.fn(async (_input, confirm) => {
    const accepted = await confirm(REVIEW);
    if (!accepted) throw new Error('cancelled');
    return (outcomes.shift() as () => Promise<SendResult>)();
  }) as jest.MockedFunction<SendPayment>;
}

async function openReview(send: SendPayment, extra: Partial<Parameters<typeof PasskeySendPanel>[0]> = {}) {
  const view = render(
    <PasskeySendPanel loadFees={async () => FEES} send={send} onDone={jest.fn()} network="regtest" {...extra} />,
  );
  await act(async () => undefined);
  fireEvent.click(screen.getByRole('button', { name: 'Enter' }));
  const dialog = screen.getByRole('dialog', { name: 'Enter address' });
  fireEvent.change(within(dialog).getByLabelText('Bitcoin address'), { target: { value: ADDR } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Continue' }));
  fireEvent.change(screen.getByLabelText('Amount (sats)'), { target: { value: '15000' } });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  });
  expect(screen.getByRole('button', { name: 'Confirm and send' })).toBeEnabled();
  return view;
}

async function confirmPayment(): Promise<void> {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Confirm and send' }));
  });
}

afterEach(() => act(() => setPaymentPrompt(false)));

describe('Bitcoin send with passkey before every payment', () => {
  it('says Sending… after the confirming click while no passkey is asked, as before', async () => {
    const outcome = deferred<SendResult>();
    await openReview(sender([() => outcome.promise]));

    await confirmPayment();

    expect(screen.getByRole('button', { name: 'Sending…' })).toBeDisabled();
    expect(screen.queryByText(PASSKEY_PROMPT)).not.toBeInTheDocument();
  });

  it('asks to confirm with the passkey while the prompt of the package is open, between the click and Sending…', async () => {
    const outcome = deferred<SendResult>();
    await openReview(sender([() => outcome.promise]));
    await confirmPayment();

    act(() => setPaymentPrompt(true));
    expect(screen.getByRole('button', { name: PASSKEY_PROMPT })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Sending…' })).not.toBeInTheDocument();
    // The review stays on screen under the prompt.
    expect(screen.getByText('15000 sats')).toBeInTheDocument();

    act(() => setPaymentPrompt(false));
    expect(screen.getByRole('button', { name: 'Sending…' })).toBeDisabled();

    await act(async () => outcome.resolve({ txid: 'a'.repeat(64) }));
    expect(screen.getByText('Payment sent')).toBeInTheDocument();
  });

  it('does not show the prompt text on the review before the confirming click', async () => {
    await openReview(sender([() => new Promise(() => undefined)]));

    act(() => setPaymentPrompt(true));

    expect(screen.getByRole('button', { name: 'Confirm and send' })).toBeInTheDocument();
    expect(screen.queryByText(PASSKEY_PROMPT)).not.toBeInTheDocument();
  });

  it('says that the passkey was not confirmed and nothing was sent, and prepares the payment again on Try again', async () => {
    const second = deferred<SendResult>();
    const send = sender([() => Promise.reject(declined()), () => second.promise]);
    await openReview(send);

    await confirmPayment();

    const notice = screen.getByTestId('passkey-send-review-error');
    expect(notice).toHaveTextContent(PASSKEY_NOT_CONFIRMED_TITLE);
    expect(notice).toHaveTextContent('Nothing was sent. Try again.');
    expect(notice).not.toHaveTextContent('The payment could not be prepared');
    expect(notice).not.toHaveTextContent('passkey-declined');
    // The prepared payment was released by the package: its amounts are no longer offered for confirmation.
    expect(screen.queryByRole('button', { name: 'Confirm and send' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('passkey-send-confirmed-error')).not.toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    });
    // A new preparation of the same payment, shown for confirmation again.
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[1][0]).toEqual(INPUT);
    expect(screen.getByRole('button', { name: 'Confirm and send' })).toBeEnabled();
    expect(screen.queryByTestId('passkey-send-review-error')).not.toBeInTheDocument();
  });

  it('shows the same when the desk reports the declined prompt as the outcome of the payment', async () => {
    const submitting: SendProgress = { status: 'submitting', input: INPUT, review: REVIEW };
    const props = { loadFees: async () => FEES, send: jest.fn(), onDone: jest.fn(), network: 'regtest' as const };
    const view = render(<PasskeySendPanel {...props} progress={submitting} />);
    await act(async () => undefined);
    expect(screen.getByRole('button', { name: 'Sending…' })).toBeDisabled();

    view.rerender(
      <PasskeySendPanel
        {...props}
        progress={{ status: 'failed', input: INPUT, review: REVIEW, error: PASSKEY_NOT_CONFIRMED }}
      />,
    );

    const notice = screen.getByTestId('passkey-send-review-error');
    expect(notice).toHaveTextContent(PASSKEY_NOT_CONFIRMED_TITLE);
    expect(notice).toHaveTextContent('Nothing was sent. Try again.');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.queryByTestId('passkey-send-confirmed-error')).not.toBeInTheDocument();
  });

  it('keeps every other failed outcome of the desk as it was', async () => {
    const submitting: SendProgress = { status: 'submitting', input: INPUT, review: REVIEW };
    const props = { loadFees: async () => FEES, send: jest.fn(), onDone: jest.fn(), network: 'regtest' as const };
    const view = render(<PasskeySendPanel {...props} progress={submitting} />);
    await act(async () => undefined);

    view.rerender(
      <PasskeySendPanel
        {...props}
        progress={{ status: 'failed', input: INPUT, review: REVIEW, error: 'The payment was refused.' }}
      />,
    );

    expect(screen.getByTestId('passkey-send-confirmed-error')).toHaveTextContent('The payment was refused.');
    expect(screen.queryByTestId('passkey-send-review-error')).not.toBeInTheDocument();
  });

  it('keeps the signed payment when the passkey was asked only at submit, and submits that payment again on Try again', async () => {
    const kept = Object.assign(new Error('refused'), {
      code: 'submit-refused',
      prepared: { prepare: { prepareId: 'p1' } },
      signed: { txid: 'b'.repeat(64) },
      cause: declined(),
    });
    const send = sender([() => Promise.reject(kept)]);
    const resubmitted = deferred<SendResult>();
    const resubmit = jest.fn(() => resubmitted.promise);
    await openReview(send, { resubmit });

    await confirmPayment();

    expect(screen.getByTestId('passkey-send-confirmed-error')).toHaveTextContent(PASSKEY_NOT_CONFIRMED_KEPT);
    expect(screen.queryByTestId('passkey-send-review-error')).not.toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    });
    // The same signed payment, never a new one.
    expect(resubmit).toHaveBeenCalledWith(kept, INPUT, REVIEW);
    expect(send).toHaveBeenCalledTimes(1);

    await act(async () => resubmitted.resolve({ txid: 'b'.repeat(64) }));
    expect(screen.getByText('Payment sent')).toBeInTheDocument();
  });

  // Owner decision E6: the passkey prompt of a payment opens inside the click, so the click on Confirm and send opens
  // it (the package's approval.approve()) before it answers the package and before anything else runs.
  describe('the confirming click', () => {
    const approve = jest.fn();
    const approved = (passkeyRequired: boolean, outcomes: Array<() => Promise<SendResult>>) =>
      jest.fn(async (_input, confirm) => {
        const accepted = await confirm(REVIEW, { passkeyRequired, approve: () => approve() });
        if (!accepted) throw new Error('cancelled');
        return (outcomes.shift() as () => Promise<SendResult>)();
      }) as jest.MockedFunction<SendPayment>;

    beforeEach(() => approve.mockReset());

    it('opens the passkey prompt as the first thing it does, before the handler returns', async () => {
      const outcome = deferred<SendResult>();
      await openReview(approved(true, [() => outcome.promise]));
      const order: string[] = [];
      approve.mockImplementation(() =>
        order.push(screen.queryByRole('button', { name: 'Confirm and send' }) ? 'approve' : 'approve after the review'),
      );
      const button = screen.getByRole('button', { name: 'Confirm and send' });
      // The document hears the click after the button's handler has returned.
      document.addEventListener('click', () => order.push('handler returned'), { once: true });
      expect(approve).not.toHaveBeenCalled();

      await act(async () => {
        fireEvent.click(button);
        expect(order).toEqual(['approve', 'handler returned']);
      });

      expect(approve).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('button', { name: 'Sending…' })).toBeDisabled();
    });

    it('says on the review that the passkey is asked when the click opens a prompt, and nothing otherwise', async () => {
      const view = await openReview(approved(true, [() => new Promise(() => undefined)]));
      expect(screen.getByTestId('passkey-send-passkey-asked')).toHaveTextContent(PASSKEY_REQUIRED_HINT);
      view.unmount();

      await openReview(approved(false, [() => new Promise(() => undefined)]));
      expect(screen.queryByTestId('passkey-send-passkey-asked')).not.toBeInTheDocument();
    });

    it('opens no prompt when the user goes back', async () => {
      await openReview(approved(true, [() => new Promise(() => undefined)]));

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Back' }));
      });

      expect(approve).not.toHaveBeenCalled();
    });
  });

  // A late 403: the account asks for the passkey and wallet-api closed the payment without it (the setting was
  // switched on meanwhile). Nothing was sent; the page prepares the payment again, once, with the passkey first.
  describe('a payment wallet-api closed for want of the passkey (payment-confirmation-restart)', () => {
    const restart = () => Object.assign(new Error('restart'), { code: 'payment-confirmation-restart' });

    it('prepares the payment again by itself and says on the review that the passkey confirms it', async () => {
      const outcome = deferred<SendResult>();
      const send = sender([() => Promise.reject(restart()), () => outcome.promise]);
      await openReview(send);
      expect(screen.queryByTestId('passkey-send-passkey-restart')).not.toBeInTheDocument();

      await confirmPayment();

      // Not an error: the review of the payment prepared anew, with its own note.
      expect(send).toHaveBeenCalledTimes(2);
      expect(send.mock.calls[1][0]).toEqual(send.mock.calls[0][0]);
      expect(screen.queryByTestId('passkey-send-review-error')).not.toBeInTheDocument();
      expect(screen.queryByTestId('passkey-send-confirmed-error')).not.toBeInTheDocument();
      expect(screen.getByTestId('passkey-send-passkey-restart')).toHaveTextContent(PASSKEY_RESTART);
      expect(screen.getByRole('button', { name: 'Confirm and send' })).toBeEnabled();

      await confirmPayment();
      await act(async () => outcome.resolve({ txid: 'a'.repeat(64) }));
      expect(screen.getByText('Payment sent')).toBeInTheDocument();
    });

    it('shows a second such end with its sentence and prepares nothing a third time', async () => {
      const send = sender([() => Promise.reject(restart()), () => Promise.reject(restart())]);
      await openReview(send);

      await confirmPayment();
      await confirmPayment();

      expect(send).toHaveBeenCalledTimes(2);
      expect(screen.getByTestId('passkey-send-confirmed-error')).toHaveTextContent(
        'Your account asks for your passkey before every payment. Nothing was sent. Please start the payment again.',
      );
      expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
    });

    it('drops the note when the user prepares the payment anew', async () => {
      const send = sender([() => Promise.reject(restart()), () => new Promise(() => undefined)]);
      await openReview(send);
      await confirmPayment();
      expect(screen.getByTestId('passkey-send-passkey-restart')).toBeInTheDocument();

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Back' }));
      });
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
      });

      expect(send).toHaveBeenCalledTimes(3);
      expect(screen.queryByTestId('passkey-send-passkey-restart')).not.toBeInTheDocument();
    });

    it('prepares the payment again as well when the kept signed payment is closed that way on Try again', async () => {
      const kept = Object.assign(new Error('unknown'), {
        code: 'submit-unknown',
        prepared: { prepare: { prepareId: 'p1' } },
        signed: { txid: 'b'.repeat(64) },
      });
      const send = sender([() => Promise.reject(kept), () => new Promise(() => undefined)]);
      const resubmit = jest.fn(() => Promise.reject(restart()));
      await openReview(send, { resubmit });
      await confirmPayment();
      expect(screen.getByTestId('passkey-send-confirmed-error')).toBeInTheDocument();

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
      });

      // The package discarded the kept payment: a new payment is prepared and shown for its confirmation.
      expect(resubmit).toHaveBeenCalledTimes(1);
      expect(send).toHaveBeenCalledTimes(2);
      expect(screen.queryByTestId('passkey-send-confirmed-error')).not.toBeInTheDocument();
      expect(screen.getByTestId('passkey-send-passkey-restart')).toHaveTextContent(PASSKEY_RESTART);
    });
  });
});
