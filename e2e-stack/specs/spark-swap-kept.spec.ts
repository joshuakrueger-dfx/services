/**
 * Full-Stack test for Lightning (never "E2E"): the leaf swap the user confirmed, through the real device. Runs in the
 * project `spark-cases` of a run with the local Spark network, after stage 3 (spark/README.md, "The swap the user was
 * shown").
 *
 * Owns no route.
 *
 * Breez SDK 0.28.3 picks the leaves of a swap in the order its tree store returns them (`SLIM_LEAF_CANDIDATES_SQL` has
 * no ORDER BY), and a refresh of the leaves rewrites the rows. wallet-api keeps the swap package of the prepare and
 * carries out exactly that one while its leaves are held (fix/spark-swap-kept-plan); when they are not, nothing is
 * signed and the send is offered anew. Each case uses a wallet with three leaves (8,192, 2,048 and 1,024 sats) and a
 * payment of 3,000 sats, whose swap is either the leaf of 8,192 or the two small leaves, by the order of the rows:
 * (i)a between the offer and the confirmation the wallet's leaf rows are written again in another order, as a refresh
 *      of the leaves writes them (delete and insert in one transaction): the swap shown is carried out (its leaves
 *      sign the swap), one confirmation, published;
 * (i)b the leaves of the swap shown taken by a reservation of the wallet's own store between the offer and the
 *      confirmation, as a payment that holds them does: nothing is signed, the send is offered anew with the other
 *      swap value, the user confirms again, published.
 * Every step prints a `CASE` line with its time; every refused sign request a `REFUSED` line and one `REFUSED-SUMMARY`
 * line of the set.
 */

import type { Browser } from '@playwright/test';
import { Client } from 'pg';
import { expect, test } from './fixtures';
import { flat, record, step } from './fixtures/scan-to-pay';
import {
  aliceInvoice,
  aliceReceivedSats,
  describeRefusals,
  expectSparkBalance,
  keepWalletAwake,
  leaveSparkSend,
  newSparkWallet,
  prepareSparkSend,
  receiveFromAlice,
  settleSparkLeaves,
  sparkSdkDb,
  sparkSendEnd,
  sparkSendFacts,
  sparkSignRequests,
  type DeviceRefusal,
  type SparkWalletPage,
} from './fixtures/spark';
import { walletDb } from './fixtures/wallet-api';

/** The leaves of each case's wallet, one receive each: two orders of the rows give two different swaps. */
const LEAVES = [8_192, 2_048, 1_024];
const PAYMENT = 3_000;
const SWAP_LABEL = 'Exchanged first';
const SPARK_SDK_PG_URL =
  process.env.E2E_WALLET_SPARK_PG_URL ?? 'postgres://wallet_spark:wallet_spark@wallet-spark-db:5432/sparksdk';

type Leaf = { id: string; value: number };

/** The Spark identity of an account, as wallet-api's session row names it (hex). */
async function identityOf(accountId: string): Promise<string> {
  const [row] = await walletDb<{ identity_public_key: string }>(
    `SELECT identity_public_key FROM spark_session WHERE wallet_account_id = $1`,
    [accountId],
  );
  if (!row) throw new Error(`no Spark session for ${accountId}`);
  return row.identity_public_key;
}

/**
 * The SDK's candidates of a selection, in the order its tree store returns them: `SLIM_LEAF_CANDIDATES_SQL` of
 * 0.28.3 (no ORDER BY) with `maxTarget` the total of the payment.
 */
async function candidates(identity: string, maxTarget: number): Promise<Leaf[]> {
  const rows = await sparkSdkDb<{ id: string; value: string }>(
    `SELECT id, value::text FROM brz_tree_leaves
      WHERE user_id = decode($1, 'hex') AND status = 'Available' AND is_missing_from_operators = FALSE
        AND reservation_id IS NULL
        AND (value <= $2 OR id = (SELECT id FROM brz_tree_leaves
                                   WHERE user_id = decode($1, 'hex') AND status = 'Available'
                                     AND is_missing_from_operators = FALSE AND reservation_id IS NULL AND value > $2
                                   ORDER BY value LIMIT 1))`,
    [identity, maxTarget],
  );
  return rows.map((row) => ({ id: row.id, value: Number(row.value) }));
}

/** Every leaf the wallet's store holds, with its state (for the report and to name the leaves of a package). */
async function allLeaves(identity: string): Promise<(Leaf & { status: string; reserved: boolean })[]> {
  const rows = await sparkSdkDb<{ id: string; value: string; status: string; reserved: boolean }>(
    `SELECT id, value::text, status, reservation_id IS NOT NULL AS reserved FROM brz_tree_leaves
      WHERE user_id = decode($1, 'hex')`,
    [identity],
  );
  return rows.map((row) => ({ id: row.id, value: Number(row.value), status: row.status, reserved: row.reserved }));
}

/** The SDK's minimum-amount selection (`select_leaves_by_minimum_amount`): the first leaves in order that reach it. */
function minimumAmount(leaves: Leaf[], target: number): Leaf[] {
  const picked: Leaf[] = [];
  let sum = 0;
  for (const leaf of leaves) {
    picked.push(leaf);
    sum += leaf.value;
    if (sum >= target) return picked;
  }
  return [];
}

/**
 * Rewrites the wallet's leaf rows as a refresh of the leaves does (`set_leaves` of 0.28.3's Postgres tree store: in one
 * transaction the leaves without a reservation are deleted and every leaf of the operators' answer is inserted again,
 * in the order of that answer), with the leaves in the order `order`: the same rows, values and data, a new
 * `added_at`. The store's query (a bitmap heap scan) then returns them in that order.
 */
async function refreshInOrder(identity: string, maxTarget: number, order: Leaf[]): Promise<Leaf[]> {
  const wanted = order.map((leaf) => leaf.id).join(',');
  const client = new Client({ connectionString: SPARK_SDK_PG_URL, ssl: false });
  await client.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query<{ id: string; row: Record<string, unknown> }>(
      `SELECT id, to_jsonb(l) AS row FROM brz_tree_leaves l
        WHERE user_id = decode($1, 'hex') AND reservation_id IS NULL FOR UPDATE`,
      [identity],
    );
    const ids = order.map((leaf) => leaf.id);
    const sorted = [...rows].sort((x, y) => {
      const ix = ids.indexOf(x.id);
      const iy = ids.indexOf(y.id);
      return (ix < 0 ? ids.length : ix) - (iy < 0 ? ids.length : iy);
    });
    await client.query(`DELETE FROM brz_tree_leaves WHERE user_id = decode($1, 'hex') AND reservation_id IS NULL`, [
      identity,
    ]);
    for (const { row } of sorted) {
      await client.query(
        `INSERT INTO brz_tree_leaves SELECT (jsonb_populate_record(NULL::brz_tree_leaves, $1::jsonb)).*`,
        [JSON.stringify({ ...row, added_at: new Date().toISOString() })],
      );
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
  // The rows land where the table has room, so the order asked for is not always the order that comes back.
  const now = await candidates(identity, maxTarget);
  record('swap-kept', 'refresh', { asked: wanted, rows: now.map((leaf) => leaf.value) });
  return now;
}

/**
 * The swap of a selection as wallet-api asks for it: the leaves the total does not need taken out (the smallest first),
 * so the device is never asked to give away more than the payment needs.
 */
function trimmed(selection: Leaf[], target: number): Leaf[] {
  const left = [...selection];
  for (const leaf of [...selection].sort((x, y) => x.value - y.value)) {
    const rest = left.filter((other) => other !== leaf);
    if (rest.reduce((sum, other) => sum + other.value, 0) >= target) left.splice(left.indexOf(leaf), 1);
  }
  return left;
}

const idsOf = (leaves: Leaf[]) =>
  leaves
    .map((leaf) => leaf.id)
    .sort()
    .join(',');

/** The swap value the confirmation shows. */
async function shownSwap(page: SparkWalletPage['page']): Promise<number> {
  const swap = page.getByTestId('passkey-spark-send-swap');
  await expect(swap).toBeVisible({ timeout: 30_000 });
  const text = flat(await swap.innerText());
  return Number((text.match(new RegExp(`${SWAP_LABEL} ([0-9][0-9'’,. ]*) sats`)) ?? [])[1]?.replace(/[^0-9]/g, ''));
}

/** The newest send of an account with its swap columns. */
async function lastSend(accountId: string): Promise<Record<string, unknown>> {
  const sends = await sparkSendFacts(accountId);
  return sends[sends.length - 1];
}

/**
 * The leaves among `leaves` that the swap package kept with the send names. A wallet-api without that column (before
 * fix/spark-swap-kept-plan, for the run on the old chain) keeps no package: then the leaves the SDK selected at the
 * offer, `selected`.
 */
async function keptLeaves(
  sendId: string,
  leaves: Leaf[],
  selected: Leaf[],
  shownSats: number,
): Promise<{ kept: Leaf[]; from: string }> {
  try {
    const [row] = await walletDb<{ swap_package: unknown }>(
      `SELECT swap_package FROM spark_send_request WHERE id = $1`,
      [sendId],
    );
    const text = JSON.stringify(row?.swap_package ?? null);
    return { kept: leaves.filter((leaf) => text.includes(leaf.id)), from: 'swap_package' };
  } catch (error) {
    if (!/swap_package/.test(String(error))) throw error;
    // The rows may have been written again since the SDK selected (a refresh after the offer), so the selection is read
    // from the value the confirmation shows: the leaves that add up to it (one set of the three leaves of a case).
    void selected;
    const sets = [...Array(2 ** leaves.length).keys()].map((mask) => leaves.filter((_, i) => mask & (1 << i)));
    const shown = sets.find((set) => set.length && set.reduce((total, leaf) => total + leaf.value, 0) === shownSats);
    return { kept: shown ?? [], from: 'the leaves worth the value shown (no swap_package column)' };
  }
}

/** The sign requests of one send (job ref) since `since`, with the leaf ids of `leaves` each one names. */
async function sendSignRequests(accountId: string, sendId: string, since: Date, leaves: Leaf[]) {
  const rows = await sparkSignRequests(accountId, since);
  const mine = rows.filter((row) => row.job_ref === sendId);
  const named = await walletDb<{ id: string; request: unknown }>(
    `SELECT id, request FROM spark_sign_request WHERE job_ref::text = $1 AND created_at >= $2 ORDER BY created_at`,
    [sendId, since],
  );
  return mine.map((row) => {
    const text = JSON.stringify(named.find((entry) => entry.id === row.id)?.request ?? null);
    return {
      method: row.method,
      status: row.status,
      leaves: leaves.filter((leaf) => text.includes(leaf.id)).map((leaf) => leaf.value),
    };
  });
}

test.describe.configure({ mode: 'default' });

test.describe('The swap the user was shown, full stack: kept through a reorder, offered anew when its leaves are gone', () => {
  let browser: Browser;
  const refusals: DeviceRefusal[] = [];
  const awake: (() => void)[] = [];
  const wallets: SparkWalletPage[] = [];

  test.beforeAll(async ({ browser: shared }) => {
    browser = shared;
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
      `REFUSED-SUMMARY ${JSON.stringify({ set: 'swap-kept', total: described.length, byMethodJobReason: counts })}`,
    );
    for (const wallet of wallets) await wallet.context.close().catch(() => undefined);
  });

  /** A new wallet with the three leaves, settled. */
  const fundedWallet = async (name: string, label: string): Promise<{ w: SparkWalletPage; identity: string }> => {
    const w = await step(name, `wallet ${label}: new wallet`, () =>
      newSparkWallet(browser, `Swap ${label}`, { refusals }),
    );
    wallets.push(w);
    awake.push(keepWalletAwake(w.page));
    for (const sats of LEAVES) {
      await step(name, `wallet ${label}: receive ${sats} sats from Alice`, () => receiveFromAlice(w.page, sats));
    }
    const total = LEAVES.reduce((sum, value) => sum + value, 0);
    await expectSparkBalance(w.page, total, 180_000);
    const settled = await step(
      name,
      `wallet ${label}: leaves settled`,
      () => settleSparkLeaves(w.accountId, 10_000),
      (v) => ({ leaves: v }),
    );
    expect([...settled].sort((x, y) => y - x)).toEqual(LEAVES);
    return { w, identity: await identityOf(w.accountId) };
  };

  /** The order of the leaves whose swap is not `kept`: the big leaf first, or the small ones first. */
  const otherOrder = (leaves: Leaf[], kept: Leaf[], target: number): Leaf[] => {
    const big = leaves.filter((leaf) => leaf.value > target);
    const small = leaves.filter((leaf) => leaf.value <= target).sort((x, y) => x.value - y.value);
    for (const order of [
      [...big, ...small],
      [...small, ...big],
    ]) {
      const swap = trimmed(minimumAmount(order, target), target);
      if (swap.length && idsOf(swap) !== idsOf(kept)) return order;
    }
    throw new Error(`no order of ${JSON.stringify(leaves)} gives another swap than ${idsOf(kept)}`);
  };

  /** Refreshes until the store returns the leaves in an order whose swap is not `kept` (at most six refreshes). */
  const refreshToOtherSwap = async (identity: string, target: number, kept: Leaf[], leaves: Leaf[]) => {
    const order = otherOrder(leaves, kept, target);
    for (let refreshes = 1; refreshes <= 6; refreshes++) {
      const rows = await refreshInOrder(identity, target, order);
      const swap = trimmed(minimumAmount(rows, target), target);
      if (swap.length && idsOf(swap) !== idsOf(kept)) return { rows, swap, refreshes };
    }
    throw new Error('six refreshes did not bring the leaves into an order with another swap');
  };

  test('(i)a the leaf rows rewritten in another order between offer and confirmation: the swap shown is carried out', async () => {
    test.setTimeout(900_000);
    const name = 'swap-kept';
    const { w, identity } = await fundedWallet(name, 'K');
    const invoice = await aliceInvoice(PAYMENT, 'swap kept through a reorder');
    const offer = await step(
      name,
      'offer',
      () => prepareSparkSend(w.page, invoice),
      (o) => ({ amount: o.amount, fee: o.fee }),
    );
    const target = offer.amount + offer.fee;
    const swapShown = await shownSwap(w.page);
    const send = await lastSend(w.accountId);
    const sendId = String(send.id);
    const before = await candidates(identity, target);
    const stored = await allLeaves(identity);
    const { kept, from: keptFrom } = await keptLeaves(sendId, stored, minimumAmount(before, target), swapShown);
    record(name, 'offer: the swap shown and kept', {
      swapShown,
      swapSats: send.swap_sats,
      kept: kept.map((leaf) => leaf.value),
      keptFrom,
      rows: before.map((leaf) => leaf.value),
      stored: stored.map((leaf) => `${leaf.value}:${leaf.status}${leaf.reserved ? ':reserved' : ''}`),
    });
    expect(kept.length).toBeGreaterThan(0);
    expect(kept.reduce((sum, leaf) => sum + leaf.value, 0)).toBe(swapShown);
    // The swap the SDK would build now is another one than the swap shown: a swap built anew at the confirmation would
    // not be the confirmed one.
    await step(
      name,
      'a refresh of the leaves writes them in another order',
      () => refreshToOtherSwap(identity, target, kept, before),
      (v) => ({
        rows: v.rows.map((leaf) => leaf.value),
        swapOfThisOrder: v.swap.map((leaf) => leaf.value),
        refreshes: v.refreshes,
      }),
    );
    const since = new Date(Date.now() - 1_000);
    const end = await step(
      name,
      'confirm once: swap, then the payment',
      async () => {
        await w.page.getByRole('button', { name: 'Confirm and send', exact: true }).click();
        return sparkSendEnd(w.page, 300_000);
      },
      (e) => ({ outcome: e.outcome }),
    );
    const signs = await sendSignRequests(w.accountId, sendId, since, stored);
    const after = await lastSend(w.accountId);
    record(name, 'end', {
      outcome: end.outcome,
      status: after.status,
      errorCode: after.error_code,
      swapSats: after.swap_sats,
      signRequests: signs,
    });
    expect(end.outcome).toBe('published');
    expect(after.id).toBe(sendId);
    expect(after.error_code).toBeNull();
    expect(Number(after.swap_sats)).toBe(swapShown);
    // The swap's signature names the leaves shown, none of the other order.
    const swapSign = signs.find((entry) => entry.method === 'prepareTransfer');
    expect(swapSign?.leaves.slice().sort((x, y) => y - x)).toEqual(
      kept.map((leaf) => leaf.value).sort((x, y) => y - x),
    );
    await expect.poll(() => aliceReceivedSats(invoice), { timeout: 60_000 }).toBe(PAYMENT);
    expect((await sparkSendFacts(w.accountId)).filter((row) => row.status === 'published')).toHaveLength(1);
    await leaveSparkSend(w.page);
  });

  test('(i)b the leaves of the swap shown are taken between offer and confirmation: offered anew, confirmed again', async () => {
    test.setTimeout(900_000);
    const name = 'swap-reoffer';
    const { w, identity } = await fundedWallet(name, 'R');
    const invoice = await aliceInvoice(PAYMENT, 'swap offered anew');
    const offer = await step(
      name,
      'offer',
      () => prepareSparkSend(w.page, invoice),
      (o) => ({ amount: o.amount, fee: o.fee }),
    );
    const target = offer.amount + offer.fee;
    const firstSwap = await shownSwap(w.page);
    const send = await lastSend(w.accountId);
    const sendId = String(send.id);
    const before = await candidates(identity, target);
    const stored = await allLeaves(identity);
    const { kept, from: keptFrom } = await keptLeaves(sendId, stored, minimumAmount(before, target), firstSwap);
    record(name, 'offer: the swap shown and kept', {
      swapShown: firstSwap,
      kept: kept.map((leaf) => leaf.value),
      keptFrom,
      rows: before.map((leaf) => leaf.value),
      stored: stored.map((leaf) => `${leaf.value}:${leaf.status}${leaf.reserved ? ':reserved' : ''}`),
    });
    expect(kept.reduce((sum, leaf) => sum + leaf.value, 0)).toBe(firstSwap);
    // A reservation of the wallet's own store takes the leaves of the swap shown, as a payment that holds them does
    // (purpose Payment). The SDK drops a reservation after 5 minutes; this one is removed at the end of the case.
    const reservation = `full-stack-${Date.now()}`;
    await step(
      name,
      'the leaves of the swap shown are taken (reservation)',
      async () => {
        await sparkSdkDb(
          `INSERT INTO brz_tree_reservations (user_id, id, purpose) VALUES (decode($1, 'hex'), $2, 'Payment')`,
          [identity, reservation],
        );
        await sparkSdkDb(
          `UPDATE brz_tree_leaves SET reservation_id = $3 WHERE user_id = decode($1, 'hex') AND id = ANY($2::text[])`,
          [identity, kept.map((leaf) => leaf.id), reservation],
        );
      },
      () => ({ taken: kept.map((leaf) => leaf.value) }),
    );
    try {
      const since = new Date(Date.now() - 1_000);
      const confirm = w.page.getByTestId('passkey-spark-send-confirm');
      const ended = w.page.getByTestId('passkey-spark-send-done').or(w.page.getByTestId('passkey-spark-send-failed'));
      const second = await step(
        name,
        'first confirmation: the offer comes again with another swap',
        async () => {
          await w.page.getByRole('button', { name: 'Confirm and send', exact: true }).click();
          const started = Date.now();
          for (;;) {
            // The send's end in wallet-api decides at once; the screen follows it.
            const now = await lastSend(w.accountId);
            if (['failed', 'refused', 'published'].includes(String(now.status))) {
              const shown = await ended
                .first()
                .innerText({ timeout: 30_000 })
                .catch(() => '');
              throw new Error(
                `no second offer: the send ended ${now.status}/${now.error_code}; the screen: "${flat(shown)}"`,
              );
            }
            if (await confirm.isVisible().catch(() => false)) {
              const value = await shownSwap(w.page).catch(() => 0);
              if (value && value !== firstSwap) return value;
            }
            if (Date.now() - started > 180_000) throw new Error('no second offer after 180 s');
            await w.page.waitForTimeout(500);
          }
        },
        (value) => ({ swapShown: value }),
      );
      const row = await lastSend(w.accountId);
      const signsBefore = await sendSignRequests(w.accountId, sendId, since, stored);
      record(name, 'offered anew: the send and its sign requests before the second yes', {
        status: row.status,
        swapSats: row.swap_sats,
        confirmedAt: row.confirmed_at,
        errorCode: row.error_code,
        signRequests: signsBefore,
      });
      expect(row.id).toBe(sendId);
      expect(row.status).toBe('prepared');
      expect(row.confirmed_at).toBeNull();
      expect(Number(row.swap_sats)).toBe(second);
      expect(signsBefore).toEqual([]);
      // The swap of the leaves that are left: with three leaves, the other swap of the two.
      const left = before.filter((leaf) => !kept.some((taken) => taken.id === leaf.id));
      expect(second).toBe(trimmed(minimumAmount(left, target), target).reduce((sum, leaf) => sum + leaf.value, 0));
      const end = await step(
        name,
        'second confirmation: swap, then the payment',
        async () => {
          await w.page.getByRole('button', { name: 'Confirm and send', exact: true }).click();
          return sparkSendEnd(w.page, 300_000);
        },
        (e) => ({ outcome: e.outcome }),
      );
      const after = await lastSend(w.accountId);
      const signs = await sendSignRequests(w.accountId, sendId, since, stored);
      record(name, 'end', {
        outcome: end.outcome,
        status: after.status,
        errorCode: after.error_code,
        swapSats: after.swap_sats,
        signRequests: signs,
      });
      expect(end.outcome).toBe('published');
      expect(after.error_code).toBeNull();
      const swapSign = signs.find((entry) => entry.method === 'prepareTransfer');
      expect(swapSign?.leaves.some((value) => kept.some((leaf) => leaf.value === value))).toBe(false);
      await expect.poll(() => aliceReceivedSats(invoice), { timeout: 60_000 }).toBe(PAYMENT);
      expect((await sparkSendFacts(w.accountId)).filter((entry) => entry.status === 'published')).toHaveLength(1);
      await leaveSparkSend(w.page);
    } finally {
      await sparkSdkDb(
        `UPDATE brz_tree_leaves SET reservation_id = NULL WHERE user_id = decode($1, 'hex') AND reservation_id = $2`,
        [identity, reservation],
      ).catch(() => undefined);
      await sparkSdkDb(`DELETE FROM brz_tree_reservations WHERE user_id = decode($1, 'hex') AND id = $2`, [
        identity,
        reservation,
      ]).catch(() => undefined);
    }
  });
});
