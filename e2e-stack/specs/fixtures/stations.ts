import net from 'node:net';
import { waitFor, walletSyncHealth } from './wallet-api';

/**
 * The stations of the Full-Stack test for Lightning that a test can stop and start (compose.spark.yml,
 * spark/images/station): the sync service of wallet-api, the Spark service provider, its Lightning node and Alice's
 * Lightning node. Each runs below a supervisor in its own container; the supervisor's control port stops the
 * station's process for real (SIGTERM, or SIGKILL at once) and starts it again on the same volumes. The tests
 * container has no Docker: this is the pattern of the wallet-link outage switch (fixtures/wallet-api.ts), with a
 * stopped process instead of a refused link. Peers of a stopped station get a refused connection.
 *
 * A test that stops a station starts it again in a `finally`; `whileStationStopped` does that itself.
 */

export type Station = 'wallet-sync' | 'spark-sspd' | 'spark-ldk-ssp' | 'spark-ldk-alice' | 'spark-so-2';

type StationAddress = {
  /** The control port of the station's supervisor. */
  readonly control: string;
  /** A port the station itself listens on while it runs; undefined for a station without one. */
  readonly port?: { host: string; port: number };
};

const STATIONS: Readonly<Record<Station, StationAddress>> = Object.freeze({
  // The sync service listens only on its health port; its work is the database and outgoing connections.
  'wallet-sync': {
    control: process.env.E2E_STATION_WALLET_SYNC_URL ?? 'http://wallet-sync:3998',
    port: { host: 'wallet-sync', port: 3001 },
  },
  'spark-sspd': {
    control: process.env.E2E_STATION_SSPD_URL ?? 'http://spark-sspd:3998',
    port: { host: 'spark-sspd', port: 59049 },
  },
  'spark-ldk-ssp': {
    control: process.env.E2E_STATION_LDK_SSP_URL ?? 'http://spark-ldk-ssp:3998',
    port: { host: 'spark-ldk-ssp', port: 3536 },
  },
  'spark-ldk-alice': {
    control: process.env.E2E_STATION_LDK_ALICE_URL ?? 'http://spark-ldk-alice:3998',
    port: { host: 'spark-ldk-alice', port: 3536 },
  },
  // The third of three operators (threshold 2): the signer and the operator end together (a process group).
  'spark-so-2': {
    control: process.env.E2E_STATION_SO_2_URL ?? 'http://spark-so-2:3998',
    port: { host: 'spark-so-2', port: 8535 },
  },
});

export type StationState = {
  name: string;
  running: boolean;
  pid: number | null;
  starts: number;
  stops: number;
  lastExit: { code: number | null; signal: string | null; at: string } | null;
  env: Record<string, string>;
};

async function control(station: Station, body?: unknown): Promise<StationState> {
  const url = `${STATIONS[station].control}/station`;
  const response = await fetch(url, {
    method: body === undefined ? 'GET' : 'PUT',
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok)
    throw new Error(`${station}: ${body === undefined ? 'GET' : 'PUT'} ${url}: ${response.status} ${text}`);
  return JSON.parse(text) as StationState;
}

/** True when something accepts a TCP connection on the station's own port. */
export function stationListens(station: Station, timeoutMs = 1_000): Promise<boolean> {
  const address = STATIONS[station].port;
  if (!address) return Promise.resolve(false);
  return new Promise((resolve) => {
    const socket = net.connect({ host: address.host, port: address.port });
    const done = (result: boolean) => {
      socket.destroy();
      resolve(result);
    };
    socket.setTimeout(timeoutMs, () => done(false));
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });
}

/** What the supervisor says about its station. */
export function stationState(station: Station): Promise<StationState> {
  return control(station);
}

/**
 * Stops the station's process and resolves once it has ended. `kill` ends it at once (SIGKILL), as a crash or a
 * lost machine does; without it the process gets SIGTERM and may finish what it is in.
 */
export async function stopStation(station: Station, options: { kill?: boolean } = {}): Promise<StationState> {
  const state = await control(station, { running: false, signal: options.kill ? 'SIGKILL' : 'SIGTERM' });
  if (state.running) throw new Error(`${station} still runs after the stop`);
  return state;
}

/**
 * Starts the station's process again and waits until it serves: its port accepts connections, and for the sync
 * service its `/health` answers `ok` or `degraded` (a job that was due while it was down is behind for a moment).
 * `env` starts it with other values of the variables its supervisor allows (the sync service:
 * SPARK_PACKAGE_LIFETIME_SECONDS) for this and every following start; `{}` removes them again.
 */
export async function startStation(
  station: Station,
  options: { env?: Record<string, string>; timeoutMs?: number } = {},
): Promise<StationState> {
  const state = await control(station, { running: true, ...(options.env ? { env: options.env } : {}) });
  const timeoutMs = options.timeoutMs ?? 120_000;
  await waitFor(
    `${station} to listen again`,
    () => stationListens(station),
    (listens) => listens,
    timeoutMs,
  );
  if (station === 'wallet-sync') {
    await waitFor(
      'the sync service to answer its health again',
      () =>
        walletSyncHealth().then(
          (health) => health.status,
          () => 'unreachable',
        ),
      (status) => status === 'ok' || status === 'degraded',
      timeoutMs,
    );
  }
  return state;
}

/** Stops the station, runs `run`, and always starts the station again (with the environment it had). */
export async function whileStationStopped<T>(
  station: Station,
  run: () => Promise<T>,
  options: { kill?: boolean } = {},
): Promise<T> {
  await stopStation(station, options);
  try {
    return await run();
  } finally {
    await startStation(station);
  }
}

/**
 * Restarts the sync service with another lifetime of a prepared send package (wallet-api's
 * SPARK_PACKAGE_LIFETIME_SECONDS, 30 at least), runs `run`, and always restarts it with the stack's own value.
 * For the renew path: an offer the visitor leaves open runs out after `seconds`.
 */
export async function withSparkPackageLifetime<T>(seconds: number, run: () => Promise<T>): Promise<T> {
  await stopStation('wallet-sync');
  await startStation('wallet-sync', { env: { SPARK_PACKAGE_LIFETIME_SECONDS: String(seconds) } });
  try {
    return await run();
  } finally {
    await stopStation('wallet-sync');
    await startStation('wallet-sync', { env: {} });
  }
}
