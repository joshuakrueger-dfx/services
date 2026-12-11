import { expect, test, type Locator, type Page, type Route } from './visual/fixtures';
import {
  DESK_RECEIVED,
  DESK_SENT,
  DESK_UNCONFIRMED,
  SEND_AMOUNT,
  SEND_DESTINATION,
  deskOutgoing,
  fulfillJson,
  installLoginRoutes,
  openDesk,
  registerThroughGuidance,
  type DeskHistoryRow,
  type DeskRouteOptions,
} from './helpers/passkey-wallet';
import { DESK_ACCOUNT_ID } from './helpers/passkey-wallet';
import { openCameraFixture } from './helpers/passkey-spec';
import { installPortfolioRoutes } from './helpers/passkey-portfolio';
import { installDeskAuthenticator } from './passkey-desk-authenticator';

// Baselines of the passkey wallet states that passkey-login.spec.ts, passkey-wallet.spec.ts and wallet-entry.spec.ts do
// not show: the entry states of another host, a copied link, a seed mismatch and a framing page; the chart, address and
// history states of the home card; the home while an invitation link signs in and after that failed; the receive page
// with several families and the reused-address hint; sending without Bitcoin and without fee estimates; a payment that
// wallet-api prepares as a real PSBT the SDK verifies and signs (preparing, review, sent, already submitted); the sheet
// states while an action runs or after it failed; and the transaction page. Every state is listed in
// e2e/visual/passkey-catalog.json. The wallet-api answers are fixtures (see helpers/passkey-wallet.ts); these shots do
// not prove a signature, a wallet-api answer or a broadcast.

// Every test opens its own page with its own routes, so the tests of this file spread over the workers and the
// CI shards instead of running one after another in one worker (a render shard timed out on them).
test.describe.configure({ mode: 'parallel' });

const MOBILE = { width: 390, height: 844 };

type DeskWindow = { __deskGetMode?: 'hold' | 'fail' };

async function shot(page: Page, name: string): Promise<void> {
  await expect(page).toHaveScreenshot(name, { fullPage: true });
}

async function openWallet(page: Page, options: DeskRouteOptions = {}): Promise<void> {
  await page.setViewportSize(MOBILE);
  await openDesk(page, 'unlocked', true, options);
  await registerThroughGuidance(page);
  await expect(page.getByRole('button', { name: 'Settings' })).toBeVisible();
}

// The wallet with its Bitcoin account answered: the history shows the fixture's received payment.
async function openLoadedWallet(page: Page, options: DeskRouteOptions = {}): Promise<void> {
  await openWallet(page, options);
  await expect(page.getByText('Received Bitcoin', { exact: true })).toBeVisible();
}

// "Show wallet" opens the card: the chart and the wallet details appear only then.
async function expandWallet(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Show wallet' }).first().click();
  await expect(page.getByRole('button', { name: 'Hide wallet' }).first()).toBeVisible();
}

function region(page: Page, title: string): Locator {
  return page.getByRole('region', { name: title });
}

// Send opens the camera page; "Enter" takes the address, Continue opens the amount.
async function openSendAmount(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await region(page, 'Send').getByRole('button', { name: 'Enter', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Enter address' });
  await dialog.getByRole('textbox', { name: 'Bitcoin address' }).fill(SEND_DESTINATION);
  await dialog.getByRole('button', { name: 'Continue', exact: true }).click();
  const amount = page.getByTestId('passkey-send-amount');
  await expect(amount).toBeVisible();
  return amount;
}

// The amount of the fixture payment, then Continue: the app asks wallet-api to prepare it.
async function preparePayment(page: Page): Promise<void> {
  const amount = await openSendAmount(page);
  await amount.getByLabel('Amount (sats)').fill(String(SEND_AMOUNT));
  await amount.getByRole('button', { name: 'Continue', exact: true }).click();
}

// An in-app navigation, as a click on a link inside the app makes it: the wallet stays unlocked.
async function navigateInApp(page: Page, path: string): Promise<void> {
  await page.evaluate((target) => {
    window.history.pushState({}, '', target);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, path);
}

// From now on, answers the Bitcoin account request with `answer` (undefined keeps it open).
async function overrideAccount(page: Page, answer?: (route: Route) => Promise<void>): Promise<void> {
  await page.route('**/v1/wallet/bitcoin/BitcoinRegtest/account', async (route) => {
    if (answer) await answer(route);
  });
}

const failAccount = (route: Route) =>
  fulfillJson(
    route,
    {
      // wallet-api's refusal as it answers it: the code as message, the sentence for the user, the retry hint.
      statusCode: 429,
      code: 'AccountRateLimited',
      message: 'AccountRateLimited',
      userMessage: 'Your wallet was refreshed too often. Please try again in a minute.',
      retryable: true,
    },
    429,
  );

function historyRows(count: number): DeskHistoryRow[] {
  return Array.from({ length: count }, (_, index) => ({
    ...DESK_RECEIVED,
    txid: String(index + 1).padStart(64, 'a'),
    time: DESK_RECEIVED.time === undefined ? undefined : DESK_RECEIVED.time - index * 86400,
    netAmount: 10000 * (index + 1),
  }));
}

async function setGetMode(page: Page, mode: 'hold' | 'fail' | undefined): Promise<void> {
  await page.evaluate((next) => {
    (window as unknown as DeskWindow).__deskGetMode = next;
  }, mode);
}

test.describe('Passkey entry states', () => {
  test('shows the other-host sentence', async ({ page }) => {
    await installDeskAuthenticator(page, true);
    await installLoginRoutes(page);
    // 127.0.0.1 is not the passkey host of the local wallet (localhost).
    await page.goto('http://127.0.0.1:3001/wallet?lang=en');
    await expect(page.getByText('The wallet is not available on this host.', { exact: true })).toBeVisible();
    await shot(page, 'passkey-entry-wrong-host.png');
  });

  test('shows the copied link of the in-app browser card', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await installDeskAuthenticator(page, true);
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'userAgent', { configurable: true, value: `${navigator.userAgent} Telegram` });
    });
    await installLoginRoutes(page);
    await page.goto('/wallet?lang=en');
    await page.getByRole('button', { name: 'Copy link' }).click();
    await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();
    await shot(page, 'passkey-entry-inapp-copied.png');
  });

  test('shows the seed mismatch of a passkey whose account holds another seed', async ({ page }) => {
    await openDesk(page, 'unlocked', false, { foreignAddress: true });
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
    await shot(page, 'passkey-entry-seed-mismatch.png');
  });

  test('shows the refused network of a wallet-api whose Spark network this app does not accept', async ({ page }) => {
    // The wallet package fails the sign-in closed for a Spark network it does not know, also with the family off.
    await openDesk(page, 'unlocked', false, {
      config: { families: { bitcoin: true, evm: false, spark: false }, sparkNetwork: 'signet' },
    });
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(page.getByRole('alert')).toHaveText(
      'The wallet service runs on a network this app does not accept. The wallet was not opened.',
    );
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
    await shot(page, 'passkey-entry-network-refused.png');
  });

  test('shows the frame note when the wallet is framed by another page', async ({ page }) => {
    await installLoginRoutes(page);
    await page.goto('/wallet?lang=en');
    await page.setContent(
      '<iframe title="wallet" src="http://localhost:3001/wallet?lang=en" style="width:800px;height:400px;border:0"></iframe>',
    );
    const frame = page.frameLocator('iframe[title="wallet"]');
    await expect(frame.getByText('Open in its own tab', { exact: true })).toBeVisible();
    await shot(page, 'passkey-entry-framed.png');
  });
});

test.describe('Passkey wallet home states', () => {
  // The switch walletPortfolio is on in loc.json: the card shows the pre-computed portfolio chart at once, and
  // the asset list follows the actions.
  test('shows the card, the chart and the assets while they load', async ({ page }) => {
    await page.setViewportSize(MOBILE);
    await openDesk(page, 'unlocked', true);
    await overrideAccount(page);
    await installPortfolioRoutes(page, 'hold');
    await registerThroughGuidance(page);
    await expect(page.getByTestId('passkey-portfolio-skeleton')).toBeVisible();
    await expect(page.getByTestId('passkey-assets-skeleton')).toBeVisible();
    await shot(page, 'passkey-home-loading.png');
  });

  test('shows the zero balance of an empty wallet', async ({ page }) => {
    await openWallet(page, { account: { empty: true } });
    await expect(page.getByText('No transactions yet.', { exact: true })).toBeVisible();
    await expect(page.getByTestId('passkey-portfolio-chart')).toBeVisible();
    await expect(page.getByText('0 BTC', { exact: true })).toBeVisible();
    await shot(page, 'passkey-home-empty-price.png');
  });

  test('shows no history and no assets for an account without a wallet', async ({ page }) => {
    await openLoadedWallet(page, { portfolio: 'none' });
    await expect(page.getByTestId('passkey-portfolio-empty')).toBeVisible();
    await expect(page.getByText('No assets yet', { exact: true })).toBeVisible();
    await shot(page, 'passkey-home-portfolio-none.png');
  });

  test('shows the portfolio chart also when Bitcoin is off', async ({ page }) => {
    // Spark stays off here: with it on, the home would also show the Lightning row (see "Passkey Spark states").
    await openWallet(page, { config: { families: { bitcoin: false, evm: true, spark: false } } });
    await expect(page.getByTestId('passkey-portfolio-chart')).toBeVisible();
    await expect(page.getByTestId('passkey-asset-row')).toBeVisible();
    await shot(page, 'passkey-home-no-bitcoin.png');
  });

  test('shows another chart period', async ({ page }) => {
    await openLoadedWallet(page);
    await expect(page.getByTestId('passkey-portfolio-chart')).toBeVisible();
    await page.getByRole('group', { name: 'Period' }).getByRole('button', { name: '1M' }).click();
    await expect(page.getByRole('button', { name: '1M' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('passkey-portfolio-chart')).toHaveAccessibleName(/over 1M/);
    await shot(page, 'passkey-home-period.png');
  });

  test('says syncing instead of a zero while a wallet syncs', async ({ page }) => {
    await openLoadedWallet(page, { portfolio: 'syncing' });
    await expect(page.getByTestId('passkey-portfolio-syncing')).toBeVisible();
    await expect(page.getByRole('button', { name: /Total balance/ })).toContainText('Syncing…');
    await expect(page.getByTestId('passkey-asset-row')).toHaveAttribute('data-state', 'syncing');
    await shot(page, 'passkey-home-syncing.png');
  });

  test('keeps the values of a stale portfolio and says since when they are not current', async ({ page }) => {
    await openLoadedWallet(page, { portfolio: 'stale' });
    await expect(page.getByTestId('passkey-asset-row')).toBeVisible();
    await expect(page.getByTestId('passkey-portfolio-chart')).toHaveAttribute('data-state', 'stale');
    await expect(page.getByTestId('passkey-portfolio-note')).toContainText('Not current: last synchronized');
    await shot(page, 'passkey-home-stale.png');
  });

  test('says chart and assets are not available when wallet-api cannot answer the portfolio', async ({ page }) => {
    await openLoadedWallet(page, { portfolio: 'fail' });
    await expect(page.getByTestId('passkey-portfolio-error')).toBeVisible();
    await expect(page.getByTestId('passkey-assets-error')).toBeVisible();
    await shot(page, 'passkey-home-portfolio-failed.png');
  });

  test('lists only the registry assets with their balances and values', async ({ page }) => {
    await openLoadedWallet(page, { portfolio: 'assets' });
    await expect(page.getByTestId('passkey-asset-row')).toHaveCount(3);
    await expect(page.getByText('0.25 ETH', { exact: true })).toBeVisible();
    await expect(page.getByText('0.0005 BTC', { exact: true })).toBeVisible();
    await shot(page, 'passkey-home-assets.png');
  });

  test('lists the EUR and CHF balances of the linked DFX account after the registry assets', async ({ page }) => {
    await openLoadedWallet(page, { portfolio: 'fiat' });
    const rows = page.getByTestId('passkey-asset-row');
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(1)).toHaveAttribute('data-source', 'fiat');
    await expect(rows.nth(1)).toContainText('Euro');
    await expect(rows.nth(2)).toContainText('Swiss franc');
    await expect(rows.nth(2)).toContainText('Cash balance');
    await shot(page, 'passkey-home-fiat.png');
  });

  test('leaves gaps in the chart and draws a lone value as a short level line', async ({ page }) => {
    await openLoadedWallet(page, { portfolio: 'gaps' });
    await expect(page.getByTestId('passkey-asset-row')).toBeVisible();
    // Three runs of values: the first two points, the lone fourth point and the last point.
    await expect(page.getByTestId('passkey-portfolio-chart').locator('path').nth(1)).toHaveAttribute(
      'd',
      /^M[^M]+M[^M]+M[^M]+$/,
    );
    await shot(page, 'passkey-home-chart-gaps.png');
  });

  test('keeps the wallet rows and shows no asset list while wallet-api has the registry off', async ({ page }) => {
    await openWallet(page, { portfolio: 'registryOff' });
    await expect(page.getByTestId('passkey-portfolio-chart')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Your assets' })).toHaveCount(0);
    await expandWallet(page);
    await expect(page.getByText('0.0015 BTC', { exact: true }).first()).toBeVisible();
    await shot(page, 'passkey-home-registry-off.png');
  });

  test('shows the reused-address hint when every address is used', async ({ page }) => {
    await openWallet(page, { account: { allUsed: true } });
    await expandWallet(page);
    await expect(page.getByTestId('passkey-address-reuse')).toBeVisible();
    await shot(page, 'passkey-home-address-reuse.png');
  });

  test('shows the copied-address toast', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await openLoadedWallet(page);
    await expandWallet(page);
    await page.getByRole('button', { name: /^Copy address/ }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Address copied' })).toBeVisible();
    await shot(page, 'passkey-home-address-copied.png');
  });

  test('shows the capped history with an unconfirmed row', async ({ page }) => {
    await openWallet(page, {
      account: { history: [DESK_UNCONFIRMED, DESK_SENT, ...historyRows(5)], historyComplete: false },
    });
    await expect(page.getByText('Unconfirmed').first()).toBeVisible();
    await page.getByRole('button', { name: 'Show more' }).click();
    await expect(page.getByText('Only your most recent transactions are shown.', { exact: true })).toBeVisible();
    await shot(page, 'passkey-home-history-capped.png');
  });
});

// The balance chart of a build with the switch walletPortfolio off (Staging, Production). The visual gate builds
// with loc.json, where the switch is on, so these shots switch the portfolio off with the handbook flag of
// passkey-desk.tsx, which exists only outside production builds and can only switch off.
test.describe('Passkey wallet home states with the portfolio off', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      (window as unknown as { __dfxHandbookPortfolioOff?: boolean }).__dfxHandbookPortfolioOff = true;
    });
  });

  test('shows the card and the balance chart skeleton while the account loads', async ({ page }) => {
    await page.setViewportSize(MOBILE);
    await openDesk(page, 'unlocked', true);
    await overrideAccount(page);
    await registerThroughGuidance(page);
    await expandWallet(page);
    await expect(page.getByTestId('passkey-chart-skeleton')).toBeVisible();
    await shot(page, 'passkey-home-balance-loading.png');
  });

  test('shows the Bitcoin price chart of an empty wallet', async ({ page }) => {
    await openWallet(page, { account: { empty: true } });
    await expect(page.getByText('No transactions yet.', { exact: true })).toBeVisible();
    await expandWallet(page);
    await expect(page.getByTestId('passkey-chart')).toHaveAttribute('data-kind', 'price');
    await shot(page, 'passkey-home-balance-price.png');
  });

  test('shows another balance chart period', async ({ page }) => {
    await openLoadedWallet(page);
    await expandWallet(page);
    await expect(page.getByTestId('passkey-chart')).toBeVisible();
    await page.getByRole('group', { name: 'Period' }).getByRole('button', { name: '1M' }).click();
    await expect(page.getByRole('button', { name: '1M' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('passkey-chart')).toBeVisible();
    await shot(page, 'passkey-home-balance-period.png');
  });

  test('says the balance chart is not available when the account fails', async ({ page }) => {
    await page.setViewportSize(MOBILE);
    await openDesk(page, 'unlocked', true);
    await overrideAccount(page, failAccount);
    await registerThroughGuidance(page);
    await expandWallet(page);
    await expect(page.getByTestId('passkey-chart-error')).toBeVisible();
    await page.getByRole('status').click();
    await expect(page.getByRole('status')).toHaveCount(0);
    await shot(page, 'passkey-home-balance-offline.png');
  });
});

// An invitation link (?invite=<wallet name>, kept in the stored parameters) makes the open wallet sign in to DFX at
// once. The home keeps its actions disabled while that sign-in runs and shows a toast when it fails. Like the
// password shots of passkey-login.spec.ts, these shots switch the portfolio off with the handbook flag, so they keep
// the balance-chart home of their baselines.
test.describe('Passkey invitation states', () => {
  test('shows the home while the invitation signs in and the toast when that sign-in fails', async ({ page }) => {
    await page.addInitScript(() => {
      (window as unknown as { __dfxHandbookPortfolioOff?: boolean }).__dfxHandbookPortfolioOff = true;
      if (!localStorage.getItem('dfx.srv.queryParams')) {
        localStorage.setItem('dfx.srv.queryParams', JSON.stringify({ invite: 'Partner' }));
      }
    });
    await page.setViewportSize(MOBILE);
    await openDesk(page, 'unlocked', true);
    let release: (() => Promise<void>) | undefined;
    await page.route('**/v1/auth/signMessage*', (route) => {
      release = () =>
        route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({ statusCode: 503, message: 'Service Unavailable' }),
        });
    });
    await registerThroughGuidance(page);
    await expect(page.getByRole('button', { name: 'Settings' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Receive', exact: true })).toBeDisabled();
    await expect.poll(() => release !== undefined).toBe(true);
    await shot(page, 'passkey-home-invitation-signing.png');

    await release?.();
    await expect(page.getByRole('status')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Receive', exact: true })).toBeEnabled();
    await shot(page, 'passkey-home-invitation-failed.png');
  });
});

test.describe('Passkey receive and send states', () => {
  test('shows the receive page with several families before and after a choice', async ({ page }) => {
    await openWallet(page, { config: { families: { bitcoin: true, evm: true, spark: false } } });
    await page.getByRole('button', { name: 'Receive', exact: true }).click();
    const receive = region(page, 'Receive');
    await expect(receive.getByRole('button', { name: 'EVM', exact: true })).toBeVisible();
    await expect(page.getByTestId('passkey-receive-address')).toHaveCount(0);
    await shot(page, 'passkey-receive-choose.png');
    await receive.getByRole('button', { name: 'EVM', exact: true }).click();
    await expect(page.getByTestId('passkey-receive-address')).toHaveAttribute('aria-label', /^0x[0-9a-fA-F]{40}$/);
    await shot(page, 'passkey-receive-evm.png');
  });

  test('shows no address on the receive page before wallet-api named a receive index', async ({ page }) => {
    await openWallet(page, { account: { noReceiveIndex: true } });
    await page.getByRole('button', { name: 'Receive', exact: true }).click();
    await expect(
      page.getByText('The receive address is not known yet. Please try again in a few seconds.', { exact: true }),
    ).toBeVisible();
    await expect(page.getByTestId('passkey-receive-address')).toHaveCount(0);
    await shot(page, 'passkey-receive-pending.png');
  });

  test('shows the reused-address hint on the receive page', async ({ page }) => {
    await openWallet(page, { account: { allUsed: true } });
    await page.getByRole('button', { name: 'Receive', exact: true }).click();
    await expect(page.getByTestId('passkey-receive-reuse')).toBeVisible();
    await shot(page, 'passkey-receive-reuse.png');
  });

  test('shows that sending is not available without Bitcoin', async ({ page }) => {
    await openWallet(page, { config: { families: { bitcoin: false, evm: true, spark: false } } });
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(page.getByText('Sending is not available for this wallet yet.', { exact: true })).toBeVisible();
    await shot(page, 'passkey-send-unavailable.png');
  });

  test('shows the amount without fee estimates', async ({ page }) => {
    await openLoadedWallet(page, { feesFail: true });
    const amount = await openSendAmount(page);
    await expect(amount.getByText('Fee estimates are not available.', { exact: true })).toBeVisible();
    await shot(page, 'passkey-send-fees-failed.png');
  });

  test('shows the payment while wallet-api prepares it', async ({ page }) => {
    await openLoadedWallet(page);
    await page.route('**/v1/wallet/bitcoin/BitcoinRegtest/prepare', () => undefined);
    await preparePayment(page);
    const amount = page.getByTestId('passkey-send-amount');
    await expect(amount.getByRole('button', { name: 'Continue', exact: true })).toHaveAttribute('aria-busy', 'true');
    await expect(amount.getByRole('button', { name: 'Send everything' })).toBeDisabled();
    await shot(page, 'passkey-send-preparing.png');
  });

  test('shows the review of a prepared PSBT and the sent payment', async ({ page }) => {
    await openLoadedWallet(page, { prepare: true, submit: 'ok' });
    await preparePayment(page);
    const review = page.getByTestId('passkey-send-review');
    await expect(review).toBeVisible();
    await expect(review.getByRole('button', { name: 'Confirm and send' })).toBeEnabled();
    await shot(page, 'passkey-send-review.png');
    await review.getByRole('button', { name: 'Confirm and send' }).click();
    await expect(page.getByText('Payment sent', { exact: true })).toBeVisible();
    await shot(page, 'passkey-send-done.png');
  });

  test('shows a payment that was already submitted', async ({ page }) => {
    await openLoadedWallet(page, { prepare: true, submit: 'already' });
    await preparePayment(page);
    await page.getByTestId('passkey-send-review').getByRole('button', { name: 'Confirm and send' }).click();
    await expect(page.getByText('This payment was already submitted.', { exact: true })).toBeVisible();
    await shot(page, 'passkey-send-already.png');
  });
});

// DFX Ultra (switch `ultra`, on in loc.json, which this gate builds with): Settings → DFX Ultra.
test.describe('DFX Ultra states', () => {
  async function openUltra(page: Page): Promise<Locator> {
    await openLoadedWallet(page);
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('dialog', { name: 'Settings' }).getByRole('button', { name: 'DFX Ultra' }).click();
    const ultra = region(page, 'DFX Ultra');
    await expect(ultra.getByRole('button', { name: 'Choose your setup' })).toBeVisible();
    return ultra;
  }

  test('shows the explanation, the setup choice and the summary of each setup', async ({ page }) => {
    const ultra = await openUltra(page);
    await shot(page, 'passkey-ultra-intro.png');

    await ultra.getByRole('button', { name: 'Choose your setup' }).click();
    const continueButton = ultra.getByRole('button', { name: 'Continue', exact: true });
    await expect(continueButton).toBeDisabled();
    await shot(page, 'passkey-ultra-setup.png');

    const setups = ultra.getByRole('group', { name: 'Choose your setup' }).getByRole('button');
    await setups.nth(0).click();
    await continueButton.click();
    await expect(ultra.getByRole('button', { name: 'Activate DFX Ultra' })).toBeDisabled();
    await shot(page, 'passkey-ultra-summary.png');

    await ultra.getByRole('button', { name: 'Change setup' }).click();
    await setups.nth(1).click();
    await expect(setups.nth(1)).toHaveAttribute('aria-pressed', 'true');
    await shot(page, 'passkey-ultra-setup-alternative.png');

    await ultra.getByRole('button', { name: 'Continue', exact: true }).click();
    await expect(ultra.getByRole('note')).toBeVisible();
    await shot(page, 'passkey-ultra-summary-alternative.png');
  });
});

test.describe('Passkey sheet states', () => {
  test('shows a failed reload in the settings', async ({ page }) => {
    await openLoadedWallet(page);
    await overrideAccount(page, failAccount);
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('button', { name: 'Reload data' }).click();
    // wallet-api's sentence, never its code.
    await expect(page.getByRole('dialog', { name: 'Settings' }).getByRole('alert')).toHaveText(
      'Your wallet was refreshed too often. Please try again in a minute.',
    );
    await shot(page, 'passkey-settings-error.png');
  });

  test('shows the settings while an action runs', async ({ page }) => {
    await openLoadedWallet(page);
    await page.route('**/v1/wallet/**/credentials', () => undefined);
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('button', { name: 'Check passkey status' }).click();
    await expect(page.getByRole('button', { name: 'Reload data' })).toBeDisabled();
    await shot(page, 'passkey-settings-busy.png');
  });

  async function confirmWords(page: Page): Promise<void> {
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('button', { name: /Export recovery phrase/ }).click();
    const boxes = page.getByRole('dialog', { name: 'Export recovery phrase' }).getByRole('checkbox');
    await expect(boxes).toHaveCount(6);
    for (let index = 0; index < 6; index++) await boxes.nth(index).check();
  }

  test('shows the recovery words sheet while the passkey is asked', async ({ page }) => {
    await openLoadedWallet(page);
    await confirmWords(page);
    await setGetMode(page, 'hold');
    await page.getByRole('button', { name: 'Show recovery phrase' }).click();
    await expect(page.getByRole('button', { name: 'Show recovery phrase' })).toBeDisabled();
    await shot(page, 'passkey-words-busy.png');
  });

  test('shows the recovery words sheet after the passkey was dismissed', async ({ page }) => {
    await openLoadedWallet(page);
    await confirmWords(page);
    await setGetMode(page, 'fail');
    await page.getByRole('button', { name: 'Show recovery phrase' }).click();
    await expect(page.getByRole('dialog', { name: 'Export recovery phrase' }).getByRole('alert')).toBeVisible();
    await shot(page, 'passkey-words-error.png');
  });

  test('shows the block sheet confirmed and while it runs', async ({ page }) => {
    await openLoadedWallet(page);
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('button', { name: 'Block passkey' }).click();
    await page.getByLabel('I understand that this cannot be undone.').check();
    await expect(page.getByRole('button', { name: 'Block', exact: true })).toBeEnabled();
    await shot(page, 'passkey-revoke-confirmed.png');
    await setGetMode(page, 'hold');
    await page.route('**/v1/wallet/**/revoke/finish', () => undefined);
    await page.getByRole('button', { name: 'Block', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    await shot(page, 'passkey-revoke-busy.png');
  });
});

test.describe('Passkey transaction page', () => {
  test('shows a received transaction and the copied transaction id', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await openLoadedWallet(page);
    await page.getByRole('button', { name: /Received Bitcoin/ }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Received Bitcoin' })).toBeVisible();
    await shot(page, 'passkey-tx-received.png');
    await page.getByRole('button', { name: 'Copy transaction ID' }).click();
    await expect(page.getByText('Transaction ID copied', { exact: true })).toBeVisible();
    await shot(page, 'passkey-tx-copied.png');
  });

  test('shows that the clipboard is not available', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
    });
    await openLoadedWallet(page);
    await page.getByRole('button', { name: /Received Bitcoin/ }).click();
    await page.getByRole('button', { name: 'Copy transaction ID' }).click();
    await expect(page.getByText('Clipboard is not available.', { exact: true })).toBeVisible();
    await shot(page, 'passkey-tx-no-clipboard.png');
  });

  test('shows a sent transaction with its fee', async ({ page }) => {
    await openWallet(page, { account: { history: [DESK_SENT, DESK_RECEIVED] } });
    await page.getByRole('button', { name: /Sent Bitcoin/ }).click();
    await expect(page.getByText('Network fee', { exact: true })).toBeVisible();
    await shot(page, 'passkey-tx-sent.png');
  });

  test('shows an unconfirmed transaction', async ({ page }) => {
    await openWallet(page, { account: { history: [DESK_UNCONFIRMED, DESK_RECEIVED] } });
    await page
      .getByRole('button', { name: /Unconfirmed/ })
      .first()
      .click();
    await expect(page.getByText('Not yet in a block', { exact: true })).toBeVisible();
    await shot(page, 'passkey-tx-unconfirmed.png');
  });

  test('shows the loading and the failed transaction page', async ({ page }) => {
    await openLoadedWallet(page);
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => (release = resolve));
    await overrideAccount(page, async (route) => {
      await held;
      await failAccount(route);
    });
    await navigateInApp(page, `/wallet/tx/${DESK_RECEIVED.txid}?feature=Passkey`);
    await expect(page.getByText('Loading transaction…', { exact: true })).toBeVisible();
    await shot(page, 'passkey-tx-loading.png');
    release();
    await expect(page.getByText('Could not load the transaction.', { exact: true })).toBeVisible();
    await shot(page, 'passkey-tx-error.png');
  });

  test('shows a transaction that is not in this wallet', async ({ page }) => {
    await openLoadedWallet(page);
    await navigateInApp(page, `/wallet/tx/${'0'.repeat(64)}?feature=Passkey`);
    await expect(
      page.getByText('This transaction is not in the history of this wallet.', { exact: true }),
    ).toBeVisible();
    await shot(page, 'passkey-tx-missing.png');
  });

  test('shows a transaction that is not in the loaded history', async ({ page }) => {
    await openLoadedWallet(page, { account: { historyComplete: false } });
    await navigateInApp(page, `/wallet/tx/${'0'.repeat(64)}?feature=Passkey`);
    await expect(page.getByText(/not in the loaded history/)).toBeVisible();
    await shot(page, 'passkey-tx-missing-capped.png');
  });

  test('shows a payment wallet-api still sends on its transaction page', async ({ page }) => {
    const queued = deskOutgoing('9'.repeat(64), 'queued');
    await openLoadedWallet(page, { account: { unresolvedPayment: queued, outgoing: [queued] } });
    await navigateInApp(page, `/wallet/tx/${'9'.repeat(64)}?feature=Passkey`);
    await expect(page.getByRole('heading', { level: 1, name: 'Being sent' })).toBeVisible();
    await shot(page, 'passkey-tx-sending.png');
  });
});

test.describe('Passkey outgoing payments', () => {
  test('lists the payments wallet-api still sends or could not send on the home page', async ({ page }) => {
    const queued = deskOutgoing('9'.repeat(64), 'queued');
    await openLoadedWallet(page, {
      account: { unresolvedPayment: queued, outgoing: [queued, deskOutgoing('8'.repeat(64), 'rejected')] },
    });
    const list = page.getByTestId('passkey-outgoing');
    await expect(list.getByText('Being sent', { exact: true })).toBeVisible();
    await expect(list.getByText('Refused by the Bitcoin network', { exact: true })).toBeVisible();
    await shot(page, 'passkey-home-outgoing.png');
  });
});

// Further wallets (switch walletManagement, on in loc): GET /v1/wallet/wallets and the balance of each wallet
// (POST account with its importId) are fixtures. These shots do not prove what wallet-api stores, encrypts or syncs.
test.describe('Passkey wallet list', () => {
  // The wallet list shots are about the settings and the wallets sheet, not the desk behind them: like the
  // password shots of passkey-login.spec.ts they keep the balance chart that Staging and Production show
  // (switch walletPortfolio off with the handbook flag of passkey-desk.tsx, which exists only outside
  // production builds and can only switch off).
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      (window as unknown as { __dfxHandbookPortfolioOff?: boolean }).__dfxHandbookPortfolioOff = true;
    });
  });

  function walletEntry(id: string, kind: string, patch: Record<string, unknown> = {}) {
    return {
      id,
      kind,
      createdAt: '2026-12-08T08:00:00.000Z',
      blockchains: ['BitcoinRegtest'],
      watchOnly: false,
      spendableScriptTypes: [],
      readOnlyReason: null,
      syncState: 'synced',
      descriptor: null,
      descriptors: [],
      addresses: [],
      secret: null,
      ...patch,
    };
  }

  const WALLETS = {
    items: [
      walletEntry('passkey', 'passkey', { spendableScriptTypes: ['wpkh'] }),
      walletEntry('3f0c1c5e-2d1b-4e0a-9a51-6d5c4c3b2a10', 'xpub', {
        watchOnly: true,
        readOnlyReason: 'WatchOnly',
        descriptor:
          "wpkh([00000000/84'/1'/0']tpubDC8msFGeGuwnKG9Upg7DM2b4DaRqg3CUZa5g8v2SRQ6K4NSkxUgd7HsL2XBWsVF9ZVg8M6A1B2C3/0/*)",
        addresses: [
          {
            blockchain: 'BitcoinRegtest',
            address: SEND_DESTINATION,
            scriptType: 'wpkh',
            descriptor: null,
            chain: 0,
            index: 0,
            syncing: false,
          },
        ],
      }),
      walletEntry('5b8e2f40-7c1d-4b9e-8f0a-1e2d3c4b5a69', 'address', { watchOnly: true, readOnlyReason: 'WatchOnly' }),
    ],
  };

  // A ciphertext no key of this session opens: the package lists its wallet as not readable with this passkey.
  const SEALED = { payload: { v: 1, nonce: 'AAAAAAAAAAAAAAAA', ciphertext: 'AAAA' }, slots: [] };
  const KEY_ID = '7a1e9c02-4b3d-4f6a-8e15-2c9d0b7f6a31';
  const SEED_ID = '9c4d2e71-0a5b-4c8e-b3f2-6e1a7d9c0b42';
  const LIMITED_ID = 'b2f6a813-5e9c-4d07-a1b4-8c3e2f0d9a57';

  // Wallets in the states the list shows besides a balance: a private key and recovery words this passkey cannot open
  // (the recovery words with coins of a script type that cannot be sent from here), a wallet whose sync failed, and one
  // whose balance wallet-api refuses over the account budget.
  const STATE_WALLETS = {
    items: [
      walletEntry('passkey', 'passkey', { spendableScriptTypes: ['wpkh'] }),
      walletEntry(KEY_ID, 'private-key', { spendableScriptTypes: ['wpkh'], secret: SEALED }),
      walletEntry(SEED_ID, 'seed', {
        spendableScriptTypes: ['wpkh'],
        readOnlyReason: 'ScriptTypeNotSpendable',
        secret: SEALED,
      }),
      walletEntry('d4a7c3e9-1f2b-4a6d-9e8c-5b0f3a2d1c76', 'address', {
        watchOnly: true,
        readOnlyReason: 'WatchOnly',
        syncState: 'error',
      }),
      walletEntry(LIMITED_ID, 'address', { watchOnly: true, readOnlyReason: 'WatchOnly' }),
    ],
  };

  const BALANCES: Record<string, { total: number; complete: boolean } | 'limited'> = {
    '3f0c1c5e-2d1b-4e0a-9a51-6d5c4c3b2a10': { total: 50000000, complete: true },
    '5b8e2f40-7c1d-4b9e-8f0a-1e2d3c4b5a69': { total: 120000, complete: false },
    [KEY_ID]: { total: 2500000, complete: true },
    [SEED_ID]: { total: 74000000, complete: true },
    [LIMITED_ID]: 'limited',
  };

  async function openWallets(
    page: Page,
    list: (route: Route) => Promise<void> = (route) => fulfillJson(route, WALLETS),
    options: DeskRouteOptions = {},
  ) {
    // The wallets exist only for a session that names its account; its passkey holds the slot key of private keys.
    await openLoadedWallet(page, { slotKey: true, ...options });
    await page.route('**/v1/wallet/wallets', (route) =>
      route.request().method() === 'GET' ? list(route) : route.fallback(),
    );
    await page.route('**/v1/wallet/bitcoin/BitcoinRegtest/account', (route) => {
      const body = JSON.parse(route.request().postData() ?? '{}') as { importId?: string };
      const balance = body.importId ? BALANCES[body.importId] : undefined;
      if (!balance) return route.fallback();
      if (balance === 'limited') {
        return fulfillJson(
          route,
          { statusCode: 429, code: 'AccountRateLimited', message: 'Too many requests for this account' },
          429,
        );
      }
      return fulfillJson(route, {
        blockchain: 'BitcoinRegtest',
        tipHeight: 120,
        balance: { confirmed: balance.total, unconfirmed: 0, total: balance.total },
        addresses: [],
        utxos: [],
        history: [],
        historyLimit: 1,
        historyComplete: true,
        complete: balance.complete,
      });
    });
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('button', { name: /Manage wallets/ }).click();
    return page.getByRole('dialog', { name: 'Wallets' });
  }

  test('shows the settings with the wallets entry of a session that names its account', async ({ page }) => {
    await openLoadedWallet(page, { slotKey: true });
    await page.getByRole('button', { name: 'Settings' }).click();
    const settings = page.getByRole('dialog', { name: 'Settings' });
    await expect(settings.getByRole('heading', { name: 'Wallets' })).toBeVisible();
    await expect(settings.getByRole('button', { name: /Manage wallets/ })).toBeEnabled();
    await shot(page, 'passkey-wallets-settings-entry.png');
  });

  test('shows the wallets with their watch-only marks and balances', async ({ page }) => {
    const dialog = await openWallets(page);
    await expect(dialog.getByText('Extended public key · 0.5 BTC')).toBeVisible();
    await expect(dialog.getByText('Addresses · 0.0012 BTC · Syncing')).toBeVisible();
    await shot(page, 'passkey-wallets-list.png');
  });

  test('shows the list while it loads', async ({ page }) => {
    const dialog = await openWallets(page, () => new Promise<void>(() => undefined));
    await expect(dialog.getByRole('status')).toHaveText('Loading…');
    await shot(page, 'passkey-wallets-list-loading.png');
  });

  test('shows wallets this passkey cannot read, a failed sync and a refused balance', async ({ page }) => {
    const dialog = await openWallets(page, (route) => fulfillJson(route, STATE_WALLETS));
    const rows = dialog.getByRole('list', { name: 'Wallets' }).getByRole('button');
    await expect(rows).toHaveCount(5);
    await expect(rows.nth(1)).toContainText('Not readable with this passkey');
    await expect(rows.nth(1)).toContainText('Private key · 0.025 BTC');
    await expect(rows.nth(2)).toContainText('Recovery words · 0.74 BTC');
    await expect(rows.nth(3)).toContainText('Addresses · Sync error');
    await expect(rows.nth(4)).toContainText('Too many attempts. Please wait a moment and try again.');
    await shot(page, 'passkey-wallets-list-states.png');

    // Recovery words whose coins are partly of a script type that cannot be sent from here.
    await rows.nth(2).click();
    const detail = page.getByRole('dialog', { name: 'Wallet' });
    await expect(
      detail.getByText('Some coins of this wallet are shown but cannot be sent from here yet.', { exact: true }),
    ).toBeVisible();
    await shot(page, 'passkey-wallets-detail-partly-spendable.png');

    // Removing a wallet with a key: its coins can no longer be reached without an own backup.
    await detail.getByRole('button', { name: 'Remove wallet' }).click();
    await expect(
      page
        .getByRole('dialog', { name: 'Remove wallet' })
        .getByText(
          'Its coins stay on the blockchain. Without your own backup of the key or the recovery words you can no longer reach them.',
          { exact: true },
        ),
    ).toBeVisible();
    await shot(page, 'passkey-wallets-remove-key.png');
  });

  test('shows a list that wallet-api refuses', async ({ page }) => {
    const dialog = await openWallets(page, (route) =>
      fulfillJson(route, { statusCode: 403, code: 'WalletFeatureDisabled', message: 'Disabled' }, 403),
    );
    await expect(dialog.getByRole('alert')).toHaveText('Further wallets are not available yet.');
    await expect(dialog.getByRole('button', { name: 'Try again' })).toBeVisible();
    await shot(page, 'passkey-wallets-list-error.png');
  });

  test('shows a watch-only wallet and the confirmation to remove it', async ({ page }) => {
    const dialog = await openWallets(page);
    await dialog.getByRole('button', { name: /0\.5 BTC/ }).click();
    await expect(page.getByRole('dialog', { name: 'Wallet' }).getByText('0.5 BTC', { exact: true })).toBeVisible();
    await shot(page, 'passkey-wallets-detail.png');
    await page.getByRole('button', { name: 'Remove wallet' }).click();
    await expect(page.getByRole('dialog', { name: 'Remove wallet' })).toBeVisible();
    await shot(page, 'passkey-wallets-remove.png');
  });

  // Every change of the wallets (adding, removing) stays unanswered, so the running state stays on screen.
  async function holdChanges(page: Page) {
    await page.route(/\/v1\/wallet\/wallets/, (route) =>
      route.request().method() === 'GET' ? route.fallback() : new Promise<void>(() => undefined),
    );
  }

  test('shows the passkey wallet, which cannot be removed, and a removal while it runs', async ({ page }) => {
    const dialog = await openWallets(page);
    await expect(dialog.getByText('Extended public key · 0.5 BTC')).toBeVisible();
    await dialog.getByRole('button', { name: /Shown on the wallet home/ }).click();
    const own = page.getByRole('dialog', { name: 'Wallet' });
    await expect(own.getByText('Shown on the wallet home', { exact: true })).toBeVisible();
    await expect(own.getByRole('button', { name: 'Remove wallet' })).toHaveCount(0);
    await shot(page, 'passkey-wallets-detail-passkey.png');

    await holdChanges(page);
    await own.getByRole('button', { name: 'Back' }).click();
    await dialog.getByRole('button', { name: /0\.5 BTC/ }).click();
    await page.getByRole('button', { name: 'Remove wallet' }).click();
    const remove = page.getByRole('dialog', { name: 'Remove wallet' });
    await remove.getByRole('button', { name: 'Remove', exact: true }).click();
    await expect(remove.getByRole('button', { name: 'Removing…' })).toBeDisabled();
    await expect(remove.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    await shot(page, 'passkey-wallets-removing.png');
  });

  test('shows a new wallet while it is added', async ({ page }) => {
    const dialog = await openWallets(page);
    await expect(dialog.getByText('Extended public key · 0.5 BTC')).toBeVisible();
    await holdChanges(page);
    await dialog.getByRole('button', { name: 'Add wallet' }).click();
    const add = page.getByRole('dialog', { name: 'Add wallet' });
    await add.getByRole('button', { name: /Watch up to 50 Bitcoin addresses/ }).click();
    await add.getByLabel('Name').fill('Shop till');
    await add.getByLabel('Addresses, one per line').fill(SEND_DESTINATION);
    await add.getByRole('button', { name: 'Add wallet' }).click();
    await expect(add.getByRole('button', { name: 'Adding…' })).toBeDisabled();
    await expect(add.getByLabel('Name')).toBeDisabled();
    await shot(page, 'passkey-wallets-adding.png');
  });

  test('shows a removal wallet-api refuses while a payment of the wallet is not final', async ({ page }) => {
    const dialog = await openWallets(page);
    await page.route('**/v1/wallet/wallets/*/delete', (route) =>
      fulfillJson(route, { statusCode: 409, code: 'WalletPaymentPending', message: 'WalletPaymentPending' }, 409),
    );
    await dialog.getByRole('button', { name: /0\.5 BTC/ }).click();
    await page.getByRole('button', { name: 'Remove wallet' }).click();
    const remove = page.getByRole('dialog', { name: 'Remove wallet' });
    await remove.getByRole('button', { name: 'Remove', exact: true }).click();
    await expect(remove.getByRole('alert')).toHaveText(
      'A payment of this wallet is not final yet. Please try again later.',
    );
    await expect(remove.getByRole('button', { name: 'Remove', exact: true })).toBeEnabled();
    await shot(page, 'passkey-wallets-remove-refused.png');
  });

  test('shows the kinds of a new wallet and their forms', async ({ page }) => {
    const dialog = await openWallets(page);
    await expect(dialog.getByText('Extended public key · 0.5 BTC')).toBeVisible();
    await dialog.getByRole('button', { name: 'Add wallet' }).click();
    const add = page.getByRole('dialog', { name: 'Add wallet' });
    await expect(add.getByRole('button', { name: /Watch up to 50 Bitcoin addresses/ })).toBeVisible();
    await shot(page, 'passkey-wallets-add.png');

    await add.getByRole('button', { name: /Watch up to 50 Bitcoin addresses/ }).click();
    await add.getByLabel('Name').fill('Shop till');
    await add.getByLabel('Addresses, one per line').fill(SEND_DESTINATION);
    await expect(add.getByRole('button', { name: 'Add wallet' })).toBeEnabled();
    await shot(page, 'passkey-wallets-input-address.png');

    // The wallet package checks the key on the device; nothing is sent for a key it refuses.
    await add.getByRole('button', { name: 'Back' }).click();
    await add.getByRole('button', { name: /Watch a whole account/ }).click();
    await add.getByLabel('Extended public key').fill('tpub-not-a-key');
    await add.getByRole('button', { name: 'Add wallet' }).click();
    await expect(add.getByRole('alert')).toHaveText('This is not an account extended public key.');
    await shot(page, 'passkey-wallets-input-error.png');

    await add.getByRole('button', { name: 'Back' }).click();
    await add.getByRole('button', { name: /Add a private key \(WIF\)/ }).click();
    await add.getByLabel('Name').fill('Paper key');
    // Masked by style, not a password field a password manager would offer to save.
    await expect(add.getByLabel('Private key (WIF)')).toHaveAttribute('type', 'text');
    await shot(page, 'passkey-wallets-input-private-key.png');
  });

  test('shows the camera stage of the import', async ({ page }) => {
    await page.addInitScript(() => {
      class BarcodeDetectorStub {
        static getSupportedFormats() {
          return Promise.resolve(['qr_code']);
        }

        detect() {
          return Promise.resolve([]);
        }
      }
      Object.defineProperty(globalThis, 'BarcodeDetector', { configurable: true, value: BarcodeDetectorStub });
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: { getUserMedia: () => Promise.resolve({ getTracks: () => [{ stop() {} }] }) },
      });
    });
    const dialog = await openWallets(page);
    await dialog.getByRole('button', { name: 'Add wallet' }).click();
    const add = page.getByRole('dialog', { name: 'Add wallet' });
    await add.getByRole('button', { name: /Watch a whole account/ }).click();
    await add.getByRole('button', { name: 'Scan QR code' }).click();
    await expect(page.getByText('Hold the QR code in front of the camera.')).toBeVisible();
    await shot(page, 'passkey-wallets-scan.png');
  });

  test('shows the camera stage while the camera starts', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: { getUserMedia: () => new Promise(() => undefined) },
      });
    });
    const dialog = await openWallets(page);
    await dialog.getByRole('button', { name: 'Add wallet' }).click();
    const add = page.getByRole('dialog', { name: 'Add wallet' });
    await add.getByRole('button', { name: /Watch a whole account/ }).click();
    await add.getByRole('button', { name: 'Scan QR code' }).click();
    await expect(page.getByRole('dialog', { name: 'Scan QR code' }).getByRole('status')).toHaveText(
      'Starting the camera…',
    );
    await shot(page, 'passkey-wallets-scan-starting.png');
  });

  test('shows the camera stage when the camera is not allowed', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: { getUserMedia: () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError')) },
      });
    });
    const dialog = await openWallets(page);
    await dialog.getByRole('button', { name: 'Add wallet' }).click();
    const add = page.getByRole('dialog', { name: 'Add wallet' });
    await add.getByRole('button', { name: /Watch up to 50 Bitcoin addresses/ }).click();
    await add.getByRole('button', { name: 'Scan QR code' }).click();
    await expect(page.getByRole('alert')).toContainText('The camera is not allowed.');
    await shot(page, 'passkey-wallets-scan-denied.png');
  });

  test('shows the camera stage when this device has no camera', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: { getUserMedia: () => Promise.reject(new DOMException('No camera', 'NotFoundError')) },
      });
    });
    const dialog = await openWallets(page);
    await dialog.getByRole('button', { name: 'Add wallet' }).click();
    const add = page.getByRole('dialog', { name: 'Add wallet' });
    await add.getByRole('button', { name: /Add a private key \(WIF\)/ }).click();
    await add.getByRole('button', { name: 'Scan QR code' }).click();
    await expect(page.getByRole('alert')).toHaveText(
      'This browser cannot use the camera here. Paste the text instead.',
    );
    await shot(page, 'passkey-wallets-scan-unavailable.png');
  });
});

// Spark (Lightning), switch walletSpark (on locally, so the images are made with it) and the spark family on in the
// config fixture. The session is the handbook's (window.__dfxHandbookSpark, see passkey-spark.tsx): an object of the
// shape the package's hook takes, with a fixed session state, balance and receive answer. No device session runs, so
// these shots prove neither a signature nor an answer of wallet-api.
interface SparkFixture {
  status: 'starting' | 'running' | 'paused' | 'retrying' | 'stopped';
  stopReason?: string;
  // The balance wallet-api holds; null while its sync service has none yet.
  sats?: number | null;
  syncedAt?: string | null;
  // The value of the balance as wallet-api names it (`wallet.balanceFiat`); absent, it names none.
  fiat?: { chf: string | null; eur: string | null; usd: string | null; priceTime: string | null; stale: boolean };
  // The balance read fails.
  stateFails?: boolean;
  // How a receive answers: with the payment request, never, with a refusal that may be repeated, or a final one.
  receive?: 'ready' | 'hold' | 'retryable' | 'final';
  // What following a ready invoice reads: wallet-api stored its payment ('paid') or it ran out unpaid ('expired');
  // absent, it stays unpaid.
  invoice?: 'paid' | 'expired';
  // How a send goes: it stays in preparation ('hold'), wallet-api refuses it ('retryable', 'final'), the invoice
  // already has a send on its way ('open'), or it is prepared and waits for the confirmation; after that it ends
  // with `outcome` (or stays at the signature without one).
  // `passkey`: "passkey before every payment" is on, so after the confirmation the passkey is asked; the prompt
  // stays open ('hold') or gives nothing ('declined').
  send?:
    | 'hold'
    | 'retryable'
    | 'final'
    | 'open'
    | {
        // 'incomplete': the prepared send names no fee and no total.
        prepared: 'sats' | 'fiat' | 'renewed' | 'incomplete';
        outcome?: string;
        passkey?: 'hold' | 'declined';
      };
  // A followed send reads as not signed yet ('open'); absent, following it never ends.
  follow?: 'open';
  // The sends wallet-api lists as not final (GET /v1/wallet/spark/sends), as it answers them.
  openSends?: Record<string, unknown>[];
  // How a decline of a listed send answers: wallet-api closes it ('closes': the list is empty afterwards) or
  // refuses ('refused', 409 SparkRequestClosed).
  decline?: 'closes' | 'refused';
}

const SPARK_FAMILIES = { families: { bitcoin: true, evm: false, spark: true }, sparkNetwork: 'regtest' };
const SPARK_SYNCED_AT = '2026-12-01T10:00:00.000Z';
const SPARK_RUNNING: SparkFixture = { status: 'running', sats: 21000, syncedAt: SPARK_SYNCED_AT };

async function installSpark(page: Page, fixture: SparkFixture): Promise<void> {
  await page.addInitScript((spark: SparkFixture) => {
    const invoice = `lnbcrt210u1p${'5qqqsyqcyq5rqwzqfqqqsyqcyq'.repeat(9)}`;
    const address = `sparkrt1pgss${'9qxpqysgqumsaedlu'.repeat(3)}xk7sz8`;
    const refusal = (retryable: boolean) =>
      Object.assign(new Error(retryable ? 'SparkTooManyOpenRequests' : 'AmountInvalid'), {
        statusCode: retryable ? 429 : 400,
        code: retryable ? 'SparkTooManyOpenRequests' : 'AmountInvalid',
        userMessage: retryable
          ? 'Too many receive requests are open. Please try again in a moment.'
          : 'This amount cannot be received.',
        retryable,
      });
    // A listed send was declined: wallet-api closed it, so it lists none any more.
    let declined = false;
    // The receive wallet-api answered last, for the read that follows it.
    let lastReceive: Record<string, unknown> = {};
    const session = {
      sessionState: { status: spark.status, attempt: 0, ...(spark.stopReason ? { error: spark.stopReason } : {}) },
      on: () => () => undefined,
      state: () =>
        spark.stateFails
          ? Promise.reject(Object.assign(new Error('unavailable'), { statusCode: 503, code: 'ServiceUnavailable' }))
          : Promise.resolve({
              session: null,
              wallet: {
                status: 'idle',
                errorCode: null,
                balanceSats: spark.sats ?? null,
                ...(spark.fiat ? { balanceFiat: spark.fiat } : {}),
                syncedAt: spark.syncedAt ?? null,
              },
            }),
      payments: () => Promise.resolve({ payments: [] }),
      sends: () => Promise.resolve({ sends: declined ? [] : (spark.openSends ?? []) }),
      declineSend: (id: string) => {
        if (spark.decline === 'refused') {
          return Promise.reject(
            Object.assign(new Error('SparkRequestClosed'), { statusCode: 409, code: 'SparkRequestClosed' }),
          );
        }
        declined = true;
        return Promise.resolve({ id, status: 'refused' });
      },
      followSend: (id: string) =>
        spark.follow === 'open'
          ? Promise.resolve({
              send: { id, amountSat: null, feeSat: null },
              outcome: 'open',
              final: false,
              mayPayAgain: false,
            })
          : new Promise(() => undefined),
      send: async (
        request: { destination: string; amountSats?: number; amountFiat?: { amount: string; currency: string } },
        confirm: (prepared: unknown) => Promise<unknown>,
        options: { onProgress: (progress: unknown) => void },
      ) => {
        const mode = spark.send;
        const clientRequestId = '3f2b0c9e-6d55-4c57-9a55-0d1f6f1f2a01';
        const sendId = '8a1e4c0d-5b7f-4f43-b1de-6c2a9d7e0b22';
        if (mode === 'retryable' || mode === 'final') throw refusal(mode === 'retryable');
        if (mode === 'open') {
          throw Object.assign(new Error('open'), { code: 'spark-send-open', sendId });
        }
        options.onProgress({ stage: 'preparing', clientRequestId, sendId });
        if (mode === undefined || mode === 'hold') return new Promise(() => undefined);
        const fiat = mode.prepared === 'fiat';
        const amountSat = fiat ? 14481 : (request.amountSats ?? 21000);
        const feeSat = mode.prepared === 'renewed' ? 15 : 12;
        await confirm({
          id: sendId,
          clientRequestId,
          destination: { kind: 'bolt11', invoice: request.destination },
          amountSat,
          ...(mode.prepared === 'incomplete' ? {} : { feeSat, totalSat: amountSat + feeSat }),
          amountFiat: fiat ? { amount: '10.50', currency: 'chf' } : null,
          rate: fiat ? { currency: 'chf', price: 72514.31, time: '2026-12-01T10:00:00.000Z' } : null,
          invoiceExpiresAt: '2026-12-01T11:00:00.000Z',
          expiresAt: '2026-12-01T10:05:00.000Z',
          renewals: mode.prepared === 'renewed' ? 1 : 0,
        });
        if (mode.passkey) {
          options.onProgress({ stage: 'verifying', clientRequestId, sendId });
          if (mode.passkey === 'hold') return new Promise(() => undefined);
          throw Object.assign(new Error('The passkey did not confirm'), { code: 'passkey-declined' });
        }
        options.onProgress({ stage: 'signing', clientRequestId, sendId });
        const outcome = mode.outcome;
        if (outcome === undefined) return new Promise(() => undefined);
        const notPaid = outcome === 'failed' || outcome === 'refused' || outcome === 'expired';
        return {
          send: { id: sendId, amountSat, feeSat },
          outcome,
          final: notPaid || outcome === 'published',
          mayPayAgain: notPaid,
        };
      },
      receive: (request: { method: string; amountSats?: number; description?: string }) => {
        if (spark.receive === 'hold') return new Promise(() => undefined);
        if (spark.receive === 'retryable' || spark.receive === 'final') {
          return Promise.reject(refusal(spark.receive === 'retryable'));
        }
        const bolt11 = request.method === 'bolt11';
        lastReceive = {
          id: '5d0c7a52-7a0f-4a0e-9c53-2f1d8e3b6a11',
          method: request.method,
          amountSats: request.amountSats ?? null,
          description: request.description ?? null,
          status: 'ready',
          paymentRequest: bolt11 ? invoice : address,
          errorCode: null,
          // An invoice names its expiry and is unpaid at first; a Spark address is not paid once.
          invoiceExpiresAt: bolt11 ? '2026-12-01T11:00:00.000Z' : null,
          paid: bolt11 ? false : null,
          paidAt: null,
          paymentId: null,
          createdAt: '2026-12-01T10:00:00.000Z',
          updatedAt: '2026-12-01T10:00:01.000Z',
        };
        return Promise.resolve(lastReceive);
      },
      // The package follows an unpaid invoice (GET /v1/wallet/spark/receive/:id) until it is paid or has run out.
      followReceive: (_id: string, options: { onUpdate?: (receive: unknown) => void } = {}) => {
        if (spark.invoice === 'paid') {
          const paid = {
            ...lastReceive,
            paid: true,
            paidAt: '2026-12-01T10:07:30.000Z',
            paymentId: '0b7c2d1e-3a4f-4b5c-8d6e-7f8091a2b3c4',
          };
          options.onUpdate?.(paid);
          return Promise.resolve({ receive: paid, outcome: 'paid' });
        }
        if (spark.invoice === 'expired') return Promise.resolve({ receive: lastReceive, outcome: 'expired' });
        return new Promise(() => undefined);
      },
    };
    (window as unknown as { __dfxHandbookSpark?: unknown }).__dfxHandbookSpark = session;
  }, fixture);
}

async function openSparkWallet(page: Page, fixture: SparkFixture, options: DeskRouteOptions = {}): Promise<Locator> {
  await installSpark(page, fixture);
  // With the spark family on, the wallet stores its Spark address with the proof of its identity when it opens; the
  // fixture answers that challenge. The shot waits until the address was stored, so no toast of a late answer of it
  // can fall into the picture.
  let sparkAddressStored = 0;
  page.on('requestfinished', (request) => {
    if (request.method() !== 'PUT' || !new URL(request.url()).pathname.endsWith('/wallet/addresses')) return;
    if ((request.postData() ?? '').includes('"spark"')) sparkAddressStored += 1;
  });
  await openLoadedWallet(page, { config: SPARK_FAMILIES, sparkAccount: true, ...options });
  const balance = page.getByTestId('passkey-spark-balance');
  await expect(balance).toBeVisible();
  // Once by the sign-in of the package, once by the desk's own address sync.
  await expect.poll(() => sparkAddressStored, { timeout: 30000 }).toBeGreaterThanOrEqual(2);
  await expect(page.getByRole('status').filter({ hasText: 'wallet account' })).toHaveCount(0);
  return balance;
}

// Receive, then the Lightning family: the Spark receive view with its two methods.
async function openSparkReceive(page: Page, fixture: SparkFixture): Promise<Locator> {
  await openSparkWallet(page, fixture);
  await page.getByRole('button', { name: 'Receive', exact: true }).click();
  await region(page, 'Receive').getByRole('button', { name: 'Lightning', exact: true }).click();
  const receive = page.getByTestId('passkey-spark-receive');
  await expect(receive).toBeVisible();
  return receive;
}

test.describe('Passkey Spark states', () => {
  test('shows the Lightning balance with the time of its last sync', async ({ page }) => {
    const balance = await openSparkWallet(page, SPARK_RUNNING);
    await expect(balance.getByTestId('passkey-spark-sats')).toHaveText('21000 sats');
    await expect(balance.getByRole('status')).toContainText('Updated');
    await shot(page, 'passkey-spark-home-balance.png');
  });

  const SPARK_FIAT = { chf: '15.23', eur: '16.31', usd: '19.08', priceTime: '2026-12-01T09:59:30.000Z', stale: false };

  test("shows wallet-api's value of the Lightning balance in the display currency", async ({ page }) => {
    const balance = await openSparkWallet(page, { ...SPARK_RUNNING, fiat: SPARK_FIAT });
    await expect(balance.getByTestId('passkey-spark-fiat')).toHaveText('CHF 15.23');
    await expect(balance.getByTestId('passkey-spark-fiat-stale')).toHaveCount(0);
    await shot(page, 'passkey-spark-home-balance-fiat.png');
  });

  test('marks the value of the Lightning balance while not every price is current', async ({ page }) => {
    const balance = await openSparkWallet(page, {
      ...SPARK_RUNNING,
      fiat: { ...SPARK_FIAT, usd: null, stale: true },
    });
    await expect(balance.getByTestId('passkey-spark-fiat')).toHaveText('CHF 15.23');
    await expect(balance.getByTestId('passkey-spark-fiat-stale')).toHaveText('Not every price is current.');
    await shot(page, 'passkey-spark-home-balance-fiat-stale.png');
  });

  test('says syncing until wallet-api names a Lightning balance', async ({ page }) => {
    const balance = await openSparkWallet(page, { status: 'running', sats: null, syncedAt: null });
    await expect(balance.getByRole('status')).toHaveText('Syncing…');
    await shot(page, 'passkey-spark-home-syncing.png');
  });

  test('says that the Lightning balance could not be updated', async ({ page }) => {
    const balance = await openSparkWallet(page, { status: 'running', stateFails: true });
    await expect(balance.getByRole('status')).toHaveText('The Lightning balance could not be updated.');
    await shot(page, 'passkey-spark-home-balance-failed.png');
  });

  const sessionStates: [string, SparkFixture, string][] = [
    ['connecting', { status: 'starting' }, 'Connecting to Lightning…'],
    [
      'paused',
      { ...SPARK_RUNNING, status: 'paused' },
      'Lightning is paused while this page is in the background or offline.',
    ],
    ['retrying', { ...SPARK_RUNNING, status: 'retrying' }, 'Lightning is not reachable right now. Trying again…'],
    [
      'stopped-in-use',
      { ...SPARK_RUNNING, status: 'stopped', stopReason: 'identity-in-use' },
      'Lightning of this wallet is open in another account. Close it there first.',
    ],
    ['stopped-off', { status: 'stopped', stopReason: 'family-disabled' }, 'Lightning is switched off.'],
    [
      'stopped-locked',
      { ...SPARK_RUNNING, status: 'stopped', stopReason: 'locked' },
      'The wallet is locked. Open it again to use Lightning.',
    ],
    [
      'stopped-unauthorized',
      { ...SPARK_RUNNING, status: 'stopped', stopReason: 'unauthorized' },
      'Your wallet session has ended. Open the wallet again to use Lightning.',
    ],
    [
      'unavailable',
      { status: 'stopped', stopReason: 'address-missing' },
      'Lightning could not be started for this wallet.',
    ],
  ];
  for (const [name, fixture, sentence] of sessionStates) {
    test(`shows the Lightning session state ${name}`, async ({ page }) => {
      const balance = await openSparkWallet(page, fixture);
      await expect(balance.getByRole('status')).toHaveText(sentence);
      await shot(page, `passkey-spark-home-${name}.png`);
    });
  }

  test('shows the invoice form of the Lightning family', async ({ page }) => {
    const receive = await openSparkReceive(page, SPARK_RUNNING);
    await expect(receive.getByRole('button', { name: 'Create invoice', exact: true })).toBeEnabled();
    await shot(page, 'passkey-spark-receive-form.png');
    await receive.getByLabel('Amount (sats)').fill('1.5');
    await expect(receive.getByRole('button', { name: 'Create invoice', exact: true })).toBeDisabled();
    await shot(page, 'passkey-spark-receive-amount-invalid.png');
  });

  test('says that the invoice is being created', async ({ page }) => {
    const receive = await openSparkReceive(page, { ...SPARK_RUNNING, receive: 'hold' });
    await receive.getByRole('button', { name: 'Create invoice', exact: true }).click();
    await expect(page.getByTestId('passkey-spark-receive-pending')).toHaveText('Creating the invoice…');
    await shot(page, 'passkey-spark-receive-invoice-pending.png');
  });

  test('shows the invoice with its QR code, amount and description', async ({ page }) => {
    const receive = await openSparkReceive(page, { ...SPARK_RUNNING, receive: 'ready' });
    await receive.getByLabel('Amount (sats)').fill('21000');
    await receive.getByLabel('Description').fill('Coffee');
    await receive.getByRole('button', { name: 'Create invoice', exact: true }).click();
    await expect(page.getByTestId('passkey-spark-receive-request')).toHaveAttribute('aria-label', /^lnbcrt/);
    await expect(page.getByTestId('passkey-spark-receive-amount')).toHaveText('21000 sats');
    await expect(page.getByTestId('passkey-spark-receive-expiry')).toContainText('Expires');
    await shot(page, 'passkey-spark-receive-invoice-ready.png');
  });

  test('shows the paid invoice with the time of its payment, without its QR code', async ({ page }) => {
    const receive = await openSparkReceive(page, { ...SPARK_RUNNING, receive: 'ready', invoice: 'paid' });
    await receive.getByLabel('Amount (sats)').fill('21000');
    await receive.getByLabel('Description').fill('Coffee');
    await receive.getByRole('button', { name: 'Create invoice', exact: true }).click();
    await expect(page.getByTestId('passkey-spark-receive-paid')).toContainText('Payment received');
    await expect(page.getByTestId('passkey-spark-receive-paid-at')).toContainText('Received');
    await expect(page.getByTestId('passkey-spark-receive-request')).toHaveCount(0);
    await shot(page, 'passkey-spark-receive-invoice-paid.png');
  });

  test('says that the invoice has expired, without its QR code', async ({ page }) => {
    const receive = await openSparkReceive(page, { ...SPARK_RUNNING, receive: 'ready', invoice: 'expired' });
    await receive.getByLabel('Amount (sats)').fill('21000');
    await receive.getByRole('button', { name: 'Create invoice', exact: true }).click();
    await expect(page.getByTestId('passkey-spark-receive-expired')).toContainText('This invoice has expired.');
    await expect(page.getByTestId('passkey-spark-receive-request')).toHaveCount(0);
    await shot(page, 'passkey-spark-receive-invoice-expired.png');
  });

  test('shows the refusal of an invoice with Try again', async ({ page }) => {
    const receive = await openSparkReceive(page, { ...SPARK_RUNNING, receive: 'retryable' });
    await receive.getByRole('button', { name: 'Create invoice', exact: true }).click();
    await expect(page.getByTestId('passkey-spark-receive-failed')).toContainText(
      'Too many receive requests are open. Please try again in a moment.',
    );
    await expect(receive.getByRole('button', { name: 'Try again', exact: true })).toBeVisible();
    await shot(page, 'passkey-spark-receive-invoice-failed.png');
  });

  test('shows a final refusal of an invoice without Try again', async ({ page }) => {
    const receive = await openSparkReceive(page, { ...SPARK_RUNNING, receive: 'final' });
    await receive.getByLabel('Amount (sats)').fill('0');
    await receive.getByRole('button', { name: 'Create invoice', exact: true }).click();
    await expect(page.getByTestId('passkey-spark-receive-failed')).toContainText('This amount cannot be received.');
    await expect(receive.getByRole('button', { name: 'Try again', exact: true })).toHaveCount(0);
    await shot(page, 'passkey-spark-receive-invoice-refused.png');
  });

  test('says that the Spark address is being loaded', async ({ page }) => {
    const receive = await openSparkReceive(page, { ...SPARK_RUNNING, receive: 'hold' });
    await receive.getByRole('button', { name: 'Spark address', exact: true }).click();
    await expect(page.getByTestId('passkey-spark-receive-pending')).toHaveText('Loading the Spark address…');
    await shot(page, 'passkey-spark-receive-address-pending.png');
  });

  test("shows the Spark address of wallet-api's answer", async ({ page }) => {
    const receive = await openSparkReceive(page, { ...SPARK_RUNNING, receive: 'ready' });
    await receive.getByRole('button', { name: 'Spark address', exact: true }).click();
    await expect(page.getByTestId('passkey-spark-receive-request')).toHaveAttribute('aria-label', /^sparkrt1/);
    await shot(page, 'passkey-spark-receive-address-ready.png');
  });

  test('shows a Spark address that could not be loaded', async ({ page }) => {
    const receive = await openSparkReceive(page, { ...SPARK_RUNNING, receive: 'retryable' });
    await receive.getByRole('button', { name: 'Spark address', exact: true }).click();
    await expect(page.getByTestId('passkey-spark-receive-failed')).toContainText(
      'The Spark address could not be loaded',
    );
    await shot(page, 'passkey-spark-receive-address-failed.png');
  });

  test('offers no receive while the Lightning session does not run', async ({ page }) => {
    const receive = await openSparkReceive(page, {
      ...SPARK_RUNNING,
      status: 'stopped',
      stopReason: 'identity-in-use',
    });
    await expect(receive.getByRole('status')).toHaveText(
      'Lightning of this wallet is open in another account. Close it there first.',
    );
    await expect(receive.getByRole('button', { name: 'Create invoice', exact: true })).toHaveCount(0);
    await shot(page, 'passkey-spark-receive-not-running.png');
  });
});

// The send page with wallet-api's destination check (config feature destinationCheck on in the fixture): the typed
// text goes to POST /v1/wallet/destination, whose answer is a fixture. The Lightning payments run in the handbook's
// Spark session above. These shots prove neither an answer of wallet-api nor a payment.
const CHECK_ON = { families: { bitcoin: true, evm: false, spark: false }, features: { destinationCheck: true } };
const SPARK_CHECK_ON = { ...SPARK_FAMILIES, features: { destinationCheck: true } };
const LN_INVOICE = `lnbcrt210u1p${'5qqqsyqcyq5rqwzqfqqqsyqcyq'.repeat(9)}`;
const LN_FIXED = {
  kind: 'bolt11',
  family: 'spark',
  normalized: LN_INVOICE,
  amountSats: 21000,
  amountSource: 'invoice',
  expiresAt: '2026-12-01T11:00:00.000Z',
};
const LN_OPEN = { kind: 'bolt11', family: 'spark', normalized: LN_INVOICE, expiresAt: '2026-12-01T11:00:00.000Z' };
const LN_ADDRESS = {
  kind: 'sparkAddress',
  family: 'spark',
  normalized: `sparkrt1pgss${'9qxpqysgqumsaedlu'.repeat(3)}xk7sz8`,
};

// Send, "Enter", the text, Continue: the page asks wallet-api what it is.
async function enterDestination(page: Page, text: string, label: string): Promise<void> {
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await region(page, 'Send').getByRole('button', { name: 'Enter', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Enter address' });
  await dialog.getByRole('textbox', { name: label }).fill(text);
  await dialog.getByRole('button', { name: 'Continue', exact: true }).click();
}

// The wallet with Lightning, and a text wallet-api answers as `destination`: the Lightning payment view.
async function openLightning(
  page: Page,
  fixture: SparkFixture,
  destination: Record<string, unknown>,
  options: DeskRouteOptions = {},
): Promise<Locator> {
  await openSparkWallet(page, fixture, { config: SPARK_CHECK_ON, destination, ...options });
  await enterDestination(page, String(destination.normalized), 'Address or invoice');
  const view = page.getByTestId('passkey-send-lightning');
  await expect(view).toBeVisible();
  return view;
}

// The invoice with its own amount, Continue: the send is handed to the Spark session.
async function startLightning(page: Page, fixture: SparkFixture): Promise<Locator> {
  const view = await openLightning(page, fixture, LN_FIXED);
  await view.getByRole('button', { name: 'Continue', exact: true }).click();
  return view;
}

test.describe('Passkey send destination states', () => {
  test('says that the destination is being checked', async ({ page }) => {
    await openLoadedWallet(page, { config: CHECK_ON, destination: 'hold' });
    await enterDestination(page, SEND_DESTINATION, 'Bitcoin address');
    await expect(page.getByTestId('passkey-send-checking')).toHaveText('Checking the destination…');
    await shot(page, 'passkey-send-destination-checking.png');
  });

  test("shows wallet-api's sentence for a destination it refuses", async ({ page }) => {
    await openLoadedWallet(page, {
      config: CHECK_ON,
      destination: {
        statusCode: 400,
        code: 'DestinationUnrecognized',
        message: 'DestinationUnrecognized',
        userMessage: 'This is neither a Bitcoin address nor a Lightning invoice.',
        retryable: false,
      },
    });
    await enterDestination(page, 'hello', 'Bitcoin address');
    await expect(page.getByTestId('passkey-send-destination-error')).toContainText(
      'This is neither a Bitcoin address nor a Lightning invoice.',
    );
    await shot(page, 'passkey-send-destination-refused.png');
  });

  test('shows a Lightning destination as unsupported in a wallet without Lightning', async ({ page }) => {
    await openLoadedWallet(page, { config: CHECK_ON, destination: LN_FIXED });
    await enterDestination(page, LN_INVOICE, 'Bitcoin address');
    await expect(page.getByTestId('passkey-send-destination-error')).toContainText(
      'This destination cannot be paid from this wallet.',
    );
    await shot(page, 'passkey-send-destination-unsupported.png');
  });

  test('prefills the amount wallet-api read from the code', async ({ page }) => {
    await openLoadedWallet(page, {
      config: CHECK_ON,
      destination: {
        kind: 'bitcoinAddress',
        family: 'bitcoin',
        normalized: SEND_DESTINATION,
        blockchain: 'BitcoinRegtest',
        amountSats: 10000,
      },
    });
    await enterDestination(page, `bitcoin:${SEND_DESTINATION}?amount=0.0001`, 'Bitcoin address');
    const amount = page.getByTestId('passkey-send-amount');
    await expect(amount.getByLabel('Amount (sats)')).toHaveValue('10000');
    await expect(page.getByTestId('passkey-send-amount-from-code')).toBeVisible();
    await shot(page, 'passkey-send-amount-from-code.png');
  });

  test('names no family on the camera page while both can be paid', async ({ page }) => {
    await openCameraFixture(page);
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { readText: () => Promise.resolve('   ') },
      });
    });
    await openSparkWallet(page, SPARK_RUNNING, { config: SPARK_CHECK_ON });
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    const send = region(page, 'Send');
    await expect(send.getByText('Point the camera at a QR code', { exact: true })).toBeVisible();
    await shot(page, 'passkey-send-camera-any.png');
    await send.getByRole('button', { name: 'Paste', exact: true }).click();
    await expect(page.getByTestId('passkey-send-paste-invalid')).toContainText('Nothing to paste');
    await shot(page, 'passkey-send-paste-empty-any.png');
    await send.getByRole('button', { name: 'Enter', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Enter address' }).getByLabel('Address or invoice')).toBeVisible();
    await shot(page, 'passkey-send-manual-any.png');
  });
});

test.describe('Passkey Lightning payment states', () => {
  test('shows an invoice with its amount and expiry and asks for nothing', async ({ page }) => {
    const view = await openLightning(page, SPARK_RUNNING, LN_FIXED);
    await expect(view.getByText('21000 sats', { exact: true })).toBeVisible();
    await expect(view.getByRole('textbox')).toHaveCount(0);
    await expect(view.getByRole('button', { name: 'Continue', exact: true })).toBeEnabled();
    await shot(page, 'passkey-lightning-invoice.png');
  });

  test('shows the amount of the code around an invoice without one as coming from the code', async ({ page }) => {
    // wallet-api read the amount from the BIP-21 URI (`amountSource` uri): it is shown, not asked for, and paid.
    const view = await openLightning(page, SPARK_RUNNING, { ...LN_OPEN, amountSats: 4200, amountSource: 'uri' });
    await expect(view.getByTestId('passkey-spark-send-amount-from-code')).toBeVisible();
    await expect(view.getByRole('textbox')).toHaveCount(0);
    await expect(view.getByRole('button', { name: 'Continue', exact: true })).toBeEnabled();
    await shot(page, 'passkey-lightning-amount-from-code.png');
  });

  test('notes an amount of the code that contradicts the invoice', async ({ page }) => {
    const view = await openLightning(page, SPARK_RUNNING, { ...LN_FIXED, uriAmountSats: 99000 });
    await expect(view.getByRole('note')).toHaveText(
      'The code names another amount (99000 sats). The amount of the invoice is paid.',
    );
    await shot(page, 'passkey-lightning-amount-other.png');
  });

  test('asks for the amount of an invoice without one, in sats or in the display currency', async ({ page }) => {
    const view = await openLightning(page, SPARK_RUNNING, LN_OPEN, { prices: true });
    await expect(view.getByRole('button', { name: 'CHF', exact: true })).toBeVisible();
    await view.getByLabel('Amount (sats)').fill('1000');
    await shot(page, 'passkey-lightning-amount.png');
    await view.getByRole('button', { name: 'CHF', exact: true }).click();
    await view.getByLabel('Amount (CHF)').fill('10.50');
    await expect(view.getByRole('button', { name: 'Continue', exact: true })).toBeEnabled();
    await shot(page, 'passkey-lightning-amount-fiat.png');
  });

  test('requires the amount for a Spark address, in sats only without prices', async ({ page }) => {
    const view = await openLightning(page, SPARK_RUNNING, LN_ADDRESS);
    await expect(view.getByText('Spark address', { exact: true })).toBeVisible();
    await expect(view.getByLabel('Amount (sats)')).toBeVisible();
    await expect(view.getByRole('button', { name: 'CHF', exact: true })).toHaveCount(0);
    await shot(page, 'passkey-lightning-address.png');
  });

  test('says that the payment is being prepared', async ({ page }) => {
    await startLightning(page, { ...SPARK_RUNNING, send: 'hold' });
    await expect(page.getByTestId('passkey-spark-send-preparing')).toHaveText('Preparing the payment…');
    await shot(page, 'passkey-lightning-preparing.png');
  });

  test('shows amount, fee and total of the prepared payment', async ({ page }) => {
    const view = await startLightning(page, { ...SPARK_RUNNING, send: { prepared: 'sats' } });
    await expect(view.getByRole('button', { name: 'Confirm and send', exact: true })).toBeVisible();
    await shot(page, 'passkey-lightning-confirm.png');
    await view.getByRole('button', { name: 'Confirm and send', exact: true }).click();
    await expect(page.getByTestId('passkey-spark-send-sending')).toHaveText('Sending…');
    await shot(page, 'passkey-lightning-sending.png');
  });

  test("shows the fiat amount and wallet-api's price of a payment entered in fiat", async ({ page }) => {
    const view = await openLightning(page, { ...SPARK_RUNNING, send: { prepared: 'fiat' } }, LN_OPEN, {
      prices: true,
    });
    await view.getByRole('button', { name: 'CHF', exact: true }).click();
    await view.getByLabel('Amount (CHF)').fill('10.50');
    await view.getByRole('button', { name: 'Continue', exact: true }).click();
    await expect(view.getByText('10.50 CHF', { exact: true })).toBeVisible();
    await shot(page, 'passkey-lightning-confirm-fiat.png');
  });

  test('cannot be confirmed while the prepared payment names no fee and no total', async ({ page }) => {
    const view = await startLightning(page, { ...SPARK_RUNNING, send: { prepared: 'incomplete' } });
    await expect(view.getByRole('button', { name: 'Confirm and send', exact: true })).toBeDisabled();
    await expect(view.getByRole('alert')).toContainText(
      'This payment cannot be confirmed: its amount, fee or total is missing.',
    );
    await shot(page, 'passkey-lightning-confirm-incomplete.png');
  });

  test('says that amount or fee changed after a renewal', async ({ page }) => {
    const view = await startLightning(page, { ...SPARK_RUNNING, send: { prepared: 'renewed' } });
    await expect(view.getByRole('status')).toHaveText(
      'The amount or the fee has changed. Please check the payment again.',
    );
    await shot(page, 'passkey-lightning-confirm-renewed.png');
  });

  const outcomes: [string, string][] = [
    ['published', 'Payment sent'],
    ['unknown', 'The result of this payment is not known yet. Do not pay it again.'],
    ['failed', 'The payment failed. Nothing was sent.'],
    ['refused', 'The payment was refused. Nothing was sent.'],
    ['expired', 'The payment expired. Nothing was sent.'],
  ];
  for (const [outcome, sentence] of outcomes) {
    test(`shows the final status ${outcome}`, async ({ page }) => {
      const view = await startLightning(page, { ...SPARK_RUNNING, send: { prepared: 'sats', outcome } });
      await view.getByRole('button', { name: 'Confirm and send', exact: true }).click();
      await expect(page.getByTestId('passkey-spark-send-done')).toContainText(sentence);
      await shot(page, `passkey-lightning-${outcome}.png`);
    });
  }

  test("shows wallet-api's sentence for a payment it refuses, with Try again", async ({ page }) => {
    await startLightning(page, { ...SPARK_RUNNING, send: 'retryable' });
    await expect(page.getByTestId('passkey-spark-send-failed')).toContainText('The payment could not be completed');
    await expect(page.getByRole('button', { name: 'Try again', exact: true })).toBeVisible();
    await shot(page, 'passkey-lightning-request-failed.png');
  });

  test('offers no Try again for a payment wallet-api refuses for good', async ({ page }) => {
    await startLightning(page, { ...SPARK_RUNNING, send: 'final' });
    await expect(page.getByTestId('passkey-spark-send-failed')).toContainText('This amount cannot be received.');
    await expect(page.getByRole('button', { name: 'Try again', exact: true })).toHaveCount(0);
    await shot(page, 'passkey-lightning-request-failed-final.png');
  });

  test('offers to follow the payment that is already on its way to this invoice', async ({ page }) => {
    await startLightning(page, { ...SPARK_RUNNING, send: 'open' });
    await expect(page.getByRole('button', { name: 'Show the payment that is on its way', exact: true })).toBeVisible();
    await shot(page, 'passkey-lightning-open-send.png');
  });

  test('shows a Lightning destination as unsupported while the session does not run', async ({ page }) => {
    const view = await openLightning(
      page,
      { ...SPARK_RUNNING, status: 'stopped', stopReason: 'identity-in-use' },
      LN_FIXED,
    );
    await expect(view.getByTestId('passkey-spark-send-off')).toContainText(
      'This destination cannot be paid from this wallet.',
    );
    await shot(page, 'passkey-lightning-off.png');
  });
});

// The unfinished Lightning payments are what wallet-api lists (GET /v1/wallet/spark/sends, here the list of the
// handbook's fixed Spark session); nothing about a payment is read from the browser.
test.describe('Passkey unfinished Lightning payment states', () => {
  const openSend = (patch: Record<string, unknown> = {}): Record<string, unknown> => ({
    id: '8a1e4c0d-5b7f-4f43-b1de-6c2a9d7e0b22',
    destination: LN_INVOICE,
    kind: 'bolt11',
    invoiceExpiresAt: '2026-12-01T11:00:00.000Z',
    amountSats: 21000,
    amountFiat: null,
    rate: null,
    clientRequestId: '3f2b0c9e-6d55-4c57-9a55-0d1f6f1f2a01',
    status: 'prepared',
    package: null,
    amountSat: 21000,
    feeSat: 12,
    target: null,
    paymentId: null,
    errorCode: null,
    createdAt: '2026-12-01T10:00:00.000Z',
    preparedAt: '2026-12-01T10:00:02.000Z',
    signedAt: null,
    publishedAt: null,
    expiresAt: '2026-12-01T10:05:00.000Z',
    updatedAt: '2026-12-01T10:00:02.000Z',
    ...patch,
  });
  // One of each: a signed send (only checked), a prepared one with its request id (continue or decline) and a
  // prepared one without a request id (decline only).
  const THREE = [
    openSend({
      id: 'a1e4c0d5-5b7f-4f43-b1de-6c2a9d7e0b01',
      status: 'publishing',
      signedAt: '2026-12-01T10:00:05.000Z',
    }),
    openSend({ amountSats: 14481, amountFiat: { amount: '10.50', currency: 'chf' } }),
    openSend({ id: 'c1e4c0d5-5b7f-4f43-b1de-6c2a9d7e0b03', clientRequestId: null, amountSats: null }),
  ];

  async function openList(page: Page, fixture: SparkFixture): Promise<Locator> {
    await openSparkWallet(page, fixture, { config: SPARK_CHECK_ON });
    await page.getByTestId('passkey-spark-open-hint').getByRole('button', { name: 'Show', exact: true }).click();
    const list = page.getByTestId('passkey-spark-open-sends');
    await expect(list).toBeVisible();
    return list;
  }

  test('says on the wallet home that a Lightning payment is unfinished', async ({ page }) => {
    await openSparkWallet(page, { ...SPARK_RUNNING, openSends: [openSend()] }, { config: SPARK_CHECK_ON });
    await expect(page.getByTestId('passkey-spark-open-hint')).toContainText('A Lightning payment is unfinished');
    await shot(page, 'passkey-spark-home-unfinished.png');
  });

  test('says the same on the camera page of Send', async ({ page }) => {
    await openSparkWallet(page, { ...SPARK_RUNNING, openSends: [openSend()] }, { config: SPARK_CHECK_ON });
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(page.getByTestId('passkey-send-scan-notice').getByTestId('passkey-spark-open-hint')).toContainText(
      'A Lightning payment is unfinished',
    );
    await shot(page, 'passkey-lightning-open-hint.png');
  });

  test('lists the unfinished payments with what can be done with each', async ({ page }) => {
    const list = await openList(page, { ...SPARK_RUNNING, openSends: THREE });
    await expect(list.getByTestId('passkey-spark-open-send')).toHaveCount(3);
    await expect(list.getByRole('button', { name: 'Check this payment', exact: true })).toHaveCount(1);
    await expect(list.getByRole('button', { name: 'Continue this payment', exact: true })).toHaveCount(1);
    await expect(list.getByRole('button', { name: 'Decline this payment', exact: true })).toHaveCount(2);
    await shot(page, 'passkey-lightning-open-list.png');
  });

  test('shows the empty list after the last unfinished payment was declined', async ({ page }) => {
    const list = await openList(page, {
      ...SPARK_RUNNING,
      openSends: [openSend({ clientRequestId: null })],
      decline: 'closes',
    });
    await list.getByRole('button', { name: 'Decline this payment', exact: true }).click();
    await expect(list.getByRole('status')).toHaveText('No Lightning payment is unfinished.');
    await shot(page, 'passkey-lightning-open-none.png');
  });

  test('says that the list could not be updated when wallet-api refuses the decline', async ({ page }) => {
    const list = await openList(page, { ...SPARK_RUNNING, openSends: [openSend()], decline: 'refused' });
    await list.getByRole('button', { name: 'Decline this payment', exact: true }).click();
    await expect(list.getByRole('alert')).toContainText('The unfinished payments could not be updated.');
    await shot(page, 'passkey-lightning-open-failed.png');
  });
});

// "Passkey before every payment": switch walletPaymentConfirmation (on locally, so the images are made with it) and
// wallet-api's feature paymentConfirmation, which the config fixture switches on here. The setting and the
// challenges are fixtures of wallet-api's routes; the passkey prompt is the virtual authenticator's. These shots
// prove neither an assertion wallet-api would accept nor a payment.
const PASSKEY_FEATURE = {
  families: { bitcoin: true, evm: false, spark: false },
  features: { paymentConfirmation: true },
};

// The settings sheet of a wallet whose account has the setting at `options.value`.
async function openPaymentSetting(
  page: Page,
  options: NonNullable<DeskRouteOptions['paymentConfirmation']>,
): Promise<Locator> {
  await openLoadedWallet(page, { config: PASSKEY_FEATURE, paymentConfirmation: options });
  await page.getByRole('button', { name: 'Settings' }).click();
  const row = page.getByTestId('passkey-payment-confirmation');
  await row.scrollIntoViewIfNeeded();
  return row;
}

test.describe('Passkey before every payment states', () => {
  test('shows the setting off, as wallet-api holds it by default, and on after the passkey confirmed', async ({
    page,
  }) => {
    const row = await openPaymentSetting(page, { value: false });
    await expect(row).toHaveAttribute('data-status', 'ready');
    await expect(row.getByRole('switch')).toHaveAttribute('aria-checked', 'false');
    await shot(page, 'passkey-settings-payment-passkey-off.png');
    await row.getByRole('switch').click();
    await expect(row.getByRole('switch')).toHaveAttribute('aria-checked', 'true');
    await expect(row).toHaveAttribute('data-status', 'ready');
    await shot(page, 'passkey-settings-payment-passkey-on.png');
  });

  test('says Loading… until wallet-api answered the setting', async ({ page }) => {
    const row = await openPaymentSetting(page, { value: false, read: 'hold' });
    await expect(row).toHaveAttribute('data-status', 'loading');
    await shot(page, 'passkey-settings-payment-passkey-loading.png');
  });

  test('says that the setting could not be loaded', async ({ page }) => {
    const row = await openPaymentSetting(page, { value: false, read: 'fail' });
    await expect(row.getByRole('alert')).toHaveText('The setting could not be loaded.');
    await shot(page, 'passkey-settings-payment-passkey-load-failed.png');
  });

  test('asks to confirm with the passkey while the setting changes', async ({ page }) => {
    const row = await openPaymentSetting(page, { value: false, settingBegin: 'hold' });
    await row.getByRole('switch').click();
    await expect(row).toHaveAttribute('data-status', 'changing');
    await shot(page, 'passkey-settings-payment-passkey-changing.png');
  });

  test('keeps the setting and says so when the passkey was not confirmed', async ({ page }) => {
    const row = await openPaymentSetting(page, { value: true, settingBegin: 'other-passkey' });
    await expect(row.getByRole('switch')).toHaveAttribute('aria-checked', 'true');
    await row.getByRole('switch').click();
    await expect(row.getByRole('alert')).toHaveText('The passkey was not confirmed. The setting is unchanged.');
    await expect(row.getByRole('switch')).toHaveAttribute('aria-checked', 'true');
    await shot(page, 'passkey-settings-payment-passkey-declined.png');
  });

  test('asks to confirm a Bitcoin payment with the passkey after Confirm and send', async ({ page }) => {
    await openLoadedWallet(page, {
      config: PASSKEY_FEATURE,
      prepare: true,
      submit: 'ok',
      paymentConfirmation: { value: true, paymentBegin: 'hold' },
    });
    await preparePayment(page);
    const review = page.getByTestId('passkey-send-review');
    await review.getByRole('button', { name: 'Confirm and send' }).click();
    await expect(review.getByRole('button', { name: 'Confirm with your passkey…' })).toBeDisabled();
    await shot(page, 'passkey-send-passkey-prompt.png');
  });

  test('says that the passkey was not confirmed and nothing was sent, with Try again', async ({ page }) => {
    await openLoadedWallet(page, {
      config: PASSKEY_FEATURE,
      prepare: true,
      submit: 'ok',
      paymentConfirmation: { value: true, paymentBegin: 'other-passkey' },
    });
    await preparePayment(page);
    const review = page.getByTestId('passkey-send-review');
    await review.getByRole('button', { name: 'Confirm and send' }).click();
    await expect(page.getByTestId('passkey-send-review-error')).toContainText('The passkey was not confirmed');
    await expect(review.getByRole('button', { name: 'Try again', exact: true })).toBeVisible();
    await shot(page, 'passkey-send-passkey-declined.png');
  });

  test('keeps the signed payment when the passkey was asked only at submit and not confirmed', async ({ page }) => {
    await openLoadedWallet(page, {
      config: PASSKEY_FEATURE,
      prepare: true,
      submitNeedsPasskey: true,
      paymentConfirmation: { value: false, paymentBegin: 'other-passkey' },
    });
    await preparePayment(page);
    const review = page.getByTestId('passkey-send-review');
    await review.getByRole('button', { name: 'Confirm and send' }).click();
    await expect(page.getByTestId('passkey-send-confirmed-error')).toContainText(
      'The passkey was not confirmed. The payment was not sent yet.',
    );
    await expect(review.getByRole('button', { name: 'Try again', exact: true })).toBeVisible();
    await shot(page, 'passkey-send-passkey-declined-kept.png');
  });

  test('asks to confirm a Lightning payment with the passkey after Confirm and send', async ({ page }) => {
    const view = await startLightning(page, { ...SPARK_RUNNING, send: { prepared: 'sats', passkey: 'hold' } });
    await view.getByRole('button', { name: 'Confirm and send', exact: true }).click();
    await expect(page.getByTestId('passkey-spark-send-verifying')).toHaveText('Confirm with your passkey…');
    await shot(page, 'passkey-lightning-passkey-prompt.png');
  });

  test('says that the passkey was not confirmed for a Lightning payment, with Try again', async ({ page }) => {
    const view = await startLightning(page, { ...SPARK_RUNNING, send: { prepared: 'sats', passkey: 'declined' } });
    await view.getByRole('button', { name: 'Confirm and send', exact: true }).click();
    await expect(page.getByTestId('passkey-spark-send-failed')).toContainText(
      'The passkey was not confirmed. Nothing was sent.',
    );
    await shot(page, 'passkey-lightning-passkey-declined.png');
  });
});
