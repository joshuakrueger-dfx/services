/**
 * The local Spark network of the Full-Stack test for Lightning (compose.spark.yml).
 *
 * Alice, the second Lightning node, holds a channel with the node of the Spark service provider. She is the
 * counterparty of the tests: she pays the wallet's invoice and issues the invoices the wallet pays. The tests
 * container has no Docker, so it reaches her node through her control service (spark/images/alice).
 *
 * Besides Alice this file holds what the Lightning specs share: the steps on the existing screens (a new wallet in
 * a browser context of its own, an invoice, the Spark address, a payment up to its offer), the rows wallet-api
 * wrote for an account (sends, sign requests, payments, the wallet state), and the device latency: a delay of
 * every answer the device posts (`delayDeviceAnswers`). The stations a test can stop are in stations.ts, the price
 * source in wallet-api.ts.
 */

import type { Browser, BrowserContext, Page, Route } from '@playwright/test';
import { expect } from '@playwright/test';
import { Client } from 'pg';
import { isolateFromExternalHosts } from './index';
import {
  expectDesk,
  installPrfAuthenticator,
  openWallet,
  registerWallet,
  type VirtualPasskeyDevice,
} from './passkey-wallet';
import { allowLnurlServers } from './third-party';
import { walletAccountOfCredential, walletDb } from './wallet-api';

const ALICE_URL = process.env.E2E_SPARK_ALICE_URL ?? 'http://spark-alice:8080';
const SPARK_SDK_PG_URL =
  process.env.E2E_WALLET_SPARK_PG_URL ?? 'postgres://wallet_spark:wallet_spark@wallet-spark-db:5432/sparksdk';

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

/**
 * A BOLT11 invoice of Alice over `sats`; without `sats` one that names no amount, so the payer chooses it. With
 * `expirySeconds` the invoice runs out that soon (her node's default is a day).
 */
export async function aliceInvoice(sats?: number, description?: string, expirySeconds?: number): Promise<string> {
  return (await alice<{ invoice: string }>('POST', '/invoice', { sats, description, expirySeconds })).invoice;
}

/** Alice pays a BOLT11 invoice; resolves once her node took the payment on. */
export async function alicePay(invoice: string): Promise<void> {
  await alice<unknown>('POST', '/pay', { invoice });
}

/** Alice's Lightning balance in sats. */
export async function aliceBalance(): Promise<number> {
  return (await alice<{ sats: number }>('GET', '/balance')).sats;
}

/** The payments Alice's node lists, as its CLI prints them. */
export async function alicePayments(): Promise<unknown> {
  return alice<unknown>('GET', '/payments');
}

/**
 * What Alice received less what she paid, in sats, over every payment her node holds as succeeded. The difference
 * of two reads is exactly what arrived at her (or left her) in between; her channel balance (`aliceBalance`) also
 * moves with the fee rate of the channel, which she funds, and is no proof of a payment.
 */
export async function aliceNetSats(): Promise<number> {
  const totals = await alice<{ receivedSats: number; paidSats: number }>('GET', '/totals');
  return totals.receivedSats - totals.paidSats;
}

export type AlicePayment =
  | { found: false }
  | { found: true; direction: 'INBOUND' | 'OUTBOUND'; status: 'PENDING' | 'SUCCEEDED' | 'FAILED'; sats: number | null };

/** What Alice's node knows about the payment of one invoice: one she issued, or one she paid. */
export async function alicePayment(invoice: string): Promise<AlicePayment> {
  return alice<AlicePayment>('POST', '/payment', { invoice });
}

/**
 * The sats Alice received for an invoice of hers: its amount once her node holds the payment, 0 before. A Lightning
 * invoice is paid at most once, so this is the exact proof of what arrived. Her channel balance is not: it also
 * moves with the fee rate of the channel, which she funds.
 */
export async function aliceReceivedSats(invoice: string): Promise<number> {
  const payment = await alicePayment(invoice);
  return payment.found && payment.direction === 'INBOUND' && payment.status === 'SUCCEEDED' ? (payment.sats ?? 0) : 0;
}

/** The sats Alice paid for an invoice of a wallet: its amount once her payment succeeded, 0 before. */
export async function alicePaidSats(invoice: string): Promise<number> {
  const payment = await alicePayment(invoice);
  return payment.found && payment.direction === 'OUTBOUND' && payment.status === 'SUCCEEDED' ? (payment.sats ?? 0) : 0;
}

/** The fields of a BOLT11 invoice as Alice's node reads them. */
export async function aliceDecode(invoice: string): Promise<Record<string, unknown>> {
  return alice<Record<string, unknown>>('POST', '/decode', { invoice });
}

/** True when Alice's node lists a channel that carries payments (ready and its peer connected). */
export async function aliceChannelUsable(): Promise<boolean> {
  const answer = await alice<{ channels?: Record<string, unknown>[] }>('GET', '/channels').catch(() => undefined);
  return (answer?.channels ?? []).some((channel) => (channel.is_usable ?? channel.isUsable) === true);
}

/**
 * Waits until Alice's channel with the SSP's node carries payments again: after one of the two Lightning nodes was
 * stopped and started, the nodes have to find each other and re-establish the channel first.
 */
export async function waitForLightningChannel(timeoutMs = 180_000): Promise<number> {
  const started = Date.now();
  await expect.poll(aliceChannelUsable, { timeout: timeoutMs, intervals: [1_000] }).toBe(true);
  return Date.now() - started;
}

// ---------------------------------------------------------------------------------------------------------------
// The existing screens
// ---------------------------------------------------------------------------------------------------------------

const flat = (text: string) => text.replace(/\s+/g, ' ').trim();
const digits = (text: string | null) => Number((text ?? '').replace(/[^0-9]/g, ''));

/** The sats of the Lightning row of the desk. */
export async function sparkBalance(page: Page): Promise<number> {
  return digits(await page.getByTestId('passkey-spark-sats').first().textContent());
}

/** Waits until the Lightning row of the desk shows `expected` sats (the wallet reads its balance every few seconds). */
export async function expectSparkBalance(page: Page, expected: number, timeout = 90_000): Promise<void> {
  await expect.poll(() => sparkBalance(page), { timeout, intervals: [500] }).toBe(expected);
}

export type SparkWalletPage = {
  context: BrowserContext;
  page: Page;
  device: VirtualPasskeyDevice;
  /** The account wallet-api keeps for the passkey of this page. */
  accountId: string;
  /** Every answer of the app's API address (front-api) this page got. */
  requests: { status: number; method: string; path: string; at: number }[];
};

/**
 * A new passkey wallet in a browser context of its own, with its Spark session open (the desk shows the Lightning
 * row). Two of them are two devices with two accounts: for Lightning between two Spark wallets and Spark-address
 * transfers.
 */
export async function newSparkWallet(
  browser: Browser,
  name: string,
  options: {
    /** Device latency from the first request on (`delayDeviceAnswers`); the handle is `delay` of the answer. */
    delayMs?: number;
    /** How long to wait for the Lightning row of the desk; 0 does not wait for it. */
    sessionTimeoutMs?: number;
    /** Every sign request the device refuses from the first request on (`watchDeviceRefusals`). */
    refusals?: DeviceRefusal[];
  } = {},
): Promise<SparkWalletPage & { delay?: DeviceDelay; registeredAt: number }> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await isolateFromExternalHosts(page);
  // The LNURL servers the device asks itself (owner decision D2), reached through tls-edge (fixtures/third-party.ts).
  await allowLnurlServers(page);
  if (options.refusals) watchDeviceRefusals(page, name, options.refusals);
  const delay = options.delayMs === undefined ? undefined : await delayDeviceAnswers(page, options.delayMs);
  const requests: SparkWalletPage['requests'] = [];
  page.on('response', (response) => {
    const url = new URL(response.url());
    if (url.port === '3000') {
      requests.push({
        status: response.status(),
        method: response.request().method(),
        path: url.pathname,
        at: Date.now(),
      });
    }
  });
  const device = await installPrfAuthenticator(page);
  await openWallet(page);
  await registerWallet(page, name);
  const registeredAt = Date.now();
  const sessionTimeoutMs = options.sessionTimeoutMs ?? 120_000;
  if (sessionTimeoutMs > 0) {
    await expect(page.getByTestId('passkey-spark-sats').first()).toBeVisible({ timeout: sessionTimeoutMs });
  }
  const [passkey] = await device.passkeys();
  const account = await walletAccountOfCredential(passkey.credentialId);
  if (!account) throw new Error(`wallet-api keeps no account for the passkey of the wallet ${name}`);
  return { context, page, device, accountId: account.wallet_account_id, requests, delay, registeredAt };
}

/**
 * Keeps a wallet page from locking while a test does not touch it: the app locks a wallet after 15 minutes without
 * activity, which ends its Spark session, and a locked wallet claims nothing that is sent to it. Moves the mouse
 * over the page once a minute until the returned function is called.
 */
export function keepWalletAwake(page: Page): () => void {
  let x = 20;
  const timer = setInterval(() => {
    x = x === 20 ? 40 : 20;
    void page.mouse.move(x, 20).catch(() => undefined);
  }, 60_000);
  return () => clearInterval(timer);
}

/**
 * Brings a wallet page back to an open Spark session: unlocks it with its passkey when the idle lock closed it
 * ("Unlock"), and waits for the Lightning row of the desk.
 */
export async function ensureSparkWalletOpen(page: Page, timeout = 180_000): Promise<void> {
  await page.mouse.move(30, 30);
  const unlock = page.getByRole('button', { name: /^(Unlock|Log in)$/ }).first();
  if (await unlock.isVisible().catch(() => false)) await unlock.click();
  await expect(page.getByTestId('passkey-spark-sats').first()).toBeVisible({ timeout });
}

/**
 * Reopens the wallet as a visitor does who reloads the page: a new page load, so a new connect of the device signer,
 * then the desk again, through the passkey login when the wallet asks for it, and the Lightning row of the desk.
 */
export async function reopenSparkWallet(page: Page, timeout = 180_000): Promise<'restored' | 'login'> {
  await page.reload();
  const login = page.getByRole('button', { name: 'Log in', exact: true });
  const sats = page.getByTestId('passkey-spark-sats').first();
  await expect(login.or(sats).first()).toBeVisible({ timeout: 60_000 });
  let how: 'restored' | 'login' = 'restored';
  if (await login.isVisible().catch(() => false)) {
    how = 'login';
    await login.click();
  }
  await expect(sats).toBeVisible({ timeout });
  return how;
}

/** Receive -> Lightning invoice over `sats` -> the invoice wallet-api answered. Leaves the receive view open. */
export async function createSparkInvoice(page: Page, sats?: number, timeout = 120_000): Promise<string> {
  await page.getByRole('button', { name: 'Receive', exact: true }).click();
  const receive = page.getByTestId('passkey-spark-receive');
  await page.getByRole('button', { name: 'Lightning', exact: true }).click();
  const form = receive.getByTestId('passkey-spark-invoice-form');
  if (!(await form.isVisible().catch(() => false))) {
    const again = receive.getByRole('button', { name: 'New invoice', exact: true });
    if (await again.isVisible().catch(() => false)) await again.click();
    else await receive.getByRole('button', { name: 'Lightning invoice', exact: true }).click();
  }
  await expect(form).toBeVisible();
  if (sats !== undefined) await form.getByRole('textbox').first().fill(String(sats));
  await form.getByRole('button', { name: 'Create invoice', exact: true }).click();
  const request = receive.getByTestId('passkey-spark-receive-request');
  await expect(request).toBeVisible({ timeout });
  return (await request.getAttribute('aria-label')) ?? '';
}

/** Receive -> Spark address -> the address wallet-api answered. Leaves the receive view open. */
export async function openSparkAddress(page: Page): Promise<string> {
  await page.getByRole('button', { name: 'Receive', exact: true }).click();
  const receive = page.getByTestId('passkey-spark-receive');
  await page.getByRole('button', { name: 'Lightning', exact: true }).click();
  await receive.getByRole('button', { name: 'Spark address', exact: true }).click();
  const request = receive.getByTestId('passkey-spark-receive-request');
  await expect(request).toBeVisible({ timeout: 120_000 });
  return (await request.getAttribute('aria-label')) ?? '';
}

/** Leaves the receive view for the desk. */
export async function leaveReceive(page: Page): Promise<void> {
  await page.getByRole('region', { name: 'Receive' }).getByRole('button', { name: 'Back' }).click();
  await expectDesk(page);
}

/**
 * Funds the wallet of `page` from Alice over Lightning: an invoice of the wallet over `sats`, paid by Alice, until
 * the screen says "Payment received". Ends on the desk and answers the milliseconds from Alice's payment to the
 * screen.
 */
export async function receiveFromAlice(
  page: Page,
  sats: number,
  timeout = 180_000,
): Promise<{ invoice: string; invoiceMs: number; paidShownMs: number }> {
  const asked = Date.now();
  const invoice = await createSparkInvoice(page, sats, timeout);
  const invoiceMs = Date.now() - asked;
  const paying = Date.now();
  await alicePay(invoice);
  await expect(page.getByTestId('passkey-spark-receive-paid')).toBeVisible({ timeout });
  const paidShownMs = Date.now() - paying;
  await leaveReceive(page);
  return { invoice, invoiceMs, paidShownMs };
}

/** Send -> Enter -> the text of a QR code -> Continue: the Lightning view opens when wallet-api says so. */
export async function enterSparkDestination(page: Page, text: string): Promise<void> {
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await page.getByRole('button', { name: 'Enter', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox').first().fill(text);
  await dialog.getByRole('button', { name: 'Continue', exact: true }).click();
}

export type SparkOffer = { amount: number; fee: number; total: number; text: string };

/** The confirm step of a Lightning payment: the amount, fee and total the screen shows, and its whole text. */
export async function readSparkOffer(page: Page, timeout = 120_000): Promise<SparkOffer> {
  const confirm = page.getByTestId('passkey-spark-send-confirm');
  // The send view ends without an offer when the payment cannot be prepared: say what it shows instead of waiting.
  const ended = page.getByTestId('passkey-spark-send-failed').or(page.getByTestId('passkey-spark-send-done'));
  await expect(confirm.or(ended).first()).toBeVisible({ timeout });
  if (!(await confirm.isVisible())) {
    throw new Error(`no offer: the send view shows "${flat(await ended.first().innerText())}"`);
  }
  const text = flat(await confirm.innerText());
  const pick = (label: string) =>
    Number((text.match(new RegExp(`${label} ([0-9][0-9'’,. ]*) sats`)) ?? [])[1]?.replace(/[^0-9]/g, ''));
  return { amount: pick('Amount'), fee: pick('Fee'), total: pick('Total'), text };
}

/**
 * Enters `destination`, an amount in sats where the destination names none, and continues to the offer. The
 * payment is not confirmed.
 */
export async function prepareSparkSend(
  page: Page,
  destination: string,
  sats?: number,
  timeout = 120_000,
): Promise<SparkOffer> {
  await enterSparkDestination(page, destination);
  const entry = page.getByTestId('passkey-spark-send-entry');
  await expect(entry).toBeVisible({ timeout: 30_000 });
  if (sats !== undefined) await entry.getByRole('textbox').first().fill(String(sats));
  await entry.getByRole('button', { name: 'Continue', exact: true }).click();
  return readSparkOffer(page, timeout);
}

/** Confirms the offer on the screen and answers how the send view ends (`sparkSendEnd`) and after how long. */
export async function confirmSparkSend(
  page: Page,
  timeout = 240_000,
): Promise<{ outcome: string; text: string; ms: number }> {
  const confirmed = Date.now();
  await page.getByRole('button', { name: 'Confirm and send', exact: true }).click();
  const end = await sparkSendEnd(page, timeout);
  return { ...end, ms: Date.now() - confirmed };
}

/** Leaves the send view for the desk, whatever it shows: Done, Back, or the browser's way back. */
export async function leaveSparkSend(page: Page): Promise<void> {
  for (const name of ['Done', 'Back']) {
    const button = page
      .getByTestId(/passkey-spark-send-(done|failed|confirm|entry|off)/)
      .getByRole('button', { name, exact: true });
    if (await button.isVisible().catch(() => false)) {
      await button.click();
      break;
    }
  }
  if (
    !(await page
      .getByRole('button', { name: 'Send', exact: true })
      .isVisible()
      .catch(() => false))
  ) {
    const back = page.getByRole('region', { name: 'Send' }).getByRole('button', { name: 'Back' });
    if (await back.isVisible().catch(() => false)) await back.click();
  }
  await expectDesk(page);
}

/**
 * What the send view shows once a confirmed payment has left the "Sending…" stage: the outcome of the done view
 * (`published`, `failed`, `refused`, `expired`, `unknown`, `open`, …) or `failed-view` for the failure view, with
 * the text on the screen.
 */
export async function sparkSendEnd(page: Page, timeout = 240_000): Promise<{ outcome: string; text: string }> {
  const done = page.getByTestId('passkey-spark-send-done');
  const failed = page.getByTestId('passkey-spark-send-failed');
  await expect(done.or(failed).first()).toBeVisible({ timeout });
  if (await done.isVisible()) {
    return { outcome: (await done.getAttribute('data-outcome')) ?? '', text: flat(await done.innerText()) };
  }
  return { outcome: 'failed-view', text: flat(await failed.innerText()) };
}

// ---------------------------------------------------------------------------------------------------------------
// Device latency
// ---------------------------------------------------------------------------------------------------------------

export type DeviceDelay = {
  /** The answers and signatures the device posted while the delay was on, with the time each was held. */
  held: { path: string; kind: 'answer' | 'refusal' | 'signature'; heldMs: number; status: number | null }[];
  /** Changes the delay of the following answers. */
  set(ms: number): void;
  /** Removes the delay; answers that are being held are still sent after their time. */
  stop(): Promise<void>;
};

/**
 * Artificial device latency: every answer the device of `page` posts for a sign request (`POST
 * /v1/wallet/spark/sign-requests/:id/answer` and `/refusal`), and the signature of a send (`POST
 * /v1/wallet/spark/send/:id/signature`), leaves the browser only after `ms`. The delay sits in the device's answer
 * path, between the device signer (which has signed by then) and front-api; nothing on the server is slowed. It
 * is what a slow device or a slow connection of the device does to the chain.
 */
export async function delayDeviceAnswers(page: Page, ms: number): Promise<DeviceDelay> {
  let delay = ms;
  const held: DeviceDelay['held'] = [];
  const pattern = /\/v1\/wallet\/spark\/(sign-requests\/[^/]+\/(answer|refusal)|send\/[^/]+\/signature)$/;
  const handler = async (route: Route): Promise<void> => {
    const request = route.request();
    if (request.method() !== 'POST') return route.fallback();
    const path = new URL(request.url()).pathname;
    const kind = path.endsWith('/answer') ? 'answer' : path.endsWith('/refusal') ? 'refusal' : 'signature';
    const started = Date.now();
    await new Promise((resolve) => setTimeout(resolve, delay));
    const entry: DeviceDelay['held'][number] = { path, kind, heldMs: Date.now() - started, status: null };
    held.push(entry);
    try {
      const response = await route.fetch();
      entry.status = response.status();
      await route.fulfill({ response });
    } catch {
      // The page went away while the answer was held.
    }
  };
  await page.route(pattern, handler);
  return {
    held,
    set(next: number) {
      delay = next;
    },
    async stop() {
      await page.unroute(pattern, handler);
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------
// What wallet-api wrote
// ---------------------------------------------------------------------------------------------------------------

export type SparkSendRow = {
  id: string;
  status: string;
  destination: string;
  amount_sats: string | null;
  amount_sat: string | null;
  fee_sat: string | null;
  error_code: string | null;
  client_request_id: string | null;
  payment_id: string | null;
  created_at: Date;
  prepared_at: Date | null;
  signed_at: Date | null;
  published_at: Date | null;
  expires_at: Date | null;
  updated_at: Date;
};

/** The send requests of an account, oldest first. */
export async function sparkSends(accountId: string): Promise<SparkSendRow[]> {
  return walletDb<SparkSendRow>(
    `SELECT id, status, destination, amount_sats::text, amount_sat::text, fee_sat::text, error_code,
            client_request_id::text, payment_id, created_at, prepared_at, signed_at, published_at, expires_at,
            updated_at
       FROM spark_send_request WHERE wallet_account_id = $1 ORDER BY created_at`,
    [accountId],
  );
}

/**
 * Every column of the send requests of an account but the package, its signature and its target, oldest first:
 * the final state of a send for a report, whatever columns wallet-api's migrations have added.
 */
export async function sparkSendFacts(accountId: string): Promise<Record<string, unknown>[]> {
  const rows = await walletDb<{ facts: Record<string, unknown> }>(
    `SELECT to_jsonb(s) - 'package' - 'signature' - 'target' - 'wallet_account_id' AS facts
       FROM spark_send_request s WHERE wallet_account_id = $1 ORDER BY created_at`,
    [accountId],
  );
  return rows.map((row) => row.facts);
}

export type SparkSignRequestRow = {
  id: string;
  job: string;
  job_ref: string | null;
  signer: string;
  method: string;
  status: string;
  refusal_code: string | null;
  created_at: Date;
  expires_at: Date;
  answered_at: Date | null;
  /** Bytes of the stored answer as JSON text; null without one. */
  answer_bytes: number | null;
};

/** The sign requests of an account created at or after `since`, oldest first. */
export async function sparkSignRequests(accountId: string, since = new Date(0)): Promise<SparkSignRequestRow[]> {
  return walletDb<SparkSignRequestRow>(
    `SELECT id, job, job_ref::text, signer, method, status, refusal_code, created_at, expires_at, answered_at,
            octet_length(answer::text) AS answer_bytes
       FROM spark_sign_request WHERE wallet_account_id = $1 AND created_at >= $2 ORDER BY created_at`,
    [accountId, since],
  );
}

/** Sign requests by `job/method/status`, for the tables of spark/README.md. */
export function countSignRequests(rows: SparkSignRequestRow[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const row of rows) {
    const key = `${row.job}/${row.method}/${row.status}${row.refusal_code ? `:${row.refusal_code}` : ''}`;
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

export type SparkPaymentRow = {
  id: string;
  direction: string;
  method: string;
  status: string;
  amount_sats: string;
  fee_sats: string;
  paid_at: Date;
};

/** The payments the sync service stored for an account, oldest first. */
export async function sparkPayments(accountId: string): Promise<SparkPaymentRow[]> {
  return walletDb<SparkPaymentRow>(
    `SELECT id, direction, method, status, amount_sats::text, fee_sats::text, paid_at
       FROM spark_payment WHERE wallet_account_id = $1 ORDER BY paid_at, id`,
    [accountId],
  );
}

/** The wallet state the sync service keeps for an account. */
export async function sparkWalletState(
  accountId: string,
): Promise<
  { status: string; error_code: string | null; balance_sats: string | null; synced_at: Date | null } | undefined
> {
  const rows = await walletDb<{
    status: string;
    error_code: string | null;
    balance_sats: string | null;
    synced_at: Date | null;
  }>(`SELECT status, error_code, balance_sats::text, synced_at FROM spark_wallet_state WHERE wallet_account_id = $1`, [
    accountId,
  ]);
  return rows[0];
}

const SPARK_OPERATOR_PG_URL =
  process.env.E2E_SPARK_OPERATOR_PG_URL ?? 'postgres://postgres:postgres@spark-postgres:5432/sparkoperator_0';

/**
 * The leaves the first operator keeps for the Spark identity of an account, by status (`AVAILABLE` are the ones the
 * wallet can spend), with their values in sats. Read from the operator's own database: the wallet's balance is the
 * sum of its available leaves, and a claim or a transfer signs once per leaf.
 */
export async function sparkLeaves(accountId: string): Promise<{ status: string; count: number; values: number[] }[]> {
  const [session] = await walletDb<{ identity_public_key: string }>(
    `SELECT identity_public_key FROM spark_session WHERE wallet_account_id = $1`,
    [accountId],
  );
  if (!session) return [];
  const client = new Client({ connectionString: SPARK_OPERATOR_PG_URL, ssl: false });
  await client.connect();
  try {
    const result = await client.query(
      `SELECT status, count(*)::int AS count, array_agg(value::int ORDER BY value DESC) AS values
         FROM tree_nodes WHERE owner_identity_pubkey = decode($1, 'hex') GROUP BY status ORDER BY status`,
      [session.identity_public_key],
    );
    return result.rows as { status: string; count: number; values: number[] }[];
  } finally {
    await client.end();
  }
}

/**
 * Waits until the leaves the wallet can spend stay the same for `quietMs`: after a receive or a send, claims and the
 * SDK's own reorganisation of leaves go on for a while, and an offer made meanwhile can name a leaf swap that no
 * longer fits at the confirmation (`swap-changed`). Answers the values of the leaves it settled on.
 */
export async function settleSparkLeaves(accountId: string, quietMs = 15_000, timeoutMs = 120_000): Promise<number[]> {
  const started = Date.now();
  let last = '';
  let since = Date.now();
  for (;;) {
    const leaves = await sparkLeaves(accountId);
    const available = leaves.find((entry) => entry.status === 'AVAILABLE')?.values ?? [];
    const others = leaves.filter((entry) => entry.status !== 'AVAILABLE').length;
    const key = `${available.join(',')}|${others}`;
    if (key !== last) {
      last = key;
      since = Date.now();
    } else if (others === 0 && Date.now() - since >= quietMs) {
      return available;
    }
    if (Date.now() - started > timeoutMs) return available;
    await new Promise((resolve) => setTimeout(resolve, 2_500));
  }
}

/** The number of leaves the wallet of an account can spend. */
export async function sparkAvailableLeaves(accountId: string): Promise<number> {
  return (await sparkLeaves(accountId)).find((entry) => entry.status === 'AVAILABLE')?.count ?? 0;
}

/**
 * The sign requests of an account created at or after `since` with the size of what was asked and answered, and
 * how many leaves the request names (the entries of `leaves` anywhere in its arguments).
 */
export async function sparkSignRequestSizes(
  accountId: string,
  since = new Date(0),
): Promise<
  {
    job: string;
    method: string;
    status: string;
    refusal_code: string | null;
    request_bytes: number;
    answer_bytes: number | null;
    leaves: number;
  }[]
> {
  return walletDb(
    `SELECT job, method, status, refusal_code, octet_length(request::text) AS request_bytes,
            octet_length(answer::text) AS answer_bytes,
            coalesce((SELECT max(jsonb_array_length(found)) FROM jsonb_path_query(request, 'strict $.**.leaves') AS found
                       WHERE jsonb_typeof(found) = 'array'), 0)::int AS leaves
       FROM spark_sign_request WHERE wallet_account_id = $1 AND created_at >= $2 ORDER BY created_at`,
    [accountId, since],
  );
}

/** One read-only query against the Breez SDK's own state of the sync service (wallet-spark-db, SPARK_STORAGE). */
export async function sparkSdkDb<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]> {
  const client = new Client({ connectionString: SPARK_SDK_PG_URL, ssl: false });
  await client.connect();
  try {
    return (await client.query(sql, params)).rows as T[];
  } finally {
    await client.end();
  }
}

// ---------------------------------------------------------------------------------------------------------------
// The device's refusals, its answers, and the renewal of a leaf
// ---------------------------------------------------------------------------------------------------------------

export type DeviceRefusal = {
  /** The wallet the refusing device belongs to (the name of `newSparkWallet`). */
  wallet: string;
  id: string;
  /** The code the device posted (`POST /v1/wallet/spark/sign-requests/:id/refusal`). */
  reason: string;
  /** The answer wallet-api gave to the refusal. */
  status: number | null;
  at: number;
};

/**
 * Records every sign request the device of `page` refuses: the code it posts with the refusal, as the browser sends
 * it. `describeRefusals` adds the method and the job of each from wallet-api's row.
 */
export function watchDeviceRefusals(page: Page, wallet: string, into: DeviceRefusal[]): void {
  page.on('requestfinished', async (request) => {
    const match = /\/v1\/wallet\/spark\/sign-requests\/([^/]+)\/refusal$/.exec(new URL(request.url()).pathname);
    if (!match || request.method() !== 'POST') return;
    let reason = '';
    try {
      reason = String((JSON.parse(request.postData() ?? '{}') as { code?: unknown }).code ?? '');
    } catch {
      reason = '(no JSON)';
    }
    const response = await request.response().catch(() => null);
    into.push({ wallet, id: match[1], reason, status: response?.status() ?? null, at: Date.now() });
  });
}

/** The refusals with the method and the job of their sign request (wallet-api's row), oldest first. */
export async function describeRefusals(
  refusals: DeviceRefusal[],
): Promise<(DeviceRefusal & { method: string; job: string; storedCode: string | null })[]> {
  if (refusals.length === 0) return [];
  const rows = await walletDb<{ id: string; method: string; job: string; refusal_code: string | null }>(
    `SELECT id::text, method, job, refusal_code FROM spark_sign_request WHERE id::text = ANY($1)`,
    [refusals.map((refusal) => refusal.id)],
  );
  const byId = new Map(rows.map((row) => [row.id, row]));
  return refusals.map((refusal) => ({
    ...refusal,
    method: byId.get(refusal.id)?.method ?? '(no row)',
    job: byId.get(refusal.id)?.job ?? '(no row)',
    storedCode: byId.get(refusal.id)?.refusal_code ?? null,
  }));
}

export type InflatedAnswer = {
  /** What was inflated: the path, the bytes the device sent and the bytes that left the browser. */
  done: { path: string; sentBytes: number; inflatedBytes: number; status: number | null }[];
  stop(): Promise<void>;
};

/**
 * The answer of the device over the size wallet-api stores (512 KiB): the next answer of a sign request or signature
 * of a send that the device of `page` posts leaves the browser with a field of `bytes` padding added inside the
 * answer, so wallet-api sees an answer of the device that is too large and answers 413. Everything else of the answer
 * is what the device signed; only the first post after the call is changed. This is the network path of the device,
 * not its signer: what a device whose answer grew beyond the limit sends.
 */
export async function inflateNextDeviceAnswer(page: Page, bytes = 600 * 1024): Promise<InflatedAnswer> {
  const done: InflatedAnswer['done'] = [];
  const pattern = /\/v1\/wallet\/spark\/(sign-requests\/[^/]+\/answer|send\/[^/]+\/signature)$/;
  let armed = true;
  const handler = async (route: Route): Promise<void> => {
    const request = route.request();
    if (request.method() !== 'POST' || !armed) return route.fallback();
    armed = false;
    const path = new URL(request.url()).pathname;
    const sent = request.postData() ?? '{}';
    const body = JSON.parse(sent) as Record<string, unknown>;
    const field = path.endsWith('/signature') ? 'signature' : 'answer';
    const value = body[field];
    const padding = 'x'.repeat(bytes);
    body[field] = Array.isArray(value)
      ? [...value, { padding }]
      : value !== null && typeof value === 'object'
        ? { ...(value as Record<string, unknown>), padding }
        : { value, padding };
    const inflated = JSON.stringify(body);
    const entry = {
      path,
      sentBytes: Buffer.byteLength(sent),
      inflatedBytes: Buffer.byteLength(inflated),
      status: null as number | null,
    };
    done.push(entry);
    try {
      const response = await route.fetch({ postData: inflated });
      entry.status = response.status();
      await route.fulfill({ response });
    } catch {
      // The page went away meanwhile.
    }
  };
  await page.route(pattern, handler);
  return {
    done,
    async stop() {
      await page.unroute(pattern, handler);
    },
  };
}

export type RenewalRow = {
  id: string;
  job: string;
  method: string;
  status: string;
  refusal_code: string | null;
  kinds: string[];
  created_at: Date;
  answered_at: Date | null;
};

/**
 * The sign requests of an account that carry the renewal context of a leaf (`request.context.purpose` `renew`,
 * wallet-api's `renewContext`): one `signFrost` of the SDK's timelock manager each, with the kinds of the renewal.
 */
export async function sparkRenewals(accountId: string, since = new Date(0)): Promise<RenewalRow[]> {
  return walletDb<RenewalRow>(
    `SELECT id::text, job, method, status, refusal_code, created_at, answered_at,
            coalesce((SELECT array_agg(leaf->>'kind') FROM jsonb_array_elements(request->'context'->'leaves') AS leaf),
                     '{}') AS kinds
       FROM spark_sign_request
      WHERE wallet_account_id = $1 AND created_at >= $2 AND request->'context'->>'purpose' = 'renew'
      ORDER BY created_at`,
    [accountId, since],
  );
}
