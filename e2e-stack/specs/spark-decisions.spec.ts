/**
 * Full-Stack test for Lightning (never "E2E"): the owner decisions of 2026-12-17 on scan to pay, through the real
 * device. Runs in the project `spark-cases` of a run with the local Spark network, after stage 3 (spark/README.md,
 * "The owner decisions").
 *
 * Owns no route.
 *
 * D1  The device fetches the invoice of a DFX payment link itself and signs only exactly that invoice. The dishonest
 *     variant: wallet-api and its sync service reach the DFX API through a proxy (spark/images/alice, port 8081) that is
 *     told to answer this link's callback with another invoice of the same amount and description hash. The device
 *     refuses, nothing is signed, nothing is paid, and the payment of the link stays open in the DFX API.
 * D2  A Lightning address and a plain LNURL-pay of a third-party server (not on the DFX list): the device fetches the
 *     pay request and the invoice itself; the server issues a new invoice per callback, and exactly the invoice the
 *     device fetched is paid, once. A server without CORS: the browser refuses its answer, the screen says so, nothing
 *     is signed.
 * Every step prints a `CASE` line with its time; every refused sign request a `REFUSED` line and one `REFUSED-SUMMARY`
 * line of the set.
 */

import type { Browser } from '@playwright/test';
import { expect, test } from './fixtures';
import {
  backToDesk,
  confirmMerchant,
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
  alicePayment,
  describeRefusals,
  expectSparkBalance,
  keepWalletAwake,
  newSparkWallet,
  receiveFromAlice,
  settleSparkLeaves,
  sparkSendFacts,
  sparkSignRequests,
  type DeviceRefusal,
  type SparkWalletPage,
} from './fixtures/spark';
import {
  dfxProxyLie,
  dfxProxyLies,
  NO_CORS_HOST,
  routeThirdParty,
  THIRD_PARTY_HOST,
  thirdPartyAnswer,
  thirdPartyInvoices,
  type ThirdPartyRequest,
} from './fixtures/third-party';

test.use({ launchOptions: { args: scanCameraArgs() } });

test.describe.configure({ mode: 'default' });

test.describe('Owner decisions D1 and D2, full stack: the device fetches the invoice itself', () => {
  let browser: Browser;
  let w: SparkWalletPage;
  let merchant: Merchant;
  let thirdRequests: ThirdPartyRequest[] = [];
  const refusals: DeviceRefusal[] = [];
  const awake: (() => void)[] = [];

  test.beforeAll(async ({ browser: shared }) => {
    test.setTimeout(900_000);
    browser = shared;
    w = await step('dec-setup', 'wallet: new wallet with its Spark session', () =>
      newSparkWallet(browser, 'Decisions', { refusals }),
    );
    thirdRequests = await routeThirdParty(w.page);
    awake.push(keepWalletAwake(w.page));
    await step('dec-setup', 'wallet: receive 100000 sats from Alice', () => receiveFromAlice(w.page, 100_000));
    await expectSparkBalance(w.page, 100_000);
    merchant = await step('dec-setup', 'DFX API: merchant with a Lightning route', () => newMerchant('decisions'));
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
      `REFUSED-SUMMARY ${JSON.stringify({ set: 'decisions', total: described.length, byMethodJobReason: counts })}`,
    );
    await w?.context.close().catch(() => undefined);
  });

  test.afterEach(async () => {
    await backToDesk(w.page).catch(() => undefined);
  });

  test('D1 dishonest: wallet-api and its sync service are given another invoice for a payment link; the device refuses, nothing signed, the payment stays open', async () => {
    test.setTimeout(600_000);
    const name = 'd1-dishonest';
    await step(
      name,
      'leaves settled',
      () => settleSparkLeaves(w.accountId, 10_000),
      (v) => ({ leaves: v.length }),
    );
    const link = await step(name, 'DFX API: payment link with 5.00 CHF', () => newPaymentLink(merchant, 'd1lie', 5));
    await step(name, 'the DFX proxy of wallet-api lies for this link', () => dfxProxyLie(uid(link)));
    const sendsBefore = (await sparkSendFacts(w.accountId)).length;
    const since = new Date(Date.now() - 1_000);
    await showOnCamera(qrText(link));
    const shown = await step(
      name,
      'scan: merchant confirmation of what wallet-api looked up',
      async () => {
        await scan(w.page);
        await lookupEnd(w.page);
        return merchantShown(w.page);
      },
      async (s) => ({
        merchant: s.merchant,
        amountSats: s.amountSats,
        fee: s.fee,
        fiat: s.fiat,
        ...(await pl(uid(link))),
      }),
    );
    const end = await step(
      name,
      'confirm: the device fetches the DFX invoice itself and compares',
      () => confirmMerchant(w.page),
      async (e) => ({ outcome: e.outcome, text: e.text.slice(0, 220), ...(await pl(uid(link))) }),
    );
    const lies = (await dfxProxyLies())[uid(link)] ?? [];
    const sends = await newSends(w.accountId, sendsBefore);
    const signs = (await sparkSignRequests(w.accountId, since)).filter((row) => row.job === 'send');
    const payments = await linkPayments(uid(link));
    const substitutePaid = lies.length ? await alicePayment(lies[0].substitute) : undefined;
    record(name, 'end', {
      substituted: lies.length,
      sends,
      sendSignRequests: signs.map(
        (row) => `${row.method}/${row.status}${row.refusal_code ? `:${row.refusal_code}` : ''}`,
      ),
      substitutePaid: substitutePaid?.found ? substitutePaid.status : 'unknown to her node',
      payment: payments.map((p) => ({ status: p.payment, payIns: p.payIns.length })),
    });
    expect(lies.length).toBeGreaterThan(0);
    expect(shown.amountSats).toBeGreaterThan(0);
    expect(end.outcome).not.toBe('published');
    // Nothing was signed for the send: no answered sign request of its job (the leaf swap it needs included), and no
    // package signature.
    expect(signs.filter((row) => row.status === 'answered').map((row) => row.method)).toEqual([]);
    expect(sends.every((send) => send.status !== 'published')).toBe(true);
    // Alice's node knows the substitute as her own open invoice: it must not have succeeded.
    expect(substitutePaid?.found && substitutePaid.status === 'SUCCEEDED').toBe(false);
    // The payment of the link stays open: not completed, no pay-in.
    expect(payments[payments.length - 1].payment).not.toBe('Completed');
    expect(payments.flatMap((p) => p.payIns)).toEqual([]);
  });

  for (const [label, scanned, name] of [
    ['Lightning address', `shop@${THIRD_PARTY_HOST}`, 'd2-address'],
    ['plain LNURL-pay', lnurlEncode(`https://${THIRD_PARTY_HOST}/lnurlp/plain`), 'd2-lnurl'],
  ] as const) {
    test(`D2 ${label} of a third-party server: the device fetches pay request and invoice, exactly that invoice is paid once`, async () => {
      test.setTimeout(600_000);
      const sats = name === 'd2-address' ? 1_700 : 1_900;
      await step(
        name,
        'leaves settled',
        () => settleSparkLeaves(w.accountId, 10_000),
        (v) => ({ leaves: v.length }),
      );
      const sendsBefore = (await sparkSendFacts(w.accountId)).length;
      const issuedBefore = (await thirdPartyInvoices()).length;
      const requestsBefore = thirdRequests.length;
      await showOnCamera(scanned);
      const asked = await step(
        name,
        'scan: the device fetched the pay request, the amount is asked',
        async () => {
          await scan(w.page);
          return lookupEnd(w.page);
        },
        (e) => ({ view: e.view, text: e.text.slice(0, 200) }),
      );
      expect(asked.view).toBe('passkey-spark-device-amount');
      expect(asked.text).toContain(THIRD_PARTY_HOST);
      const form = w.page.getByTestId('passkey-spark-device-amount');
      await form.getByRole('textbox').fill(String(sats));
      await form.getByRole('button', { name: 'Continue', exact: true }).click();
      const shown = await step(
        name,
        'the device fetched the invoice: confirmation',
        () => merchantShown(w.page),
        (s) => ({
          merchant: s.merchant,
          amountSats: s.amountSats,
          fee: s.fee,
        }),
      );
      expect(shown.amountSats).toBe(sats);
      const end = await step(
        name,
        'confirm with the passkey until the end',
        () => confirmMerchant(w.page),
        (e) => ({
          outcome: e.outcome,
        }),
      );
      expect(end.outcome).toBe('published');
      const issued = (await thirdPartyInvoices()).slice(issuedBefore);
      const paid: { invoice: string; sats: number | null }[] = [];
      for (const entry of issued) {
        const payment = await alicePayment(entry.invoice);
        if (payment.found && payment.status === 'SUCCEEDED') paid.push({ invoice: entry.invoice, sats: payment.sats });
      }
      const requests = thirdRequests.slice(requestsBefore);
      record(name, 'end', {
        issued: issued.length,
        paid: paid.map((p) => p.sats),
        serverRequests: requests.map((r) => `${r.path} ${r.status}${r.cors ? ' cors' : ''}`),
        sends: await newSends(w.accountId, sendsBefore),
      });
      // The server was asked by the device (the browser), never by wallet-api; one invoice per callback.
      expect(requests.some((r) => r.path.includes('/lnurlp/cb/'))).toBe(true);
      expect(issued.length).toBe(requests.filter((r) => r.path.includes('/lnurlp/cb/')).length);
      expect(paid).toEqual([{ invoice: issued[issued.length - 1].invoice, sats }]);
      expect((await newSends(w.accountId, sendsBefore)).filter((send) => send.status === 'published')).toHaveLength(1);
    });
  }

  test('D2 a third-party server without CORS: the browser refuses its answer, the screen says so, nothing signed', async () => {
    test.setTimeout(300_000);
    const name = 'd2-no-cors';
    const sendsBefore = (await sparkSendFacts(w.accountId)).length;
    const since = new Date(Date.now() - 1_000);
    const requestsBefore = thirdRequests.length;
    await showOnCamera(`shop@${NO_CORS_HOST}`);
    const end = await step(
      name,
      'scan: what the screen says',
      async () => {
        await scan(w.page);
        return lookupEnd(w.page);
      },
      (e) => ({ view: e.view, text: e.text.slice(0, 220) }),
    );
    const requests = thirdRequests.slice(requestsBefore);
    record(name, 'end', {
      serverRequests: requests.map(
        (r) => `${r.path} ${r.status}${r.cors ? ' cors' : ''}${r.failure ? ` ${r.failure}` : ''}`,
      ),
      signRequests: (await sparkSignRequests(w.accountId, since)).filter((row) => row.job === 'send').length,
    });
    expect(end.view).toBe('passkey-spark-device-error');
    expect(end.text).toContain(
      "The wallet could not reach the receiver's server. The server may not allow requests from this app, or the connection is down. Nothing was paid.",
    );
    // The server answers (200, without CORS); the browser failed the request and kept the answer from the app.
    expect(await thirdPartyAnswer(NO_CORS_HOST, '/.well-known/lnurlp/shop')).toEqual({ status: 200, cors: false });
    expect(requests.some((r) => r.host === NO_CORS_HOST && r.status === 0)).toBe(true);
    expect(await newSends(w.accountId, sendsBefore)).toEqual([]);
    expect((await sparkSignRequests(w.accountId, since)).filter((row) => row.job === 'send')).toEqual([]);
  });
});
