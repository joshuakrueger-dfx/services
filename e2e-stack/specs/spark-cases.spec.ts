/**
 * Full-Stack test for Lightning (never "E2E"): the cases of the Lightning set on the screens of the passkey wallet.
 * Runs only in the project `spark-cases` of a run with the local Spark network (spark/README.md, "The cases").
 *
 * Owns no route.
 *
 * The chain is the real one: the app and the device signer of @dfx.swiss/wallet in Chromium (passkey with PRF from
 * Chromium's virtual authenticator) -> front-api -> wallet-api -> its sync service with the proxy signers -> Breez
 * SDK -> three local operators and the SSP -> Lightning -> Alice. Each case starts on the desk, does what a visitor
 * does and asserts what the visitor sees and what arrived. Every step prints `CASE {"case", "step", "ms", ...}`; the
 * README's tables are made from these lines. Every sign request a device refuses is printed as `REFUSED {...}` with
 * its method, job and reason, and as one `REFUSED-SUMMARY` line at the end.
 *
 * In order: Lightning between two Spark wallets both ways, a transfer to a Spark address, the error paths (an
 * expired invoice at entry and after the offer, a device answer over 512 KiB, a send whose outcome is unknown, one
 * operator down), a leaf renewal the device builds and verifies itself, a price change and a stale price at the
 * confirmation, the send that needs a leaf swap and the one over the swap cap, and the transfer with device latency
 * of 0, 200 and 800 ms per answer.
 */

import type { Browser, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import {
  aliceInvoice,
  aliceNetSats,
  alicePay,
  aliceReceivedSats,
  confirmSparkSend,
  createSparkInvoice,
  describeRefusals,
  enterSparkDestination,
  expectSparkBalance,
  inflateNextDeviceAnswer,
  keepWalletAwake,
  leaveReceive,
  leaveSparkSend,
  newSparkWallet,
  openSparkAddress,
  prepareSparkSend,
  readSparkOffer,
  receiveFromAlice,
  reopenSparkWallet,
  sparkAvailableLeaves,
  sparkBalance,
  sparkLeaves,
  sparkPayments,
  sparkRenewals,
  sparkSendEnd,
  sparkSendFacts,
  sparkSignRequests,
  sparkWalletState,
  settleSparkLeaves,
  waitForLightningChannel,
  type DeviceRefusal,
  type SparkWalletPage,
} from './fixtures/spark';
import { startStation, stationState, stopStation, type Station } from './fixtures/stations';
import { setPriceMockPrices, setPriceMockMode, storedQuote, waitFor } from './fixtures/wallet-api';

// The sentences of the app the cases expect (src/components/home/wallet/passkey-spark-send.tsx and
// passkey-error-text.ts of the app under test).
const SPARK_SEND_UNKNOWN = 'The result of this payment is not known yet. Do not pay it again.';
const SWAP_CAP_SENTENCE =
  'This payment cannot be made right now: the wallet would have to exchange more than 1,000,000 sats with the ' +
  'service provider in one step. Try a smaller amount.';
const SWAP_LABEL = 'Exchanged first';

const flat = (text: string) => text.replace(/\s+/g, ' ').trim();
const screen = async (page: Page) => flat(await page.locator('body').innerText()).slice(0, 600);
const message = (error: unknown) => flat(error instanceof Error ? error.message : String(error)).slice(0, 300);
const storedBalance = async (accountId: string) => Number((await sparkWalletState(accountId))?.balance_sats ?? 0);

function record(name: string, step: string, values: Record<string, unknown> = {}) {
  console.log(`CASE ${JSON.stringify({ case: name, step, ...values })}`);
}

/** Runs one step, prints it with its time, and answers its result; a failing step is printed and thrown. */
async function step<T>(
  name: string,
  stepName: string,
  run: () => Promise<T>,
  facts?: (result: T) => object,
): Promise<T> {
  const started = Date.now();
  try {
    const result = await run();
    record(name, stepName, { ms: Date.now() - started, ...(facts ? facts(result) : {}) });
    return result;
  } catch (error) {
    record(name, stepName, { ms: Date.now() - started, failed: message(error) });
    throw error;
  }
}

/** The sends of an account since `before` rows, as a report prints them. */
async function newSends(accountId: string, before: number) {
  return (await sparkSendFacts(accountId)).slice(before).map((send) => ({
    status: send.status,
    errorCode: send.error_code,
    amountSat: send.amount_sat,
    feeSat: send.fee_sat,
    swapSats: send.swap_sats ?? null,
  }));
}

/** Waits until every send of the account has ended (or its outcome stays unknown), and answers the statuses. */
async function settled(accountId: string, timeoutMs = 240_000): Promise<string[]> {
  const open = ['requested', 'prepared', 'signed', 'publishing'];
  return waitFor(
    'the sends to settle',
    async () => (await sparkSendFacts(accountId)).map((send) => String(send.status)),
    (statuses) => statuses.every((status) => !open.includes(status)),
    timeoutMs,
  ).catch(async () => (await sparkSendFacts(accountId)).map((send) => String(send.status)));
}

/** The desk again, whatever the send view shows. */
async function backToDesk(page: Page): Promise<void> {
  await page.keyboard.press('Escape').catch(() => undefined);
  await leaveSparkSend(page).catch(async () => {
    await page.goBack().catch(() => undefined);
  });
}

/** Restarts every station a case may have left stopped. */
async function everyStationRuns(): Promise<void> {
  for (const station of ['wallet-sync', 'spark-sspd', 'spark-ldk-ssp', 'spark-ldk-alice', 'spark-so-2'] as Station[]) {
    if (!(await stationState(station).catch(() => ({ running: true }))).running) {
      await startStation(station).catch(() => undefined);
    }
  }
}

/** Enters an amountless invoice and an amount in the display currency, and continues to the offer. */
async function prepareFiatSend(
  page: Page,
  invoice: string,
  amount: string,
): Promise<{ currency: string; offer: Awaited<ReturnType<typeof readSparkOffer>> }> {
  await enterSparkDestination(page, invoice);
  const entry = page.getByTestId('passkey-spark-send-entry');
  await expect(entry).toBeVisible({ timeout: 30_000 });
  const units = entry.locator('button[aria-pressed="false"]');
  await expect(units).toHaveCount(1, { timeout: 60_000 });
  const currency = flat(await units.first().innerText());
  await units.first().click();
  await entry.getByRole('textbox').first().fill(amount);
  await entry.getByRole('button', { name: 'Continue', exact: true }).click();
  return { currency, offer: await readSparkOffer(page) };
}

test.describe.configure({ mode: 'default' });

test.describe('The Lightning cases, full stack on a local Spark network', () => {
  let browser: Browser;
  let a: SparkWalletPage;
  let b: SparkWalletPage;
  const refusals: DeviceRefusal[] = [];
  const awake: (() => void)[] = [];
  const extra: SparkWalletPage[] = [];

  test.beforeAll(async ({ browser: shared }) => {
    test.setTimeout(900_000);
    browser = shared;
    const registered = Date.now();
    a = await step('setup', 'wallet A: new wallet with its Spark session', () =>
      newSparkWallet(browser, 'Cases A', { refusals }),
    );
    record('setup', 'wallet A: Spark session after registration', { ms: Date.now() - registered });
    b = await step('setup', 'wallet B: new wallet with its Spark session', () =>
      newSparkWallet(browser, 'Cases B', { refusals }),
    );
    awake.push(keepWalletAwake(a.page), keepWalletAwake(b.page));
    const funded = await step('setup', 'wallet A: receive 150000 sats from Alice', () =>
      receiveFromAlice(a.page, 150_000),
    );
    record('setup', 'wallet A: paid shown after Alice paid', { ms: funded.paidShownMs, invoiceMs: funded.invoiceMs });
    await expectSparkBalance(a.page, 150_000);
    await step(
      'setup',
      'wallet A: leaves settled',
      () => settleSparkLeaves(a.accountId),
      (values) => ({
        leaves: values.length,
      }),
    );
  });

  test.afterAll(async () => {
    await everyStationRuns();
    await setPriceMockPrices({}).catch(() => undefined);
    await setPriceMockMode('ok').catch(() => undefined);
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
    console.log(`REFUSED-SUMMARY ${JSON.stringify({ total: described.length, byMethodJobReason: counts })}`);
    for (const page of [a, b, ...extra]) await page?.context.close().catch(() => undefined);
  });

  // ------------------------------------------------------------------------------------------------------------
  // c) A Spark address (b, Lightning between two Spark wallets, is the last case: see there)
  // ------------------------------------------------------------------------------------------------------------

  test('c) a payment to the Spark address of wallet B arrives exactly once', async () => {
    const name = 'c-spark-address';
    const address = await step(name, 'B: Spark address', () => openSparkAddress(b.page));
    await leaveReceive(b.page);
    expect(address).toMatch(/^spark/);
    const aBefore = await storedBalance(a.accountId);
    const bBefore = await storedBalance(b.accountId);
    const offer = await step(
      name,
      'A: offer',
      () => prepareSparkSend(a.page, address, 4_000),
      (o) => ({
        amount: o.amount,
        fee: o.fee,
        total: o.total,
      }),
    );
    expect(offer.amount).toBe(4_000);
    const end = await step(
      name,
      'A: confirm until the end',
      () => confirmSparkSend(a.page),
      (e) => ({ outcome: e.outcome }),
    );
    expect(end.outcome).toBe('published');
    await step(name, 'B: claimed and on the desk', () => expectSparkBalance(b.page, bBefore + 4_000, 180_000));
    await leaveSparkSend(a.page);
    await expectSparkBalance(a.page, aBefore - offer.total);
    record(name, 'balances', {
      senderSpent: aBefore - (await storedBalance(a.accountId)),
      receiverGot: (await storedBalance(b.accountId)) - bBefore,
    });
  });

  // ------------------------------------------------------------------------------------------------------------
  // a) Error paths
  // ------------------------------------------------------------------------------------------------------------

  test('a) an invoice that expired before it was entered is not offered, and nothing is paid', async () => {
    const name = 'a-expired-at-entry';
    const before = (await sparkSendFacts(a.accountId)).length;
    const aliceBefore = await aliceNetSats();
    const invoice = await aliceInvoice(2_000, 'expired before entry', 3);
    await a.page.waitForTimeout(6_000);
    await step(name, 'entered after its expiry', () => enterSparkDestination(a.page, invoice));
    await a.page.waitForTimeout(5_000);
    const shown = await screen(a.page);
    const offered = await a.page
      .getByTestId('passkey-spark-send-confirm')
      .isVisible()
      .catch(() => false);
    record(name, 'what the screen shows', { offered, screen: shown });
    expect(offered).toBe(false);
    expect(shown.toLowerCase()).toMatch(/expired|no longer valid|ran out/);
    await backToDesk(a.page);
    expect((await sparkSendFacts(a.accountId)).length - before).toBe(0);
    expect((await aliceNetSats()) - aliceBefore).toBe(0);
  });

  test('a) an invoice that expires between the offer and the confirmation is not paid', async () => {
    const name = 'a-expired-after-offer';
    const before = (await sparkSendFacts(a.accountId)).length;
    const invoice = await aliceInvoice(2_000, 'expires after the offer', 45);
    const issued = Date.now();
    const offer = await step(
      name,
      'offer',
      () => prepareSparkSend(a.page, invoice),
      (o) => ({ amount: o.amount, fee: o.fee }),
    );
    await a.page.waitForTimeout(Math.max(0, 52_000 - (Date.now() - issued)));
    let end: { outcome: string; text: string } | undefined;
    let failure: string | undefined;
    await step(name, 'confirmed after the expiry', async () => {
      if (await a.page.getByRole('button', { name: 'Confirm and send', exact: true }).isVisible()) {
        end = await confirmSparkSend(a.page).catch((error) => {
          failure = message(error);
          return undefined;
        });
      } else {
        failure = 'no Confirm and send after the expiry';
      }
    });
    const statuses = await settled(a.accountId);
    const sends = await newSends(a.accountId, before);
    record(name, 'end', { offer: offer.amount, end, failure, screen: await screen(a.page), sends, statuses });
    expect(end?.outcome ?? 'not-sent').not.toBe('published');
    expect(await aliceReceivedSats(invoice)).toBe(0);
    await backToDesk(a.page);
  });

  test('a) a device answer over 512 KiB is refused by wallet-api, and the payment ends without being sent', async () => {
    const name = 'a-answer-over-512-kib';
    const before = (await sparkSendFacts(a.accountId)).length;
    const since = new Date();
    const invoice = await aliceInvoice(1_500, 'answer over the limit');
    await step(name, 'offer', () => prepareSparkSend(a.page, invoice));
    const inflated = await inflateNextDeviceAnswer(a.page);
    let end: { outcome: string; text: string } | undefined;
    let failure: string | undefined;
    try {
      end = await step(
        name,
        'confirm with the answer inflated',
        () => confirmSparkSend(a.page, 180_000),
        (e) => ({ outcome: e.outcome }),
      );
    } catch (error) {
      failure = message(error);
    } finally {
      await inflated.stop();
    }
    const statuses = await settled(a.accountId);
    const sends = await newSends(a.accountId, before);
    const requests = await sparkSignRequests(a.accountId, since);
    record(name, 'end', {
      inflated: inflated.done,
      end,
      failure,
      screen: await screen(a.page),
      sends,
      statuses,
      signRequests: requests.map(
        (r) => `${r.job}/${r.method}/${r.status}${r.refusal_code ? `:${r.refusal_code}` : ''}`,
      ),
    });
    expect(inflated.done).toHaveLength(1);
    expect(inflated.done[0].inflatedBytes).toBeGreaterThan(512 * 1024);
    expect(inflated.done[0].status).toBe(413);
    expect(end?.outcome ?? 'not-sent').not.toBe('published');
    expect(await aliceReceivedSats(invoice)).toBe(0);
    expect(sends.some((send) => send.errorCode === 'answer-too-large')).toBe(true);
    await backToDesk(a.page);
  });

  test('a) a send whose outcome is unknown: the SSP is gone at the publish; the screen says so, nothing is paid twice', async () => {
    const name = 'a-unknown-outcome';
    const before = (await sparkSendFacts(a.accountId)).length;
    const invoice = await aliceInvoice(2_500, 'outcome unknown');
    await step(name, 'offer', () => prepareSparkSend(a.page, invoice));
    // The SSP ends at once (SIGKILL) before the visitor confirms: the package is signed and handed to the operators,
    // and the SSP that should pay the invoice does not answer. wallet-api cannot tell whether it went out.
    await step(name, 'SSP stopped', () => stopStation('spark-sspd', { kill: true }));
    let end: { outcome: string; text: string } | undefined;
    let failure: string | undefined;
    let unknownShown = false;
    let tryAgainWhileUnknown = false;
    try {
      end = await step(
        name,
        'confirm until the end with the SSP gone',
        () => confirmSparkSend(a.page, 240_000),
        (e) => ({ outcome: e.outcome }),
      ).catch((error) => {
        failure = message(error);
        return undefined;
      });
      const shown = await screen(a.page);
      unknownShown = shown.includes(SPARK_SEND_UNKNOWN);
      tryAgainWhileUnknown = await a.page
        .getByRole('button', { name: 'Try again', exact: true })
        .isVisible()
        .catch(() => false);
      record(name, 'while the SSP is gone', { unknownShown, tryAgainWhileUnknown, screen: shown });
    } finally {
      await step(name, 'SSP started again', () => startStation('spark-sspd'));
    }
    // The outcome is read again as a visitor would ("Check again"), never paid again.
    const again = a.page.getByRole('button', { name: 'Check again', exact: true });
    const checks: string[] = [];
    await step(name, 'checked again until it is known', async () => {
      for (let attempt = 0; attempt < 8 && (await again.isVisible().catch(() => false)); attempt += 1) {
        await again.click();
        await a.page.waitForTimeout(15_000);
        checks.push(
          (await a.page
            .getByTestId('passkey-spark-send-done')
            .getAttribute('data-outcome')
            .catch(() => null)) ?? 'other',
        );
      }
    });
    const statuses = await settled(a.accountId, 300_000);
    await a.page.waitForTimeout(10_000);
    const sends = await newSends(a.accountId, before);
    const paid = await aliceReceivedSats(invoice);
    record(name, 'end', { end, failure, checks, finalScreen: await screen(a.page), sends, statuses, alicePaid: paid });
    expect(end?.outcome).toBe('unknown');
    expect(unknownShown).toBe(true);
    expect(tryAgainWhileUnknown).toBe(false);
    expect(sends).toHaveLength(1);
    expect([0, 2_500]).toContain(paid);
    await backToDesk(a.page);
    await expect(a.page.getByTestId('passkey-spark-sats').first()).toBeVisible({ timeout: 180_000 });
  });

  test('a) one of three operators down: the payment does not go out twice, and pays again once it runs', async () => {
    const name = 'a-operator-down';
    const before = (await sparkSendFacts(a.accountId)).length;
    await settleSparkLeaves(a.accountId);
    const balanceBefore = await storedBalance(a.accountId);
    const invoice = await aliceInvoice(2_000, 'one operator down');
    let end: { outcome: string; text: string } | undefined;
    let failure: string | undefined;
    let whileDown = '';
    await step(name, 'operator spark-so-2 stopped', () => stopStation('spark-so-2', { kill: true }));
    try {
      try {
        await step(name, 'offer with one operator down', () => prepareSparkSend(a.page, invoice, undefined, 180_000));
        end = await step(
          name,
          'confirm with one operator down',
          () => confirmSparkSend(a.page, 240_000),
          (e) => ({ outcome: e.outcome }),
        );
      } catch (error) {
        failure = message(error);
      }
      whileDown = await screen(a.page);
    } finally {
      await step(name, 'operator spark-so-2 started again', () => startStation('spark-so-2', { timeoutMs: 300_000 }));
    }
    const statuses = await settled(a.accountId, 300_000);
    await a.page.waitForTimeout(10_000);
    const firstPaid = await aliceReceivedSats(invoice);
    record(name, 'with one operator down', {
      end,
      failure,
      whileDown,
      sends: await newSends(a.accountId, before),
      statuses,
      alicePaid: firstPaid,
    });
    expect([0, 2_000]).toContain(firstPaid);
    await backToDesk(a.page);
    await expect(a.page.getByTestId('passkey-spark-sats').first()).toBeVisible({ timeout: 180_000 });
    // What an interrupted swap gave the SSP comes back with a later sync: the balance is whole again, less what was
    // paid. Nothing is lost.
    const restored = await step(
      name,
      'balance whole again after the operator is back',
      () =>
        waitFor(
          'the balance to come back',
          () => storedBalance(a.accountId),
          (sats) => sats >= balanceBefore - (firstPaid > 0 ? firstPaid + 50 : 0),
          300_000,
        ),
      (sats) => ({ balanceBefore, balanceAfter: sats }),
    ).catch(async () => storedBalance(a.accountId));
    expect(restored).toBeGreaterThanOrEqual(balanceBefore - (firstPaid > 0 ? firstPaid + 50 : 0));
    // With every operator running again a new payment goes out.
    const next = await aliceInvoice(2_000, 'all operators again');
    await step(name, 'offer with all operators', () => prepareSparkSend(a.page, next, undefined, 240_000));
    const after = await step(
      name,
      'confirm with all operators',
      () => confirmSparkSend(a.page),
      (e) => ({ outcome: e.outcome }),
    );
    expect(after.outcome).toBe('published');
    await expect.poll(() => aliceReceivedSats(next), { timeout: 60_000 }).toBe(2_000);
    expect(await aliceReceivedSats(invoice)).toBe(firstPaid);
    await leaveSparkSend(a.page);
  });

  // ------------------------------------------------------------------------------------------------------------
  // d) A leaf renewal in the browser
  // ------------------------------------------------------------------------------------------------------------

  test('d) a leaf that came back from a failed Lightning payment is renewed: the device signs a renewal it verified', async () => {
    const name = 'd-leaf-renewal';
    const since = new Date();
    const before = (await sparkSendFacts(a.accountId)).length;
    // An invoice of Alice that runs out while her node is away: the SSP cannot pay it before it expires, gives the
    // payment up and gives the wallet's leaves back. Such a returned leaf must be renewed before it is spent again.
    await settleSparkLeaves(a.accountId);
    const invoice = await aliceInvoice(2_100, 'fails: Alice is away', 40);
    await step(name, 'offer', () => prepareSparkSend(a.page, invoice));
    await step(name, "Alice's node stopped", () => stopStation('spark-ldk-alice', { kill: true }));
    let end: { outcome: string; text: string } | undefined;
    let statuses: string[] = [];
    try {
      end = await step(
        name,
        'confirm: the payment cannot reach Alice',
        () => confirmSparkSend(a.page, 300_000),
        (e) => ({ outcome: e.outcome }),
      ).catch(() => undefined);
      // Past the invoice's expiry the SSP gives the payment up: the wallet's payment ends failed and the leaves come
      // back (the send itself stays published: it was handed over).
      const paymentStatus = async () => {
        const paymentId = (await sparkSendFacts(a.accountId))[before]?.payment_id;
        const payment = (await sparkPayments(a.accountId)).find((row) => row.id === paymentId);
        return payment?.status ?? 'none';
      };
      statuses = await step(
        name,
        'the SSP gives the payment up after the expiry',
        () =>
          waitFor(
            'the payment to fail',
            async () => {
              const send = (await sparkSendFacts(a.accountId))[before];
              return ['failed', 'refused', 'expired'].includes(String(send?.status))
                ? `send ${String(send?.status)}`
                : paymentStatus();
            },
            (status) => status === 'failed' || status.startsWith('send '),
            420_000,
          ).then((status) => [status]),
        (rows) => ({ paymentStatus: rows[0] }),
      ).catch(async () => [await paymentStatus()]);
    } finally {
      await step(name, "Alice's node started again", async () => {
        await startStation('spark-ldk-alice');
        return waitForLightningChannel();
      });
    }
    await backToDesk(a.page);
    // The device keeps, for one connect, every leaf of a transfer it signed and prepares no claim for it (held leaf
    // rule): the leaves the SSP handed back come with such a claim. A new connect, as a visitor reopening the wallet
    // does, lets the wallet claim them.
    const refusedBeforeReload = refusals
      .filter((r) => r.wallet === 'Cases A' && r.at >= since.getTime())
      .map((r) => r.reason);
    await step(
      name,
      'wallet reopened (a new connect of the device)',
      async () => {
        return reopenSparkWallet(a.page);
      },
      (how) => ({ how }),
    );
    record(name, 'refused before the reopening', { reasons: refusedBeforeReload });
    await step(
      name,
      'leaves settled after the reopening',
      () => settleSparkLeaves(a.accountId, 15_000, 240_000),
      (values) => ({ leaves: values.length }),
    );
    // The next payment spends the wallet's leaves: the SDK renews the returned ones first, in that send.
    const next = await aliceInvoice(2_100, 'after the renewal');
    await step(name, 'offer of the next payment', () => prepareSparkSend(a.page, next, undefined, 240_000));
    const after = await step(
      name,
      'confirm the next payment, with the renewal of the returned leaves',
      () => confirmSparkSend(a.page, 300_000),
      (e) => ({ outcome: e.outcome }),
    );
    const renewals = await step(
      name,
      'renewals in the log of sign requests',
      () =>
        waitFor(
          'a renewal of the returned leaves',
          () => sparkRenewals(a.accountId, since),
          (rows) => rows.some((row) => row.status === 'answered' || row.status === 'refused'),
          120_000,
        ),
      (rows) => ({ renewals: rows.map((row) => `${row.job}/${row.method}/${row.status}:${row.kinds.join('+')}`) }),
    ).catch(async () => sparkRenewals(a.accountId, since));
    const sends = await newSends(a.accountId, before);
    record(name, 'end', { end, statuses, after, sends, renewals, leaves: await sparkLeaves(a.accountId) });
    expect(await aliceReceivedSats(invoice)).toBe(0);
    expect(statuses[0]).toBe('failed');
    expect(renewals.length).toBeGreaterThan(0);
    expect(renewals.every((row) => row.method === 'signFrost')).toBe(true);
    expect(renewals.filter((row) => row.status === 'answered').length).toBeGreaterThan(0);
    expect(renewals.filter((row) => row.status === 'refused')).toEqual([]);
    expect(after.outcome).toBe('published');
    await expect.poll(() => aliceReceivedSats(next), { timeout: 60_000 }).toBe(2_100);
    await leaveSparkSend(a.page);
  });

  // ------------------------------------------------------------------------------------------------------------
  // e) Price change and stale price at the confirmation
  // ------------------------------------------------------------------------------------------------------------

  test('e) the price changes between the offer and the confirmation: the confirmed sats are paid, not a new amount', async () => {
    const name = 'e-price-change';
    await settleSparkLeaves(a.accountId);
    const invoice = await aliceInvoice(undefined, 'price changes');
    const { currency, offer } = await step(
      name,
      'offer of 5.00 in the display currency',
      () => prepareFiatSend(a.page, invoice, '5'),
      (r) => ({
        currency: r.currency,
        amount: r.offer.amount,
        fee: r.offer.fee,
      }),
    );
    const key = currency.toLowerCase() as 'chf' | 'eur' | 'usd';
    const old = (await storedQuote(key))?.price ?? 0;
    const changed = Math.round(old * 0.8 * 100) / 100;
    await step(name, 'price source changes the price by -20 %', async () => {
      await setPriceMockPrices({ [key]: changed });
      return waitFor(
        'the new price in wallet-api',
        async () => (await storedQuote(key))?.price,
        (price) => price === changed,
        90_000,
      );
    });
    const shownAfter = flat(
      await a.page
        .getByTestId('passkey-spark-send-confirm')
        .innerText()
        .catch(() => ''),
    );
    const end = await step(
      name,
      'confirm at the new price',
      () => confirmSparkSend(a.page),
      (e) => ({ outcome: e.outcome }),
    );
    await setPriceMockPrices({});
    const paid = await waitFor(
      'the payment at Alice',
      () => aliceReceivedSats(invoice),
      (sats) => sats > 0,
      60_000,
    ).catch(() => 0);
    record(name, 'end', {
      oldPrice: old,
      newPrice: changed,
      offerAmount: offer.amount,
      shownAfterChange: shownAfter,
      end,
      alicePaid: paid,
    });
    expect(end.outcome).toBe('published');
    expect(paid).toBe(offer.amount);
    await leaveSparkSend(a.page);
    // The source's own price again, stored by wallet-api, before the next case.
    await waitFor(
      'the fixed price again',
      async () => (await storedQuote(key))?.price,
      (price) => price === old,
      90_000,
    );
  });

  test('e) a stale price at the confirmation: the confirmed sats are paid or nothing, never another amount', async () => {
    const name = 'e-stale-price';
    // The leaves of the payment before have come back from its swap: no change of the wallet's leaves between the
    // offer and the confirmation but the price.
    await settled(a.accountId);
    await settleSparkLeaves(a.accountId);
    const invoice = await aliceInvoice(undefined, 'price goes stale');
    const { currency, offer } = await step(
      name,
      'offer of 5.00 at a fresh price',
      () => prepareFiatSend(a.page, invoice, '5'),
      (r) => ({
        currency: r.currency,
        amount: r.offer.amount,
      }),
    );
    const key = currency.toLowerCase() as 'chf' | 'eur' | 'usd';
    let end: { outcome: string; text: string } | undefined;
    let failure: string | undefined;
    let age = 0;
    let shownStale = '';
    await setPriceMockMode('error');
    try {
      age = await step(
        name,
        'price source fails until the quote is older than 60 s',
        () =>
          waitFor(
            'a stale quote',
            async () => (await storedQuote(key))?.age_seconds ?? 0,
            (seconds) => seconds > 65,
            180_000,
          ),
        (seconds) => ({ ageSeconds: Math.round(seconds) }),
      );
      shownStale = await screen(a.page);
      try {
        end = await step(
          name,
          'confirm at the stale price',
          () => confirmSparkSend(a.page),
          (e) => ({ outcome: e.outcome }),
        );
      } catch (error) {
        failure = message(error);
      }
    } finally {
      await setPriceMockMode('ok');
    }
    await settled(a.accountId);
    const paid = await aliceReceivedSats(invoice);
    record(name, 'end', {
      quoteAgeSeconds: Math.round(age),
      shownStale,
      end,
      failure,
      offerAmount: offer.amount,
      alicePaid: paid,
      screen: await screen(a.page),
    });
    expect([0, offer.amount]).toContain(paid);
    await backToDesk(a.page);
    // The fiat entry while the quote is stale.
    await waitFor(
      'a fresh quote',
      async () => (await storedQuote(key))?.age_seconds ?? 999,
      (seconds) => seconds < 45,
      120_000,
    );
  });

  // ------------------------------------------------------------------------------------------------------------
  // g) The send that needs a leaf swap, and the one over the cap
  // ------------------------------------------------------------------------------------------------------------

  test('g) a send that needs a leaf swap shows the swap value at the confirmation and pays once', async () => {
    const name = 'g-swap';
    const s = await step(name, 'wallet S: new wallet', () => newSparkWallet(browser, 'Cases swap', { refusals }));
    extra.push(s);
    awake.push(keepWalletAwake(s.page));
    await step(name, 'wallet S: receive 16384 sats from Alice', () => receiveFromAlice(s.page, 16_384));
    await expectSparkBalance(s.page, 16_384);
    await settleSparkLeaves(s.accountId);
    const leaves = await sparkLeaves(s.accountId);
    record(name, 'wallet S: leaves', { leaves });
    const invoice = await aliceInvoice(3_000, 'needs a swap');
    const offer = await step(
      name,
      'offer',
      () => prepareSparkSend(s.page, invoice),
      (o) => ({ amount: o.amount, fee: o.fee }),
    );
    const swap = s.page.getByTestId('passkey-spark-send-swap');
    await expect(swap).toBeVisible();
    const swapText = flat(await swap.innerText());
    const swapSats = Number(
      (swapText.match(new RegExp(`${SWAP_LABEL} ([0-9][0-9'’,. ]*) sats`)) ?? [])[1]?.replace(/[^0-9]/g, ''),
    );
    record(name, 'confirmation shows the swap', { swapSats, swapText: swapText.slice(0, 300) });
    expect(swapSats).toBeGreaterThanOrEqual(offer.total);
    expect(swapSats).toBeLessThanOrEqual(1_000_000);
    await expect(s.page.getByTestId('passkey-spark-send-swap-limit')).toBeVisible();
    const end = await step(
      name,
      'confirm: swap, then the payment',
      () => confirmSparkSend(s.page, 300_000),
      (e) => ({ outcome: e.outcome }),
    );
    expect(end.outcome).toBe('published');
    await expect.poll(() => aliceReceivedSats(invoice), { timeout: 60_000 }).toBe(3_000);
    const sends = await newSends(s.accountId, 0);
    record(name, 'end', { sends, leavesAfter: await sparkLeaves(s.accountId) });
    expect(sends.filter((send) => send.status === 'published')).toHaveLength(1);
    await leaveSparkSend(s.page);
    await expectSparkBalance(s.page, 16_384 - offer.total);
  });

  test('g) a send over the swap cap shows the cap sentence and signs nothing', async () => {
    const name = 'g-swap-cap';
    const FUNDED = 1_200_000;
    const c = await step(name, 'wallet C: new wallet', () => newSparkWallet(browser, 'Cases cap', { refusals }));
    extra.push(c);
    awake.push(keepWalletAwake(c.page));
    // The local SSP's pool holds leaves up to 65,536 sats, about 1,000,000 sats in all, and stocks it again from its
    // on-chain funds: the wallet is funded in three payments, and a payment over 1,000,000 sats needs a swap of more
    // than the cap whatever leaves it holds.
    for (const part of [1, 2, 3]) {
      await step(name, `wallet C: receive 400000 sats from Alice (${part} of 3)`, () =>
        receiveFromAlice(c.page, 400_000, 600_000),
      );
    }
    await expectSparkBalance(c.page, FUNDED, 180_000);
    await settleSparkLeaves(c.accountId);
    const leaves = await sparkLeaves(c.accountId);
    record(name, 'wallet C: leaves', { leaves, available: await sparkAvailableLeaves(c.accountId) });
    const since = new Date();
    const invoice = await aliceInvoice(1_100_000, 'over the swap cap');
    await step(name, 'Send: destination and amount', async () => {
      await enterSparkDestination(c.page, invoice);
      const entry = c.page.getByTestId('passkey-spark-send-entry');
      await expect(entry).toBeVisible({ timeout: 30_000 });
      await entry.getByRole('button', { name: 'Continue', exact: true }).click();
    });
    const shown = await step(name, 'the cap sentence', async () => {
      await expect(c.page.getByText(SWAP_CAP_SENTENCE)).toBeVisible({ timeout: 180_000 });
      return screen(c.page);
    });
    await c.page.waitForTimeout(10_000);
    const requests = await sparkSignRequests(c.accountId, since);
    const signed = requests.filter((r) => r.job.startsWith('send') && r.status === 'answered');
    const sends = await newSends(c.accountId, 0);
    record(name, 'end', {
      screen: shown,
      confirmShown: await c.page
        .getByRole('button', { name: 'Confirm and send', exact: true })
        .isVisible()
        .catch(() => false),
      tryAgainShown: await c.page
        .getByRole('button', { name: 'Try again', exact: true })
        .isVisible()
        .catch(() => false),
      sends,
      signRequests: requests.map(
        (r) => `${r.job}/${r.method}/${r.status}${r.refusal_code ? `:${r.refusal_code}` : ''}`,
      ),
    });
    expect(signed).toEqual([]);
    expect(
      await c.page
        .getByRole('button', { name: 'Confirm and send', exact: true })
        .isVisible()
        .catch(() => false),
    ).toBe(false);
    expect(await aliceReceivedSats(invoice)).toBe(0);
    expect(await sparkBalance(c.page).catch(() => FUNDED)).toBe(FUNDED);
    await backToDesk(c.page);
  });

  // ------------------------------------------------------------------------------------------------------------
  // f) The transfer with device latency, per step
  // ------------------------------------------------------------------------------------------------------------

  for (const delayMs of [0, 200, 800]) {
    test(`f) device latency ${delayMs} ms per answer: session, receive and send, per step`, async () => {
      const name = `f-latency-${delayMs}`;
      const registered = Date.now();
      const w = await step(name, 'new wallet and Spark session', () =>
        newSparkWallet(browser, `Latency ${delayMs}`, { delayMs, refusals }),
      );
      extra.push(w);
      const sessionRequests = await sparkSignRequests(w.accountId);
      record(name, 'session sign requests', {
        count: sessionRequests.length,
        sinceRegistrationMs: Date.now() - registered,
      });
      const invoice = await step(name, 'receive: invoice of 5000 sats', () => createSparkInvoice(w.page, 5_000));
      const paying = Date.now();
      await alicePay(invoice);
      await step(name, 'receive: paid shown after Alice paid', () =>
        expect(w.page.getByTestId('passkey-spark-receive-paid')).toBeVisible({ timeout: 300_000 }),
      );
      record(name, 'receive: from Alice to the screen', { ms: Date.now() - paying });
      await leaveReceive(w.page);
      await expectSparkBalance(w.page, 5_000, 120_000);
      const target = await aliceInvoice(2_000, `latency ${delayMs}`);
      const offer = await step(
        name,
        'send: offer',
        () => prepareSparkSend(w.page, target),
        (o) => ({ amount: o.amount, fee: o.fee }),
      );
      const heldBefore = w.delay?.held.length ?? 0;
      const end = await step(
        name,
        'send: confirm until the end',
        () => confirmSparkSend(w.page, 300_000),
        (e) => ({ outcome: e.outcome }),
      );
      const held = (w.delay?.held ?? []).slice(heldBefore);
      record(name, 'send: device answers held', {
        answers: held.length,
        heldMs: held.reduce((sum, entry) => sum + entry.heldMs, 0),
        kinds: held.map((entry) => entry.kind),
      });
      expect(end.outcome).toBe('published');
      await expect.poll(() => aliceReceivedSats(target), { timeout: 60_000 }).toBe(2_000);
      expect(offer.amount).toBe(2_000);
      const all = await sparkSignRequests(w.accountId);
      record(name, 'sign requests of the wallet', {
        total: all.length,
        byJob: all.reduce<Record<string, number>>((counts, r) => {
          const key = `${r.job.replace(/:.*/, '')}/${r.method}/${r.status}`;
          counts[key] = (counts[key] ?? 0) + 1;
          return counts;
        }, {}),
      });
      await leaveSparkSend(w.page);
      await w.delay?.stop();
      await w.context.close();
    });
  }

  // ------------------------------------------------------------------------------------------------------------
  // b) Lightning between two Spark wallets, both directions
  // ------------------------------------------------------------------------------------------------------------
  //
  // Last, with two wallets of its own: an invoice of a Spark wallet is an invoice of the SSP's Lightning node, so a
  // Lightning payment from another Spark wallet of the same SSP asks that node to pay itself. The local SSP's node
  // (ldk-server) refuses a payment to itself ("Bolt11Send failed") and the SSP retries it while the invoice lives, so
  // the payer's leaves stay with the SSP. The case asserts what must hold whatever the SSP does: each payment is
  // handed over once, the receiver gets it at most once and exactly, and nothing moves twice.

  test('b) Lightning between two Spark wallets of the same SSP, both directions: at most once, exactly', async () => {
    const name = 'b-lightning-between-wallets';
    const one = await step(name, 'wallet one: new wallet', () => newSparkWallet(browser, 'Cases LN one', { refusals }));
    const two = await step(name, 'wallet two: new wallet', () => newSparkWallet(browser, 'Cases LN two', { refusals }));
    extra.push(one, two);
    await step(name, 'wallet one: receive 20000 sats from Alice', () => receiveFromAlice(one.page, 20_000));
    await step(name, 'wallet two: receive 20000 sats from Alice', () => receiveFromAlice(two.page, 20_000));
    const directions: [SparkWalletPage, SparkWalletPage, number, string][] = [
      [one, two, 3_000, 'one to two'],
      [two, one, 1_000, 'two to one'],
    ];
    const results: Record<string, unknown>[] = [];
    for (const [payer, payee, sats, label] of directions) {
      const payeeBefore = await storedBalance(payee.accountId);
      const invoice = await step(name, `${label}: invoice of ${sats} sats`, () => createSparkInvoice(payee.page, sats));
      const offer = await step(
        name,
        `${label}: offer`,
        () => prepareSparkSend(payer.page, invoice),
        (o) => ({ amount: o.amount, fee: o.fee }),
      );
      expect(offer.amount).toBe(sats);
      const end = await step(
        name,
        `${label}: confirm until the end`,
        () => confirmSparkSend(payer.page),
        (e) => ({ outcome: e.outcome }),
      );
      const paidShown = await payee.page
        .getByTestId('passkey-spark-receive-paid')
        .waitFor({ state: 'visible', timeout: 90_000 })
        .then(
          () => true,
          () => false,
        );
      const got = (await storedBalance(payee.accountId)) - payeeBefore;
      const payerSends = await newSends(payer.accountId, 0);
      results.push({ label, outcome: end.outcome, paidShown, payeeGot: got, payerSends });
      record(name, `${label}: at the payee after 90 s`, { paidShown, payeeGot: got, payerSends });
      expect(['published', 'unknown']).toContain(end.outcome);
      expect([0, sats]).toContain(got);
      expect(payerSends.filter((send) => send.status === 'published').length).toBeLessThanOrEqual(1);
      await leaveReceive(payee.page).catch(() => undefined);
      await leaveSparkSend(payer.page).catch(() => undefined);
    }
    record(name, 'end', { results });
  });
});
