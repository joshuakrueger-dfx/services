jest.mock('../contexts/settings.context', () => ({
  useSettingsContext: () => ({ translate: (_namespace: string, text: string) => text }),
}));

import { act, fireEvent, render, screen } from '@testing-library/react';
import {
  confirmSellPayment,
  pendingSellConfirm,
  subscribeSellConfirm,
} from '../components/home/wallet/passkey-sell-confirm';
import PasskeySellConfirmSheet from '../components/home/wallet/passkey-sell-confirm-sheet';

// Owner decision Q4: with the account's "passkey before every payment" on, a DFX sell from the passkey wallet shows the
// prepared payment and waits for a click directly before the passkey prompt. This is the tab memory of that question
// and the sheet the sell screen renders for it.

const DEPOSIT = `bcrt1q${'d'.repeat(38)}`;
const review = { destination: DEPOSIT, amount: '12345', fee: '141', feeRate: '1', change: '7514' };

describe('the confirming click of a sell payment', () => {
  afterEach(() => pendingSellConfirm()?.decide(false));

  describe('without a screen that shows the payment', () => {
    it('answers no at once and shows nothing: nothing is confirmed that was not seen', async () => {
      await expect(confirmSellPayment(review)).resolves.toBe(false);
      expect(pendingSellConfirm()).toBeUndefined();
    });
  });

  describe('with the sheet of the sell screen', () => {
    it('shows nothing while no payment waits', () => {
      const { container } = render(<PasskeySellConfirmSheet />);

      expect(container).toBeEmptyDOMElement();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('shows destination, amount and network fee of the prepared payment', async () => {
      render(<PasskeySellConfirmSheet />);
      let answer: Promise<boolean> | undefined;
      act(() => {
        answer = confirmSellPayment(review);
      });

      const dialog = screen.getByRole('dialog', { name: 'Check the payment' });
      expect(dialog).toHaveTextContent('12345 sats');
      expect(dialog).toHaveTextContent('Network fee141 sats');
      // The full address is the accessible name; the row shows its short form.
      expect(screen.getByLabelText(DEPOSIT)).toHaveTextContent(`${DEPOSIT.slice(0, 14)}…${DEPOSIT.slice(-10)}`);
      expect(pendingSellConfirm()?.review).toBe(review);

      act(() => pendingSellConfirm()?.decide(false));
      await expect(answer).resolves.toBe(false);
    });

    it('answers yes inside the click handler of Confirm and send, and closes', async () => {
      render(<PasskeySellConfirmSheet />);
      let answered: boolean | undefined;
      act(() => {
        void confirmSellPayment(review).then((confirmed) => {
          answered = confirmed;
        });
      });
      const settled: (boolean | undefined)[] = [];
      const button = screen.getByRole('button', { name: 'Confirm and send' });
      // The promise is already settled when the click handler has returned (the document hears the click after it):
      // only microtasks stand between the click and the package's next step, no timer and no request.
      document.addEventListener('click', () => void Promise.resolve().then(() => settled.push(answered)), {
        once: true,
      });

      await act(async () => {
        fireEvent.click(button);
        await Promise.resolve();
      });

      expect(settled).toEqual([true]);
      expect(pendingSellConfirm()).toBeUndefined();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it.each([
      ['Back', () => fireEvent.click(screen.getByRole('button', { name: 'Back' }))],
      ['Close', () => fireEvent.click(screen.getByRole('button', { name: 'Close' }))],
      ['Escape', () => fireEvent.keyDown(document, { key: 'Escape' })],
    ])('answers no on %s, and closes', async (_name, leave) => {
      render(<PasskeySellConfirmSheet />);
      let answer: Promise<boolean> | undefined;
      act(() => {
        answer = confirmSellPayment(review);
      });

      act(() => leave());

      await expect(answer).resolves.toBe(false);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('answers no when the screen goes away while the payment is shown', async () => {
      const { unmount } = render(<PasskeySellConfirmSheet />);
      let answer: Promise<boolean> | undefined;
      act(() => {
        answer = confirmSellPayment(review);
      });

      unmount();

      await expect(answer).resolves.toBe(false);
      expect(pendingSellConfirm()).toBeUndefined();
    });

    it('leaves nothing to answer when the screen goes away without a waiting payment', () => {
      const { unmount } = render(<PasskeySellConfirmSheet />);

      expect(() => unmount()).not.toThrow();
      expect(pendingSellConfirm()).toBeUndefined();
    });

    it('answers no for a second payment while one is shown, and keeps the first', async () => {
      render(<PasskeySellConfirmSheet />);
      let first: Promise<boolean> | undefined;
      act(() => {
        first = confirmSellPayment(review);
      });
      const shown = pendingSellConfirm();

      await expect(confirmSellPayment({ ...review, amount: '1' })).resolves.toBe(false);
      expect(pendingSellConfirm()).toBe(shown);
      expect(screen.getByRole('dialog')).toHaveTextContent('12345 sats');

      act(() => shown?.decide(true));
      await expect(first).resolves.toBe(true);
    });

    it('counts an answer once', async () => {
      const listener = jest.fn();
      const unsubscribe = subscribeSellConfirm(listener);
      const answer = confirmSellPayment(review);
      const request = pendingSellConfirm();
      expect(listener).toHaveBeenCalledTimes(1);

      request?.decide(false);
      request?.decide(true);

      await expect(answer).resolves.toBe(false);
      expect(listener).toHaveBeenCalledTimes(2);
      unsubscribe();
      await expect(confirmSellPayment(review)).resolves.toBe(false);
      expect(listener).toHaveBeenCalledTimes(2);
    });
  });
});
