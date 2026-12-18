import { defineConfig, devices } from '@playwright/test';

/**
 * Full-stack E2E harness config. The Docker stack (compose.yml) is already running;
 * Playwright must not start servers itself (no webServer).
 *
 * The route-coverage gate (route-coverage.spec.ts, tagged "@coverage-gate") runs by default
 * together with the rest of the suite: a bare `docker compose run --rm tests` runs every
 * project, gate included — images/playwright/Dockerfile has no default CMD args anymore. The
 * gate WAS excluded by default early on, while the functional suites were still being written
 * and most routes were unclaimed, via the Dockerfile's then-default CMD
 * (`["--grep-invert=@coverage-gate"]`). That default is gone now that the claim set is
 * complete: letting the gate run by default is the point of having it — a route added to the
 * app without a matching test now fails the run, instead of some unrelated assertion.
 * IMPORTANT (kept from when the exclusion existed, still true if it is ever reintroduced): it
 * was never done via a config-level `grepInvert` here, because Playwright ANDs config-level
 * grep/grepInvert with any CLI --grep/--grep-invert — a CLI --grep can never override a
 * config-level grepInvert, it only narrows it further (verified empirically: with a
 * config-level `grepInvert: /@coverage-gate/`, `playwright test --grep @coverage-gate` still
 * finds zero tests). To run ONLY the gate on demand:
 *   docker compose -p dfx-e2e-stack -f e2e-stack/compose.yml -f e2e-stack/compose.tests.yml \
 *     run --rm tests --grep @coverage-gate
 * The gate also lives in its own `coverage-gate` project (see below) so it never runs twice.
 */
const SPARK_SPECS = /passkey-wallet-spark\.spec\.ts/;
// The other Lightning specs, each in a project of its own (below): the controls of the error-path specs, the
// transfer measurement with device latency, and the paths that need no new app screen.
const SPARK_CONTROL_SPECS = /spark-controls\.spec\.ts/;
const SPARK_LATENCY_SPECS = /spark-latency\.spec\.ts/;
const SPARK_PATH_SPECS = /spark-paths\.spec\.ts/;
const SPARK_LEAF_SPECS = /spark-leaves\.spec\.ts/;
// The cases of the Lightning set (spark/README.md, "The cases"): each asserts its outcome and prints its steps. Stage
// 2, scan to pay (spark-scan-to-pay.spec.ts), and stage 3, the wallet of one passkey from receive to restore
// (spark-stage3.spec.ts), and the swap the user was shown (spark-swap-kept.spec.ts) run in the same project, after
// them, with the owner decisions (spark-decisions.spec.ts) and the device's binding of every payment to what it holds
// (spark-binding.spec.ts).
const SPARK_CASE_SPECS = /spark-(cases|scan-to-pay|stage3|swap-kept|decisions|binding)\.spec\.ts/;

export default defineConfig({
  testDir: './specs',
  outputDir: './test-results',
  // All specs share ONE database and ONE API instance (see e2e-stack/compose.yml) — there is no
  // per-test or per-file isolation. Running tests in parallel would let concurrent tests stomp on
  // each other's rows/wallets/state, so this harness runs everything serially. If you are tempted
  // to raise `workers` "for speed", you are giving up that isolation guarantee; do not do it
  // without first giving every spec file its own database/schema or equivalent isolation.
  fullyParallel: false,
  workers: 1,
  // No retries, in CI either. With one shared database and no per-test isolation (see above), the
  // failure this suite is most likely to produce is an order- or state-dependent one — and that is
  // exactly the failure a retry hides, because the second attempt runs against the state the first
  // one left behind. A flake here is a report about the harness that has to stay visible.
  retries: 0,
  // A committed test.only would silently shrink the suite — and with it the coverage-gate
  // project — to a fraction of its claims while the run still reports green. This harness is a
  // gate and must not be self-disableable.
  forbidOnly: true,
  timeout: 60000,
  expect: { timeout: 15000 },
  reporter: [['list'], ['html', { open: 'never', outputFolder: './playwright-report' }]],
  use: {
    baseURL: process.env.E2E_FRONTEND_URL ?? 'http://frontend.e2e.test',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    {
      name: 'setup',
      testMatch: /global\.setup\.ts/,
    },
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['setup'],
      // route-coverage.spec.ts belongs to its own project below, not to chromium, so the
      // default run (which selects every project) does not attempt it twice. The Lightning spec belongs to the
      // `spark` project, which exists only in a run with the local Spark network.
      testIgnore: [
        /route-coverage\.spec\.ts/,
        SPARK_SPECS,
        SPARK_CONTROL_SPECS,
        SPARK_LATENCY_SPECS,
        SPARK_PATH_SPECS,
        SPARK_LEAF_SPECS,
        SPARK_CASE_SPECS,
      ],
    },
    {
      name: 'coverage-gate',
      // Depends on chromium because the gate is no longer purely static: it also reads back which
      // routes the browser actually navigated to during the run, so it has to go last. The lint job
      // of the PR workflow runs this project alone with `--no-deps` (route ownership only, no stack
      // and no browser), so its tests must not need a page, the database or the API.
      dependencies: ['chromium'],
      testMatch: /route-coverage\.spec\.ts/,
    },
    // The Full-Stack test for Lightning in the passkey wallet (spark/README.md). The project exists only when the
    // stack was started with the local Spark network (E2E_SPARK=1, compose.spark.yml sets it for the tests); the
    // default run has no such project and never runs these specs. Run it alone:
    // `E2E_SPARK=1 npm run e2e:stack -- --project=spark`.
    ...(process.env.E2E_SPARK === '1'
      ? [
          {
            name: 'spark',
            use: { ...devices['Desktop Chrome'] },
            testMatch: SPARK_SPECS,
            // A Lightning payment crosses the sync service, three operators and the SSP; the steps wait for it.
            timeout: 240_000,
            expect: { timeout: 30_000 },
          },
          // The controls of the error-path specs, each with a small test of its own (fixtures/stations.ts,
          // fixtures/spark.ts, the price controls of fixtures/wallet-api.ts).
          {
            name: 'spark-controls',
            use: { ...devices['Desktop Chrome'] },
            testMatch: SPARK_CONTROL_SPECS,
            timeout: 240_000,
            expect: { timeout: 30_000 },
          },
          // The transfer measurement with artificial device latency (spark/README.md, "Device latency"). It waits
          // out the proxy's limits on purpose and takes a long time; run it alone.
          {
            name: 'spark-latency',
            use: { ...devices['Desktop Chrome'] },
            testMatch: SPARK_LATENCY_SPECS,
            timeout: 1_800_000,
            expect: { timeout: 30_000 },
          },
          // The paths that need no new app screen: two Spark wallets, a Spark address, renew, stopped stations,
          // an expired invoice.
          {
            name: 'spark-paths',
            use: { ...devices['Desktop Chrome'] },
            testMatch: SPARK_PATH_SPECS,
            timeout: 900_000,
            expect: { timeout: 30_000 },
          },
          // How many leaves a wallet gets and whether the leaf cap or the size limit can be reached here.
          {
            name: 'spark-leaves',
            use: { ...devices['Desktop Chrome'] },
            testMatch: SPARK_LEAF_SPECS,
            timeout: 3_600_000,
            expect: { timeout: 30_000 },
          },
          // The cases of the set: error paths, Lightning between two Spark wallets both ways, a Spark address, a
          // leaf renewal in the browser, the price, device latency per step and the send that needs a leaf swap.
          {
            name: 'spark-cases',
            use: { ...devices['Desktop Chrome'] },
            testMatch: SPARK_CASE_SPECS,
            // Scan to pay prices a payment link in the DFX API, which needs the fresh price rules (and the rest of the
            // master data) the setup project seeds, as for the default run.
            dependencies: ['setup'],
            timeout: 900_000,
            expect: { timeout: 30_000 },
          },
        ]
      : []),
  ],
});
