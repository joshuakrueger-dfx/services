/**
 * The local Spark network of the Full-Stack test for Lightning (compose.spark.yml): Alice, the second Lightning
 * node, which holds a channel with the node of the Spark service provider. She is the counterparty of the tests:
 * she pays the wallet's invoice and issues the invoices the wallet pays. The tests container has no Docker, so it
 * reaches her node through her control service (spark/images/alice).
 */

const ALICE_URL = process.env.E2E_SPARK_ALICE_URL ?? 'http://spark-alice:8080';

async function alice<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  const response = await fetch(`${ALICE_URL}${path}`, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`Alice: ${method} ${path}: HTTP ${response.status} ${text}`);
  return JSON.parse(text) as T;
}

/** A BOLT11 invoice of Alice over `sats`; without `sats` one that names no amount, so the payer chooses it. */
export async function aliceInvoice(sats?: number, description?: string): Promise<string> {
  return (await alice<{ invoice: string }>('POST', '/invoice', { sats, description })).invoice;
}

/** Alice pays a BOLT11 invoice; resolves once her node took the payment on. */
export async function alicePay(invoice: string): Promise<void> {
  await alice<unknown>('POST', '/pay', { invoice });
}

/** Alice's Lightning balance in sats. */
export async function aliceBalance(): Promise<number> {
  return (await alice<{ sats: number }>('GET', '/balance')).sats;
}
