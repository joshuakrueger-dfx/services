/**
 * Full-Stack test for Lightning in the passkey wallet (never "E2E": the real end-to-end run is on mainnet and is
 * released separately). It runs only in the project `spark`, which exists only when the stack was started with the
 * local Spark network (`E2E_SPARK=1 npm run e2e:stack -- --project=spark`, compose.spark.yml); the default harness
 * run does not run it and starts no Spark service.
 *
 * The chain under test is DFX's own: the app's screens and the device signer of @dfx.swiss/wallet in Chromium
 * (passkey with PRF from the virtual authenticator, identity proof, sign policy, send check) -> front-api ->
 * wallet-api (database only) -> its sync service with the proxy signers (every signer call is a sign request the
 * browser answers) -> Breez SDK -> three local Spark operators and a Spark service provider -> Lightning -> Alice,
 * a second Lightning node with a channel to the provider's node (fixtures/spark.ts). Prices come from the harness's
 * price mock. Nothing leaves the sandbox network: no hosted faucet, no Breez or Lightspark service.
 *
 * Owns no route: the /wallet routes are claimed by auth.spec.ts.
 *
 * One wallet on one page, in order: a new wallet opens its Spark session; it receives a Lightning payment for an
 * invoice; it pays an invoice of Alice typed into Send; it pays through the destination check with a BIP21 URI that
 * carries a Lightning invoice; it pays an invoice without amount with an amount in fiat; with "passkey before every
 * payment" on a payment asks for the passkey; a declined passkey sends nothing. Every step prints its numbers
 * (`STEP {...}`: times, fees, what the screen showed) for the measured tables of spark/README.md.
 *
 * Not covered here: see spark/README.md, "What is real, what is not".
 */

import type { Page } from '@playwright/test';
import { expect, isolateFromExternalHosts, test } from './fixtures';
import {
  backToDesk,
  expectDesk,
  installPrfAuthenticator,
  openWallet,
  registerWallet,
  type VirtualPasskeyDevice,
} from './fixtures/passkey-wallet';
import { aliceBalance, aliceInvoice, alicePay } from './fixtures/spark';

/** BTC prices of the harness's price mock (images/price-mock/server.mjs). */
const PRICES: Record<string, number> = { CHF: 72514.31, EUR: 77810.2, USD: 90233.5 };

const steps: Record<string, unknown>[] = [];
function record(step: string, values: Record<string, unknown>) {
  steps.push({ step, ...values });
  console.log(`STEP ${JSON.stringify({ step, ...values })}`);
}

const flat = (text: string) => text.replace(/\s+/g, ' ').trim();
const sats = (text: string | null) => Number((text ?? '').replace(/[^0-9]/g, ''));

async function sparkBalance(page: Page): Promise<number> {
  return sats(await page.getByTestId('passkey-spark-sats').first().textContent());
}

/** Waits until the Lightning row of the desk shows `expected` sats (the wallet reads its balance every few seconds). */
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

/** The confirm step of a Lightning payment: the amount, fee and total the screen shows, and its whole text. */
async function readOffer(page: Page) {
  const confirm = page.getByTestId('passkey-spark-send-confirm');
  await expect(confirm).toBeVisible({ timeout: 60_000 });
  const text = flat(await confirm.innerText());
  const pick = (label: string) =>
    Number((text.match(new RegExp(`${label} ([0-9][0-9'’,. ]*) sats`)) ?? [])[1]?.replace(/[^0-9]/g, ''));
  return { amount: pick('Amount'), fee: pick('Fee'), total: pick('Total'), text };
}

async function expectPublished(page: Page) {
  const done = page.getByTestId('passkey-spark-send-done');
  await expect(done).toBeVisible({ timeout: 90_000 });
  await expect(done).toHaveAttribute('data-outcome', 'published');
  await expect(done.getByText('Payment sent')).toBeVisible();
  return flat(await done.innerText());
}

test.describe.configure({ mode: 'serial' });

test.describe('Lightning in the passkey wallet, full stack on a local Spark network', () => {
  let page: Page;
  let device: VirtualPasskeyDevice;
  const requests: { status: number; method: string; path: string }[] = [];
  let balance = 0;

  test.beforeAll(async ({ browser }) => {
    page = await browser.newPage();
    await isolateFromExternalHosts(page);
    page.on('response', (response) => {
      const url = new URL(response.url());
      // The app's one API address: front-api behind the forwarder of the tests container.
      if (url.port === '3000') {
        requests.push({ status: response.status(), method: response.request().method(), path: url.pathname });
      }
    });
    device = await installPrfAuthenticator(page);
  });

  test.afterAll(async () => {
    console.log(`SUMMARY ${JSON.stringify(steps)}`);
    const spark = requests.filter((entry) => entry.path.startsWith('/v1/wallet/spark'));
    const routes = [...new Set(spark.map((entry) => `${entry.method} ${entry.path.replace(/[0-9a-f-]{36}/g, ':id')}`))];
    console.log(`SPARK_ROUTES ${JSON.stringify({ requests: spark.length, routes })}`);
    const other = [
      ...new Set(requests.filter((entry) => !entry.path.startsWith('/v1/wallet/')).map((entry) => entry.path)),
    ];
    console.log(`NOT_WALLET_API ${JSON.stringify(other)}`);
    await page.close();
  });

  test('a new wallet opens its Spark session', async () => {
    const started = Date.now();
    await openWallet(page);
    await registerWallet(page, 'Full stack');
    const registered = Date.now();
    await expect(page.getByTestId('passkey-spark-sats').first()).toBeVisible({ timeout: 120_000 });
    await expectSparkBalance(page, 0);
    expect(requests.some((entry) => entry.path === '/v1/wallet/spark/identity-challenge' && entry.status === 201)).toBe(
      true,
    );
    expect(requests.some((entry) => entry.path === '/v1/wallet/spark/session' && entry.status === 200)).toBe(true);
    const answered = requests.filter(
      (entry) => /\/spark\/sign-requests\/.+\/answer$/.test(entry.path) && entry.status === 204,
    ).length;
    expect(answered).toBeGreaterThan(0);
    // The public routes of the app shell are answered by front-api and the DFX API, not by wallet-api.
    expect(requests.some((entry) => entry.path === '/v1/asset' && entry.status === 200)).toBe(true);
    record('session', {
      registerMs: registered - started,
      sessionMs: Date.now() - registered,
      signRequestsAnswered: answered,
    });
  });

  test('receives a Lightning payment for an invoice of 50,000 sats', async () => {
    const aliceBefore = await aliceBalance();
    await page.getByRole('button', { name: 'Receive', exact: true }).click();
    const receive = page.getByTestId('passkey-spark-receive');
    await page.getByRole('button', { name: 'Lightning', exact: true }).click();
    const form = receive.getByTestId('passkey-spark-invoice-form');
    if (!(await form.isVisible().catch(() => false))) {
      await receive.getByRole('button', { pressed: false }).first().click();
    }
    await expect(form).toBeVisible();
    await form.getByRole('textbox').first().fill('50000');
    const created = Date.now();
    await form.getByRole('button').last().click();
    const request = receive.getByTestId('passkey-spark-receive-request');
    await expect(request).toBeVisible({ timeout: 60_000 });
    const invoice = (await request.getAttribute('aria-label')) ?? '';
    expect(invoice).toMatch(/^lnbcrt500u/);
    const ready = flat(await receive.getByTestId('passkey-spark-receive-ready').innerText());
    const invoiceMs = Date.now() - created;

    const paying = Date.now();
    await alicePay(invoice);
    const alicePaidMs = Date.now() - paying;
    const paid = receive.getByTestId('passkey-spark-receive-paid');
    await expect(paid).toBeVisible({ timeout: 120_000 });
    const paidShownMs = Date.now() - paying;
    const paidText = flat(await paid.innerText());
    await backToDesk(page, 'Receive');
    await expectDesk(page);
    await expectSparkBalance(page, 50_000);
    balance = 50_000;
    // The fiat value of the balance is wallet-api's, from the price mock's price of the display currency.
    const fiat = page.getByTestId('passkey-spark-fiat').first();
    await expect(fiat).toBeVisible({ timeout: 60_000 });
    const fiatText = flat(await fiat.innerText());
    const desk = flat(await page.locator('body').innerText());
    await expect.poll(aliceBalance, { timeout: 30_000 }).toBeLessThanOrEqual(aliceBefore - 50_000);
    record('receive', {
      invoiceMs,
      alicePaidMs,
      paidShownMs,
      balanceSats: balance,
      balanceFiatShows: fiatText,
      alicePaidSats: aliceBefore - (await aliceBalance()),
      readyShows: ready.replace(invoice, '<invoice>').slice(0, 200),
      paidShows: paidText.slice(0, 200),
      deskShows: desk.slice(0, 500),
    });
  });

  test('pays a BOLT11 invoice of Alice typed into Send', async () => {
    const aliceBefore = await aliceBalance();
    const invoice = await aliceInvoice(10_000, 'typed invoice');
    await enterDestination(page, invoice);
    const entry = page.getByTestId('passkey-spark-send-entry');
    await expect(entry).toBeVisible({ timeout: 30_000 });
    const entryText = flat(await entry.innerText());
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
    expect(requests.some((item) => item.path === '/v1/wallet/destination' && item.status === 200)).toBe(true);
    expect(requests.some((item) => item.path === '/v1/wallet/payment-confirmation/begin')).toBe(false);
    await page.getByTestId('passkey-spark-send-done').getByRole('button', { name: 'Done', exact: true }).click();
    await expectDesk(page);
    balance -= offer.total;
    await expectSparkBalance(page, balance);
    record('send-bolt11', {
      offerMs,
      sentMs,
      amount: offer.amount,
      fee: offer.fee,
      total: offer.total,
      balanceSats: balance,
      entryShows: entryText.slice(0, 200),
      doneShows: doneText.slice(0, 160),
    });
  });

  test('pays through the destination check with a BIP21 URI that carries a Lightning invoice', async () => {
    const aliceBefore = await aliceBalance();
    const invoice = await aliceInvoice(7_000, 'unified code');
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
    record('send-bip21', {
      offerMs,
      sentMs,
      amount: offer.amount,
      fee: offer.fee,
      total: offer.total,
      balanceSats: balance,
      doneShows: doneText.slice(0, 160),
    });
  });

  test('pays an invoice without amount with an amount in fiat, at the price of the price source', async () => {
    const aliceBefore = await aliceBalance();
    // The fiat value of the balance on the desk, in the display currency.
    const fiatBefore = flat(await page.getByTestId('passkey-spark-fiat').first().innerText());
    const invoice = await aliceInvoice(undefined, 'amount in fiat');
    await enterDestination(page, invoice);
    const entry = page.getByTestId('passkey-spark-send-entry');
    await expect(entry).toBeVisible({ timeout: 30_000 });
    // Two units are offered while wallet-api names a price of the display currency: sats and that currency.
    const units = entry.locator('button[aria-pressed="false"]');
    await expect(units).toHaveCount(1, { timeout: 30_000 });
    const currency = flat(await units.first().innerText());
    expect(Object.keys(PRICES)).toContain(currency);
    await units.first().click();
    await entry.getByRole('textbox').first().fill('5');
    const started = Date.now();
    await entry.getByRole('button', { name: 'Continue', exact: true }).click();
    const offer = await readOffer(page);
    const offerMs = Date.now() - started;
    // 5 units of the currency at the price mock's price, in whole sats (wallet-api's own rounding, within one sat).
    const expected = (5 / PRICES[currency]) * 100_000_000;
    expect(Math.abs(offer.amount - expected)).toBeLessThanOrEqual(1);
    expect(offer.total).toBe(offer.amount + offer.fee);
    expect(offer.text).toContain(`Amount you entered 5.00 ${currency}`);
    expect(offer.text).toContain(`Price of 1 BTC ${PRICES[currency]} ${currency}`);
    const confirmed = Date.now();
    await page.getByRole('button', { name: 'Confirm and send', exact: true }).click();
    const doneText = await expectPublished(page);
    const sentMs = Date.now() - confirmed;
    await expect.poll(aliceBalance, { timeout: 30_000 }).toBe(aliceBefore + offer.amount);
    await page.getByTestId('passkey-spark-send-done').getByRole('button', { name: 'Done', exact: true }).click();
    await expectDesk(page);
    balance -= offer.total;
    await expectSparkBalance(page, balance);
    const fiatAfter = flat(await page.getByTestId('passkey-spark-fiat').first().innerText());
    record('send-fiat', {
      offerMs,
      sentMs,
      currency,
      enteredFiat: 5,
      amount: offer.amount,
      fee: offer.fee,
      total: offer.total,
      balanceSats: balance,
      balanceFiatBefore: fiatBefore,
      balanceFiatAfter: fiatAfter,
      offerShows: offer.text.slice(0, 300),
      doneShows: doneText.slice(0, 160),
    });
  });

  test('with "passkey before every payment" on, a payment asks for the passkey', async () => {
    const aliceBefore = await aliceBalance();
    await page.getByRole('button', { name: 'Settings' }).click();
    const row = page.getByTestId('passkey-payment-confirmation');
    await expect(row).toBeVisible({ timeout: 30_000 });
    const toggle = row.getByRole('switch').or(row.getByRole('checkbox')).or(row.getByRole('button')).first();
    const switching = Date.now();
    await toggle.click();
    await expect
      .poll(
        () =>
          requests.some(
            (entry) =>
              entry.path === '/v1/wallet/payment-confirmation/setting' &&
              entry.method === 'PUT' &&
              entry.status === 200,
          ),
        { timeout: 30_000 },
      )
      .toBe(true);
    const settingMs = Date.now() - switching;
    const rowText = flat(await row.innerText());
    await page.keyboard.press('Escape');
    if (
      !(await page
        .getByRole('button', { name: 'Send', exact: true })
        .isVisible()
        .catch(() => false))
    ) {
      await page
        .getByRole('button', { name: /^(Close|Back|Done)$/ })
        .first()
        .click();
    }
    await expectDesk(page);

    const invoice = await aliceInvoice(5_000, 'passkey payment');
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
    expect(since.some((entry) => entry.path === '/v1/wallet/payment-confirmation/begin' && entry.status === 200)).toBe(
      true,
    );
    await expect.poll(aliceBalance, { timeout: 30_000 }).toBe(aliceBefore + 5_000);
    await page.getByTestId('passkey-spark-send-done').getByRole('button', { name: 'Done', exact: true }).click();
    await expectDesk(page);
    balance -= offer.total;
    await expectSparkBalance(page, balance);
    record('send-passkey', {
      settingMs,
      sentMs,
      amount: offer.amount,
      fee: offer.fee,
      total: offer.total,
      balanceSats: balance,
      settingShows: rowText.slice(0, 160),
      doneShows: doneText.slice(0, 160),
    });
  });

  test('a declined passkey sends nothing', async () => {
    const aliceBefore = await aliceBalance();
    const invoice = await aliceInvoice(3_000, 'declined payment');
    await enterDestination(page, invoice);
    const entry = page.getByTestId('passkey-spark-send-entry');
    await expect(entry).toBeVisible({ timeout: 30_000 });
    await entry.getByRole('button', { name: 'Continue', exact: true }).click();
    await readOffer(page);
    // The person at the device does not pass the user verification.
    await device.setUserVerified(false);
    const before = requests.length;
    const confirmed = Date.now();
    try {
      await page.getByRole('button', { name: 'Confirm and send', exact: true }).click();
      const failed = page.getByTestId('passkey-spark-send-failed');
      await expect(failed).toBeVisible({ timeout: 90_000 });
      const failedMs = Date.now() - confirmed;
      const failedText = flat(await failed.innerText());
      const since = requests.slice(before);
      expect(since.some((entry) => /\/spark\/send\/.+\/signature$/.test(entry.path) && entry.status < 300)).toBe(false);
      await page.waitForTimeout(5_000);
      expect(await aliceBalance()).toBe(aliceBefore);
      record('declined', {
        failedMs,
        aliceReceivedSats: (await aliceBalance()) - aliceBefore,
        failedShows: failedText.slice(0, 200),
        signaturePosts: since.filter((entry) => /\/signature$/.test(entry.path)).length,
      });
    } finally {
      await device.setUserVerified(true);
    }
  });
});
