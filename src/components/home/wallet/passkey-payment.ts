import {
  answeredReceiveIndex,
  bitcoinBlockchain,
  RECEIVE_PENDING,
  satsFromBtc,
  sendAddresses,
  type PasskeyBitcoinBlockchain,
} from './passkey-bitcoin';
import { holdWalletLock } from './passkey-guard';
import { PASSKEY_NOT_CONFIRMED, paymentConfirmationRestart } from './passkey-payment-prompt';
import { confirmSellPayment } from './passkey-sell-confirm';
import { checkPaymentFee } from './passkey-send-review';
import {
  getDeskSend,
  getOpenPasskey,
  reserveSellPayment,
  settleSellPayment,
  type OpenPasskey,
} from './passkey-session';
import { PASSKEY_DECLINED, submitFailureCode } from './passkey-submit';
import type { SendFees, SendInput } from './passkey-transfer';
import {
  createWalletClient,
  type BitcoinSendApproval,
  type BitcoinSendParams,
  type BitcoinSubmitFailure,
  type PreparedBitcoinSend,
} from './wallet-client';

export const PASSKEY_LOCKED = 'Open your passkey wallet first.';
// While this tab's own payment request is in flight, a bank sale is refused with the sentence wallet-api answers for
// its 409 PaymentUnresolved: the same situation, in the same words.
export const PASSKEY_PAYMENT_IN_FLIGHT =
  'Another payment from your account is still being sent. Please wait until it is sent or has failed.';
// A sell payment that was shown for its confirming click ("passkey before every payment") and not confirmed. The sell
// screen treats it like a request the user rejected in the wallet: it stays on the form (see tx-helper.hook.ts).
export const PASSKEY_SELL_NOT_CONFIRMED = 'sell-not-confirmed';
// BitcoinSend.send() after confirm() answered no (its WalletError code).
const SEND_CANCELLED = 'send-cancelled';

// Submits the kept signed transaction of a failed payment again under its prepareId, as BitcoinSend documents
// for both codes; it never prepares a new payment. A new BitcoinSend does not know that an earlier attempt had an
// unknown outcome, so that is passed on (`outcomeUnknown`), as the contract asks when another instance resumes.
export async function passkeyResubmit(failure: unknown): Promise<{ txid: string; alreadySubmitted?: boolean }> {
  const code = submitFailureCode(failure);
  const kept = failure as Partial<BitcoinSubmitFailure>;
  if (!code || !kept.prepared || !kept.signed) throw failure;
  const session = getOpenPasskey();
  if (!session?.keys) throw new Error(PASSKEY_LOCKED);
  // Like a send, a resubmit runs to its end before a lock ends the session (passkey-guard.ts).
  const release = holdWalletLock();
  try {
    return await createWalletClient()
      .bitcoinSend(session, session.keys)
      .submit(kept.prepared, kept.signed, { outcomeUnknown: code === 'submit-unknown' });
  } finally {
    release();
  }
}

export type LoadBitcoinFees = (blockchain: PasskeyBitcoinBlockchain) => Promise<SendFees>;

// A sell sends the quoted amount to the DFX deposit address from the passkey wallet.
// wallet-api prepares the payment; before confirm() runs, the SDK checks that the PSBT pays exactly
// the requested amount to the deposit address and the rest to the own change address. That check
// does not bound the fee (inputs minus outputs), and the sell screen shows none. So confirm()
// computes the same review as the desk send and refuses it unless the PSBT's own fee, divided by the
// vsize of the signed transaction with 72-byte signatures (its P2WPKH inputs and the scripts its
// outputs pay to), is not above wallet-api's current `fast` rate, and the fee stays within
// MAX_FEE_SHARE of the amount. The payment is prepared at `normal`, which wallet-api prices on that
// same vsize, so its fee passes even when `normal` equals `fast`. Shorter signatures make the rate
// actually paid slightly higher (see checkPaymentFee). The rate wallet-api reports in its prepare
// response is not trusted for this. The same review also refuses a PSBT whose outputs pay another
// destination, another amount or an extra output next to the own change (see sendReview).
export async function sendPasskeyPayment(
  depositAddress: string,
  amountBtc: number | string,
  loadFees: LoadBitcoinFees,
): Promise<string> {
  const session = getOpenPasskey();
  if (!session?.keys) throw new Error(PASSKEY_LOCKED);
  if (getDeskSend()?.operation) throw new Error(PASSKEY_PAYMENT_IN_FLIGHT);
  const fees = await loadFees(bitcoinBlockchain(session.bitcoinNetwork));
  const input: SendInput = { destination: depositAddress, amount: satsFromBtc(amountBtc), feeRate: 'normal' };
  // A payment wallet-api closed because the account asks for the passkey and it carried none (the setting was switched
  // on meanwhile, the package's `payment-confirmation-restart`): nothing was sent, and the payment is started again
  // once, which asks the passkey first.
  let restarted = false;
  for (;;) {
    try {
      return await sellPaymentAttempt(session, input, fees);
    } catch (error) {
      if (restarted || !paymentConfirmationRestart(error)) throw error;
      restarted = true;
    }
  }
}

function codeOf(error: unknown): unknown {
  return (error as { code?: unknown } | null)?.code;
}

async function sellPaymentAttempt(session: OpenPasskey, input: SendInput, fees: SendFees): Promise<string> {
  let held = false;
  let shown = false;
  const slot: { operation?: Promise<{ txid: string; alreadySubmitted?: boolean }> } = {};
  const confirm: PasskeySendConfirm = async (prepared, changeAddress, approval) => {
    const review = checkPaymentFee(prepared, { ...input, changeAddress }, fees);
    // The account asks for the passkey before this payment (the package read the setting and prepared the prompt;
    // the app reads nothing itself). A passkey prompt opens only inside a click, and the click on the sell screen is
    // several requests old by now, so the checked payment is shown and a new click answers: its handler opens the
    // prompt first (`approval.approve()`, see passkey-sell-confirm.ts). With the setting off, or the feature off,
    // nothing is shown and the payment goes on as before.
    if (approval.passkeyRequired) {
      shown = true;
      if (!(await confirmSellPayment(review, () => approval.approve()))) return false;
    }
    // Let the caller store the promise before the confirmation reserves it. No signing or
    // submission follows when another payment or a revoke took the slot in the meantime.
    await Promise.resolve();
    const reserved = slot.operation as Promise<{ txid: string; alreadySubmitted?: boolean }>;
    if (!reserveSellPayment(session, reserved)) throw new Error(PASSKEY_PAYMENT_IN_FLIGHT);
    held = true;
    return true;
  };
  const operation = passkeySend(input, confirm);
  slot.operation = operation;
  try {
    const result = await operation;
    return result.txid;
  } catch (error) {
    // The shown payment was not confirmed: the user went back (the package's `send-cancelled`) or the passkey prompt
    // gave no assertion (`passkey-declined`). Nothing was signed and the package released the prepared payment.
    const code = codeOf(error);
    if (shown && (code === SEND_CANCELLED || code === PASSKEY_DECLINED)) {
      throw Object.assign(new Error(PASSKEY_NOT_CONFIRMED), { code: PASSKEY_SELL_NOT_CONFIRMED, cause: error });
    }
    throw error;
  } finally {
    if (held) settleSellPayment(session, operation);
  }
}

// confirm() of passkeySend: the prepared payment and the own change address the request named, so the
// review can tell the change outputs from the payment (see sendReview), and the approval of this payment: the handler
// of the confirming click calls `approval.approve()` as its first statement, which opens the passkey prompt inside
// the click while the account asks for the passkey (owner decision E6).
export type PasskeySendConfirm = (
  prepared: PreparedBitcoinSend,
  changeAddress: string,
  approval: BitcoinSendApproval,
) => Promise<boolean>;

// The app carries amounts as a decimal string of sats (or 'max'); BitcoinSend takes sats as
// bigint so no precision is lost. Anything other than plain digits is rejected, because BigInt()
// would also accept '', whitespace or hex literals.
export function sendAmount(amount: string): bigint | 'max' {
  if (amount === 'max') return 'max';
  if (!/^\d+$/.test(amount)) throw new Error(`Invalid amount in sats: ${amount}`);
  return BigInt(amount);
}

// One send path for the desk and for a DFX sell. The request names the own addresses wallet-api may
// spend and the change address; prepare, verification, signing and submit run in BitcoinSend. The
// addresses are the ones wallet-api watches now (its receive scan); the change goes to the receive
// address at the index it answered, which this device derives and checks.
// A custom fee rate (switch walletCustomFee) goes to wallet-api as `feeRateSatPerVb`, unchecked here: wallet-api
// decides its bounds. A sell always sends `normal`.
export async function passkeySend(
  input: Pick<SendInput, 'destination' | 'amount' | 'feeRate'>,
  confirm: PasskeySendConfirm,
): Promise<{ txid: string; alreadySubmitted?: boolean }> {
  const session = getOpenPasskey();
  if (!session?.keys) throw new Error(PASSKEY_LOCKED);
  const keys = session.keys;
  const sender = createWalletClient().bitcoinSend(session, keys);
  const answer = await sender.receiveAccount();
  const receiveIndex = answeredReceiveIndex(keys, answer) ?? session.receiveIndex;
  if (receiveIndex === undefined) throw new Error(RECEIVE_PENDING);
  const own = sendAddresses(keys, answer, receiveIndex);
  // No blockchain in the request: BitcoinSend takes it from the ring's Bitcoin network.
  const params: BitcoinSendParams = {
    ...own,
    destination: input.destination,
    amount: sendAmount(input.amount),
    // A type-only import of passkey-transfer keeps the send panel out of this module (a sell loads it).
    ...(typeof input.feeRate === 'object' ? { feeRateSatPerVb: input.feeRate.custom } : { feeRate: input.feeRate }),
  };
  // From the confirmed review to the end of the payment no lock wipes the key ring (passkey-guard.ts).
  let release: (() => void) | undefined;
  try {
    return await sender.send(params, async (prepared, approval) => {
      const confirmed = await confirm(prepared, own.changeAddress, approval);
      if (confirmed) release = holdWalletLock();
      return confirmed;
    });
  } finally {
    release?.();
  }
}
