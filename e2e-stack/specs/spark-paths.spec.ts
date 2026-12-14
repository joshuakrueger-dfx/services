/**
 * Full-Stack test for Lightning (never "E2E"): the paths that need no new app screen, on the existing screens and
 * with the controls of fixtures/stations.ts and fixtures/spark.ts. Runs only in the project `spark-paths` of a run
 * with the local Spark network.
 *
 * Owns no route.
 *
 * Two passkey wallets in two browser contexts, the first funded from Alice. In order: Lightning between the two
 * Spark wallets, a transfer to the Spark address of the second wallet, an expired invoice, the renewal of an offer
 * that ran out (the sync service with a package lifetime of 30 s), the sync service stopped during a send, Alice's
 * Lightning node stopped, the SSP's Lightning node stopped, and the SSP stopped at the publish of a send.
 *
 * Each case records what the screen showed, the final rows of wallet-api's database and what arrived (`PATH
 * {...}`, the numbers of spark/README.md). What a case asserts is what must hold whatever the stack answers: a
 * payment arrives at most once, a request id has one row, and the stations run again afterwards. How each path
 * ends on this stack is the measured result, not an expectation of this file.
 */

import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import {
  aliceNetSats,
  aliceInvoice,
  confirmSparkSend,
  createSparkInvoice,
  enterSparkDestination,
  expectSparkBalance,
  leaveReceive,
  keepWalletAwake,
  leaveSparkSend,
  newSparkWallet,
  openSparkAddress,
  prepareSparkSend,
  receiveFromAlice,
  sparkBalance,
  sparkPayments,
  sparkSendEnd,
  sparkSendFacts,
  sparkWalletState,
  waitForLightningChannel,
  type SparkWalletPage,
} from './fixtures/spark';
import { startStation, stationState, stopStation, withSparkPackageLifetime, type Station } from './fixtures/stations';
import { waitFor } from './fixtures/wallet-api';

function record(path: string, values: Record<string, unknown>) {
  console.log(`PATH ${JSON.stringify({ path, ...values })}`);
}

const flat = (text: string) => text.replace(/\s+/g, ' ').trim();
const screen = async (page: Page) => flat(await page.locator('body').innerText()).slice(0, 500);
const message = (error: unknown) => flat(error instanceof Error ? error.message : String(error)).slice(0, 300);
const storedBalance = async (accountId: string) => Number((await sparkWalletState(accountId))?.balance_sats ?? 0);

/** The facts of the sends an account got since `before` rows, as the report prints them. */
async function newSends(accountId: string, before: number) {
  return (await sparkSendFacts(accountId)).slice(before).map((send) => ({
    status: send.status,
    errorCode: send.error_code,
    amountSat: send.amount_sat,
    feeSat: send.fee_sat,
    clientRequestId: send.client_request_id,
    renewals: send.renewals,
    paymentId: send.payment_id !== null,
  }));
}

/** Every request id of the sends has exactly one row. */
function expectOneRowPerRequestId(sends: { clientRequestId: unknown }[]) {
  const ids = sends.map((send) => send.clientRequestId).filter((id) => id !== null && id !== undefined);
  expect(new Set(ids).size).toBe(ids.length);
}

/** Waits until every send of the account has ended or its outcome is unknown, and answers the statuses. */
async function settled(accountId: string, timeoutMs = 240_000): Promise<string[]> {
  const open = ['requested', 'prepared', 'signed', 'publishing'];
  return waitFor(
    'the sends to settle',
    async () => (await sparkSendFacts(accountId)).map((send) => String(send.status)),
    (statuses) => statuses.every((status) => !open.includes(status)),
    timeoutMs,
  ).catch(async () => (await sparkSendFacts(accountId)).map((send) => String(send.status)));
}

test.describe.configure({ mode: 'default' });

test.describe('Lightning paths on the existing screens, full stack on a local Spark network', () => {
  let one: SparkWalletPage;
  let two: SparkWalletPage;
  let twoAddress: string;
  const awake: (() => void)[] = [];

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(600_000);
    one = await newSparkWallet(browser, 'Paths one');
    two = await newSparkWallet(browser, 'Paths two');
    await receiveFromAlice(one.page, 80_000);
    await expectSparkBalance(one.page, 80_000);
    // Without activity the app locks a wallet after 15 minutes, and a locked wallet claims nothing.
    awake.push(keepWalletAwake(one.page), keepWalletAwake(two.page));
    twoAddress = await openSparkAddress(two.page);
    await leaveReceive(two.page);
  });

  test.afterAll(async () => {
    // Whatever a case left: every station runs again.
    for (const station of ['wallet-sync', 'spark-sspd', 'spark-ldk-ssp', 'spark-ldk-alice'] as Station[]) {
      if (!(await stationState(station)).running) await startStation(station).catch(() => undefined);
    }
    await one?.context.close();
    awake.forEach((stop) => stop());
    await two?.context.close();
  });

  test('Lightning between two Spark wallets of this stack', async () => {
    const before = (await sparkSendFacts(one.accountId)).length;
    const oneBefore = await storedBalance(one.accountId);
    const twoBefore = await storedBalance(two.accountId);
    const invoice = await createSparkInvoice(two.page, 3_000);
    let offer: Awaited<ReturnType<typeof prepareSparkSend>> | undefined;
    let end: Awaited<ReturnType<typeof confirmSparkSend>> | undefined;
    let failure: string | undefined;
    let shown = '';
    try {
      offer = await prepareSparkSend(one.page, invoice);
      end = await confirmSparkSend(one.page);
    } catch (error) {
      failure = message(error);
    }
    shown = await screen(one.page);
    const statuses = await settled(one.accountId);
    await one.page.waitForTimeout(15_000);
    const paidShown = await two.page
      .getByTestId('passkey-spark-receive-paid')
      .isVisible()
      .catch(() => false);
    const sends = await newSends(one.accountId, before);
    const twoGot = (await storedBalance(two.accountId)) - twoBefore;
    record('lightning-between-two-spark-wallets', {
      offer: offer && { amount: offer.amount, fee: offer.fee, total: offer.total },
      end,
      failure,
      screen: shown,
      receiverShowsPaid: paidShown,
      sends,
      statuses,
      senderSpentSats: oneBefore - (await storedBalance(one.accountId)),
      receiverGotSats: twoGot,
      receiverPayments: (await sparkPayments(two.accountId)).map(
        (p) => `${p.direction}:${p.method}:${p.status}:${p.amount_sats}`,
      ),
    });
    expect([0, 3_000]).toContain(twoGot);
    expectOneRowPerRequestId(sends);
    await leaveSparkSend(one.page).catch(() => undefined);
    await leaveReceive(two.page).catch(() => undefined);
  });

  test('a transfer to the Spark address of the second wallet', async () => {
    const before = (await sparkSendFacts(one.accountId)).length;
    const oneBefore = await storedBalance(one.accountId);
    const twoBefore = await storedBalance(two.accountId);
    const asked = Date.now();
    const offer = await prepareSparkSend(one.page, twoAddress, 4_000);
    const offerMs = Date.now() - asked;
    const end = await confirmSparkSend(one.page);
    const confirmedAt = Date.now() - end.ms;
    await waitFor(
      'the transfer at the second wallet',
      () => storedBalance(two.accountId),
      (sats) => sats >= twoBefore + 4_000,
      180_000,
    );
    const claimedMs = Date.now() - confirmedAt;
    await expectSparkBalance(two.page, twoBefore + 4_000);
    const sends = await newSends(one.accountId, before);
    record('spark-address-transfer', {
      offer: { amount: offer.amount, fee: offer.fee, total: offer.total },
      offerMs,
      end,
      receiverClaimedMs: claimedMs,
      sends,
      senderSpentSats: oneBefore - (await storedBalance(one.accountId)),
      receiverGotSats: (await storedBalance(two.accountId)) - twoBefore,
      receiverDeskSats: await sparkBalance(two.page),
      entryShows: offer.text.slice(0, 200),
    });
    expect(end.outcome).toBe('published');
    expect((await storedBalance(two.accountId)) - twoBefore).toBe(4_000);
    expectOneRowPerRequestId(sends);
    await leaveSparkSend(one.page);
  });

  test('an expired invoice: entered after its expiry, and expired between the offer and the confirmation', async () => {
    const aliceBefore = await aliceNetSats();
    const oneBefore = await storedBalance(one.accountId);
    const before = (await sparkSendFacts(one.accountId)).length;

    // Entered after its expiry: the destination check.
    const stale = await aliceInvoice(2_000, 'expired before entry', 3);
    await one.page.waitForTimeout(5_000);
    await enterSparkDestination(one.page, stale);
    await one.page.waitForTimeout(5_000);
    const entryShown = await screen(one.page);
    const offered = await one.page
      .getByTestId('passkey-spark-send-entry')
      .isVisible()
      .catch(() => false);
    record('expired-invoice-at-entry', { sendViewOpened: offered, screen: entryShown });
    // Back to the desk, whatever the dialog shows.
    await one.page.keyboard.press('Escape');
    await leaveSparkSend(one.page).catch(async () => {
      await one.page.goBack().catch(() => undefined);
    });

    // Expired between the offer and the confirmation.
    const short = await aliceInvoice(2_000, 'expires after the offer', 45);
    const issued = Date.now();
    let offer: Awaited<ReturnType<typeof prepareSparkSend>> | undefined;
    let end: Awaited<ReturnType<typeof confirmSparkSend>> | undefined;
    let failure: string | undefined;
    try {
      offer = await prepareSparkSend(one.page, short);
      const offerShows = offer.text.slice(0, 300);
      await one.page.waitForTimeout(Math.max(0, 50_000 - (Date.now() - issued)));
      const expiredShows = await screen(one.page);
      end = await confirmSparkSend(one.page);
      record('expired-invoice-offer', { offerShows, afterExpiryShows: expiredShows });
    } catch (error) {
      failure = message(error);
    }
    const shown = await screen(one.page);
    const statuses = await settled(one.accountId);
    await one.page.waitForTimeout(20_000);
    const sends = await newSends(one.accountId, before);
    const aliceGot = (await aliceNetSats()) - aliceBefore;
    record('expired-invoice-after-offer', {
      end,
      failure,
      screen: shown,
      sends,
      statuses,
      aliceReceivedSats: aliceGot,
      senderSpentSats: oneBefore - (await storedBalance(one.accountId)),
    });
    expect(aliceGot).toBe(0);
    expectOneRowPerRequestId(sends);
    await leaveSparkSend(one.page).catch(() => undefined);
  });

  test('renew in the browser: an offer that ran out is renewed and paid once', async () => {
    const aliceBefore = await aliceNetSats();
    const before = (await sparkSendFacts(one.accountId)).length;
    await withSparkPackageLifetime(30, async () => {
      // The session of the wallet comes back after the restart of the sync service.
      await expect(one.page.getByTestId('passkey-spark-sats').first()).toBeVisible({ timeout: 180_000 });
      const invoice = await aliceInvoice(5_000, 'renewed offer');
      const offer = await prepareSparkSend(one.page, invoice, undefined, 240_000);
      const firstShows = offer.text.slice(0, 300);
      const prepared = await newSends(one.accountId, before);
      // The visitor leaves the offer open past its 30 seconds.
      await one.page.waitForTimeout(40_000);
      const expiredShows = await screen(one.page);
      const expiredRows = await newSends(one.accountId, before);
      // Confirming it now: the package renews what ran out and shows the offer again, or sends.
      await one.page.getByRole('button', { name: 'Confirm and send', exact: true }).click();
      await one.page.waitForTimeout(15_000);
      const afterConfirmShows = await screen(one.page);
      const renewedOffer = await one.page
        .getByTestId('passkey-spark-send-confirm')
        .isVisible()
        .catch(() => false);
      let end: { outcome: string; text: string; ms?: number } | undefined;
      if (renewedOffer) {
        end = await confirmSparkSend(one.page);
      } else {
        end = await sparkSendEnd(one.page).catch(() => undefined);
      }
      const statuses = await settled(one.accountId);
      const sends = await newSends(one.accountId, before);
      await expect.poll(aliceNetSats, { timeout: 60_000 }).toBeGreaterThanOrEqual(aliceBefore);
      const aliceGot = (await aliceNetSats()) - aliceBefore;
      record('renew', {
        lifetimeSeconds: 30,
        firstOfferShows: firstShows,
        rowsAtOffer: prepared,
        afterLifetimeShows: expiredShows,
        rowsAfterLifetime: expiredRows,
        afterConfirmShows,
        renewedOfferShown: renewedOffer,
        end,
        sends,
        statuses,
        aliceReceivedSats: aliceGot,
      });
      expect([0, 5_000]).toContain(aliceGot);
      expectOneRowPerRequestId(sends);
      await leaveSparkSend(one.page).catch(() => undefined);
    });
    await expect(one.page.getByTestId('passkey-spark-sats').first()).toBeVisible({ timeout: 180_000 });
  });

  test('the sync service stopped during a send: nothing is paid until it runs again, then once', async () => {
    const aliceBefore = await aliceNetSats();
    const before = (await sparkSendFacts(one.accountId)).length;
    const invoice = await aliceInvoice(2_500, 'sync service stopped');
    const offer = await prepareSparkSend(one.page, invoice);
    // Stopped at once (SIGKILL) before the visitor confirms: the signature is stored, nothing takes it up.
    await stopStation('wallet-sync', { kill: true });
    let whileStopped = '';
    let rowsWhileStopped: unknown;
    let aliceWhileStopped = 0;
    try {
      await one.page.getByRole('button', { name: 'Confirm and send', exact: true }).click();
      await one.page.waitForTimeout(45_000);
      whileStopped = await screen(one.page);
      rowsWhileStopped = await newSends(one.accountId, before);
      aliceWhileStopped = (await aliceNetSats()) - aliceBefore;
    } finally {
      await startStation('wallet-sync');
    }
    const restarted = Date.now();
    const statuses = await settled(one.accountId, 300_000);
    const settledMs = Date.now() - restarted;
    const end = await sparkSendEnd(one.page, 300_000).catch(() => undefined);
    await one.page.waitForTimeout(15_000);
    const sends = await newSends(one.accountId, before);
    const aliceGot = (await aliceNetSats()) - aliceBefore;
    record('sync-service-stopped', {
      offer: { amount: offer.amount, fee: offer.fee, total: offer.total },
      whileStoppedShows: whileStopped,
      rowsWhileStopped,
      aliceReceivedWhileStopped: aliceWhileStopped,
      settledAfterRestartMs: settledMs,
      end,
      screen: await screen(one.page),
      sends,
      statuses,
      aliceReceivedSats: aliceGot,
    });
    expect(aliceWhileStopped).toBe(0);
    expect([0, 2_500]).toContain(aliceGot);
    expectOneRowPerRequestId(sends);
    await leaveSparkSend(one.page).catch(() => undefined);
    await expect(one.page.getByTestId('passkey-spark-sats').first()).toBeVisible({ timeout: 180_000 });
  });

  for (const [station, title, sats] of [
    ['spark-ldk-alice', "Alice's Lightning node stopped: the payment cannot arrive", 2_100],
    ['spark-ldk-ssp', "the SSP's Lightning node stopped at the publish of a send", 2_200],
    ['spark-sspd', 'the SSP stopped at the publish of a send', 2_300],
  ] as [Station, string, number][]) {
    test(title, async () => {
      const aliceBefore = await aliceNetSats();
      const oneBefore = await storedBalance(one.accountId);
      const before = (await sparkSendFacts(one.accountId)).length;
      const invoice = await aliceInvoice(sats, `stopped: ${station}`);
      const offer = await prepareSparkSend(one.page, invoice);
      await stopStation(station, { kill: true });
      let end: Awaited<ReturnType<typeof confirmSparkSend>> | undefined;
      let failure: string | undefined;
      let whileStopped = '';
      let rowsWhileStopped: unknown;
      try {
        try {
          end = await confirmSparkSend(one.page, 200_000);
        } catch (error) {
          failure = message(error);
        }
        whileStopped = await screen(one.page);
        rowsWhileStopped = await newSends(one.accountId, before);
      } finally {
        await startStation(station);
        if (station !== 'spark-sspd') await waitForLightningChannel();
      }
      // The station runs again: what the wallet makes of the send. An unknown outcome is read again as a visitor
      // would ("Check again"), never paid again.
      const again = one.page.getByRole('button', { name: 'Check again', exact: true });
      const checks: string[] = [];
      for (let attempt = 0; attempt < 6; attempt += 1) {
        if (!(await again.isVisible().catch(() => false))) break;
        await again.click();
        await one.page.waitForTimeout(20_000);
        const done = one.page.getByTestId('passkey-spark-send-done');
        checks.push((await done.getAttribute('data-outcome').catch(() => null)) ?? 'other');
      }
      const statuses = await settled(one.accountId, 120_000);
      await one.page.waitForTimeout(30_000);
      const sends = await newSends(one.accountId, before);
      const aliceGot = (await aliceNetSats()) - aliceBefore;
      record(`stopped-${station}`, {
        offer: { amount: offer.amount, fee: offer.fee, total: offer.total },
        end,
        failure,
        whileStoppedShows: whileStopped,
        rowsWhileStopped,
        checksAfterRestart: checks,
        finalScreen: await screen(one.page),
        sends,
        statuses,
        aliceReceivedSats: aliceGot,
        senderSpentSats: oneBefore - (await storedBalance(one.accountId)),
        walletState: await sparkWalletState(one.accountId),
      });
      expect([0, sats]).toContain(aliceGot);
      expectOneRowPerRequestId(sends);
      await leaveSparkSend(one.page).catch(() => undefined);
    });
  }
});
