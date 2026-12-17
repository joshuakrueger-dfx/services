/**
 * Full-Stack test for Lightning (never "E2E"), stage 2: scan to pay on the screens of the passkey wallet. Runs in the
 * project `spark-cases` of a run with the local Spark network (spark/README.md, "Scan to pay").
 *
 * Owns no route.
 *
 * The chain: a payment link with an amount, created through the local DFX API's own routes (POST /v1/paymentLink) ->
 * its QR code rendered as a PNG image -> the image played as the camera (Chromium's fake capture device,
 * fixtures/qr-camera.ts) -> the app's real camera scan path -> wallet-api's destination check -> its lookup, which the
 * sync service resolves at the local DFX API (pay request, quote, callback with the invoice) -> the merchant
 * confirmation of the app with what the device checked (merchant, fiat and sats, fee) -> the passkey -> Spark pays the
 * invoice of the DFX API -> the DFX API sees it paid and books it, and marks exactly this payment completed. The DFX
 * API's Lightning side is Alice's node (spark/patches/api-loc-lightning-node.patch): the API's own Spark wallet is
 * pinned to mainnet, and on the one local SSP its invoice would be one the SSP's node pays to itself (README).
 *
 * The Lightning address and the plain LNURL-pay are a merchant of Alice (spark/images/alice): the DFX API has no
 * Lightning-address route. Each case prints `CASE {...}` lines with the time of each step and, for a payment link,
 * the state of its payment in the DFX API at that step (`PL` facts: payment, quotes, activations, pay-ins).
 */

import type { Browser, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import {
  alicePayment,
  describeRefusals,
  expectSparkBalance,
  keepWalletAwake,
  leaveSparkSend,
  newSparkWallet,
  receiveFromAlice,
  settleSparkLeaves,
  sparkSendFacts,
  type DeviceRefusal,
  type SparkWalletPage,
} from './fixtures/spark';
import { queryOne } from './fixtures/db';
import { waitFor } from './fixtures/wallet-api';
import {
  scanCameraArgs,
  backToDesk,
  cancelPayment,
  confirmMerchant,
  lastMerchantInvoice,
  linkPayments,
  lnurlEncode,
  lookupEnd,
  merchantShown,
  newMerchant,
  newPayment,
  newPaymentLink,
  newSends,
  pl,
  qrText,
  record,
  scan,
  setLinkBlockchains,
  showOnCamera,
  step,
  uid,
  type Merchant,
} from './fixtures/scan-to-pay';

// ---------------------------------------------------------------------------------------------------------------------
test.use({ launchOptions: { args: scanCameraArgs() } });

test.describe.configure({ mode: 'default' });

test.describe('Scan to pay, full stack: a payment link of the local DFX API, Lightning addresses and LNURL-pay', () => {
  let browser: Browser;
  let w: SparkWalletPage;
  let merchant: Merchant;
  const refusals: DeviceRefusal[] = [];
  const awake: (() => void)[] = [];

  test.beforeAll(async ({ browser: shared }) => {
    test.setTimeout(900_000);
    browser = shared;
    w = await step('scan-setup', 'wallet: new wallet with its Spark session', () =>
      newSparkWallet(browser, 'Scan payer', { refusals }),
    );
    awake.push(keepWalletAwake(w.page));
    await step('scan-setup', 'wallet: receive 200000 sats from Alice', () => receiveFromAlice(w.page, 200_000));
    await expectSparkBalance(w.page, 200_000);
    await step(
      'scan-setup',
      'wallet: leaves settled',
      () => settleSparkLeaves(w.accountId),
      (v) => ({
        leaves: v.length,
      }),
    );
    merchant = await step('scan-setup', 'DFX API: merchant with a Lightning route', () => newMerchant('scanpay'));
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
      `REFUSED-SUMMARY ${JSON.stringify({ set: 'scan-to-pay', total: described.length, byMethodJobReason: counts })}`,
    );
    await w?.context.close().catch(() => undefined);
  });

  test.afterEach(async () => {
    await backToDesk(w.page).catch(() => undefined);
  });

  test('payment link with an amount: scanned from its QR image, merchant, fiat, sats and fee shown, paid once, completed in the DFX API', async () => {
    test.setTimeout(600_000);
    const name = 'pl-pay';
    const sendsBefore = (await sparkSendFacts(w.accountId)).length;
    const link = await step(name, 'DFX API: payment link with 10.00 CHF created', () =>
      newPaymentLink(merchant, 'pay', 10),
    );
    record(name, 'created', { link: uid(link), qr: qrText(link), ...(await pl(uid(link))) });
    const image = await step(name, 'QR image of the link shown to the camera', () => showOnCamera(qrText(link)));
    record(name, 'image', image);
    await step(
      name,
      'scan: camera to the merchant confirmation',
      async () => {
        await scan(w.page);
        return lookupEnd(w.page);
      },
      async (end) => ({ view: end.view, ...(await pl(uid(link))) }),
    );
    const shown = await step(
      name,
      'merchant confirmation: amount, fee and total prepared',
      () => merchantShown(w.page),
      async (s) => ({
        merchant: s.merchant,
        fiat: s.fiat,
        amountSats: s.amountSats,
        fee: s.fee,
        total: s.total,
        ...(await pl(uid(link))),
      }),
    );
    expect(shown.merchant).toMatch(/ - CHF 10(\.00)?$/);
    expect(shown.fiat ?? shown.text).toMatch(/CHF ?10\.00|10\.00 ?CHF/);
    expect(shown.amountSats).toBeGreaterThan(0);
    expect(shown.total).toBe(shown.amountSats + shown.fee);
    const quoteInvoice = await queryOne<{ paymentRequest: string; amount: number }>(
      `SELECT a."paymentRequest", a.amount FROM payment_activation a JOIN payment_link_payment p ON p.id = a."paymentId"
       JOIN payment_link l ON l.id = p."linkId" WHERE l."uniqueId" = $1 AND a.method = 'Lightning' ORDER BY a.id DESC LIMIT 1`,
      [uid(link)],
    );
    expect(quoteInvoice, 'the DFX API issued the Lightning invoice of the quote').toBeTruthy();
    record(name, 'invoice issued', { activationBtc: Number(quoteInvoice!.amount), ...(await pl(uid(link))) });
    const end = await step(
      name,
      'confirm with the passkey until the end',
      () => confirmMerchant(w.page),
      async (e) => ({ outcome: e.outcome, text: e.text.slice(0, 160), ...(await pl(uid(link))) }),
    );
    expect(end.outcome).toBe('published');
    expect(end.text).toContain('Paid to');
    // Alice's node, the DFX API's Lightning side here, received exactly the invoice's amount.
    const received = await step(
      name,
      'the invoice of the DFX API paid at its node',
      () =>
        waitFor(
          'the invoice to be paid',
          () => alicePayment(quoteInvoice!.paymentRequest),
          (p) => p.found && p.status === 'SUCCEEDED',
          120_000,
        ),
      (p) => ({ sats: p.found ? p.sats : null }),
    );
    expect(received.found && received.sats).toBe(shown.amountSats);
    const completed = await step(
      name,
      'DFX API: payment completed',
      () =>
        waitFor(
          'the payment to be completed',
          () => linkPayments(uid(link)),
          (rows) => rows.at(-1)?.payment === 'Completed',
          180_000,
        ),
      async () => pl(uid(link)),
    );
    const payment = completed.at(-1)!;
    expect(payment.payment).toBe('Completed');
    expect(payment.payIns).toHaveLength(1);
    expect(await newSends(w.accountId, sendsBefore)).toEqual([
      expect.objectContaining({ status: 'published', amountSat: shown.amountSats }),
    ]);
  });

  test('payment link whose payment expired: nothing is offered and nothing is paid', async () => {
    test.setTimeout(400_000);
    const name = 'pl-expired';
    const sendsBefore = (await sparkSendFacts(w.accountId)).length;
    const link = await step(name, 'DFX API: payment link with 5.00 CHF, valid for 20 s', () =>
      newPaymentLink(merchant, 'expired', 5, new Date(Date.now() + 20_000)),
    );
    record(name, 'created', { link: uid(link), ...(await pl(uid(link))) });
    await step(
      name,
      'DFX API: the payment expired',
      () =>
        waitFor(
          'the payment to expire',
          () => linkPayments(uid(link)),
          (rows) => rows.at(-1)?.payment === 'Expired',
          240_000,
        ),
      async () => pl(uid(link)),
    ).catch(async () => record(name, 'still not expired after 240 s', await pl(uid(link))));
    await showOnCamera(qrText(link));
    const end = await step(
      name,
      'scan: what the screen says',
      async () => {
        await scan(w.page);
        return lookupEnd(w.page);
      },
      async (e) => ({ view: e.view, code: e.code, text: e.text.slice(0, 220), ...(await pl(uid(link))) }),
    );
    expect(['passkey-spark-lookup-failed', 'passkey-spark-lookup-error']).toContain(end.view);
    await expect(w.page.getByRole('button', { name: 'Confirm and send', exact: true })).toHaveCount(0);
    expect(await newSends(w.accountId, sendsBefore)).toEqual([]);
  });

  test('amount changed by the merchant: the new amount is shown before anything is paid, and that payment completes', async () => {
    test.setTimeout(900_000);
    const name = 'pl-amount-changed';
    const sendsBefore = (await sparkSendFacts(w.accountId)).length;
    const link = await step(name, 'DFX API: payment link with 10.00 CHF', () =>
      newPaymentLink(merchant, 'changed', 10),
    );
    await showOnCamera(qrText(link));
    await step(
      name,
      'scan: camera to the merchant confirmation',
      async () => {
        await scan(w.page);
        return lookupEnd(w.page);
      },
      async (e) => ({ view: e.view, ...(await pl(uid(link))) }),
    );
    const first = await step(
      name,
      'merchant confirmation of 10.00 CHF',
      () => merchantShown(w.page),
      async (s) => ({ amountSats: s.amountSats, fee: s.fee, fiat: s.fiat, ...(await pl(uid(link))) }),
    );
    await step(
      name,
      'merchant: cancels the payment and asks 12.50 CHF',
      async () => {
        await cancelPayment(merchant, link.id);
        return newPayment(merchant, link.id, 12.5);
      },
      async () => pl(uid(link)),
    );
    // The offer the user sees stays the one of the old quote until it runs out; then only a new invoice goes on.
    const renew = w.page
      .getByTestId('passkey-spark-merchant-confirm')
      .getByRole('button', { name: 'Get a new invoice', exact: true });
    await step(
      name,
      'the offer runs out (quote expiry of the DFX API)',
      () => expect(renew).toBeVisible({ timeout: 420_000 }),
      async () => pl(uid(link)),
    );
    await renew.click();
    const changed = await step(
      name,
      'new invoice: the screen says the amount changed',
      () => lookupEnd(w.page),
      async (e) => ({ view: e.view, code: e.code, text: e.text.slice(0, 200), ...(await pl(uid(link))) }),
    );
    expect(changed.code).toBe('amountChanged');
    expect(
      await newSends(w.accountId, sendsBefore).then((rows) => rows.filter((r) => r.status === 'published')),
    ).toEqual([]);
    await w.page.getByRole('button', { name: 'Show the new amount', exact: true }).click();
    const second = await step(
      name,
      'merchant confirmation of 12.50 CHF',
      () => merchantShown(w.page),
      async (s) => ({ amountSats: s.amountSats, fee: s.fee, fiat: s.fiat, ...(await pl(uid(link))) }),
    );
    expect(second.merchant).toMatch(/ - CHF 12\.5(0)?$/);
    expect(second.amountSats).toBeGreaterThan(first.amountSats);
    const end = await step(
      name,
      'confirm with the passkey until the end',
      () => confirmMerchant(w.page),
      async (e) => ({ outcome: e.outcome, ...(await pl(uid(link))) }),
    );
    expect(end.outcome).toBe('published');
    const rows = await step(
      name,
      'DFX API: the new payment completed, the old one cancelled',
      () =>
        waitFor(
          'the new payment to be completed',
          () => linkPayments(uid(link)),
          (r) => r.at(-1)?.payment === 'Completed',
          180_000,
        ),
      async () => pl(uid(link)),
    );
    expect(rows.map((r) => r.payment)).toEqual(['Cancelled', 'Completed']);
    expect(rows[0].payIns).toEqual([]);
    expect(await newSends(w.accountId, sendsBefore).then((r) => r.filter((s) => s.status === 'published'))).toEqual([
      expect.objectContaining({ amountSat: second.amountSats }),
    ]);
  });

  test('a payment link without Lightning: the screen says it is not supported', async () => {
    test.setTimeout(300_000);
    const name = 'pl-no-lightning';
    const sendsBefore = (await sparkSendFacts(w.accountId)).length;
    const link = await step(name, 'DFX API: payment link with 10.00 CHF', () =>
      newPaymentLink(merchant, 'nolightning', 10),
    );
    // The merchant offers the link on Ethereum only (PUT /v1/paymentLink config.blockchains, its own setting).
    await step(
      name,
      'merchant: link on Ethereum only',
      () => setLinkBlockchains(merchant, link.id, ['Ethereum']),
      async () => pl(uid(link)),
    );
    await showOnCamera(qrText(link));
    const end = await step(
      name,
      'scan: what the screen says',
      async () => {
        await scan(w.page);
        return lookupEnd(w.page);
      },
      async (e) => ({ view: e.view, code: e.code, text: e.text.slice(0, 220), ...(await pl(uid(link))) }),
    );
    expect(end.text).toContain('This payment request is not supported');
    expect(end.code).toBe('noLightning');
    expect(await newSends(w.accountId, sendsBefore)).toEqual([]);
  });

  test('an LNURL-pay over plain http: refused before anything is looked up, nothing paid', async () => {
    test.setTimeout(240_000);
    const name = 'host-not-listed';
    const sendsBefore = (await sparkSendFacts(w.accountId)).length;
    // Since owner decision D2 a third-party server over https is paid; one over http stays refused (hostNotAllowed).
    const code = lnurlEncode('http://shop.not-listed.e2e.test/lnurlp/plain');
    await showOnCamera(code);
    const end = await step(
      name,
      'scan: what the screen says',
      async () => {
        await scan(w.page);
        return lookupEnd(w.page);
      },
      (e) => ({ view: e.view, code: e.code, text: e.text.slice(0, 220) }),
    );
    // wallet-api refuses it in the destination check (DestinationUnsupported, reason hostNotAllowed), and the app shows
    // wallet-api's sentence for that reason, not the one of a kind of destination the wallet cannot pay yet.
    expect(end.text).toContain('This payment request leads to a server the wallet does not pay.');
    expect(end.text).not.toContain('yet');
    expect(await newSends(w.accountId, sendsBefore)).toEqual([]);
  });

  test('a Lightning address of a third-party server that does not answer the wallet: not reached, nothing paid', async () => {
    test.setTimeout(240_000);
    const name = 'address-not-listed';
    const sendsBefore = (await sparkSendFacts(w.accountId)).length;
    // Owner decision D2: the device asks the server itself. This host gives the browser no usable answer (the harness
    // answers every host outside the stack with an empty page without CORS).
    await showOnCamera('shop@not-listed.e2e.test');
    const end = await step(
      name,
      'scan: what the screen says',
      async () => {
        await scan(w.page);
        return lookupEnd(w.page);
      },
      (e) => ({ view: e.view, code: e.code, text: e.text.slice(0, 220) }),
    );
    expect(end.view).toBe('passkey-spark-device-error');
    expect(end.text).toContain("The wallet could not reach the receiver's server.");
    expect(end.text).toContain('Nothing was paid.');
    expect(await newSends(w.accountId, sendsBefore)).toEqual([]);
  });

  test('a Lightning address (merchant of Alice, a third-party server the device asks itself): amount asked, merchant shown, paid once', async () => {
    test.setTimeout(300_000);
    const name = 'lightning-address';
    const sendsBefore = (await sparkSendFacts(w.accountId)).length;
    await showOnCamera('shop@merchant.e2e.test');
    await step(
      name,
      'scan: the amount is asked',
      async () => {
        await scan(w.page);
        return lookupEnd(w.page);
      },
      (e) => ({ view: e.view, text: e.text.slice(0, 160) }),
    );
    const form = w.page.getByTestId(/^passkey-spark-(lookup|device)-amount$/);
    await expect(form).toBeVisible();
    await form.getByRole('textbox').fill('1500');
    await form.getByRole('button', { name: 'Continue', exact: true }).click();
    const shown = await step(
      name,
      'merchant confirmation',
      () => merchantShown(w.page),
      (s) => ({
        merchant: s.merchant,
        amountSats: s.amountSats,
        fee: s.fee,
        total: s.total,
      }),
    );
    expect(shown.merchant).toBe('Payment to shop@merchant.e2e.test');
    expect(shown.amountSats).toBe(1500);
    const end = await step(
      name,
      'confirm with the passkey until the end',
      () => confirmMerchant(w.page),
      (e) => ({ outcome: e.outcome }),
    );
    expect(end.outcome).toBe('published');
    const invoice = await lastMerchantInvoice('shop');
    const paid = await waitFor(
      'the merchant invoice to be paid',
      () => alicePayment(invoice),
      (p) => p.found && p.status === 'SUCCEEDED',
      120_000,
    );
    record(name, 'paid at the merchant', { sats: paid.found ? paid.sats : null });
    expect(paid.found && paid.sats).toBe(1500);
    expect(await newSends(w.accountId, sendsBefore)).toEqual([
      expect.objectContaining({ status: 'published', amountSat: 1500 }),
    ]);
  });

  test('a plain LNURL-pay (merchant of Alice, a third-party server the device asks itself): amount asked, paid once', async () => {
    test.setTimeout(300_000);
    const name = 'lnurl-pay';
    const sendsBefore = (await sparkSendFacts(w.accountId)).length;
    await showOnCamera(lnurlEncode('https://merchant.e2e.test/lnurlp/plain'));
    await step(
      name,
      'scan: the amount is asked',
      async () => {
        await scan(w.page);
        return lookupEnd(w.page);
      },
      (e) => ({ view: e.view, text: e.text.slice(0, 160) }),
    );
    const form = w.page.getByTestId(/^passkey-spark-(lookup|device)-amount$/);
    await expect(form).toBeVisible();
    await form.getByRole('textbox').fill('2100');
    await form.getByRole('button', { name: 'Continue', exact: true }).click();
    const shown = await step(
      name,
      'merchant confirmation',
      () => merchantShown(w.page),
      (s) => ({
        merchant: s.merchant,
        amountSats: s.amountSats,
        fee: s.fee,
        total: s.total,
      }),
    );
    expect(shown.merchant).toBe('Coffee at the Full-Stack test shop');
    expect(shown.amountSats).toBe(2100);
    const end = await step(
      name,
      'confirm with the passkey until the end',
      () => confirmMerchant(w.page),
      (e) => ({ outcome: e.outcome }),
    );
    expect(end.outcome).toBe('published');
    const invoice = await lastMerchantInvoice('plain');
    const paid = await waitFor(
      'the merchant invoice to be paid',
      () => alicePayment(invoice),
      (p) => p.found && p.status === 'SUCCEEDED',
      120_000,
    );
    record(name, 'paid at the merchant', { sats: paid.found ? paid.sats : null });
    expect(paid.found && paid.sats).toBe(2100);
    expect(await newSends(w.accountId, sendsBefore)).toEqual([
      expect.objectContaining({ status: 'published', amountSat: 2100 }),
    ]);
  });
});
