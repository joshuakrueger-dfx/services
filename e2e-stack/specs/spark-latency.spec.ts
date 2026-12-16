/**
 * Full-Stack test for Lightning (never "E2E"): the transfer measurement with artificial device latency (wallet-api
 * docs/spark-spike.md, sections 4, 7 and 8: a Spark transfer and its claim over the database path, with the
 * device answering late). Runs only in the project `spark-latency` of a run with the local Spark network.
 *
 * Owns no route.
 *
 * The chain is the real one: the app and the device signer of @dfx.swiss/wallet in Chromium -> front-api ->
 * wallet-api -> its sync service with the proxy signers -> Breez SDK -> the local operators and the SSP ->
 * Lightning -> Alice. The device is the browser. Its latency is injected into its answer path
 * (`delayDeviceAnswers`, fixtures/spark.ts): every answer or refusal of a sign request, and the signature of a
 * send, leaves the browser only after the delay; the server is not slowed. The device answers its sign requests
 * one after the other, so the delays of one job add up.
 *
 * Per delay a new wallet: its Spark session (the operator logins), a received Lightning payment with its claim, a
 * payment to a BOLT11 invoice of Alice, and a transfer to the Spark address of a second wallet, which claims it
 * with the same latency. Each stage prints the sign requests wallet-api stored for it (job/method/status) and its
 * times as `LATENCY {...}`. A stage that fails is recorded with what failed and what the screen showed; the
 * measurement goes on. The last test waits out the proxy's limits (60 s for a sign answer, 30 s for the operator
 * login) with a delay of 65 s and records the failure mode, the end state and that nothing was paid twice.
 */

import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import {
  aliceNetSats,
  aliceInvoice,
  alicePay,
  confirmSparkSend,
  countSignRequests,
  createSparkInvoice,
  leaveReceive,
  ensureSparkWalletOpen,
  keepWalletAwake,
  leaveSparkSend,
  newSparkWallet,
  openSparkAddress,
  prepareSparkSend,
  receiveFromAlice,
  sparkBalance,
  sparkSends,
  sparkSignRequests,
  sparkWalletState,
  type DeviceDelay,
  type SparkWalletPage,
} from './fixtures/spark';
import { waitFor } from './fixtures/wallet-api';

const DELAYS_MS = [0, 1_000, 2_000, 5_000, 10_000];
const BEYOND_MS = 65_000;
const FUND_SATS = 30_000;
const INVOICE_SATS = 5_000;
const TRANSFER_SATS = 4_000;

function record(values: Record<string, unknown>) {
  console.log(`LATENCY ${JSON.stringify(values)}`);
}

const flat = (text: string) => text.replace(/\s+/g, ' ').trim();
const screen = async (page: Page) => flat(await page.locator('body').innerText()).slice(0, 400);
const message = (error: unknown) => flat(error instanceof Error ? error.message : String(error)).slice(0, 300);

/** Runs a stage and answers its result with its time and its sign requests, or what failed. */
async function stage<T extends Record<string, unknown>>(
  delayMs: number,
  name: string,
  wallet: SparkWalletPage,
  run: () => Promise<T>,
  since = new Date(),
): Promise<(T & { ok: true }) | { ok: false }> {
  const started = Date.now();
  try {
    const result = await run();
    const rows = await sparkSignRequests(wallet.accountId, since);
    record({
      delayMs,
      stage: name,
      ok: true,
      ms: Date.now() - started,
      signRequests: countSignRequests(rows),
      ...result,
    });
    return { ...result, ok: true };
  } catch (error) {
    const rows = await sparkSignRequests(wallet.accountId, since);
    record({
      delayMs,
      stage: name,
      ok: false,
      ms: Date.now() - started,
      signRequests: countSignRequests(rows),
      error: message(error),
      screen: await screen(wallet.page).catch(() => ''),
    });
    return { ok: false };
  }
}

/** The balance the sync service stored for the account, in sats. */
const storedBalance = async (accountId: string) => Number((await sparkWalletState(accountId))?.balance_sats ?? 0);

test.describe('Lightning with device latency, full stack on a local Spark network', () => {
  let receiver: SparkWalletPage & { delay?: DeviceDelay };
  let receiverAddress: string;
  let stopAwake: () => void = () => undefined;

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000);
    // The second wallet: the receiver of the Spark-address transfers. Its device gets the latency of each run.
    receiver = await newSparkWallet(browser, 'Latency receiver', { delayMs: 0 });
    receiverAddress = await openSparkAddress(receiver.page);
    await leaveReceive(receiver.page);
    record({ stage: 'receiver', sparkAddressPrefix: receiverAddress.slice(0, 8), length: receiverAddress.length });
    // The receiver waits through the other stages: without activity the app would lock it after 15 minutes.
    stopAwake = keepWalletAwake(receiver.page);
  });

  test.afterAll(async () => {
    stopAwake();
    await receiver?.context.close();
  });

  for (const delayMs of DELAYS_MS) {
    test(`device answers after ${delayMs / 1000} s`, async ({ browser }) => {
      const wait = 600_000;
      const started = new Date();
      // The session: the identity proof, then the operator logins as sign requests of the job `session`.
      const opening = Date.now();
      const wallet = await newSparkWallet(browser, `Latency ${delayMs}`, { delayMs, sessionTimeoutMs: 0 });
      try {
        const session = await stage(
          delayMs,
          'session',
          wallet,
          async () => {
            await expect(wallet.page.getByTestId('passkey-spark-sats').first()).toBeVisible({ timeout: wait });
            return { sessionMs: Date.now() - opening, registerMs: wallet.registeredAt - opening };
          },
          started,
        );
        if (!session.ok) return;

        // Receive and claim: an invoice of the wallet, paid by Alice; the sync service claims the transfer.
        const aliceBefore = await aliceNetSats();
        const receiveSince = new Date();
        const received = await stage(
          delayMs,
          'receive-claim',
          wallet,
          async () => {
            const asked = Date.now();
            const invoice = await createSparkInvoice(wallet.page, FUND_SATS, wait);
            const invoiceMs = Date.now() - asked;
            const paying = Date.now();
            await alicePay(invoice);
            await waitFor(
              'the claimed balance',
              () => storedBalance(wallet.accountId),
              (sats) => sats >= FUND_SATS,
              wait,
            );
            const claimedMs = Date.now() - paying;
            await expect(wallet.page.getByTestId('passkey-spark-receive-paid')).toBeVisible({ timeout: wait });
            const paidShownMs = Date.now() - paying;
            await leaveReceive(wallet.page);
            return { invoiceMs, claimedMs, paidShownMs, alicePaidSats: aliceBefore - (await aliceNetSats()) };
          },
          receiveSince,
        );
        if (!received.ok) return;

        // A payment to a BOLT11 invoice of Alice.
        const aliceBeforeSend = await aliceNetSats();
        const sendSince = new Date();
        await stage(
          delayMs,
          'send-bolt11',
          wallet,
          async () => {
            const invoice = await aliceInvoice(INVOICE_SATS, `latency ${delayMs}`);
            const asked = Date.now();
            const offer = await prepareSparkSend(wallet.page, invoice, undefined, wait);
            const offerMs = Date.now() - asked;
            const end = await confirmSparkSend(wallet.page, wait);
            await expect.poll(aliceNetSats, { timeout: 60_000 }).toBe(aliceBeforeSend + INVOICE_SATS);
            return {
              offerMs,
              sentMs: end.ms,
              outcome: end.outcome,
              fee: offer.fee,
              total: offer.total,
              aliceReceivedSats: (await aliceNetSats()) - aliceBeforeSend,
            };
          },
          sendSince,
        );
        await leaveSparkSend(wallet.page).catch(() => undefined);

        // A transfer to the Spark address of the second wallet, whose device has the same latency for its claim.
        await ensureSparkWalletOpen(receiver.page);
        receiver.delay?.set(delayMs);
        const receiverBefore = await storedBalance(receiver.accountId);
        const transferSince = new Date();
        await stage(
          delayMs,
          'spark-transfer',
          wallet,
          async () => {
            const asked = Date.now();
            const offer = await prepareSparkSend(wallet.page, receiverAddress, TRANSFER_SATS, wait);
            const offerMs = Date.now() - asked;
            const end = await confirmSparkSend(wallet.page, wait);
            const confirmedAt = Date.now() - end.ms;
            await waitFor(
              "the receiver's claimed balance",
              () => storedBalance(receiver.accountId),
              (sats) => sats >= receiverBefore + TRANSFER_SATS,
              wait,
            );
            const receiverClaimedMs = Date.now() - confirmedAt;
            const receiverRows = await sparkSignRequests(receiver.accountId, transferSince);
            return {
              offerMs,
              sentMs: end.ms,
              outcome: end.outcome,
              fee: offer.fee,
              total: offer.total,
              receiverClaimedMs,
              receiverGotSats: (await storedBalance(receiver.accountId)) - receiverBefore,
              receiverSignRequests: countSignRequests(receiverRows),
            };
          },
          transferSince,
        );
        await leaveSparkSend(wallet.page).catch(() => undefined);
        record({
          delayMs,
          stage: 'end',
          balanceSats: await storedBalance(wallet.accountId),
          sends: (await sparkSends(wallet.accountId)).map(
            (send) => `${send.status}:${send.amount_sat}+${send.fee_sat}`,
          ),
          answersHeld: wallet.delay?.held.length,
        });
      } finally {
        receiver.delay?.set(0);
        await wallet.context.close();
      }
    });
  }

  test(`device answers after ${BEYOND_MS / 1000} s, beyond the proxy's limits`, async ({ browser }) => {
    const delayMs = BEYOND_MS;

    // 1. The session of a new wallet: the operator login waits 30 s for its answer.
    const late = await newSparkWallet(browser, 'Latency beyond, session', { delayMs, sessionTimeoutMs: 0 });
    try {
      const since = new Date(late.registeredAt - 5_000);
      await late.page.waitForTimeout(150_000);
      const shown = await late.page
        .getByTestId('passkey-spark-sats')
        .first()
        .isVisible()
        .catch(() => false);
      record({
        delayMs,
        stage: 'session',
        ok: shown,
        afterMs: Date.now() - late.registeredAt,
        signRequests: countSignRequests(await sparkSignRequests(late.accountId, since)),
        walletState: await sparkWalletState(late.accountId),
        answersHeld: late.delay?.held.map((entry) => `${entry.kind}:${entry.status}`),
        screen: await screen(late.page),
      });
      // The device answers in time again: does the session open?
      late.delay?.set(0);
      const recovering = Date.now();
      const opened = await late.page
        .getByTestId('passkey-spark-sats')
        .first()
        .waitFor({ state: 'visible', timeout: 300_000 })
        .then(
          () => true,
          () => false,
        );
      record({
        delayMs,
        stage: 'session-recovery',
        ok: opened,
        ms: Date.now() - recovering,
        walletState: await sparkWalletState(late.accountId),
        screen: opened ? undefined : await screen(late.page),
      });
    } finally {
      await late.context.close();
    }

    // 2.-4. A wallet with an open session and funds, then the latency.
    const wallet = await newSparkWallet(browser, 'Latency beyond', { delayMs: 0 });
    try {
      await receiveFromAlice(wallet.page, FUND_SATS);
      const funded = await storedBalance(wallet.accountId);

      // 2. The claim of a received payment: the invoice exists, Alice pays, every sign request waits 60 s.
      const invoice = await createSparkInvoice(wallet.page, 6_000);
      wallet.delay?.set(delayMs);
      const aliceBefore = await aliceNetSats();
      let since = new Date();
      await alicePay(invoice);
      await wallet.page.waitForTimeout(200_000);
      record({
        delayMs,
        stage: 'receive-claim',
        ok: (await storedBalance(wallet.accountId)) >= funded + 6_000,
        afterMs: 200_000,
        alicePaidSats: aliceBefore - (await aliceNetSats()),
        balanceSats: await storedBalance(wallet.accountId),
        walletState: await sparkWalletState(wallet.accountId),
        signRequests: countSignRequests(await sparkSignRequests(wallet.accountId, since)),
        answersHeld: wallet.delay?.held.map((entry) => `${entry.kind}:${entry.status}`),
        screen: await screen(wallet.page),
      });
      // The device answers in time again: the payment is claimed once.
      wallet.delay?.set(0);
      const recovering = Date.now();
      const claimed = await waitFor(
        'the claim after the latency',
        () => storedBalance(wallet.accountId),
        (sats) => sats >= funded + 6_000,
        600_000,
      ).then(
        (sats) => sats,
        () => -1,
      );
      record({
        delayMs,
        stage: 'receive-claim-recovery',
        ok: claimed === funded + 6_000,
        ms: Date.now() - recovering,
        balanceSats: claimed,
        expectedSats: funded + 6_000,
        alicePaidSats: aliceBefore - (await aliceNetSats()),
      });
      await leaveReceive(wallet.page).catch(() => undefined);

      // 3. A payment to a BOLT11 invoice.
      await ensureSparkWalletOpen(receiver.page);
      for (const [name, destination, sats] of [
        ['send-bolt11', await aliceInvoice(INVOICE_SATS, 'latency beyond'), undefined],
        ['spark-transfer', receiverAddress, TRANSFER_SATS],
      ] as [string, string, number | undefined][]) {
        const balanceBefore = await storedBalance(wallet.accountId);
        const aliceBeforeSend = await aliceNetSats();
        const receiverBefore = await storedBalance(receiver.accountId);
        const sendsBefore = (await sparkSends(wallet.accountId)).length;
        wallet.delay?.set(delayMs);
        since = new Date();
        const started = Date.now();
        let offer: string | undefined;
        let end: { outcome: string; text: string; ms: number } | undefined;
        let failure: string | undefined;
        try {
          offer = (await prepareSparkSend(wallet.page, destination, sats, 300_000)).text.slice(0, 200);
          end = await confirmSparkSend(wallet.page, 400_000);
        } catch (error) {
          failure = message(error);
        }
        const shown = await screen(wallet.page);
        wallet.delay?.set(0);
        // Whatever the screen says: what arrived, and what the rows say, a minute later.
        await wallet.page.waitForTimeout(60_000);
        const sends = (await sparkSends(wallet.accountId)).slice(sendsBefore);
        record({
          delayMs,
          stage: name,
          ms: Date.now() - started - 60_000,
          offerShown: offer !== undefined,
          end,
          failure,
          screen: shown,
          sends: sends.map((send) => ({
            status: send.status,
            errorCode: send.error_code,
            amountSat: send.amount_sat,
            feeSat: send.fee_sat,
            requestId: send.client_request_id !== null,
          })),
          rowsPerRequestId: Object.values(
            sends.reduce<Record<string, number>>((counts, send) => {
              const key = send.client_request_id ?? send.id;
              counts[key] = (counts[key] ?? 0) + 1;
              return counts;
            }, {}),
          ),
          signRequests: countSignRequests(await sparkSignRequests(wallet.accountId, since)),
          answersHeld: wallet.delay?.held.slice(-6).map((entry) => `${entry.kind}:${entry.status}:${entry.heldMs}`),
          walletSpentSats: balanceBefore - (await storedBalance(wallet.accountId)),
          aliceReceivedSats: (await aliceNetSats()) - aliceBeforeSend,
          receiverGotSats: (await storedBalance(receiver.accountId)) - receiverBefore,
          deskBalance: await sparkBalance(wallet.page).catch(() => -1),
        });
        await leaveSparkSend(wallet.page).catch(() => undefined);
      }
    } finally {
      await wallet.context.close();
    }
  });
});
