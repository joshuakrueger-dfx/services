/**
 * Full-Stack test for Lightning (never "E2E"): the controls the error-path specs use, each tested on its own. Runs
 * only in the project `spark-controls`, which exists only in a run with the local Spark network (E2E_SPARK=1).
 *
 * Owns no route.
 *
 * The controls: stopping and starting a station (fixtures/stations.ts: the sync service, the SSP, its Lightning
 * node, Alice's Lightning node), an invoice of Alice with a short expiry, the price source (a changed price, a
 * frozen source time, a source that fails for longer than wallet-api's 60 seconds), a second passkey wallet in a
 * browser context of its own, and the sync service with a short package lifetime. Every test leaves the stack as
 * it found it. Each prints its numbers as `CONTROL {...}` for spark/README.md.
 */

import { expect, test } from './fixtures';
import {
  aliceBalance,
  aliceNetSats,
  aliceChannelUsable,
  aliceDecode,
  aliceInvoice,
  expectSparkBalance,
  newSparkWallet,
  receiveFromAlice,
  sparkWalletState,
  waitForLightningChannel,
} from './fixtures/spark';
import {
  startStation,
  stationListens,
  stationState,
  stopStation,
  whileStationStopped,
  withSparkPackageLifetime,
  type Station,
} from './fixtures/stations';
import {
  freezePriceMockTime,
  priceMockState,
  setPriceMockPrices,
  storedQuote,
  waitFor,
  walletSyncHealth,
  whilePriceSource,
} from './fixtures/wallet-api';

function record(control: string, values: Record<string, unknown>) {
  console.log(`CONTROL ${JSON.stringify({ control, ...values })}`);
}

test.describe.configure({ mode: 'serial' });

test.describe('controls of the Full-Stack test for Lightning', () => {
  for (const station of ['wallet-sync', 'spark-sspd', 'spark-ldk-ssp', 'spark-ldk-alice'] as Station[]) {
    test(`station ${station}: stopped for real and started again`, async () => {
      const before = await stationState(station);
      expect(before.running).toBe(true);
      expect(await stationListens(station)).toBe(true);

      const stopping = Date.now();
      const stopped = await stopStation(station);
      const stopMs = Date.now() - stopping;
      try {
        expect(stopped.running).toBe(false);
        expect(stopped.pid).toBeNull();
        expect(stopped.stops).toBe(before.stops + 1);
        // Nothing listens on the station's own port: a peer gets a refused connection.
        expect(await stationListens(station)).toBe(false);
        if (station === 'wallet-sync') {
          await expect(walletSyncHealth()).rejects.toThrow();
        }
        if (station === 'spark-ldk-alice') {
          await expect(aliceBalance()).rejects.toThrow(/HTTP 502/);
        }
        if (station === 'spark-ldk-ssp' || station === 'spark-ldk-alice') {
          // Alice's node sees its peer gone (or is gone itself): no channel carries payments.
          await expect.poll(aliceChannelUsable, { timeout: 60_000 }).toBe(false);
        }
      } finally {
        const starting = Date.now();
        const started = await startStation(station);
        const startMs = Date.now() - starting;
        expect(started.running).toBe(true);
        expect(started.pid).not.toBeNull();
        expect(started.starts).toBe(before.starts + 1);
        // The two Lightning nodes find each other again and re-establish the channel.
        const channelMs = station.startsWith('spark-ldk') ? await waitForLightningChannel() : null;
        record('station', { station, stopMs, startMs, channelUsableAgainMs: channelMs, exit: stopped.lastExit });
      }
      expect(await stationListens(station)).toBe(true);
    });
  }

  test('station spark-sspd: killed at once (SIGKILL), as a crash, and started again', async () => {
    const stopped = await stopStation('spark-sspd', { kill: true });
    try {
      expect(stopped.lastExit?.signal).toBe('SIGKILL');
      expect(await stationListens('spark-sspd')).toBe(false);
    } finally {
      await startStation('spark-sspd');
    }
    expect(await stationListens('spark-sspd')).toBe(true);
  });

  test('Alice issues an invoice with a short expiry', async () => {
    const invoice = await aliceInvoice(1_000, 'short expiry', 5);
    const fields = await aliceDecode(invoice);
    const expiry = Number(fields.expiry ?? fields.expiry_secs ?? fields.expirySecs);
    expect(expiry).toBe(5);
    record('short-expiry-invoice', { expirySeconds: expiry, fields: Object.keys(fields) });
  });

  test('the price source: a changed price is stored, a frozen source time holds it, a failing source makes it stale', async () => {
    test.setTimeout(300_000);
    const fixed = (await priceMockState()).prices.chf;
    const first = await storedQuote('chf');
    expect(first?.price).toBe(fixed);
    try {
      // 1. The price changes between two requests of the sync service.
      const changing = Date.now();
      await setPriceMockPrices({ chf: 80_000 });
      const changed = await waitFor(
        'wallet-api to store the changed price',
        () => storedQuote('chf'),
        (quote) => quote?.price === 80_000,
        180_000,
      );
      const storedAfterMs = Date.now() - changing;

      // 2. The source time is frozen: the source keeps answering its last update, also with another price.
      await freezePriceMockTime('now');
      const frozenAt = (await priceMockState()).frozenAt as number;
      await waitFor(
        'wallet-api to store the frozen source time',
        () => storedQuote('chf'),
        (quote) => quote !== undefined && Math.floor(quote.source_time.getTime() / 1000) === frozenAt,
        180_000,
      );
      await setPriceMockPrices({ chf: 90_000 });
      const reads = (await priceMockState()).counts.quote;
      await waitFor(
        'two more reads of the price source',
        priceMockState,
        (state) => state.counts.quote >= reads + 2,
        180_000,
      );
      const held = await storedQuote('chf');
      // wallet-api takes a price only with a newer source time: the price of the frozen time stays, and its sync
      // time is still refreshed, so by wallet-api's rule (60 seconds since its last read) the quote is not stale.
      expect(held?.price).toBe(80_000);
      expect(Math.floor((held?.source_time.getTime() ?? 0) / 1000)).toBe(frozenAt);

      // 3. A quote older than 60 seconds needs a source wallet-api cannot read.
      await freezePriceMockTime(null);
      const failing = Date.now();
      const stale = await whilePriceSource('error', () =>
        waitFor(
          'the stored price to be older than 60 seconds',
          () => storedQuote('chf'),
          (quote) => (quote?.age_seconds ?? 0) > 60,
          180_000,
        ),
      );
      record('price-source', {
        changedPriceStoredAfterMs: storedAfterMs,
        changedPrice: changed?.price,
        frozenAt,
        priceAfterFrozenChange: held?.price,
        ageWhileFrozenSeconds: Math.round(held?.age_seconds ?? -1),
        staleAfterMs: Date.now() - failing,
        ageWhenStaleSeconds: Math.round(stale?.age_seconds ?? -1),
      });
    } finally {
      await freezePriceMockTime(null);
      await setPriceMockPrices({});
    }
    // The fixed price is back before the next test reads a fiat value.
    await waitFor(
      'wallet-api to store the fixed price again',
      () => storedQuote('chf'),
      (quote) => quote?.price === fixed,
      180_000,
    );
  });

  test('a second passkey wallet in a second browser context, funded from Alice', async ({ browser }) => {
    test.setTimeout(480_000);
    const first = await newSparkWallet(browser, 'Control one');
    const second = await newSparkWallet(browser, 'Control two');
    try {
      expect(second.accountId).not.toBe(first.accountId);
      const aliceBefore = await aliceNetSats();
      const funded = await receiveFromAlice(second.page, 20_000);
      await expectSparkBalance(second.page, 20_000);
      await expectSparkBalance(first.page, 0);
      await expect.poll(aliceNetSats, { timeout: 30_000 }).toBeLessThanOrEqual(aliceBefore - 20_000);
      expect((await sparkWalletState(second.accountId))?.balance_sats).toBe('20000');
      record('second-wallet', {
        accounts: 2,
        fundedSats: 20_000,
        paidShownMs: funded.paidShownMs,
        alicePaidSats: aliceBefore - (await aliceNetSats()),
      });
    } finally {
      await first.context.close();
      await second.context.close();
    }
  });

  test('the sync service restarted with a short package lifetime, and back', async () => {
    test.setTimeout(300_000);
    const before = await stationState('wallet-sync');
    await withSparkPackageLifetime(30, async () => {
      const during = await stationState('wallet-sync');
      expect(during.running).toBe(true);
      expect(during.env).toEqual({ SPARK_PACKAGE_LIFETIME_SECONDS: '30' });
    });
    const after = await stationState('wallet-sync');
    expect(after.running).toBe(true);
    expect(after.env).toEqual({});
    expect(after.starts).toBe(before.starts + 2);
    record('package-lifetime', { seconds: 30, restarts: after.starts - before.starts });
  });

  test('whileStationStopped starts the station again when the callback fails', async () => {
    await expect(
      whileStationStopped('spark-sspd', async () => {
        throw new Error('the case failed');
      }),
    ).rejects.toThrow('the case failed');
    expect((await stationState('spark-sspd')).running).toBe(true);
    expect(await stationListens('spark-sspd')).toBe(true);
  });
});
