import { useSyncExternalStore } from 'react';

// Whether the passkey prompt of "passkey before every payment" is open for a Bitcoin payment of this tab. The package
// asks the passkey between the confirming click and the signature (BitcoinSend with the session's
// PaymentConfirmation, see wallet-client.ts); it reports no stage for it, so the wallet client notes here when the
// prompt opens and when it has ended, and the send page shows "Confirm with your passkey…" meanwhile. Tab memory
// only; it decides nothing about the payment.
export const PASSKEY_PROMPT = 'Confirm with your passkey…';
// The prompt gave no assertion (the package's `passkey-declined`). Before the signature nothing was signed and the
// package released the prepared payment; in the late case (wallet-api asked for the passkey only at submit) the
// signed payment is kept and can be submitted again.
export const PASSKEY_NOT_CONFIRMED_TITLE = 'The passkey was not confirmed';
export const PASSKEY_NOT_CONFIRMED = 'The passkey was not confirmed. Nothing was sent.';
export const PASSKEY_NOT_CONFIRMED_KEPT = 'The passkey was not confirmed. The payment was not sent yet.';
// wallet-api closed a payment because the account asks for the passkey before every payment and this one carried none
// (the setting was switched on meanwhile; the package's `payment-confirmation-restart`). Nothing was sent. The app
// starts the payment again, which asks the passkey first, and says so as a step of the payment, not as an error.
export const PAYMENT_CONFIRMATION_RESTART = 'payment-confirmation-restart';
export const PASSKEY_RESTART = 'Nothing was sent yet. Confirm this payment with your passkey.';
// On a confirm step whose click opens the passkey prompt.
export const PASSKEY_REQUIRED_HINT = 'Your passkey is asked when you confirm.';

export function paymentConfirmationRestart(error: unknown): boolean {
  return (error as { code?: unknown } | null)?.code === PAYMENT_CONFIRMATION_RESTART;
}

let open = false;
const listeners = new Set<() => void>();

export function paymentPromptOpen(): boolean {
  return open;
}

export function setPaymentPrompt(next: boolean): void {
  if (open === next) return;
  open = next;
  listeners.forEach((listener) => listener());
}

export function subscribePaymentPrompt(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function usePaymentPrompt(): boolean {
  return useSyncExternalStore(subscribePaymentPrompt, paymentPromptOpen, paymentPromptOpen);
}
