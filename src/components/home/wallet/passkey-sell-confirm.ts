import type { SendReview } from './passkey-transfer';

// The confirming click of a DFX sell while the account's "passkey before every payment" is on (owner decision Q4).
// A sell signs without the desk's review screen: the click on the sell screen is followed by the bank account update,
// the fee rates, the receive addresses and the prepare request, so a browser with a short user-gesture window may
// refuse the passkey prompt the package asks before the key signs. With the setting on, the sell flow therefore shows
// the prepared payment (passkey-sell-confirm-sheet.tsx) and waits for a click whose handler answers the package's
// confirm() at once; after it only the challenge request stands between the click and the prompt. Tab memory only; it
// decides nothing about the payment itself (the fee check and the package's own checks ran before, see
// passkey-payment.ts).
export interface SellConfirmRequest {
  // What the device signs, read from the prepared payment (sendReview): destination, amount and fee.
  review: SendReview;
  // Opens the passkey prompt of this payment (the package's `approval.approve()`). The handler of the confirming
  // click calls it as its first statement, before anything else runs (owner decision E6).
  approve: () => void;
  decide: (confirmed: boolean) => void;
}

let pending: SellConfirmRequest | undefined;
const listeners = new Set<() => void>();

export function pendingSellConfirm(): SellConfirmRequest | undefined {
  return pending;
}

export function subscribeSellConfirm(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// Shows the payment and answers with the user's click. Without a screen that shows it (no sheet is mounted) and while
// another payment is shown, the answer is no: nothing is confirmed that was not seen. An answer counts once.
export function confirmSellPayment(review: SendReview, approve: () => void): Promise<boolean> {
  if (pending || listeners.size === 0) return Promise.resolve(false);
  return new Promise<boolean>((resolve) => {
    const request: SellConfirmRequest = {
      review,
      approve,
      decide: (confirmed) => {
        if (pending !== request) return;
        pending = undefined;
        // The answer first: the package goes on to the passkey prompt from the click itself.
        resolve(confirmed);
        listeners.forEach((listener) => listener());
      },
    };
    pending = request;
    listeners.forEach((listener) => listener());
  });
}
