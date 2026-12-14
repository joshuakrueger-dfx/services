import type { SparkWalletSendRequest } from '@dfx.swiss/core';

// One Lightning payment of this tab that has not ended yet, so that a remount or a reload never pays it twice. The
// package's protocol (README of @dfx.swiss/react, "Same payment, never twice"): keep the request id of the payment
// intent and the id of the send; a send that may be signed is only followed (`followSend`), an unsigned one is taken
// up again with the same request id (`send({ ...request, clientRequestId })`), which answers the same send at
// wallet-api and never stores a second one.
//
// Where and how long: sessionStorage of this tab, under one key, for the wallet account that started the payment. It
// survives a reload and ends with the tab. It is removed as soon as the payment has ended for good (paid, or not paid
// with a new payment allowed), when wallet-api refuses the request for good, or when the user declines it before the
// signature. It holds the payment request (destination and amount) and the two ids, never a key, a token or a
// signature.
export const SPARK_SEND_KEY = 'dfx.wallet.spark.send.v1';

export interface SparkSendRecord {
  // The wallet account that started the payment; another account neither sees nor continues it.
  account: string;
  request: SparkWalletSendRequest;
  clientRequestId: string;
  sendId?: string;
  // The device has started to sign: wallet-api may hold the signature, so the send is only followed.
  signed: boolean;
}

// The send as the package's hook reports it (`sending` of useSparkWallet), as far as the record reads it.
export interface SparkSendingView {
  stage: string;
  request?: SparkWalletSendRequest;
  clientRequestId?: string;
  sendId?: string;
  // While `done`: `final` says that nothing more happens to the send; `outcome` `open` that it is not signed yet.
  result?: { outcome: string; final: boolean };
  // While `failed`: the code of the failure and wallet-api's hint whether the same request can succeed.
  code?: string;
  retryable?: boolean;
}

// The device declined before the signature: the package closed the send unsigned.
export const SPARK_SEND_DECLINED = 'spark-send-declined';
const SIGNED_STAGES = ['signing', 'following'];

// What the record becomes when the send changes: a record to store, `null` to remove it, `undefined` to leave it.
// It only copies what the package reports; whether a send may be paid again is the package's `final`.
export function sparkSendRecord(
  account: string,
  sending: SparkSendingView,
  current: SparkSendRecord | undefined,
): SparkSendRecord | null | undefined {
  if (sending.stage === 'idle') return undefined;
  if (sending.stage === 'done' && sending.result?.final === true) return null;
  if (sending.stage === 'failed' && (sending.retryable === false || sending.code === SPARK_SEND_DECLINED)) return null;
  // A send that names its request is this screen's own: it is stored once the package named its request id, and it
  // continues the stored record only when that is the same payment intent. A send without a request is one that is
  // only followed (after a reload): it belongs to the stored record.
  let known: SparkSendRecord | undefined;
  let request: SparkWalletSendRequest;
  let clientRequestId: string;
  if (sending.request !== undefined) {
    if (sending.clientRequestId === undefined) return undefined;
    ({ request, clientRequestId } = { request: sending.request, clientRequestId: sending.clientRequestId });
    known = current?.clientRequestId === clientRequestId ? current : undefined;
  } else {
    if (current === undefined) return undefined;
    ({ request, clientRequestId } = current);
    known = current;
  }
  const sendId = sending.sendId ?? known?.sendId;
  // A send that reads `open` is not signed; every other one that reached the signature stays signed.
  const signed =
    sending.result?.outcome === 'open'
      ? false
      : known?.signed === true || SIGNED_STAGES.includes(sending.stage) || sending.stage === 'done';
  return { account, request, clientRequestId, ...(sendId === undefined ? {} : { sendId }), signed };
}

function storage(): Storage | undefined {
  try {
    return window.sessionStorage;
  } catch {
    return undefined;
  }
}

function isRecord(value: unknown): value is SparkSendRecord {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Partial<SparkSendRecord>;
  return (
    typeof record.account === 'string' &&
    typeof record.clientRequestId === 'string' &&
    typeof record.signed === 'boolean' &&
    (record.sendId === undefined || typeof record.sendId === 'string') &&
    typeof record.request === 'object' &&
    record.request !== null &&
    typeof record.request.destination === 'string'
  );
}

// The open payment of this account, if this tab holds one; anything else under the key is ignored.
export function readSparkSend(account: string | undefined): SparkSendRecord | undefined {
  if (account === undefined) return undefined;
  try {
    const stored: unknown = JSON.parse(storage()?.getItem(SPARK_SEND_KEY) ?? 'null');
    return isRecord(stored) && stored.account === account ? stored : undefined;
  } catch {
    return undefined;
  }
}

export function writeSparkSend(record: SparkSendRecord): void {
  try {
    storage()?.setItem(SPARK_SEND_KEY, JSON.stringify(record));
  } catch {
    // Without storage the payment still runs; only a reload would not find it again.
  }
}

export function clearSparkSend(): void {
  try {
    storage()?.removeItem(SPARK_SEND_KEY);
  } catch {
    // Nothing to remove.
  }
}
