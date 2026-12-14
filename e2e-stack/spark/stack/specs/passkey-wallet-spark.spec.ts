import { execFileSync } from 'node:child_process';
import { expect, test, type CDPSession, type Page } from '@playwright/test';
import { backToDesk, expectDesk, openWallet, registerWallet } from './fixtures/passkey-wallet';

/**
 * Full-Stack test for Lightning (never "E2E": the real end-to-end run is on mainnet and is released separately).
 *
 * The chain under test is DFX's own: the app's screens and the device signer of @dfx.swiss/wallet in the browser
 * (identity proof, sign policy, send check) -> wallet-api (database only) -> the sync service with its proxy signers
 * -> Breez SDK 0.28.3 -> local Spark operators and SSP -> Lightning -> Alice, a second Lightning node.
 * Nothing leaves the machine: no hosted faucet, no Breez or Lightspark service.
 *
 * One wallet, one browser page, in order: receive, send to a BOLT11 invoice, send through the destination check with
 * a BIP21 URI, "passkey before every payment" on for one send, and a declined passkey.
 */

const ALICE = process.env.ALICE ?? 'spark/stack/alice.sh';
const alice = (...args: string[]) => execFileSync('bash', [ALICE, ...args], { encoding: 'utf8' }).trim();
const aliceBalance = () => Number(alice('balance'));

const steps: Record<string, unknown>[] = [];
function record(step: string, values: Record<string, unknown>) {
  steps.push({ step, ...values });
  console.log(`STEP ${JSON.stringify({ step, ...values })}`);
}

const sats = (text: string | null) => Number((text ?? '').replace(/[^0-9]/g, ''));

async function sparkBalance(page: Page): Promise<number> {
  return sats(await page.getByTestId('passkey-spark-sats').first().textContent());
}

/** Waits until the Lightning row of the page shows `expected` sats (the hook reads the balance every 15 s). */
async function expectSparkBalance(page: Page, expected: number, timeout = 90_000) {
  await expect.poll(() => sparkBalance(page), { timeout, intervals: [500] }).toBe(expected);
}

/** Send -> Enter -> the text of a QR code -> Continue: the Lightning view opens when wallet-api says so. */
async function enterDestination(page: Page, text: string) {
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await page.getByRole('button', { name: 'Enter', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox').first().fill(text);
  await dialog.getByRole('button', { name: 'Continue', exact: true }).click();
}

/** The confirm step of a Lightning payment: returns the amount, fee and total the screen shows. */
async function readOffer(page: Page) {
  const confirm = page.getByTestId('passkey-spark-send-confirm');
  await expect(confirm).toBeVisible({ timeout: 60_000 });
  const text = (await confirm.innerText()).replace(/\s+/g, ' ');
  const pick = (label: string) => Number((text.match(new RegExp(`${label} ([0-9][0-9'’,. ]*) sats`)) ?? [])[1]?.replace(/[^0-9]/g, ''));
  return { amount: pick('Amount'), fee: pick('Fee'), total: pick('Total'), text };
}

async function expectPublished(page: Page) {
  const done = page.getByTestId('passkey-spark-send-done');
  await expect(done).toBeVisible({ timeout: 90_000 });
  await expect(done).toHaveAttribute('data-outcome', 'published');
  await expect(done.getByText('Payment sent')).toBeVisible();
  return (await done.innerText()).replace(/\s+/g, ' ');
}

test.describe.configure({ mode: 'serial' });

test.describe('Lightning in the passkey wallet, full stack on a local Spark network', () => {
  let page: Page;
  let cdp: CDPSession;
  let authenticatorId: string;
  const requests: { status: number; method: string; path: string }[] = [];
  let balance = 0;

  test.beforeAll(async ({ browser }) => {
    page = await browser.newPage();
    page.on('response', (response) => {
      const url = new URL(response.url());
      if (url.port === '3000') requests.push({ status: response.status(), method: response.request().method(), path: url.pathname });
    });
    cdp = await page.context().newCDPSession(page);
    await cdp.send('WebAuthn.enable');
    ({ authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
      options: {
        protocol: 'ctap2',
        ctap2Version: 'ctap2_1',
        transport: 'internal',
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        hasPrf: true,
        automaticPresenceSimulation: true,
      },
    }));
  });

  test.afterAll(async () => {
    console.log(`SUMMARY ${JSON.stringify(steps)}`);
    const spark = requests.filter((entry) => entry.path.startsWith('/v1/wallet/spark'));
    const routes = [...new Set(spark.map((entry) => `${entry.method} ${entry.path.replace(/[0-9a-f-]{36}/g, ':id')}`))];
    console.log(`SPARK_ROUTES ${JSON.stringify({ requests: spark.length, routes })}`);
    const other = [...new Set(requests.filter((entry) => !entry.path.startsWith('/v1/wallet/')).map((entry) => entry.path))];
    console.log(`NOT_WALLET_API ${JSON.stringify(other)}`);
    await page.close();
  });

  test('a new wallet opens its Spark session', async () => {
    const started = Date.now();
    await openWallet(page);
    await registerWallet(page, 'Full stack');
    const registered = Date.now();
    await expect(page.getByTestId('passkey-spark-sats').first()).toBeVisible({ timeout: 60_000 });
    await expectSparkBalance(page, 0);
    expect(requests.some((entry) => entry.path === '/v1/wallet/spark/identity-challenge' && entry.status === 201)).toBe(true);
    expect(requests.some((entry) => entry.path === '/v1/wallet/spark/session' && entry.status === 200)).toBe(true);
    const answered = requests.filter((entry) => /\/spark\/sign-requests\/.+\/answer$/.test(entry.path) && entry.status === 204).length;
    expect(answered).toBeGreaterThan(0);
    record('session', { registerMs: registered - started, sessionMs: Date.now() - registered, signRequestsAnswered: answered });
  });

  test('receives a Lightning payment for an invoice of 50,000 sats', async () => {
    const aliceBefore = aliceBalance();
    await page.getByRole('button', { name: 'Receive', exact: true }).click();
    const receive = page.getByTestId('passkey-spark-receive');
    await page.getByRole('button', { name: 'Lightning', exact: true }).click();
    const form = receive.getByTestId('passkey-spark-invoice-form');
    if (!(await form.isVisible().catch(() => false))) await receive.getByRole('button', { pressed: false }).first().click();
    await expect(form).toBeVisible();
    await form.getByRole('textbox').first().fill('50000');
    const created = Date.now();
    await form.getByRole('button').last().click();
    const request = receive.getByTestId('passkey-spark-receive-request');
    await expect(request).toBeVisible({ timeout: 60_000 });
    const invoice = (await request.getAttribute('aria-label')) ?? '';
    expect(invoice).toMatch(/^lnbcrt500u/);
    const ready = await receive.getByTestId('passkey-spark-receive-ready').innerText();
    const invoiceMs = Date.now() - created;

    const paying = Date.now();
    alice('pay', invoice);
    const alicePaidMs = Date.now() - paying;
    const paid = receive.getByTestId('passkey-spark-receive-paid');
    await expect(paid).toBeVisible({ timeout: 120_000 });
    const paidShownMs = Date.now() - paying;
    const paidText = (await paid.innerText()).replace(/\s+/g, ' ');
    await backToDesk(page, 'Receive');
    await expectDesk(page);
    await expectSparkBalance(page, 50_000);
    balance = 50_000;
    const desk = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
    await expect.poll(aliceBalance, { timeout: 30_000 }).toBeLessThanOrEqual(aliceBefore - 50_000);
    record('receive', {
      invoiceMs,
      alicePaidMs,
      paidShownMs,
      balanceSats: balance,
      alicePaidSats: aliceBefore - aliceBalance(),
      readyShows: ready.replace(/\s+/g, ' ').replace(invoice, '<invoice>').slice(0, 200),
      paidShows: paidText.slice(0, 200),
      deskShows: desk.slice(0, 400),
    });
  });

  test('pays a BOLT11 invoice of Alice typed into Send', async () => {
    const aliceBefore = aliceBalance();
    const invoice = alice('invoice', '10000', 'typed invoice');
    await enterDestination(page, invoice);
    const entry = page.getByTestId('passkey-spark-send-entry');
    await expect(entry).toBeVisible({ timeout: 30_000 });
    const entryText = (await entry.innerText()).replace(/\s+/g, ' ');
    const started = Date.now();
    await entry.getByRole('button', { name: 'Continue', exact: true }).click();
    const offer = await readOffer(page);
    const offerMs = Date.now() - started;
    expect(offer.amount).toBe(10_000);
    expect(offer.total).toBe(offer.amount + offer.fee);
    const confirmed = Date.now();
    await page.getByRole('button', { name: 'Confirm and send', exact: true }).click();
    const doneText = await expectPublished(page);
    const sentMs = Date.now() - confirmed;
    await expect.poll(aliceBalance, { timeout: 30_000 }).toBe(aliceBefore + 10_000);
    expect(requests.some((entry) => entry.path === '/v1/wallet/destination' && entry.status === 200)).toBe(true);
    expect(requests.some((entry) => entry.path === '/v1/wallet/payment-confirmation/begin')).toBe(false);
    await page.getByTestId('passkey-spark-send-done').getByRole('button', { name: 'Done', exact: true }).click();
    await expectDesk(page);
    balance -= offer.total;
    await expectSparkBalance(page, balance);
    record('send-bolt11', { offerMs, sentMs, amount: offer.amount, fee: offer.fee, total: offer.total, balanceSats: balance, entryShows: entryText.slice(0, 200), doneShows: doneText.slice(0, 160) });
  });

  test('pays through the destination check with a BIP21 URI that carries a Lightning invoice', async () => {
    const aliceBefore = aliceBalance();
    const invoice = alice('invoice', '7000', 'unified code');
    // An on-chain address of the wallet's own Bitcoin network next to the invoice: wallet-api must answer Lightning first.
    const address = 'bcrt1qw508d6qejxtdg4y5r3zarvary0c5xw7kygt080';
    const uri = `bitcoin:${address}?amount=0.00007&lightning=${invoice}`;
    const before = requests.length;
    await enterDestination(page, uri);
    const entry = page.getByTestId('passkey-spark-send-entry');
    await expect(entry).toBeVisible({ timeout: 30_000 });
    const answer = requests.slice(before).find((item) => item.path === '/v1/wallet/destination');
    expect(answer?.status).toBe(200);
    const started = Date.now();
    await entry.getByRole('button', { name: 'Continue', exact: true }).click();
    const offer = await readOffer(page);
    const offerMs = Date.now() - started;
    expect(offer.amount).toBe(7_000);
    const confirmed = Date.now();
    await page.getByRole('button', { name: 'Confirm and send', exact: true }).click();
    const doneText = await expectPublished(page);
    const sentMs = Date.now() - confirmed;
    await expect.poll(aliceBalance, { timeout: 30_000 }).toBe(aliceBefore + 7_000);
    await page.getByTestId('passkey-spark-send-done').getByRole('button', { name: 'Done', exact: true }).click();
    await expectDesk(page);
    balance -= offer.total;
    await expectSparkBalance(page, balance);
    record('send-bip21', { offerMs, sentMs, amount: offer.amount, fee: offer.fee, total: offer.total, balanceSats: balance, doneShows: doneText.slice(0, 160) });
  });

  test('with "passkey before every payment" on, a payment asks for the passkey', async () => {
    const aliceBefore = aliceBalance();
    await page.getByRole('button', { name: 'Settings' }).click();
    const row = page.getByTestId('passkey-payment-confirmation');
    await expect(row).toBeVisible({ timeout: 30_000 });
    const toggle = row.getByRole('switch').or(row.getByRole('checkbox')).or(row.getByRole('button')).first();
    const switching = Date.now();
    await toggle.click();
    await expect
      .poll(() => requests.some((entry) => entry.path === '/v1/wallet/payment-confirmation/setting' && entry.method === 'PUT' && entry.status === 200), { timeout: 30_000 })
      .toBe(true);
    const settingMs = Date.now() - switching;
    const rowText = (await row.innerText()).replace(/\s+/g, ' ');
    await page.keyboard.press('Escape');
    if (!(await page.getByRole('button', { name: 'Send', exact: true }).isVisible().catch(() => false))) {
      await page.getByRole('button', { name: /^(Close|Back|Done)$/ }).first().click();
    }
    await expectDesk(page);

    const invoice = alice('invoice', '5000', 'passkey payment');
    await enterDestination(page, invoice);
    const entry = page.getByTestId('passkey-spark-send-entry');
    await expect(entry).toBeVisible({ timeout: 30_000 });
    await entry.getByRole('button', { name: 'Continue', exact: true }).click();
    const offer = await readOffer(page);
    const before = requests.length;
    const confirmed = Date.now();
    await page.getByRole('button', { name: 'Confirm and send', exact: true }).click();
    const doneText = await expectPublished(page);
    const sentMs = Date.now() - confirmed;
    const since = requests.slice(before);
    expect(since.some((entry) => entry.path === '/v1/wallet/payment-confirmation/begin' && entry.status === 200)).toBe(true);
    await expect.poll(aliceBalance, { timeout: 30_000 }).toBe(aliceBefore + 5_000);
    await page.getByTestId('passkey-spark-send-done').getByRole('button', { name: 'Done', exact: true }).click();
    await expectDesk(page);
    balance -= offer.total;
    await expectSparkBalance(page, balance);
    record('send-passkey', { settingMs, sentMs, amount: offer.amount, fee: offer.fee, total: offer.total, balanceSats: balance, settingShows: rowText.slice(0, 160), doneShows: doneText.slice(0, 160) });
  });

  test('a declined passkey sends nothing', async () => {
    const aliceBefore = aliceBalance();
    const invoice = alice('invoice', '3000', 'declined payment');
    await enterDestination(page, invoice);
    const entry = page.getByTestId('passkey-spark-send-entry');
    await expect(entry).toBeVisible({ timeout: 30_000 });
    await entry.getByRole('button', { name: 'Continue', exact: true }).click();
    await readOffer(page);
    // The person at the device does not pass the user verification.
    await cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: false });
    const before = requests.length;
    const confirmed = Date.now();
    await page.getByRole('button', { name: 'Confirm and send', exact: true }).click();
    const failed = page.getByTestId('passkey-spark-send-failed');
    await expect(failed).toBeVisible({ timeout: 90_000 });
    const failedMs = Date.now() - confirmed;
    const failedText = (await failed.innerText()).replace(/\s+/g, ' ');
    const since = requests.slice(before);
    expect(since.some((entry) => /\/spark\/send\/.+\/signature$/.test(entry.path) && entry.status < 300)).toBe(false);
    await page.waitForTimeout(5_000);
    expect(aliceBalance()).toBe(aliceBefore);
    record('declined', { failedMs, aliceReceivedSats: aliceBalance() - aliceBefore, failedShows: failedText.slice(0, 200), signaturePosts: since.filter((entry) => /\/signature$/.test(entry.path)).length });
  });
});
