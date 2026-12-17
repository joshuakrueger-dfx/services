/**
 * Full-Stack test for Lightning (never "E2E"), stage 3: the Lightning wallet on the screens of the passkey wallet. Runs
 * in the project `spark-cases` of a run with the local Spark network, after the cases of stage 1 and 2
 * (spark/README.md, "Stage 3").
 *
 * Owns no route.
 *
 * In order, with one wallet A (passkey A) through all of them:
 * 1. receive Lightning by an invoice in sats and one in the display currency (QR code, copy, expiry, the paid state as
 *    it happens); the balance in sats and fiat on the home page and in the portfolio total; the payments in the one
 *    merged history list;
 * 2. send by a QR code rendered as an image and played as the camera: a BOLT11 invoice, a Lightning address (Alice's
 *    merchant), an OpenCryptoPay payment link of the local DFX API (completed there), BIP-21 with `lightning=` a BOLT11
 *    and an LNURL, a Spark address; a BIP-21 URI whose lightning= invoice has expired is the labelled on-chain
 *    fallback ("On-chain, not Lightning", owner decision G1) up to "Check the payment" with its fee, not broadcast; a
 *    plain Bitcoin address goes on-chain, labelled "Bitcoin (on-chain)", and is broadcast on the harness's regtest chain;
 * 3. the official Lightning address (the own address of wallet-api is stopped, the official wallet-api side is not
 *    integrated): Settings and Receive show its pending, failed or off state, never an address: not settled;
 * 4. sign out and restore with the same passkey in a fresh browser profile: balance, history and the address state
 *    come back; passkey B in another fresh profile sees nothing of A;
 * 5. "passkey before every payment" on: a payment asks the passkey in the click; a wrong passkey (credential B in A's
 *    session) is rejected and nothing is signed; B's key under A's credential id gets its own sentence ("Your passkey
 *    could not be verified").
 * Every step prints a `CASE` line with its time; every attempt of a payment an `ATTEMPT` line with the code its send
 * ended with; every refused sign request a `REFUSED` line and one `REFUSED-SUMMARY` line of the set.
 */

import type { Browser, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { installPrfAuthenticator, openWallet, signOutWallet } from './fixtures/passkey-wallet';
import { blockCount, mempoolTxids, mineBlocks, payTo, receiverAddress } from './fixtures/regtest';
import {
  backToDesk,
  clearCamera,
  confirmMerchant,
  flat,
  lastMerchantInvoice,
  linkPayments,
  lnurlEncode,
  lookupEnd,
  merchantShown,
  newMerchant,
  newPaymentLink,
  newSends,
  pl,
  qrText,
  record,
  scan,
  scanCameraArgs,
  showOnCamera,
  step,
  uid,
  type Merchant,
} from './fixtures/scan-to-pay';
import {
  aliceInvoice,
  alicePay,
  alicePayment,
  aliceReceivedSats,
  describeRefusals,
  expectSparkBalance,
  keepWalletAwake,
  leaveReceive,
  newSparkWallet,
  openSparkAddress,
  readSparkOffer,
  receiveFromAlice,
  settleSparkLeaves,
  sparkBalance,
  sparkSendEnd,
  sparkSendFacts,
  type DeviceRefusal,
  type SparkWalletPage,
} from './fixtures/spark';
import { outgoingTransactions, waitFor, waitForAccountSynced, waitForChainTip } from './fixtures/wallet-api';

test.use({ launchOptions: { args: scanCameraArgs() } });

const PRICE_CHF = 72514.31;
const ORIGIN = 'http://localhost:3001';
const chf = (sats: number) => (Math.round((sats * PRICE_CHF) / 1e6) / 100).toFixed(2);
const base64 = (url: string) => {
  const text = url.replace(/-/g, '+').replace(/_/g, '/');
  return text + '='.repeat((4 - (text.length % 4)) % 4);
};

/** The desk's text from the heading "History" on (the one list of wallet-api's merged history). */
/** The payments that ended `swap-changed` and were started again, in this worker (printed by afterAll). */
const swapChanged: string[] = [];

/**
 * Runs one payment; when it ends `swap-changed` (the leaf swap rebuilt at the confirmation is not the confirmed one;
 * nothing is sent, and the screen asks to start the payment again), goes back to the desk and does what the screen
 * asks, once. Every such end is counted in `swapChanged`, so the cases still show it (an open defect, spark/README.md).
 */
async function payWithRestart<T extends { end: { outcome: string } }>(
  page: Page,
  accountId: string,
  label: string,
  attempt: () => Promise<T>,
): Promise<T> {
  // Every attempt prints an `ATTEMPT` line with the end of its send in wallet-api (status and code), the restart too.
  const once = async (n: number): Promise<{ result: T; errorCode: unknown }> => {
    const before = (await sparkSendFacts(accountId)).length;
    const result = await attempt();
    const sends = await newSends(accountId, before);
    const last = sends.at(-1);
    console.log(
      `ATTEMPT ${JSON.stringify({ set: 'stage3', label, attempt: n, outcome: result.end.outcome, sends: sends.length, status: last?.status ?? null, errorCode: last?.errorCode ?? null })}`,
    );
    return { result, errorCode: last?.errorCode ?? null };
  };
  const first = await once(1);
  if (first.result.end.outcome === 'published' || first.errorCode !== 'swap-changed') return first.result;
  swapChanged.push(label);
  await backToDesk(page);
  return (await once(2)).result;
}

/** One amount of the history: a receive (+) or a send (the minus sign U+2212 or "-"). */
const HISTORY_ENTRY = /[+−-][0-9.]+ BTC/;

function historyText2(desk: string): string {
  const at = desk.lastIndexOf('History ');
  return at < 0 ? '' : desk.slice(at, at + 4000);
}

/** Settings › Reload data, until `check` holds on the desk text (the portfolio and the history sync in the background). */
async function reloadUntil(
  page: Page,
  label: string,
  check: (desk: string) => boolean,
  timeoutMs = 180_000,
): Promise<string> {
  const started = Date.now();
  for (;;) {
    const desk = flat(await page.locator('body').innerText());
    if (check(desk)) return desk;
    if (Date.now() - started > timeoutMs)
      throw new Error(`${label}: not shown after ${timeoutMs} ms: ${desk.slice(0, 400)}`);
    await reloadData(page);
  }
}

/** Settings › Reload data, then 5 s for the desk to read it. */
async function reloadData(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Reload data' }).click();
  await expect(page.getByText('Data reloaded.')).toBeVisible({ timeout: 60_000 });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(5_000);
}

/**
 * The official Lightning address as one place shows it (passkey-lightning-address.tsx): `registered` with its value,
 * `pending` or `failed` with its sentence, or `off` (the place shows nothing of it), after any `loading`.
 */
type AddressState = { state: 'registered' | 'pending' | 'failed' | 'off'; text: string; code?: string };
async function addressState(scope: ReturnType<Page['locator']>): Promise<AddressState> {
  await expect(scope.getByTestId('passkey-lightning-address-loading')).toHaveCount(0, { timeout: 30_000 });
  for (const state of ['registered', 'pending', 'failed'] as const) {
    const id = state === 'registered' ? 'passkey-lightning-address-value' : `passkey-lightning-address-${state}`;
    const element = scope.getByTestId(id).first();
    if (await element.isVisible().catch(() => false)) {
      return {
        state,
        text: flat(await element.innerText()),
        code: (await element.getAttribute('data-code')) ?? undefined,
      };
    }
  }
  return { state: 'off', text: '' };
}

/** The Lightning address in Settings: the group, when the settings show one. */
async function addressInSettings(page: Page): Promise<AddressState & { group: boolean }> {
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByRole('button', { name: 'Reload data' })).toBeVisible({ timeout: 30_000 });
  // The session is asked again when the group appears; give it the time of one answer.
  await page.waitForTimeout(3_000);
  const group = await page
    .getByRole('heading', { name: 'Lightning address', exact: true })
    .isVisible()
    .catch(() => false);
  const shown = await addressState(page.locator('body'));
  await closeSettings(page);
  return { ...shown, group };
}

/** The Lightning address on Receive › Lightning: the choice, when Receive offers one. */
async function addressOnReceive(page: Page): Promise<AddressState & { choice: boolean }> {
  await page.getByRole('button', { name: 'Receive', exact: true }).click();
  await page.getByRole('button', { name: 'Lightning', exact: true }).click();
  await expect(page.getByTestId('passkey-spark-receive')).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(3_000);
  const pill = page
    .getByTestId('passkey-spark-receive')
    .getByRole('button', { name: 'Lightning address', exact: true });
  const choice = await pill.isVisible().catch(() => false);
  if (choice) await pill.click();
  const shown = choice
    ? await addressState(page.getByTestId('passkey-spark-receive'))
    : { state: 'off' as const, text: '' };
  await leaveReceive(page);
  return { ...shown, choice };
}

/** Back to the desk from the on-chain send pages: Back until Send is shown again. */
async function sendPagesToDesk(page: Page): Promise<void> {
  // The scan page opens again on the way back: with the code still on the camera it would read it once more.
  clearCamera();
  for (let i = 0; i < 6; i++) {
    if (
      await page
        .getByRole('button', { name: 'Send', exact: true })
        .isVisible()
        .catch(() => false)
    )
      return;
    // The amount step is the region "Send", "Check the payment" a region of its own: the first Back of the page.
    const back = page.getByRole('button', { name: 'Back', exact: true }).first();
    if (await back.isVisible().catch(() => false)) await back.click();
    else await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
  }
  await expect(page.getByRole('button', { name: 'Send', exact: true })).toBeVisible({ timeout: 30_000 });
}

async function closeSettings(page: Page): Promise<void> {
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Send', exact: true })).toBeVisible({ timeout: 30_000 });
}

/** A Lightning payment the scan opened on the send view: an amount where it asks one, then the offer, then confirmed. */
async function payScannedLightning(
  page: Page,
  sats?: number,
): Promise<{ offer: Awaited<ReturnType<typeof readSparkOffer>>; end: { outcome: string; text: string } }> {
  const entry = page.getByTestId('passkey-spark-send-entry');
  const confirm = page.getByTestId('passkey-spark-send-confirm');
  await expect(entry.or(confirm).first()).toBeVisible({ timeout: 60_000 });
  if (await entry.isVisible()) {
    if (sats !== undefined) await entry.getByRole('textbox').first().fill(String(sats));
    await entry.getByRole('button', { name: 'Continue', exact: true }).click();
  }
  const offer = await readSparkOffer(page);
  await page.getByRole('button', { name: 'Confirm and send', exact: true }).click();
  return { offer, end: await sparkSendEnd(page) };
}

/** Removes every trace of the site from this browser profile but the passkey device: cookies and every storage. */
async function freshProfileStorage(page: Page): Promise<void> {
  // Through the page, not CDP's Storage.clearDataForOrigin('all'): after that the app found no passkey support in the
  // tab any more (the virtual authenticator stays, the site's state goes).
  await page.context().clearCookies();
  await page.evaluate(async () => {
    localStorage.clear();
    sessionStorage.clear();
    const names = (await indexedDB.databases()).map((db) => db.name).filter((name): name is string => !!name);
    await Promise.all(
      names.map(
        (name) =>
          new Promise<void>((resolve) => {
            const request = indexedDB.deleteDatabase(name);
            request.onsuccess = request.onerror = request.onblocked = () => resolve();
          }),
      ),
    );
    await Promise.all((await caches.keys()).map((key) => caches.delete(key)));
  });
}

test.describe.configure({ mode: 'default' });

test.describe('Stage 3, full stack: the Lightning wallet of passkey A from receive to restore', () => {
  let browser: Browser;
  let a: SparkWalletPage;
  let r: SparkWalletPage;
  let merchant: Merchant;
  /** The state of the official Lightning address case 3 saw, which the restore must show again. */
  let addressSeen: { settings: string; receive: string } = { settings: 'off', receive: 'off' };
  let aBalance = 0;
  const refusals: DeviceRefusal[] = [];
  const awake: (() => void)[] = [];
  const extra: SparkWalletPage[] = [];

  test.beforeAll(async ({ browser: shared }) => {
    test.setTimeout(900_000);
    browser = shared;
    a = await step('s3-setup', 'A: new wallet with passkey A and its Spark session', () =>
      newSparkWallet(browser, 'Stage3 A', { refusals }),
    );
    await a.context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: ORIGIN });
    r = await step('s3-setup', "R: a second wallet (the Spark address and the payer of A's address)", () =>
      newSparkWallet(browser, 'Stage3 R', { refusals }),
    );
    awake.push(keepWalletAwake(a.page), keepWalletAwake(r.page));
    merchant = await step('s3-setup', 'DFX API: merchant with a Lightning route', () => newMerchant('stage3'));
  });

  test.afterAll(async () => {
    awake.forEach((stop) => stop());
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
      `REFUSED-SUMMARY ${JSON.stringify({ set: 'stage3', total: described.length, byMethodJobReason: counts })}`,
    );
    console.log(`SWAP-CHANGED ${JSON.stringify({ set: 'stage3', restarted: swapChanged })}`);
    for (const page of [a, r, ...extra]) await page?.context.close().catch(() => undefined);
  });

  // ------------------------------------------------------------------------------------------------------------------
  // 1. Receive
  // ------------------------------------------------------------------------------------------------------------------

  test('1. receive by invoice in sats and in fiat: QR, copy, expiry, live paid state; balance, portfolio and history', async () => {
    test.setTimeout(600_000);
    const name = 's3-receive';
    const page = a.page;
    for (const [label, unit, value, expected] of [
      ['sats', 'sats', '3000', 3000],
      ['fiat', 'CHF', '5', 6896],
    ] as const) {
      await page.getByRole('button', { name: 'Receive', exact: true }).click();
      await page.getByRole('button', { name: 'Lightning', exact: true }).click();
      const receive = page.getByTestId('passkey-spark-receive');
      const form = receive.getByTestId('passkey-spark-invoice-form');
      if (!(await form.isVisible().catch(() => false))) {
        // The view keeps the last paid invoice until "New invoice" is pressed.
        await receive.getByRole('button', { name: 'New invoice', exact: true }).click();
      }
      await expect(form).toBeVisible();
      const units = form.getByTestId('passkey-spark-receive-unit');
      await units.getByRole('button', { name: unit, exact: true }).click();
      await form.getByRole('textbox').first().fill(value);
      const ready = await step(
        name,
        `${label}: invoice of ${value} ${unit} created`,
        async () => {
          await form.getByRole('button', { name: 'Create invoice', exact: true }).click();
          const request = receive.getByTestId('passkey-spark-receive-request');
          await expect(request).toBeVisible({ timeout: 120_000 });
          return {
            invoice: (await request.getAttribute('aria-label')) ?? '',
            amount: flat(await receive.getByTestId('passkey-spark-receive-amount-block').innerText()),
            expiry: flat(await receive.getByTestId('passkey-spark-receive-expiry').innerText()),
            qr: await receive.getByTestId('passkey-spark-receive-ready').locator('svg, canvas, img').count(),
          };
        },
        (v) => ({ amount: v.amount, expiry: v.expiry, qrElements: v.qr }),
      );
      expect(ready.invoice).toMatch(/^lnbcrt/);
      expect(ready.qr).toBeGreaterThan(0);
      expect(ready.amount).toContain(`${expected} sats`);
      if (unit === 'CHF') expect(ready.amount).toContain('5.00 CHF');
      expect(ready.expiry).toMatch(/^Expires /);
      await receive.getByRole('button', { name: 'Copy invoice' }).first().click();
      const copied = await page.evaluate(() => navigator.clipboard.readText());
      record(name, `${label}: copied`, { same: copied === ready.invoice });
      expect(copied).toBe(ready.invoice);
      const paid = await step(
        name,
        `${label}: Alice pays, the screen says paid`,
        async () => {
          await alicePay(ready.invoice);
          await expect(receive.getByTestId('passkey-spark-receive-paid')).toBeVisible({ timeout: 120_000 });
          return flat(await receive.getByTestId('passkey-spark-receive-paid').innerText());
        },
        (text) => ({ text: text.slice(0, 120) }),
      );
      expect(paid).toContain('Payment received');
      aBalance += expected;
      await leaveReceive(page);
    }
    await expectSparkBalance(page, aBalance);
    const desk = await step(
      name,
      'home and portfolio: balance in sats and fiat, total',
      () =>
        reloadUntil(page, 'the portfolio with the Spark holding', (text) =>
          text.includes(`Total balance CHF ${chf(aBalance)}`),
        ),
      (text) => ({
        total: (text.match(/Total balance CHF [0-9.]+/) ?? [''])[0],
        assets: (text.match(/Your assets .{0,160}/) ?? [''])[0],
      }),
    );
    expect(desk).toContain(`${aBalance} sats CHF ${chf(aBalance)}`);
    expect(desk).toContain(`Bitcoin Spark ${(aBalance / 1e8).toFixed(8).replace(/0+$/, '')} BTC CHF ${chf(aBalance)}`);
    const history = await step(
      name,
      'history: both payments in the one list',
      () =>
        reloadUntil(
          page,
          'two Lightning payments in the history',
          (text) => (historyText2(text).match(/Received/g) ?? []).length >= 2,
        ),
      (text) => ({ history: historyText2(text).slice(0, 300) }),
    );
    expect(historyText2(history)).toContain('+0.00006896 BTC');
    expect(historyText2(history)).toContain('+0.00003 BTC');
    expect(history).not.toContain('Lightning payments');
  });

  // ------------------------------------------------------------------------------------------------------------------
  // 2. Send by a scanned QR image
  // ------------------------------------------------------------------------------------------------------------------

  test('2. send by scanned QR image: BOLT11, Lightning address, payment link, BIP-21 (BOLT11 and LNURL), Spark address, on-chain', async () => {
    test.setTimeout(900_000);
    const name = 's3-send';
    const page = a.page;
    await step(name, 'A: top-up of 80000 sats from Alice for the payments', () => receiveFromAlice(page, 80_000));
    aBalance += 80_000;
    await expectSparkBalance(page, aBalance);
    const sendsBefore = (await sparkSendFacts(a.accountId)).length;
    // Before each payment the leaves of the last one are left to settle: an offer made while a change leaf is still
    // being claimed can name a leaf swap that no longer fits at the confirmation (`swap-changed`, nothing sent; seen
    // once in the Lightning-address payment right after the BOLT11 one).
    const settle = (before: string) =>
      step(
        name,
        `leaves settled before ${before}`,
        () => settleSparkLeaves(a.accountId, 10_000),
        (v) => ({ leaves: v.length }),
      );

    // BOLT11
    await settle('BOLT11');
    const bolt11 = await aliceInvoice(1_000, 'stage3 bolt11');
    await showOnCamera(bolt11.toUpperCase());
    const b = await step(
      name,
      'BOLT11: scan, offer, confirm',
      () =>
        payWithRestart(page, a.accountId, 'BOLT11', async () => {
          await scan(page);
          return payScannedLightning(page);
        }),
      (v) => ({ amount: v.offer.amount, fee: v.offer.fee, outcome: v.end.outcome }),
    );
    expect(b.end.outcome).toBe('published');
    await expect.poll(() => aliceReceivedSats(bolt11), { timeout: 60_000 }).toBe(1_000);
    await backToDesk(page);

    // Lightning address of Alice's merchant
    await settle('the Lightning address');
    await showOnCamera('shop@merchant.e2e.test');
    const la = await step(
      name,
      'Lightning address: scan, amount, merchant confirmation, confirm',
      () =>
        payWithRestart(page, a.accountId, 'Lightning address', async () => {
          await scan(page);
          await lookupEnd(page);
          const form = page.getByTestId(/^passkey-spark-(lookup|device)-amount$/);
          await form.getByRole('textbox').fill('1200');
          await form.getByRole('button', { name: 'Continue', exact: true }).click();
          const shown = await merchantShown(page);
          return { shown, end: await confirmMerchant(page) };
        }),
      (v) => ({ merchant: v.shown.merchant, amount: v.shown.amountSats, fee: v.shown.fee, outcome: v.end.outcome }),
    );
    expect(la.end.outcome).toBe('published');
    const laPaid = await alicePayment(await lastMerchantInvoice('shop'));
    expect(laPaid.found && laPaid.sats).toBe(1_200);
    await backToDesk(page);

    // OpenCryptoPay payment link of the local DFX API
    await settle('the payment link');
    const link = await newPaymentLink(merchant, 'stage3', 10);
    record(name, 'payment link created', { link: uid(link), ...(await pl(uid(link))) });
    await showOnCamera(qrText(link));
    const ocp = await step(
      name,
      'payment link: scan, merchant confirmation, confirm',
      () =>
        payWithRestart(page, a.accountId, 'payment link', async () => {
          await scan(page);
          await lookupEnd(page);
          const shown = await merchantShown(page);
          return { shown, end: await confirmMerchant(page) };
        }),
      async (v) => ({
        merchant: v.shown.merchant,
        fiat: v.shown.fiat,
        amount: v.shown.amountSats,
        fee: v.shown.fee,
        outcome: v.end.outcome,
        ...(await pl(uid(link))),
      }),
    );
    expect(ocp.end.outcome).toBe('published');
    const completed = await step(
      name,
      'payment link: completed in the DFX API',
      () =>
        waitFor(
          'the payment to be completed',
          () => linkPayments(uid(link)),
          // Completed and its pay-in booked (the two rows are written one after the other).
          (rows) => rows.at(-1)?.payment === 'Completed' && (rows.at(-1)?.payIns.length ?? 0) > 0,
          180_000,
        ),
      async () => pl(uid(link)),
    );
    expect(completed.at(-1)?.payIns).toHaveLength(1);
    await backToDesk(page);

    // BIP-21 with a BOLT11 in lightning=
    await settle('BIP-21 with BOLT11');
    const onchainAddress = await receiverAddress();
    const bip21Invoice = await aliceInvoice(1_000, 'stage3 bip21');
    await showOnCamera(`bitcoin:${onchainAddress}?amount=0.00001&lightning=${bip21Invoice}`);
    const bip = await step(
      name,
      'BIP-21 with lightning=BOLT11: scan, Lightning first, confirm',
      () =>
        payWithRestart(page, a.accountId, 'BIP-21 with BOLT11', async () => {
          await scan(page);
          return payScannedLightning(page);
        }),
      (v) => ({ amount: v.offer.amount, fee: v.offer.fee, outcome: v.end.outcome }),
    );
    expect(bip.end.outcome).toBe('published');
    await expect.poll(() => aliceReceivedSats(bip21Invoice), { timeout: 60_000 }).toBe(1_000);
    await backToDesk(page);

    // BIP-21 with an LNURL in lightning=
    await settle('BIP-21 with LNURL');
    await showOnCamera(`bitcoin:${onchainAddress}?lightning=${lnurlEncode('https://merchant.e2e.test/lnurlp/plain')}`);
    const bipl = await step(
      name,
      'BIP-21 with lightning=LNURL: scan, amount, merchant confirmation, confirm',
      () =>
        payWithRestart(page, a.accountId, 'BIP-21 with LNURL', async () => {
          await scan(page);
          await lookupEnd(page);
          const form = page.getByTestId(/^passkey-spark-(lookup|device)-amount$/);
          await form.getByRole('textbox').fill('1300');
          await form.getByRole('button', { name: 'Continue', exact: true }).click();
          const shown = await merchantShown(page);
          return { shown, end: await confirmMerchant(page) };
        }),
      (v) => ({ merchant: v.shown.merchant, amount: v.shown.amountSats, fee: v.shown.fee, outcome: v.end.outcome }),
    );
    expect(bipl.end.outcome).toBe('published');
    const biplPaid = await alicePayment(await lastMerchantInvoice('plain'));
    expect(biplPaid.found && biplPaid.sats).toBe(1_300);
    await backToDesk(page);

    // Spark address of R
    await settle('the Spark address');
    const sparkAddress = await openSparkAddress(r.page);
    await leaveReceive(r.page);
    const rBefore = await sparkBalance(r.page);
    await showOnCamera(sparkAddress);
    const sp = await step(
      name,
      'Spark address: scan, amount, offer, confirm',
      () =>
        payWithRestart(page, a.accountId, 'Spark address', async () => {
          await scan(page);
          return payScannedLightning(page, 1_500);
        }),
      (v) => ({ amount: v.offer.amount, fee: v.offer.fee, outcome: v.end.outcome }),
    );
    expect(sp.end.outcome).toBe('published');
    await expectSparkBalance(r.page, rBefore + 1_500, 120_000);
    await backToDesk(page);

    const sends = await newSends(a.accountId, sendsBefore);
    record(name, 'Lightning sends in wallet-api', { sends, swapChanged });
    expect(sends.filter((send) => send.status === 'published')).toHaveLength(6);
    // Nothing else ended: only the swap-changed ends that were started again.
    expect(sends.filter((send) => send.status !== 'published').map((send) => send.errorCode)).toEqual(
      swapChanged.map(() => 'swap-changed'),
    );

    // A plain Bitcoin address: on-chain, labelled, broadcast on regtest
    // With Lightning on, Receive first asks which way: the Bitcoin address is behind "Bitcoin Regtest".
    await page.getByRole('button', { name: 'Receive', exact: true }).click();
    await page.getByRole('button', { name: 'Bitcoin Regtest', exact: true }).click();
    const addressShown = page.getByRole('region', { name: 'Receive' }).getByTestId('passkey-receive-address');
    await expect(addressShown).toHaveAttribute('aria-label', /^bcrt1q[02-9ac-hj-np-z]{38,58}$/, { timeout: 30_000 });
    const receiveAddress = (await addressShown.getAttribute('aria-label')) ?? '';
    await leaveReceive(page);
    await step(name, "on-chain: 100000 sats to A's Bitcoin address, mined, synced", async () => {
      await payTo(receiveAddress, 100_000);
      await mineBlocks(1);
      await waitForChainTip(await blockCount());
      await waitForAccountSynced(a.accountId);
      // The desk reads the on-chain balance once; the send needs it, as in passkey-send-scan.spec.ts.
      await reloadUntil(page, 'the on-chain balance', (text) => text.includes('Bitcoin Regtest 0.001 BTC'));
    });
    // G1: a BIP-21 URI whose lightning= cannot be paid (its invoice has expired): the labelled on-chain fallback, its
    // reason, and "Check the payment" with the on-chain fee and the same label. Not broadcast.
    const g1Address = await receiverAddress();
    const g1Invoice = await aliceInvoice(10_000, 'stage3 g1 expired', 1);
    await page.waitForTimeout(3_000);
    await showOnCamera(`bitcoin:${g1Address}?amount=0.0001&lightning=${g1Invoice}`);
    const g1 = await step(
      name,
      'G1: BIP-21 with an expired lightning=: on-chain fallback, labelled, with its on-chain fee',
      async () => {
        await scan(page);
        const fallback = page.getByTestId('passkey-send-fallback');
        await expect(fallback).toBeVisible({ timeout: 60_000 });
        const label = flat(await fallback.innerText());
        const reason = await fallback.getAttribute('data-reason');
        const amount = page.getByTestId('passkey-send-amount');
        const field = amount.getByLabel('Amount (BTC)');
        const prefilled = await field.inputValue().catch(() => '');
        if (!prefilled) await field.fill('0.0001');
        await amount.getByRole('button', { name: 'Continue', exact: true }).click();
        const review = page.getByTestId('passkey-send-review');
        const confirm = review.getByRole('button', { name: 'Confirm and send' });
        const syncing = page.getByText('Your wallet is still being synchronised.', { exact: false });
        let syncRetries = 0;
        for (const started = Date.now(); ; syncRetries++) {
          await expect(confirm.or(syncing).first()).toBeVisible({ timeout: 60_000 });
          if (await confirm.isVisible()) break;
          if (Date.now() - started > 120_000) throw new Error('the wallet stayed in its sync for two minutes');
          await page.waitForTimeout(5_000);
          await page.getByRole('button', { name: 'Try again', exact: true }).click();
        }
        const reviewNote = flat(await page.getByTestId('passkey-send-review-fallback').innerText());
        const reviewText = flat(await review.innerText());
        await sendPagesToDesk(page);
        return { label, reason, prefilled, reviewNote, reviewText, syncRetries };
      },
      (v) => ({
        reason: v.reason,
        label: v.label,
        amount: v.prefilled,
        review: v.reviewNote,
        fee: (v.reviewText.match(/Network fee ([0-9][0-9,’']*) sats/) ?? ['', ''])[1],
        syncRetries: v.syncRetries,
      }),
    );
    expect(g1.reason).toBe('expired');
    expect(g1.label).toContain('On-chain, not Lightning');
    expect(g1.label).toContain('The Lightning invoice of this code has expired.');
    expect(g1.reviewNote).toContain('On-chain, not Lightning');
    // "Check the payment" names the on-chain network fee in sats.
    expect(g1.reviewText).toMatch(/Network fee [0-9][0-9,’']* sats/);
    expect((await outgoingTransactions(a.accountId)).filter((row) => row.status === 'broadcast')).toEqual([]);

    const target = await receiverAddress();
    await showOnCamera(target);
    const onchain = await step(
      name,
      'plain Bitcoin address: scan, on-chain amount step with its label',
      async () => {
        await scan(page);
        const amount = page.getByTestId('passkey-send-amount');
        await expect(amount).toBeVisible({ timeout: 60_000 });
        return flat(await page.getByTestId('passkey-send-on-chain').innerText());
      },
      (text) => ({ label: text }),
    );
    expect(onchain).toBe('Bitcoin (on-chain) This payment goes to the Bitcoin network, not over Lightning.');
    const broadcast = await step(
      name,
      'on-chain: 0.0002 BTC confirmed and broadcast',
      async () => {
        const amount = page.getByTestId('passkey-send-amount');
        await amount.getByLabel('Amount (BTC)').fill('0.0002');
        await amount.getByRole('button', { name: 'Continue', exact: true }).click();
        const review = page.getByTestId('passkey-send-review');
        const confirm = review.getByRole('button', { name: 'Confirm and send' });
        const syncing = page.getByText('Your wallet is still being synchronised.', { exact: false });
        // The first on-chain send of a wallet may meet its first sync: the app asks to try again in a few seconds.
        let syncRetries = 0;
        for (const started = Date.now(); ; syncRetries++) {
          await expect(confirm.or(syncing).first()).toBeVisible({ timeout: 60_000 });
          if (await confirm.isVisible()) break;
          if (Date.now() - started > 120_000) throw new Error('the wallet stayed in its sync for two minutes');
          await page.waitForTimeout(5_000);
          await page.getByRole('button', { name: 'Try again', exact: true }).click();
        }
        await confirm.click();
        await expect(page.getByTestId('passkey-send-done').getByRole('status')).toHaveText('Payment sent', {
          timeout: 60_000,
        });
        const [sent] = await waitFor(
          'the on-chain payment to be broadcast',
          () => outgoingTransactions(a.accountId),
          (rows) => rows[0]?.status === 'broadcast',
        );
        return { sent, syncRetries };
      },
      (v) => ({ txid: v.sent.txid, amount: v.sent.amount, syncRetries: v.syncRetries }),
    );
    expect(broadcast.sent).toMatchObject({ amount: '20000', destination: target });
    expect(await mempoolTxids()).toContain(broadcast.sent.txid);
    await page
      .getByTestId('passkey-send-done')
      .getByRole('button', { name: 'Done' })
      .click()
      .catch(() => undefined);
    aBalance = await sparkBalance(page);
  });

  // ------------------------------------------------------------------------------------------------------------------
  // 3. The own Lightning address
  // ------------------------------------------------------------------------------------------------------------------

  test('3. the official Lightning address: Settings and Receive show its state, no address (not settled)', async () => {
    test.setTimeout(300_000);
    const name = 's3-address';
    const page = a.page;
    // The own address of wallet-api is stopped; the official DFX design is integrated in the app and the package, but
    // its wallet-api side (DFXswiss/wallet-api#174, #175, #198) is not: no address is ever registered here.
    const settings = await step(
      name,
      'Settings: the Lightning address group',
      () => addressInSettings(page),
      (v) => v,
    );
    const receive = await step(
      name,
      'Receive › Lightning: the Lightning address choice',
      () => addressOnReceive(page),
      (v) => v,
    );
    addressSeen = { settings: settings.state, receive: receive.state };
    for (const place of [settings, receive]) {
      expect(['pending', 'failed', 'off']).toContain(place.state);
      if (place.state === 'pending') expect(place.text).toContain('Your Lightning address is being set up.');
      if (place.state === 'failed') expect(place.text).toContain('Your Lightning address is not available right now.');
    }
    // Both places show the same state, and neither shows an address.
    expect(receive.state).toBe(settings.state);
    expect(await page.getByTestId('passkey-lightning-address-value').count()).toBe(0);
    record(name, 'not settled', { settled: false, state: settings.state });
  });

  // ------------------------------------------------------------------------------------------------------------------
  // 4. Sign out and restore
  // ------------------------------------------------------------------------------------------------------------------

  test('4. sign out, restore with passkey A in a fresh profile: balance, history, address; passkey B sees nothing of A', async () => {
    test.setTimeout(600_000);
    const name = 's3-restore';
    const page = a.page;
    const [passkeyA] = await a.device.passkeys();
    // What A's desk shows before the sign-out is what the restore must bring back: the balance and the history entries.
    const before = await step(
      name,
      'A: the desk before the sign-out',
      async () => {
        const desk = await reloadUntil(page, 'the history of A', (text) => HISTORY_ENTRY.test(historyText2(text)));
        return {
          balance: await sparkBalance(page),
          entries: historyText2(desk).match(new RegExp(HISTORY_ENTRY, 'g')) ?? [],
        };
      },
      (v) => v,
    );
    expect(before.balance).toBeGreaterThan(0);
    await step(name, 'A: sign out (Use another passkey)', () => signOutWallet(page));

    // A browser profile of its own with passkey A imported: the virtual authenticator exports the key but not the PRF
    // secret of the credential, so the wallet's seed cannot be derived there.
    const other = await browser.newContext();
    const otherPage = await other.newPage();
    const otherDevice = await installPrfAuthenticator(otherPage);
    await otherDevice.addPasskey({ ...passkeyA, credentialId: base64(passkeyA.credentialId) });
    const imported = await step(
      name,
      'passkey A imported into a separate Chromium profile',
      async () => {
        await openWallet(otherPage);
        await otherPage.getByRole('button', { name: 'Log in' }).click();
        const refused = otherPage.getByText('This passkey did not unlock the wallet.');
        const desk = otherPage.getByRole('button', { name: 'Settings' });
        await expect(refused.or(desk).first()).toBeVisible({ timeout: 60_000 });
        return (await refused.isVisible()) ? 'not unlocked' : 'unlocked';
      },
      (v) => ({ result: v }),
    );
    record(name, 'separate profile', { result: imported });
    await other.close();

    // The fresh profile on the device that holds passkey A: every cookie and storage of the site removed.
    await freshProfileStorage(page);
    await step(
      name,
      'fresh profile: log in with passkey A',
      async () => {
        await openWallet(page);
        await page.getByRole('button', { name: 'Log in' }).click();
        await expect(page.getByRole('button', { name: 'Settings' })).toBeVisible({ timeout: 60_000 });
        await expectSparkBalance(page, before.balance, 180_000);
      },
      () => ({ balance: before.balance }),
    );
    // The restored list may hold more than before (a payment that arrived meanwhile), so it is opened in full.
    const fullHistory = async () => {
      const more = page
        .getByRole('region', { name: 'History' })
        .getByRole('button', { name: 'Show more', exact: true });
      for (let i = 0; i < 10 && (await more.isVisible().catch(() => false)); i++) await more.click();
      return flat(await page.locator('body').innerText());
    };
    const desk = await step(
      name,
      'fresh profile: history and portfolio back',
      async () => {
        for (const started = Date.now(); ;) {
          const text = await fullHistory();
          if (before.entries.every((entry) => historyText2(text).includes(entry))) return text;
          if (Date.now() - started > 180_000)
            throw new Error(`the history of A: not back after 180 s: ${historyText2(text).slice(0, 400)}`);
          await reloadData(page);
        }
      },
      (text) => ({ history: historyText2(text).slice(0, 400) }),
    );
    for (const entry of before.entries) expect(historyText2(desk)).toContain(entry);
    const address = await step(
      name,
      'fresh profile: the Lightning address state as before',
      () => addressInSettings(page),
      (v) => v,
    );
    expect(address.state).toBe(addressSeen.settings);
    expect(await page.getByTestId('passkey-lightning-address-value').count()).toBe(0);

    // Passkey B in another fresh profile
    const b = await step(name, 'B: new wallet with passkey B in its own profile', () =>
      newSparkWallet(browser, 'Stage3 B', { refusals }),
    );
    extra.push(b);
    const bDesk = flat(await b.page.locator('body').innerText());
    record(name, 'B: desk', { text: bDesk.slice(0, 300) });
    expect(await sparkBalance(b.page)).toBe(0);
    expect(bDesk).toContain('No transactions yet.');
    expect(bDesk).not.toContain('Received');
    const bAddress = await step(
      name,
      'B: no Lightning address',
      () => addressInSettings(b.page),
      (v) => v,
    );
    expect(bAddress.state).not.toBe('registered');
    expect(await b.page.getByTestId('passkey-lightning-address-value').count()).toBe(0);
  });

  // ------------------------------------------------------------------------------------------------------------------
  // 5. Passkey before every payment
  // ------------------------------------------------------------------------------------------------------------------

  test("5. passkey before every payment: asked in the click; credential B in A's session is rejected, nothing signed", async () => {
    test.setTimeout(600_000);
    const name = 's3-e6';
    const page = a.page;
    const b = extra[0];
    await page.getByRole('button', { name: 'Settings' }).click();
    const row = page.getByTestId('passkey-payment-confirmation');
    await expect(row).toBeVisible({ timeout: 30_000 });
    const sinceSwitch = a.requests.length;
    await step(name, 'switch on', async () => {
      await row.getByRole('switch').or(row.getByRole('checkbox')).or(row.getByRole('button')).first().click();
      await expect
        .poll(
          () =>
            a.requests
              .slice(sinceSwitch)
              .some(
                (e) => e.path === '/v1/wallet/payment-confirmation/setting' && e.method === 'PUT' && e.status === 200,
              ),
          { timeout: 30_000 },
        )
        .toBe(true);
    });
    await closeSettings(page);

    const payOnce = async (label: string, sats: number) => {
      await settleSparkLeaves(a.accountId, 15_000, 180_000);
      const invoice = await aliceInvoice(sats, `stage3 e6 ${label}`);
      await showOnCamera(invoice);
      // The app fetches the payment's challenge (`payment-confirmation/begin`) while the offer is shown, so the click
      // opens the prompt with nothing in between: the calls are counted from the scan on.
      const since = a.requests.length;
      await scan(page);
      const entry = page.getByTestId('passkey-spark-send-entry');
      await expect(entry).toBeVisible({ timeout: 60_000 });
      await entry.getByRole('button', { name: 'Continue', exact: true }).click();
      await readSparkOffer(page);
      // The authenticator's assertions so far: the prompt of the click adds one.
      const assertions = async () => (await a.device.passkeys()).reduce((sum, passkey) => sum + passkey.signCount, 0);
      const assertedBefore = await assertions();
      const beginBeforeClick = a.requests
        .slice(since)
        .filter((e) => e.path === '/v1/wallet/payment-confirmation/begin').length;
      await page.getByRole('button', { name: 'Confirm and send', exact: true }).click();
      const end = await sparkSendEnd(page, 120_000);
      const calls = a.requests.slice(since);
      return {
        invoice,
        end,
        begin: calls.filter((e) => e.path === '/v1/wallet/payment-confirmation/begin').map((e) => e.status),
        beginBeforeClick,
        asserted: (await assertions()) - assertedBefore,
        signatures: calls.filter((e) => /\/spark\/send\/.+\/signature$/.test(e.path)).map((e) => e.status),
        signed: calls.filter((e) => /\/spark\/send\/.+\/signature$/.test(e.path) && e.status < 300).length,
      };
    };
    // The payment, started again once after a `swap-changed` end (before any passkey or signature); the code its send
    // ended with in wallet-api, so a refusal is shown to be the passkey's and not that end.
    const pay = async (label: string, sats: number) => {
      const before = (await sparkSendFacts(a.accountId)).length;
      const result = await payWithRestart(page, a.accountId, `E6 ${label}`, () => payOnce(label, sats));
      const sends = await newSends(a.accountId, before);
      return { ...result, errorCode: sends.at(-1)?.errorCode ?? null };
    };

    const right = await step(
      name,
      'passkey A: payment of 2000 sats',
      () => pay('right', 2_000),
      (v) => ({
        outcome: v.end.outcome,
        begin: v.begin,
        beginBeforeClick: v.beginBeforeClick,
        asserted: v.asserted,
        signatures: v.signatures,
      }),
    );
    expect(right.end.outcome).toBe('published');
    expect(right.begin).toContain(200);
    expect(right.beginBeforeClick).toBeGreaterThan(0);
    expect(right.asserted).toBe(1);
    expect(right.signatures).toHaveLength(1);
    expect(right.signed).toBe(1);
    await expect.poll(() => aliceReceivedSats(right.invoice), { timeout: 60_000 }).toBe(2_000);
    await backToDesk(page);

    const [passkeyA] = await a.device.passkeys();
    const [passkeyB] = await b.device.passkeys();
    // B's key under A's credential id: the device signs A's challenge with the wrong key.
    await a.device.clear();
    await a.device.addPasskey({
      ...passkeyA,
      credentialId: base64(passkeyA.credentialId),
      privateKey: passkeyB.privateKey,
    });
    const wrongKey = await step(
      name,
      "credential B's key in A's session",
      () => pay('wrong key', 2_100),
      (v) => ({
        outcome: v.end.outcome,
        errorCode: v.errorCode,
        text: v.end.text.slice(0, 160),
        begin: v.begin,
        asserted: v.asserted,
        signatures: v.signatures,
      }),
    );
    expect(wrongKey.end.outcome).not.toBe('published');
    expect(wrongKey.errorCode).not.toBe('swap-changed');
    // wallet-api refuses the assertion (400 ChallengeInvalid): the screen says so in its own sentence.
    expect(wrongKey.end.text).toContain('Your passkey could not be verified. Nothing was sent or changed.');
    expect(wrongKey.end.text).not.toContain('Something went wrong.');
    expect(wrongKey.signatures).toContain(400);
    expect(wrongKey.begin).toContain(200);
    expect(wrongKey.signed).toBe(0);
    await page.waitForTimeout(5_000);
    expect(await aliceReceivedSats(wrongKey.invoice)).toBe(0);
    await backToDesk(page);

    // Credential B as it is: A's session finds no passkey of its account on the device.
    await a.device.clear();
    await a.device.addPasskey({ ...passkeyB, credentialId: base64(passkeyB.credentialId) });
    const wrongCredential = await step(
      name,
      "credential B in A's session",
      () => pay('wrong credential', 2_200),
      (v) => ({
        outcome: v.end.outcome,
        errorCode: v.errorCode,
        text: v.end.text.slice(0, 160),
        begin: v.begin,
        asserted: v.asserted,
        signatures: v.signatures,
      }),
    );
    expect(wrongCredential.end.outcome).not.toBe('published');
    expect(wrongCredential.errorCode).not.toBe('swap-changed');
    expect(wrongCredential.begin).toContain(200);
    expect(wrongCredential.signed).toBe(0);
    await page.waitForTimeout(5_000);
    expect(await aliceReceivedSats(wrongCredential.invoice)).toBe(0);
    await backToDesk(page);
    await a.device.clear();
    await a.device.addPasskey({ ...passkeyA, credentialId: base64(passkeyA.credentialId) });
  });
});
