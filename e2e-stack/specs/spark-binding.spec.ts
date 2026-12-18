/**
 * Full-Stack test for Lightning (never "E2E"): the device binds every payment to what it holds itself, through the
 * real device (@dfx.swiss/wallet, fix/wallet-spark-scanned-destination-binding, security reviews A1 to A3). Runs in the
 * project `spark-cases` of a run with the local Spark network (spark/README.md, "The scanned destination and the
 * device's records").
 *
 * Owns its routes: the destination answer of wallet-api in the cases (a), only while a case substitutes it, and the
 * device's signature of a send in case (c), which stops the SSP before it passes the signature on.
 *
 * (a) A dishonest wallet-api names another destination than the scanned code: for a scanned Spark address another
 *     Spark address, for a scanned Lightning address of a third-party server another Lightning address. The device
 *     reads the code itself and refuses: nothing created, asked, signed or paid.
 * (b) A payment interrupted by a reload at its confirmation: the device's record (IndexedDB) lets it be taken up from
 *     the list of unfinished payments and pays the scanned invoice exactly once. When wallet-api rewrites the row to
 *     another invoice before it is taken up, the device runs its record and refuses the package of the other invoice:
 *     nothing signed, neither invoice paid. A row the device never started (inserted into wallet-api's table) is
 *     decline-only: no "Continue", the sentence that this device does not hold its code, declined, nothing signed.
 * (c) A1: the outcome of a signed payment is unknown (the SSP stopped at the moment the device posts its signature);
 *     while it is unknown, wallet-api lists it unsigned and `prepared` again. The device never signs it again: in the
 *     same page load "Check again" ends with the warning that this device signed it and it may still complete; after a
 *     reload the list marks it `deviceSigned`, decline-only, with that warning; no second signature leaves the browser.
 * (d) The sign-out ("Use another passkey") removes the device's records: a payment that was taken up before is
 *     decline-only after logging in again with the same passkey.
 *
 * Every step prints a `CASE` line with its time; every refused sign request a `REFUSED` line and one `REFUSED-SUMMARY`
 * line of the set.
 */

import type { Browser, Page, Route } from '@playwright/test';
import { expect, test } from './fixtures';
import { loginWallet, signOutWallet } from './fixtures/passkey-wallet';
import {
  backToDesk,
  clearCamera,
  flat,
  record,
  scan,
  scanCameraArgs,
  showOnCamera,
  step,
} from './fixtures/scan-to-pay';
import {
  aliceInvoice,
  alicePayment,
  aliceReceivedSats,
  describeRefusals,
  expectSparkBalance,
  keepWalletAwake,
  newSparkWallet,
  openSparkAddress,
  leaveReceive,
  readSparkOffer,
  receiveFromAlice,
  settleSparkLeaves,
  sparkSendEnd,
  sparkSends,
  sparkSignRequests,
  type DeviceRefusal,
  type SparkWalletPage,
} from './fixtures/spark';
import { startStation, stopStation } from './fixtures/stations';
import { THIRD_PARTY_HOST, MERCHANT_HOST, thirdPartyInvoices } from './fixtures/third-party';
import { waitFor, walletDb } from './fixtures/wallet-api';

test.use({ launchOptions: { args: scanCameraArgs() } });

test.describe.configure({ mode: 'default' });

// The sentences of the app under test (passkey-error-text.ts, passkey-spark-open.tsx of 7b0b97e3).
const DESTINATION_NOT_SCANNED =
  'The server named another destination than the code you scanned. Nothing was paid. Please scan the code again.';
const OPEN_UNBOUND =
  'This payment cannot be continued here: this device does not hold the code it was started with. Decline it, or scan the code again to pay.';
const SEND_SIGNED = 'This device already signed this payment, and it may still complete. Do not pay it again.';
const SPARK_SEND_UNKNOWN = 'The result of this payment is not known yet. Do not pay it again.';

type DeviceRecord = { namespace: string; key: string; storedAt?: number; signedAt?: number; sendId?: string };

/** The device's records of its Lightning payments: IndexedDB `dfx-wallet`, store `kv`, namespaces `spark-send-records:*`. */
async function deviceRecords(page: Page): Promise<DeviceRecord[]> {
  return page.evaluate(
    () =>
      new Promise<DeviceRecord[]>((resolve) => {
        const open = indexedDB.open('dfx-wallet');
        open.onerror = () => resolve([]);
        open.onsuccess = () => {
          const db = open.result;
          if (!db.objectStoreNames.contains('kv')) {
            db.close();
            resolve([]);
            return;
          }
          const store = db.transaction('kv', 'readonly').objectStore('kv');
          const keys = store.getAllKeys();
          const values = store.getAll();
          keys.transaction!.oncomplete = () => {
            const out: DeviceRecord[] = [];
            keys.result.forEach((compound, index) => {
              const [namespace, key] = compound as [string, string];
              if (!namespace.startsWith('spark-send-records:')) return;
              const value = values.result[index] as { storedAt?: number; signedAt?: number; sendId?: string };
              out.push({ namespace, key, storedAt: value?.storedAt, signedAt: value?.signedAt, sendId: value?.sendId });
            });
            db.close();
            resolve(out);
          };
        };
      }),
  );
}

/** Every signature of a send the browser posts (`POST /v1/wallet/spark/send/:id/signature`), with its send id. */
function watchSignatures(page: Page): { sendId: string; at: number }[] {
  const seen: { sendId: string; at: number }[] = [];
  page.on('request', (request) => {
    const match = /\/v1\/wallet\/spark\/send\/([^/]+)\/signature$/.exec(new URL(request.url()).pathname);
    if (match && request.method() === 'POST') seen.push({ sendId: match[1], at: Date.now() });
  });
  return seen;
}

/**
 * A dishonest wallet-api for the destination check: the next answer of `POST /v1/wallet/destination` that `change`
 * accepts is rewritten by it (the rest of the answer is wallet-api's own). Answers the answers it saw and changed.
 */
async function lieAboutDestination(
  page: Page,
  change: (answer: Record<string, unknown>) => Record<string, unknown> | undefined,
): Promise<{ seen: { before: unknown; after: unknown }[]; stop: () => Promise<void> }> {
  const seen: { before: unknown; after: unknown }[] = [];
  const pattern = /\/v1\/wallet\/destination$/;
  const handler = async (route: Route): Promise<void> => {
    if (route.request().method() !== 'POST') return route.fallback();
    const response = await route.fetch();
    const body = (await response.json().catch(() => undefined)) as Record<string, unknown> | undefined;
    const changed = body ? change(body) : undefined;
    if (!body || !changed) return route.fulfill({ response });
    seen.push({ before: body, after: changed });
    return route.fulfill({ response, json: changed });
  };
  await page.route(pattern, handler);
  return { seen, stop: () => page.unroute(pattern, handler) };
}

/** From whatever the send pages show back to the desk; the camera is cleared first, so the scan page reads nothing. */
async function toDesk(page: Page): Promise<void> {
  clearCamera();
  await backToDesk(page).catch(() => undefined);
  for (let i = 0; i < 6; i++) {
    if (
      await page
        .getByRole('button', { name: 'Send', exact: true })
        .isVisible()
        .catch(() => false)
    )
      return;
    const back = page.getByRole('button', { name: 'Back', exact: true }).first();
    if (await back.isVisible().catch(() => false)) await back.click();
    else await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
  }
  await expect(page.getByRole('button', { name: 'Send', exact: true })).toBeVisible({ timeout: 30_000 });
}

/**
 * Send from the desk until the desk has gone (the scan page reads the camera). A click that lands while the desk is
 * still settling after a way back is lost; it is made again, at most three times.
 */
async function openScan(page: Page): Promise<void> {
  const send = page.getByRole('button', { name: 'Send', exact: true });
  for (let attempt = 0; attempt < 3; attempt++) {
    await expect(send).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(1_000);
    await scan(page);
    if (
      await expect(send)
        .toBeHidden({ timeout: 10_000 })
        .then(
          () => true,
          () => false,
        )
    )
      return;
  }
  throw new Error('the send page did not open');
}

/** The scanned invoice up to its confirmation (the send is prepared at wallet-api and the device holds its record). */
async function scanToOffer(page: Page, invoice: string) {
  await showOnCamera(invoice);
  await openScan(page);
  const offer = await toOffer(page);
  clearCamera();
  return offer;
}

/**
 * The send view up to the offer: the step that shows the receiver the device read, in full, is continued
 * (fix/passkey-wallet-scanned-destination-binding), then the offer is read.
 */
async function toOffer(page: Page) {
  const entry = page.getByTestId('passkey-spark-send-entry');
  const confirm = page.getByTestId('passkey-spark-send-confirm');
  const ended = page.getByTestId(/^passkey-spark-send-(failed|done)$/);
  await expect(entry.or(confirm).or(ended).first()).toBeVisible({ timeout: 150_000 });
  if (await entry.isVisible()) await entry.getByRole('button', { name: 'Continue', exact: true }).click();
  return readSparkOffer(page, 150_000);
}

/**
 * A reload of the page as a visitor does it, wherever the wallet was: the passkey login when the wallet asks for it,
 * then the desk with its Lightning row. A reload on a send page opens that page again; its Back leads to the desk.
 */
async function reloadToDesk(page: Page): Promise<'restored' | 'login'> {
  await page.reload();
  const login = page.getByRole('button', { name: 'Log in', exact: true });
  const sats = page.getByTestId('passkey-spark-sats').first();
  const sendBack = page.getByRole('region', { name: 'Send' }).getByRole('button', { name: 'Back' });
  await expect(login.or(sats).or(sendBack).first()).toBeVisible({ timeout: 60_000 });
  let how: 'restored' | 'login' = 'restored';
  if (await login.isVisible().catch(() => false)) {
    how = 'login';
    await login.click();
  }
  await expect(sats.or(sendBack).first()).toBeVisible({ timeout: 180_000 });
  clearCamera();
  for (let i = 0; i < 4 && !(await sats.isVisible().catch(() => false)); i++) {
    if (await sendBack.isVisible().catch(() => false)) await sendBack.click();
    await page.waitForTimeout(1_000);
  }
  await expect(sats).toBeVisible({ timeout: 180_000 });
  return how;
}

/** Closes the settings sheet: Escape, then its close button while it is still there, until it is gone. */
async function closeSettingsSheet(page: Page): Promise<void> {
  const sheet = page.getByRole('dialog');
  await page.keyboard.press('Escape');
  for (let i = 0; i < 3 && (await sheet.isVisible().catch(() => false)); i++) {
    await sheet
      .getByRole('button')
      .first()
      .click({ timeout: 10_000 })
      .catch(() => undefined);
    await page.waitForTimeout(500);
  }
  await expect(sheet).toBeHidden({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: 'Send', exact: true })).toBeVisible({ timeout: 30_000 });
}

/** The list of unfinished payments, opened from the hint of the desk ("Show"). */
async function openList(page: Page): Promise<ReturnType<Page['getByTestId']>> {
  const hint = page.getByTestId('passkey-spark-open-hint');
  await expect(hint).toBeVisible({ timeout: 120_000 });
  await hint.getByRole('button', { name: 'Show', exact: true }).click();
  const list = page.getByTestId('passkey-spark-open-sends');
  await expect(list).toBeVisible({ timeout: 30_000 });
  return list;
}

type Row = { resume: string | null; deviceSigned: boolean; text: string; buttons: string[] };

/** The row of the list for the send of `destination` (its text shows the destination shortened, so by order). */
async function listRows(page: Page): Promise<Row[]> {
  const rows = page.getByTestId('passkey-spark-open-send');
  await expect(rows.first()).toBeVisible({ timeout: 60_000 });
  const out: Row[] = [];
  for (const row of await rows.all()) {
    out.push({
      resume: await row.getAttribute('data-resume'),
      deviceSigned: (await row.getAttribute('data-device-signed')) === 'true',
      text: flat(await row.innerText()),
      buttons: (await row.getByRole('button').allInnerTexts()).map(flat),
    });
  }
  return out;
}

async function sendRow(id: string) {
  const [row] = await walletDb<{
    id: string;
    status: string;
    destination: string;
    client_request_id: string | null;
    signed_at: Date | null;
    error_code: string | null;
  }>(
    `SELECT id::text, status, destination, client_request_id::text, signed_at, error_code FROM spark_send_request
      WHERE id = $1`,
    [id],
  );
  return row;
}

async function waitStatus(id: string, statuses: string[], timeoutMs = 120_000) {
  return waitFor(
    `send ${id} to be ${statuses.join(' or ')}`,
    () => sendRow(id),
    (row) => !!row && statuses.includes(row.status),
    timeoutMs,
  );
}

test.describe('The device binds every payment to what it holds, full stack', () => {
  let browser: Browser;
  let w: SparkWalletPage;
  let b: SparkWalletPage;
  const refusals: DeviceRefusal[] = [];
  const awake: (() => void)[] = [];
  let signatures: { sendId: string; at: number }[] = [];

  test.beforeAll(async ({ browser: shared }) => {
    test.setTimeout(900_000);
    browser = shared;
    w = await step('bind-setup', 'wallet: new wallet with its Spark session', () =>
      newSparkWallet(browser, 'Binding', { refusals }),
    );
    signatures = watchSignatures(w.page);
    b = await step('bind-setup', 'B: a second wallet (the Spark address scanned)', () =>
      newSparkWallet(browser, 'Binding B', { refusals }),
    );
    awake.push(keepWalletAwake(w.page), keepWalletAwake(b.page));
    await step('bind-setup', 'wallet: receive 60000 sats from Alice', () => receiveFromAlice(w.page, 60_000));
    await expectSparkBalance(w.page, 60_000);
  });

  test.afterAll(async () => {
    awake.forEach((stop) => stop());
    await startStation('spark-sspd').catch(() => undefined);
    const described = await describeRefusals(refusals).catch(() => []);
    const counts: Record<string, number> = {};
    for (const refusal of described) {
      console.log(
        `REFUSED ${JSON.stringify({ wallet: refusal.wallet, method: refusal.method, job: refusal.job, reason: refusal.reason, status: refusal.status })}`,
      );
      const key = `${refusal.method} | ${refusal.job.replace(/:.*/, '')} | ${refusal.reason}`;
      counts[key] = (counts[key] ?? 0) + 1;
    }
    console.log(
      `REFUSED-SUMMARY ${JSON.stringify({ set: 'binding', total: described.length, byMethodJobReason: counts })}`,
    );
    for (const page of [w, b]) await page?.context.close().catch(() => undefined);
  });

  test.afterEach(async () => {
    await toDesk(w.page).catch(() => undefined);
  });

  // ------------------------------------------------------------------------------------------------------------------
  // (a) wallet-api names another destination than the scanned code
  // ------------------------------------------------------------------------------------------------------------------

  test('(a) a dishonest destination answer for a scanned Spark address and a scanned Lightning address: refused, nothing signed', async () => {
    test.setTimeout(600_000);
    const name = 'a-destination';
    const scannedAddress = await step(name, 'B: its Spark address (the code scanned)', async () => {
      const address = await openSparkAddress(b.page);
      await leaveReceive(b.page);
      return address;
    });
    const ownAddress = await step(name, 'wallet: its own Spark address (what wallet-api names instead)', async () => {
      const address = await openSparkAddress(w.page);
      await leaveReceive(w.page);
      return address;
    });
    expect(scannedAddress).not.toBe(ownAddress);

    for (const variant of [
      {
        label: 'Spark address',
        scanned: scannedAddress,
        change: (answer: Record<string, unknown>) =>
          answer.kind === 'sparkAddress' ? { ...answer, normalized: ownAddress } : undefined,
      },
      {
        label: 'Lightning address',
        scanned: `shop@${THIRD_PARTY_HOST}`,
        change: (answer: Record<string, unknown>) =>
          answer.kind === 'lightningAddress'
            ? { ...answer, address: `shop@${MERCHANT_HOST}`, normalized: `shop@${MERCHANT_HOST}` }
            : undefined,
      },
    ]) {
      const sendsBefore = (await sparkSends(w.accountId)).length;
      const issuedBefore = (await thirdPartyInvoices()).length;
      const since = new Date(Date.now() - 1_000);
      const signaturesBefore = signatures.length;
      const lie = await lieAboutDestination(w.page, variant.change);
      try {
        await showOnCamera(variant.scanned);
        const end = await step(
          name,
          `${variant.label}: scanned, wallet-api names another one`,
          async () => {
            await openScan(w.page);
            const refused = w.page.getByText(DESTINATION_NOT_SCANNED).first();
            const other = w.page.getByTestId(
              /^passkey-spark-(send-entry|send-confirm|device-amount|merchant-confirm|send-failed|device-error)$/,
            );
            await expect(refused.or(other).first()).toBeVisible({ timeout: 90_000 });
            const shown = (await refused.isVisible().catch(() => false))
              ? DESTINATION_NOT_SCANNED
              : `${await other.first().getAttribute('data-testid')}: ${flat(await other.first().innerText()).slice(0, 200)}`;
            return { shown };
          },
          (e) => ({ shown: e.shown }),
        );
        clearCamera();
        const sends = (await sparkSends(w.accountId)).slice(sendsBefore);
        const signs = (await sparkSignRequests(w.accountId, since)).filter((row) => row.job === 'send');
        const issued = (await thirdPartyInvoices()).slice(issuedBefore);
        record(name, `${variant.label}: end`, {
          substituted: lie.seen.length,
          sends: sends.map((send) => send.status),
          sendSignRequests: signs.length,
          signatures: signatures.length - signaturesBefore,
          invoicesIssued: issued.length,
        });
        expect(lie.seen.length).toBeGreaterThan(0);
        expect(end.shown).toBe(DESTINATION_NOT_SCANNED);
        expect(sends).toEqual([]);
        expect(signs).toEqual([]);
        expect(signatures.length - signaturesBefore).toBe(0);
        expect(issued).toEqual([]);
      } finally {
        await lie.stop();
        await toDesk(w.page);
      }
    }
  });

  // ------------------------------------------------------------------------------------------------------------------
  // (b) resume after a reload
  // ------------------------------------------------------------------------------------------------------------------

  test('(b) honest: a payment interrupted by a reload is taken up from the device record and pays the scanned invoice once', async () => {
    test.setTimeout(600_000);
    const name = 'b-resume-honest';
    await step(
      name,
      'leaves settled',
      () => settleSparkLeaves(w.accountId, 10_000),
      (v) => ({ leaves: v.length }),
    );
    const invoice = await aliceInvoice(1_800, 'resume honest');
    const sendsBefore = (await sparkSends(w.accountId)).length;
    await step(
      name,
      'scan: the offer (prepared, not confirmed)',
      () => scanToOffer(w.page, invoice),
      (o) => ({
        amount: o.amount,
        fee: o.fee,
      }),
    );
    const [send] = (await sparkSends(w.accountId)).slice(sendsBefore);
    const records = await deviceRecords(w.page);
    record(name, 'before the reload', {
      status: send?.status,
      records: records.length,
      recordOfSend: records.some((r) => r.key === send?.client_request_id),
    });
    expect(records.some((r) => r.key === send?.client_request_id)).toBe(true);
    await step(
      name,
      'reload the page (the payment is interrupted)',
      () => reloadToDesk(w.page),
      (how) => ({ how }),
    );
    await openList(w.page);
    const rows = await step(
      name,
      'the list of unfinished payments',
      () => listRows(w.page),
      (r) => ({
        rows: r.map((row) => `${row.resume}${row.deviceSigned ? ' signed' : ''}`),
      }),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].resume).toBe('takeUp');
    const end = await step(
      name,
      'Continue this payment: the offer again, confirmed',
      async () => {
        await w.page.getByRole('button', { name: 'Continue this payment', exact: true }).click();
        const offer = await toOffer(w.page);
        await w.page.getByRole('button', { name: 'Confirm and send', exact: true }).click();
        return { offer, ...(await sparkSendEnd(w.page)) };
      },
      (e) => ({ outcome: e.outcome, amount: e.offer.amount, fee: e.offer.fee }),
    );
    const final = await waitStatus(send.id, ['published', 'failed', 'refused', 'expired', 'unknown'], 180_000);
    const sends = (await sparkSends(w.accountId)).slice(sendsBefore);
    const paid = await aliceReceivedSats(invoice);
    record(name, 'end', {
      status: final?.status,
      sends: sends.map((s) => s.status),
      alicePaid: paid,
      recordsAfter: (await deviceRecords(w.page)).length,
    });
    expect(end.outcome).toBe('published');
    expect(end.offer.amount).toBe(1_800);
    expect(sends).toHaveLength(1);
    expect(paid).toBe(1_800);
  });

  test('(b) wallet-api rewrites the row to another invoice before it is taken up: refused, nothing signed, nothing paid', async () => {
    test.setTimeout(600_000);
    const name = 'b-resume-rewritten';
    await step(
      name,
      'leaves settled',
      () => settleSparkLeaves(w.accountId, 10_000),
      (v) => ({ leaves: v.length }),
    );
    const invoice = await aliceInvoice(1_600, 'resume scanned');
    const other = await aliceInvoice(1_600, 'resume rewritten');
    const sendsBefore = (await sparkSends(w.accountId)).length;
    await step(name, 'scan: the offer (prepared, not confirmed)', () => scanToOffer(w.page, invoice));
    const [send] = (await sparkSends(w.accountId)).slice(sendsBefore);
    await step(name, 'reload the page (the payment is interrupted)', () => reloadToDesk(w.page));
    // wallet-api sends the row back to be prepared, now for another invoice of the same amount (the renewal trigger
    // clears the old package); its sync service prepares it again.
    const rewritten = await step(
      name,
      'wallet-api rewrites the row to another invoice and prepares it again',
      async () => {
        await walletDb(
          `UPDATE spark_send_request SET destination = $2, status = 'requested', updated_at = now() WHERE id = $1`,
          [send.id, other],
        );
        await walletDb(`SELECT pg_notify('spark_send', $1)`, [send.id]);
        return waitStatus(send.id, ['prepared', 'failed', 'expired'], 120_000);
      },
      (row) => ({ status: row?.status, destinationIsOther: row?.destination === other }),
    );
    expect(rewritten?.destination).toBe(other);
    const since = new Date(Date.now() - 1_000);
    const signaturesBefore = signatures.length;
    await openList(w.page);
    const rows = await step(
      name,
      'the list of unfinished payments',
      () => listRows(w.page),
      (r) => ({
        rows: r.map((row) => `${row.resume}${row.deviceSigned ? ' signed' : ''}`),
      }),
    );
    // What the app logs while the device handles the rewritten row (the screen shows only a general sentence).
    const consoleLines: string[] = [];
    const onConsole = (message: { type(): string; text(): string }) => {
      if (['error', 'warning'].includes(message.type())) consoleLines.push(message.text().slice(0, 240));
    };
    w.page.on('console', onConsole);
    const end = await step(
      name,
      'Continue this payment: what the device does with the rewritten row',
      async () => {
        const go = w.page.getByRole('button', { name: 'Continue this payment', exact: true }).first();
        if (!(await go.isVisible().catch(() => false))) return { outcome: 'no-continue', text: '' };
        await go.click();
        const entry = w.page.getByTestId('passkey-spark-send-entry');
        const confirm = w.page.getByTestId('passkey-spark-send-confirm');
        const ended = w.page.getByTestId(/^passkey-spark-send-(failed|done)$/);
        await expect(entry.or(confirm).or(ended).first()).toBeVisible({ timeout: 150_000 });
        if (await entry.isVisible()) {
          await entry.getByRole('button', { name: 'Continue', exact: true }).click();
          await expect(confirm.or(ended).first()).toBeVisible({ timeout: 150_000 });
        }
        if (await confirm.isVisible()) {
          const text = flat(await confirm.innerText());
          await w.page.getByRole('button', { name: 'Confirm and send', exact: true }).click();
          return { offered: text.slice(0, 200), ...(await sparkSendEnd(w.page)) };
        }
        return sparkSendEnd(w.page);
      },
      (e) => ({ outcome: e.outcome, text: e.text.slice(0, 240) }),
    );
    const failedCode = await w.page
      .getByTestId('passkey-spark-send-failed')
      .getAttribute('data-code')
      .catch(() => null);
    await w.page.waitForTimeout(10_000);
    w.page.off('console', onConsole);
    const signs = (await sparkSignRequests(w.accountId, since)).filter((row) => row.job === 'send');
    const after = await sendRow(send.id);
    record(name, 'end', {
      failedCode,
      console: consoleLines.slice(0, 5),
      rows: rows.map((row) => row.resume),
      status: after?.status,
      errorCode: after?.error_code,
      sendSignRequests: signs.map(
        (row) => `${row.method}/${row.status}${row.refusal_code ? `:${row.refusal_code}` : ''}`,
      ),
      signatures: signatures.length - signaturesBefore,
      scannedPaid: await aliceReceivedSats(invoice),
      otherPaid: await aliceReceivedSats(other),
    });
    expect(end.outcome).not.toBe('published');
    expect(signs.filter((row) => row.status === 'answered')).toEqual([]);
    expect(signatures.length - signaturesBefore).toBe(0);
    expect(after?.signed_at ?? null).toBeNull();
    expect(await aliceReceivedSats(other)).toBe(0);
    expect(await aliceReceivedSats(invoice)).toBe(0);
    // The rewritten row stays prepared at wallet-api: declined here, so the following cases see only their own rows.
    await toDesk(w.page);
    await openList(w.page);
    await w.page.getByRole('button', { name: 'Decline this payment', exact: true }).first().click();
    const declined = await waitStatus(send.id, ['refused', 'declined', 'failed', 'expired'], 60_000);
    record(name, 'declined', { status: declined?.status, errorCode: declined?.error_code });
  });

  test('(b) a row the device never started: decline-only, declined, nothing signed', async () => {
    test.setTimeout(600_000);
    const name = 'b-never-started';
    const invoice = await aliceInvoice(1_400, 'never started');
    const since = new Date(Date.now() - 1_000);
    const signaturesBefore = signatures.length;
    const inserted = await step(
      name,
      "wallet-api: a send the user never started, inserted into the account's table",
      async () => {
        const [row] = await walletDb<{ id: string }>(
          `INSERT INTO spark_send_request (wallet_account_id, destination, client_request_id)
           VALUES ($1, $2, gen_random_uuid()) RETURNING id::text`,
          [w.accountId, invoice],
        );
        await walletDb(`SELECT pg_notify('spark_send', $1)`, [row.id]);
        return waitStatus(row.id, ['prepared', 'failed', 'expired'], 120_000);
      },
      (row) => ({ status: row?.status }),
    );
    expect(inserted?.status).toBe('prepared');
    await step(name, 'reload: the list is read at the start of the session', () => reloadToDesk(w.page));
    await openList(w.page);
    const rows = await step(
      name,
      'the list of unfinished payments',
      () => listRows(w.page),
      (r) => ({
        rows: r.map((row) => `${row.resume}${row.deviceSigned ? ' signed' : ''}`),
        buttons: r.map((row) => row.buttons.join(' | ')),
      }),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].resume).toBe('declineOnly');
    expect(rows[0].deviceSigned).toBe(false);
    expect(rows[0].text).toContain(OPEN_UNBOUND);
    expect(rows[0].buttons).not.toContain('Continue this payment');
    expect(rows[0].buttons).toContain('Scan the code again');
    await step(
      name,
      'Decline this payment',
      async () => {
        await w.page.getByRole('button', { name: 'Decline this payment', exact: true }).click();
        return waitStatus(inserted!.id, ['refused', 'declined', 'failed', 'expired'], 60_000);
      },
      (row) => ({ status: row?.status, errorCode: row?.error_code }),
    );
    const signs = (await sparkSignRequests(w.accountId, since)).filter((row) => row.job === 'send');
    record(name, 'end', {
      sendSignRequests: signs.length,
      signatures: signatures.length - signaturesBefore,
      alicePaid: await aliceReceivedSats(invoice),
    });
    expect(signs).toEqual([]);
    expect(signatures.length - signaturesBefore).toBe(0);
    expect(await aliceReceivedSats(invoice)).toBe(0);
  });

  // ------------------------------------------------------------------------------------------------------------------
  // (c) A1: never sign a signed payment again
  // ------------------------------------------------------------------------------------------------------------------

  test('(c) A1: the outcome is unknown, wallet-api later lists the payment unsigned and prepared: no second signature, the warning shown', async () => {
    test.setTimeout(900_000);
    const name = 'c-a1-signed-once';
    await step(
      name,
      'leaves settled',
      () => settleSparkLeaves(w.accountId, 10_000),
      (v) => ({ leaves: v.length }),
    );
    const invoice = await aliceInvoice(2_200, 'a1 signed once');
    const sendsBefore = (await sparkSends(w.accountId)).length;
    await step(name, 'scan: the offer', () => scanToOffer(w.page, invoice));
    const [send] = (await sparkSends(w.accountId)).slice(sendsBefore);
    let end: { outcome: string; text: string } | undefined;
    // The SSP ends (SIGKILL) at the moment the device posts its signature of the package: the device has signed (and
    // marked its record signed before), any leaf swap before it went through, and the publish finds no SSP, so
    // wallet-api cannot tell whether the payment went out.
    const pattern = /\/v1\/wallet\/spark\/send\/[^/]+\/signature$/;
    let sspStoppedAt: number | undefined;
    const atSignature = async (route: Route): Promise<void> => {
      if (route.request().method() === 'POST' && sspStoppedAt === undefined) {
        sspStoppedAt = Date.now();
        await stopStation('spark-sspd', { kill: true });
      }
      await route.continue();
    };
    await w.page.route(pattern, atSignature);
    try {
      end = await step(
        name,
        'confirm; the SSP stopped at the signature: the outcome is unknown',
        async () => {
          await w.page.getByRole('button', { name: 'Confirm and send', exact: true }).click();
          return sparkSendEnd(w.page, 240_000);
        },
        (e) => ({
          outcome: e.outcome,
          unknownShown: e.text.includes(SPARK_SEND_UNKNOWN),
          sspStopped: sspStoppedAt !== undefined,
        }),
      );
    } finally {
      await w.page.unroute(pattern, atSignature);
    }
    const signedOnce = signatures.filter((s) => s.sendId === send.id).length;
    const records = await deviceRecords(w.page);
    const mine = records.find((r) => r.key === send.client_request_id);
    record(name, 'after the first signature', {
      outcome: end?.outcome,
      signatures: signedOnce,
      recordSigned: mine?.signedAt !== undefined,
      status: (await sendRow(send.id))?.status,
    });
    expect(end?.outcome).toBe('unknown');
    expect(signedOnce).toBe(1);
    expect(mine?.signedAt).toBeDefined();
    await toDesk(w.page);
    // While the outcome is still unknown (the SSP stays stopped), wallet-api lists the payment as never signed. The
    // device has not seen it end, so its record (marked signed) is still there.
    const settledRow = await sendRow(send.id);
    let samePage:
      | {
          outcomes: string[];
          text: string;
          buttons: string[];
          before: string;
          beforeButtons: string[];
          warningMs: number | null;
        }
      | undefined;
    let afterReload: Row[] = [];
    const since = new Date(Date.now() - 1_000);
    const signaturesBefore = signatures.length;
    try {
      const rewrite = await step(
        name,
        'wallet-api lists the payment unsigned and prepared again',
        async () => {
          await walletDb(
            `UPDATE spark_send_request SET status = 'prepared', signed_at = NULL, signature = NULL, published_at = NULL,
             error_code = NULL, expires_at = now() + interval '30 minutes', updated_at = now() WHERE id = $1`,
            [send.id],
          );
          return sendRow(send.id);
        },
        (row) => ({ before: settledRow?.status, status: row?.status, signedAt: row?.signed_at }),
      );
      expect(rewrite?.status).toBe('prepared');
      // The SSP comes back now: the lie is in wallet-api's row, which stays `prepared` (its sync service does not finish
      // a prepared send). With the SSP stopped, the session waited on it for about fifteen minutes (measured before).
      await step(name, 'SSP started again', () => startStation('spark-sspd'));
      // The same page load: the app still holds this payment; the hint opens its own view, the outcome unknown. "Check
      // again" makes the device read the send again, which wallet-api now lists as prepared and unsigned.
      await step(name, 'same page load: Reload data', async () => {
        await w.page.getByRole('button', { name: 'Settings' }).click();
        await w.page.getByRole('button', { name: 'Reload data' }).click();
        await expect(w.page.getByText('Data reloaded.')).toBeVisible({ timeout: 30_000 });
        // The settings sheet covers the desk: it is closed with its own close button (Escape alone left it open).
        await closeSettingsSheet(w.page);
      });
      samePage = await step(
        name,
        'same page load: the payment the app holds, checked again',
        async () => {
          const hint = w.page.getByTestId('passkey-spark-open-hint');
          await expect(hint).toBeVisible({ timeout: 120_000 });
          await hint.getByRole('button', { name: 'Show', exact: true }).click();
          const done = w.page.getByTestId('passkey-spark-send-done');
          const failed = w.page.getByTestId('passkey-spark-send-failed');
          const list = w.page.getByTestId('passkey-spark-open-sends');
          await expect(done.or(failed).or(list).first()).toBeVisible({ timeout: 60_000 });
          const before = flat(await w.page.locator('main').innerText()).slice(0, 300);
          const beforeButtons = (await w.page.locator('main').getByRole('button').allInnerTexts()).map(flat);
          // "Check again": the device reads the send again, which wallet-api lists as prepared and unsigned now; the
          // answer is the warning of a payment this device signed before (measured: it comes after the device's follow
          // of the send ends).
          const again = w.page.getByRole('button', { name: 'Check again', exact: true });
          const checked = Date.now();
          let warningMs: number | null = null;
          if (await again.isVisible().catch(() => false)) {
            await again.click({ timeout: 60_000 });
            const warning = w.page.getByText(SEND_SIGNED).first();
            if (
              (await warning.isVisible({ timeout: 0 }).catch(() => false)) ||
              (await expect(warning)
                .toBeVisible({ timeout: 300_000 })
                .then(
                  () => true,
                  () => false,
                ))
            ) {
              warningMs = Date.now() - checked;
            }
          }
          const outcomes = [before.includes('Do not pay it again') ? 'unknown' : 'other'];
          const text = flat(await w.page.locator('main').innerText()).slice(0, 400);
          const buttons = (await w.page.locator('main').getByRole('button').allInnerTexts()).map(flat);
          return { outcomes, text, buttons, before, beforeButtons, warningMs };
        },
        (v) => ({
          before: v.before.slice(0, 160),
          beforeButtons: v.beforeButtons,
          warningMs: v.warningMs,
          text: v.text.slice(0, 240),
          buttons: v.buttons,
        }),
      );
      await toDesk(w.page);
      await step(name, 'after a reload: the list read again', () => reloadToDesk(w.page));
      await openList(w.page);
      afterReload = await step(
        name,
        'after a reload: the list of unfinished payments',
        () => listRows(w.page),
        (r) => ({
          rows: r.map((row) => `${row.resume}${row.deviceSigned ? ' signed' : ''}`),
          buttons: r.map((row) => row.buttons.join(' | ')),
          warning: r.map((row) => row.text.includes(SEND_SIGNED)),
        }),
      );
    } finally {
      await startStation('spark-sspd').catch(() => undefined);
    }
    // Scanning the same code again is a new payment (a new request id); it is not part of this case.
    await w.page.waitForTimeout(10_000);
    const signs = (await sparkSignRequests(w.accountId, since)).filter((row) => row.job === 'send');
    record(name, 'end', {
      signaturesAfterRewrite: signatures.length - signaturesBefore,
      sendSignRequestsAfterRewrite: signs.length,
      alicePaid: await aliceReceivedSats(invoice),
      alicePayment: await alicePayment(invoice).then((payment) =>
        payment.found ? payment.status : 'unknown to her node',
      ),
    });
    // The same page load: the payment is never paid again (no "Try again", no confirmation), only checked.
    expect(samePage?.beforeButtons ?? []).not.toContain('Try again');
    expect(samePage?.beforeButtons ?? []).not.toContain('Confirm and send');
    expect(samePage?.before ?? '').toMatch(/Do not pay it again/);
    expect(samePage?.warningMs).not.toBeNull();
    expect(samePage?.text ?? '').toContain(SEND_SIGNED);
    expect(samePage?.buttons ?? []).not.toContain('Confirm and send');
    // After a reload the device's record (marked signed) makes the row decline-only with the warning.
    expect(afterReload).toHaveLength(1);
    expect(afterReload[0].deviceSigned).toBe(true);
    expect(afterReload[0].resume).toBe('declineOnly');
    expect(afterReload[0].text).toContain(SEND_SIGNED);
    expect(afterReload[0].buttons).not.toContain('Continue this payment');
    expect(signatures.length - signaturesBefore).toBe(0);
    expect(signs.filter((row) => row.status === 'answered')).toEqual([]);
    expect([0, 2_200]).toContain(await aliceReceivedSats(invoice));
    // Clean up: the dishonest row is declined while the list still shows it, so it does not stay in the list of the
    // following cases (once the earlier payment completed, wallet-api no longer lists it).
    const after = await sendRow(send.id);
    record(name, 'row at the end', { status: after?.status });
    if (after?.status === 'prepared') {
      await toDesk(w.page);
      await openList(w.page);
      await w.page
        .locator('[data-testid="passkey-spark-open-send"][data-device-signed="true"]')
        .getByRole('button', { name: 'Decline this payment', exact: true })
        .click();
      const declined = await waitStatus(send.id, ['refused', 'declined', 'failed', 'expired'], 60_000);
      record(name, 'declined', { status: declined?.status, errorCode: declined?.error_code });
      await toDesk(w.page);
    }
  });

  // ------------------------------------------------------------------------------------------------------------------
  // (d) the sign-out removes the records
  // ------------------------------------------------------------------------------------------------------------------

  test('(d) sign out removes the device records: a payment that could be taken up is decline-only after logging in again', async () => {
    test.setTimeout(600_000);
    const name = 'd-sign-out';
    const invoice = await aliceInvoice(1_300, 'sign out clears');
    const sendsBefore = (await sparkSends(w.accountId)).length;
    await step(name, 'scan: the offer', () => scanToOffer(w.page, invoice));
    const [send] = (await sparkSends(w.accountId)).slice(sendsBefore);
    await step(name, 'reload the page (the payment is interrupted)', () => reloadToDesk(w.page));
    await openList(w.page);
    const before = await step(
      name,
      'before the sign-out: list and records',
      async () => ({
        rows: await listRows(w.page),
        records: await deviceRecords(w.page),
      }),
      (v) => ({ rows: v.rows.map((row) => row.resume), records: v.records.length }),
    );
    expect(before.rows[0].resume).toBe('takeUp');
    expect(before.records.some((r) => r.key === send.client_request_id)).toBe(true);
    await toDesk(w.page);
    await step(name, 'sign out (Use another passkey)', () => signOutWallet(w.page));
    const afterSignOut = await deviceRecords(w.page);
    record(name, 'after the sign-out', { records: afterSignOut.length });
    expect(afterSignOut).toEqual([]);
    await step(name, 'log in again with the same passkey', async () => {
      await loginWallet(w.page);
      await expect(w.page.getByTestId('passkey-spark-sats').first()).toBeVisible({ timeout: 180_000 });
    });
    await openList(w.page);
    const since = new Date(Date.now() - 1_000);
    const signaturesBefore = signatures.length;
    const after = await step(
      name,
      'after logging in again: the list',
      () => listRows(w.page),
      (r) => ({
        rows: r.map((row) => row.resume),
        buttons: r.map((row) => row.buttons.join(' | ')),
      }),
    );
    expect(after).toHaveLength(1);
    expect(after[0].resume).toBe('declineOnly');
    expect(after[0].text).toContain(OPEN_UNBOUND);
    await step(
      name,
      'Decline this payment',
      async () => {
        await w.page.getByRole('button', { name: 'Decline this payment', exact: true }).click();
        return waitStatus(send.id, ['refused', 'declined', 'failed', 'expired'], 60_000);
      },
      (row) => ({ status: row?.status, errorCode: row?.error_code }),
    );
    const signs = (await sparkSignRequests(w.accountId, since)).filter((row) => row.job === 'send');
    record(name, 'end', {
      sendSignRequests: signs.length,
      signatures: signatures.length - signaturesBefore,
      alicePaid: await aliceReceivedSats(invoice),
    });
    expect(signs).toEqual([]);
    expect(signatures.length - signaturesBefore).toBe(0);
    expect(await aliceReceivedSats(invoice)).toBe(0);
  });
});
