/**
 * Full-Stack test for Lightning (never "E2E"): how many leaves a wallet really gets on this stack, and whether the
 * leaf cap of wallet-api's sync service (48 leaves per sign request) or the size limit of a signer answer (512 KiB)
 * can be reached for real. Runs only in the project `spark-leaves` of a run with the local Spark network.
 *
 * Owns no route.
 *
 * A measurement, not a gate: it records what happens (`LEAVES {...}`, the numbers of spark/README.md) and asserts
 * only that nothing is paid twice. Two attempts:
 *
 * - Many incoming payments, then one send over them. Alice pays the wallet several invoices of 65,535 sats, an
 *   amount the SSP can only pay out as many leaves (one per power of two). The leaves are counted in the operator's
 *   database after every payment. Then the wallet sends nearly all of it in one payment, which has to hand most of
 *   its leaves over.
 * - One incoming payment over more leaves than the cap: an amount the SSP's pool (8 leaves per denomination) can
 *   only pay out as 49 leaves.
 */

import { expect, test } from './fixtures';
import {
  aliceNetSats,
  aliceInvoice,
  alicePay,
  confirmSparkSend,
  createSparkInvoice,
  leaveReceive,
  leaveSparkSend,
  newSparkWallet,
  prepareSparkSend,
  sparkLeaves,
  sparkSendFacts,
  sparkSignRequestSizes,
  sparkWalletState,
} from './fixtures/spark';
import { waitFor } from './fixtures/wallet-api';

function record(values: Record<string, unknown>) {
  console.log(`LEAVES ${JSON.stringify(values)}`);
}

const flat = (text: string) => text.replace(/\s+/g, ' ').trim();
const message = (error: unknown) => flat(error instanceof Error ? error.message : String(error)).slice(0, 300);
const storedBalance = async (accountId: string) => Number((await sparkWalletState(accountId))?.balance_sats ?? 0);
const summary = (rows: Awaited<ReturnType<typeof sparkSignRequestSizes>>) =>
  rows.map(
    (row) =>
      `${row.job}/${row.method}/${row.status}${row.refusal_code ? `:${row.refusal_code}` : ''} leaves=${row.leaves} request=${row.request_bytes}B answer=${row.answer_bytes ?? '-'}B`,
  );

test.describe('leaves of a wallet on the local Spark network', () => {
  test('many incoming payments, then one send over their leaves', async ({ browser }) => {
    const PAYMENTS = Number(process.env.E2E_SPARK_LEAF_PAYMENTS ?? 5);
    const EACH = 65_535;
    const wallet = await newSparkWallet(browser, 'Leaves');
    try {
      for (let index = 1; index <= PAYMENTS; index += 1) {
        const since = new Date();
        const invoice = await createSparkInvoice(wallet.page, EACH);
        await alicePay(invoice);
        const arrived = await waitFor(
          `payment ${index}`,
          () => storedBalance(wallet.accountId),
          (sats) => sats >= index * EACH,
          300_000,
        ).then(
          () => true,
          () => false,
        );
        await leaveReceive(wallet.page).catch(() => undefined);
        record({
          step: 'incoming',
          index,
          arrived,
          balanceSats: await storedBalance(wallet.accountId),
          leaves: (await sparkLeaves(wallet.accountId)).map((entry) => `${entry.status}:${entry.count}`),
          walletState: await sparkWalletState(wallet.accountId),
          signRequests: summary(await sparkSignRequestSizes(wallet.accountId, since)),
        });
        if (!arrived) break;
      }
      // The SDK may regroup leaves by itself after a claim: read them again after a pause.
      await wallet.page.waitForTimeout(30_000);
      const leavesBefore = await sparkLeaves(wallet.accountId);
      const balance = await storedBalance(wallet.accountId);
      record({ step: 'before-send', balanceSats: balance, leaves: leavesBefore });

      // One send over nearly everything: it cannot be paid without most of the leaves.
      const amount = balance - 2_000;
      const aliceBefore = await aliceNetSats();
      const since = new Date();
      let offer: Awaited<ReturnType<typeof prepareSparkSend>> | undefined;
      let end: Awaited<ReturnType<typeof confirmSparkSend>> | undefined;
      let failure: string | undefined;
      try {
        offer = await prepareSparkSend(wallet.page, await aliceInvoice(amount, 'over many leaves'), undefined, 300_000);
        end = await confirmSparkSend(wallet.page, 300_000);
      } catch (error) {
        failure = message(error);
      }
      const shown = flat(await wallet.page.locator('body').innerText()).slice(0, 400);
      await wallet.page.waitForTimeout(20_000);
      const aliceGot = (await aliceNetSats()) - aliceBefore;
      record({
        step: 'send',
        amountSats: amount,
        offer: offer && { amount: offer.amount, fee: offer.fee, total: offer.total },
        end,
        failure,
        screen: shown,
        sends: (await sparkSendFacts(wallet.accountId)).map((send) => ({
          status: send.status,
          errorCode: send.error_code,
          amountSat: send.amount_sat,
          feeSat: send.fee_sat,
        })),
        signRequests: summary(await sparkSignRequestSizes(wallet.accountId, since)),
        leavesAfter: (await sparkLeaves(wallet.accountId)).map((entry) => `${entry.status}:${entry.count}`),
        walletState: await sparkWalletState(wallet.accountId),
        aliceReceivedSats: aliceGot,
      });
      expect([0, amount]).toContain(aliceGot);
      await leaveSparkSend(wallet.page).catch(() => undefined);
    } finally {
      await wallet.context.close();
    }
  });

  test('one incoming payment over more leaves than the cap', async ({ browser }) => {
    // 8 leaves of each of the six largest denominations of the SSP's pool and one more: 49 leaves when the SSP pays
    // largest first.
    const AMOUNT = 8 * (65_536 + 32_768 + 16_384 + 8_192 + 4_096 + 2_048) + 1_024;
    const wallet = await newSparkWallet(browser, 'Leaves, one payment');
    try {
      const aliceBefore = await aliceNetSats();
      const since = new Date();
      const invoice = await createSparkInvoice(wallet.page, AMOUNT);
      let paid: string | undefined;
      await alicePay(invoice).catch((error) => {
        paid = message(error);
      });
      const arrived = await waitFor(
        'the payment',
        () => storedBalance(wallet.accountId),
        (sats) => sats >= AMOUNT,
        240_000,
      ).then(
        () => true,
        () => false,
      );
      record({
        step: 'one-large-incoming',
        amountSats: AMOUNT,
        alicePayError: paid,
        arrived,
        balanceSats: await storedBalance(wallet.accountId),
        alicePaidSats: aliceBefore - (await aliceNetSats()),
        leaves: (await sparkLeaves(wallet.accountId)).map((entry) => `${entry.status}:${entry.count}`),
        walletState: await sparkWalletState(wallet.accountId),
        signRequests: summary(await sparkSignRequestSizes(wallet.accountId, since)),
        screen: flat(await wallet.page.locator('body').innerText()).slice(0, 400),
      });
    } finally {
      await wallet.context.close();
    }
  });
});
