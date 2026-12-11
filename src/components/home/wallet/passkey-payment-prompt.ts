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
