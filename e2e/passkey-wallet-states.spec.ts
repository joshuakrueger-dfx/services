import { expect, test, type Locator, type Page, type Route } from './visual/fixtures';
import {
  DESK_RECEIVED,
  DESK_SENT,
  DESK_UNCONFIRMED,
  SEND_AMOUNT,
  SEND_DESTINATION,
  SEND_FIAT_VALUE,
  SEND_PREPARE_FIAT,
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

// SEND_AMOUNT in BTC, as the fiat case types it.
const SEND_AMOUNT_BTC = '0.0005';

// The amount of the fixture payment in sats (the unit button of walletBtcAmount, on in test.json, switches from the
// default BTC), then Continue: the app asks wallet-api to prepare it.
async function preparePayment(page: Page): Promise<void> {
  const amount = await openSendAmount(page);
  await amount.getByRole('button', { name: 'BTC, switch to sats' }).click();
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
    await expect(page.getByRole('button', { name: 'Create a new wallet' })).toBeVisible();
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
  // The switch walletPortfolio is on in test.json: the card shows the pre-computed portfolio chart at once, and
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

// The balance chart of a build with the switch walletPortfolio off. The visual gate builds
// with test.json, where the switch is on, so these shots switch the portfolio off with the handbook flag of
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

// An invitation link (?invite=<wallet name>) makes the open wallet sign in to DFX at once. With walletPendingInvite
// (on in test.json) the DFX API keeps the invite and the device only its key: the key is in place and the API reports
// its invite pending (installLoginRoutes). The home keeps its actions disabled while that sign-in runs and shows a toast when it fails.
// Like the password shots of passkey-login.spec.ts, these shots switch the portfolio off with the handbook flag, so
// they keep the balance-chart home of their baselines.
test.describe('Passkey invitation states', () => {
  test('shows the home while the invitation signs in and the toast when that sign-in fails', async ({ page }) => {
    await page.addInitScript(() => {
      (window as unknown as { __dfxHandbookPortfolioOff?: boolean }).__dfxHandbookPortfolioOff = true;
      if (!localStorage.getItem('dfx.srv.inviteKey')) {
        localStorage.setItem('dfx.srv.inviteKey', 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJ0123_-Q');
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

// The wallet's own buy and sell pages (switch walletTradePages, on in test.json): the page frame while the wallet
// signs in to DFX and after that sign-in failed, with its Try again. The forms inside are the app's buy and sell
// screens and have their baselines there.
test.describe('Passkey trade page states', () => {
  test('shows the buy page while the wallet signs in to DFX', async ({ page }) => {
    await openWallet(page);
    await page.route('**/v1/auth/signMessage*', () => undefined);
    await navigateInApp(page, '/wallet/buy');
    const buy = region(page, 'Buy');
    await expect(buy.getByTestId('passkey-trade-pending')).toBeVisible();
    await expect(buy.getByRole('button', { name: 'Back' })).toBeDisabled();
    await shot(page, 'passkey-trade-buy-connecting.png');
  });

  test('shows the sell page after the DFX sign-in failed', async ({ page }) => {
    await openWallet(page);
    await page.route('**/v1/auth/signMessage*', (route) =>
      fulfillJson(route, { statusCode: 503, message: 'Service Unavailable' }, 503),
    );
    await navigateInApp(page, '/wallet/sell');
    const sell = region(page, 'Sell');
    await expect(sell.getByTestId('passkey-trade-dfx')).toBeVisible();
    const retry = sell.getByRole('button', { name: 'Try again' });
    await expect(retry).toBeEnabled();
    await shot(page, 'passkey-trade-sell-dfx-error.png');
    // Enabled, Try again has the wallet accent (src/wallet-design.css).
    await expect(retry).toHaveCSS('background-color', 'rgb(30, 110, 247)');
    await expect(retry).toHaveCSS('color', 'rgb(255, 255, 255)');
    // Disabled while the desk is busy or a payment is being submitted (passkey-desk.tsx), a state no fixture holds
    // still: the button set disabled as React does, after the shot. It takes its own disabled grey and a dark text,
    // never white on grey.
    await retry.evaluate((node) => {
      (node as HTMLButtonElement).disabled = true;
    });
    await expect(retry).toBeDisabled();
    await expect(retry).toHaveCSS('background-color', 'rgb(214, 219, 226)');
    await expect(retry).toHaveCSS('color', 'rgb(101, 114, 138)');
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

  // Switch walletFiatValues (test.json) with wallet-api's feature fiatValues on: the value of the typed amount in
  // the display currency (CHF) below the field, and the values of the prepare answer on the review and the sent payment.
  test('shows the fiat values of the amount, the review and the sent payment', async ({ page }) => {
    await openLoadedWallet(page, { prepare: true, submit: 'ok', fiat: true });
    const amount = await openSendAmount(page);
    // walletBtcAmount (test.json): the amount is typed in BTC, and the value is asked for its whole sats.
    await amount.getByLabel('Amount (BTC)').fill(SEND_AMOUNT_BTC);
    // A regtest wallet: wallet-api marks the values as test values, shown with the hint of the wallet card.
    const hint = 'Test value at the Bitcoin price';
    const amountFiat = amount.getByTestId('passkey-amount-fiat');
    await expect(amountFiat).toHaveText(`≈ CHF ${SEND_FIAT_VALUE}${hint}`);
    await shot(page, 'passkey-send-amount-fiat.png');
    // The same sats in the other unit have the same value.
    await amount.getByRole('button', { name: 'BTC, switch to sats' }).click();
    await expect(amount.getByLabel('Amount (sats)')).toHaveValue(String(SEND_AMOUNT));
    await expect(amountFiat).toHaveText(`≈ CHF ${SEND_FIAT_VALUE}${hint}`);
    await amount.getByRole('button', { name: 'sats, switch to BTC' }).click();
    await expect(amount.getByLabel('Amount (BTC)')).toHaveValue(SEND_AMOUNT_BTC);
    await amount.getByRole('button', { name: 'Continue', exact: true }).click();
    const review = page.getByTestId('passkey-send-review');
    await expect(review.getByText(`${SEND_AMOUNT_BTC} BTC`, { exact: true })).toBeVisible();
    await expect(review.getByTestId('passkey-review-fiat')).toHaveText(`≈ CHF ${SEND_PREPARE_FIAT.chf.amount}${hint}`);
    await expect(review.getByTestId('passkey-review-fee-fiat')).toHaveText(`≈ CHF ${SEND_PREPARE_FIAT.chf.fee}`);
    await expect(review.getByRole('button', { name: 'Confirm and send' })).toBeEnabled();
    await shot(page, 'passkey-send-review-fiat.png');
    await review.getByRole('button', { name: 'Confirm and send' }).click();
    await expect(page.getByText('Payment sent', { exact: true })).toBeVisible();
    await expect(page.getByTestId('passkey-send-done-fiat')).toHaveText(`≈ CHF ${SEND_PREPARE_FIAT.chf.amount}${hint}`);
    await shot(page, 'passkey-send-done-fiat.png');
  });

  test('shows a payment that was already submitted', async ({ page }) => {
    await openLoadedWallet(page, { prepare: true, submit: 'already' });
    await preparePayment(page);
    await page.getByTestId('passkey-send-review').getByRole('button', { name: 'Confirm and send' }).click();
    await expect(page.getByText('This payment was already submitted.', { exact: true })).toBeVisible();
    await shot(page, 'passkey-send-already.png');
  });
});

// DFX Ultra (switch `ultra`, on in test.json, which this gate builds with): Settings → DFX Ultra.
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
    const alert = page.getByRole('dialog', { name: 'Settings' }).getByRole('alert');
    await expect(alert).toHaveText('Your wallet was refreshed too often. Please try again in a minute.');
    // The sentence sits at the top of the sheet, far above Reload data: the visitor must see it, also on a phone.
    await expect(alert).toBeInViewport();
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

// The merged business history (switch walletBusinessHistory, on in test.json) through useWalletApi of @dfx.swiss/react:
// page.route answers wallet-api's routes (GET wallet/dfx-link, wallet/history, history/:id, its receipt and the
// CoinTracking export). `business.mode` per call: 'hold' keeps the request open, 'fail' answers 502, any other mode
// refuses it with that wallet-api code (TransactionDropped, PricesNotSynced, ReceiptRateLimited); an unknown entry
// answers HistoryEntryNotFound. `business.history` picks the answered history: 'linked' (the default, the DFX account
// is linked), 'chain-only' (never linked: only the wallet's own chain transactions), 'revoking', 'revoked' and 'refused'
// (the link is being removed, was removed or was refused by DFX: the same transactions) or 'empty'. These shots prove no
// wallet-api answer.
type BusinessCall = 'getDfxLink' | 'getHistory' | 'getHistoryEntry' | 'getHistoryReceipt' | 'getCoinTrackingExport';
type BusinessState = {
  mode: Partial<Record<BusinessCall, string>>;
  history: 'linked' | 'chain-only' | 'revoking' | 'revoked' | 'refused' | 'empty';
};

const LINK_STATES: Record<BusinessState['history'], string> = {
  linked: 'active',
  'chain-only': 'none',
  revoking: 'revoking',
  revoked: 'revoked',
  refused: 'refused',
  empty: 'active',
};

const REFUSAL_STATUS: Record<string, number> = {
  TransactionDropped: 409,
  PricesNotSynced: 503,
  ReceiptRateLimited: 429,
  HistoryEntryNotFound: 404,
};

// The wallet-api call of a request of the merged history, or undefined for every other route.
function businessCall(method: string, path: string): { call: BusinessCall; id?: string } | undefined {
  if (method !== 'GET') return undefined;
  if (path.endsWith('/wallet/dfx-link')) return { call: 'getDfxLink' };
  if (path.endsWith('/wallet/history')) return { call: 'getHistory' };
  if (path.endsWith('/wallet/history/export/cointracking')) return { call: 'getCoinTrackingExport' };
  const receipt = /\/wallet\/history\/([^/]+)\/receipt$/.exec(path);
  if (receipt) return { call: 'getHistoryReceipt', id: decodeURIComponent(receipt[1]) };
  const entry = /\/wallet\/history\/([^/]+)$/.exec(path);
  return entry ? { call: 'getHistoryEntry', id: decodeURIComponent(entry[1]) } : undefined;
}

async function installBusinessHistory(
  page: Page,
  history: BusinessState['history'] = 'linked',
): Promise<BusinessState> {
  const state: BusinessState = { mode: {}, history };
  {
    const time = '2026-11-28T09:15:00.000Z';
    const entries = [
      {
        id: 'h-swap',
        kind: 'swap',
        state: 'completed',
        time,
        legs: [
          { assetId: 'bitcoin:BTC', amount: '1', direction: 'out' },
          { assetId: 'ethereum:ETH', amount: '22', direction: 'in' },
        ],
        fiatLegs: [],
        chainTxIds: [],
        dfxReference: null,
      },
      {
        id: 'h-buy',
        kind: 'buy',
        state: 'pending',
        time: '2026-11-27T16:40:00.000Z',
        legs: [{ assetId: 'bitcoin:BTC', amount: '0.0125', direction: 'in' }],
        fiatLegs: [{ currency: 'CHF', amount: '1000.00', direction: 'out' }],
        chainTxIds: [],
        dfxReference: 'B-48213',
      },
      {
        // A sell that ended without success: its state in red, not as pending. wallet-api answers a failed sell with
        // the BTC paid only: no fiat proceeds, and a leg of what came back only once the BTC is returned (`returned`).
        id: 'h-sell',
        kind: 'sell',
        state: 'failed',
        time: '2026-11-26T14:20:00.000Z',
        legs: [{ assetId: 'bitcoin:BTC', amount: '0.002', direction: 'out' }],
        fiatLegs: [],
        chainTxIds: [],
        dfxReference: 'S-30117',
      },
      {
        // A bank payout from the fiat balance that came back (wallet-api#120): what was paid out and what came back.
        id: 'f-cGF5b3V0LTc3MzE',
        kind: 'payout',
        state: 'returned',
        time: '2026-11-26T11:00:00.000Z',
        legs: [],
        fiatLegs: [
          { currency: 'EUR', amount: '300.00', direction: 'out' },
          { currency: 'EUR', amount: '300.00', direction: 'in' },
        ],
        chainTxIds: [],
        dfxReference: '7731',
      },
      {
        id: 'h-deposit',
        kind: 'deposit',
        state: 'unassigned',
        time: '2026-11-26T08:05:00.000Z',
        legs: [],
        fiatLegs: [{ currency: 'EUR', amount: '250.00', direction: 'in' }],
        chainTxIds: [],
        dfxReference: null,
      },
      {
        // A returned bank deposit: wallet-api keeps the deposit `in` and the amount sent back to the sender `out`;
        // the app shows both legs as they are, never as what came back to the user.
        id: 'd-T48C2A19F3B',
        kind: 'deposit',
        state: 'returned',
        time: '2026-11-25T16:30:00.000Z',
        legs: [],
        fiatLegs: [
          { currency: 'EUR', amount: '100.00', direction: 'in' },
          { currency: 'EUR', amount: '99.00', direction: 'out' },
        ],
        chainTxIds: [],
        dfxReference: 'T48C2A19F3B',
      },
      {
        // A chain transaction of the wallet itself, the only kind a history without the DFX account holds.
        id: `c-bitcoin-${'b'.repeat(64)}`,
        kind: 'receive',
        state: 'completed',
        time: '2026-11-25T12:00:00.000Z',
        legs: [{ assetId: 'bitcoin:BTC', amount: '0.0004', direction: 'in' }],
        fiatLegs: [],
        chainTxIds: [{ networkId: 'bitcoin', txId: 'b'.repeat(64) }],
        dfxReference: null,
      },
      {
        // A Lightning payment of the Spark wallet: wallet-api lists it in the same history (`s-…`, BTC on Spark).
        id: 's-bGlnaHRuaW5nLTE',
        kind: 'receive',
        state: 'completed',
        time: '2026-11-24T18:45:00.000Z',
        legs: [{ assetId: 'Spark:BTC', amount: '0.00021', direction: 'in' }],
        fiatLegs: [],
        chainTxIds: [],
        dfxReference: null,
      },
    ];
    const details: Record<string, unknown> = {
      's-bGlnaHRuaW5nLTE': {
        ...entries[entries.length - 1],
        fees: [],
        rates: [],
        paymentMethod: null,
        times: {
          created: '2026-11-24T18:45:00.000Z',
          updated: '2026-11-24T18:45:00.000Z',
          completed: '2026-11-24T18:45:00.000Z',
        },
        chainTransactions: [],
        dfx: null,
        spark: {
          paymentId: 'lightning-1',
          method: 'lightning',
          invoice: `lnbc210u1p${'5qqqsyqcyq5rqwzqfqqqsyqcyq'.repeat(3)}`,
          address: null,
          description: 'Coffee',
        },
      },
      'h-swap': {
        ...entries[0],
        fees: [
          { kind: 'dfx', currency: 'CHF', amount: '199.00' },
          { kind: 'network', assetId: 'bitcoin:BTC', amount: '0.00002' },
        ],
        // Units of `from` per unit of `to` (WalletHistoryRate): one ETH cost 1/22.05 BTC; the page shows "1 ETH = 0.04535 BTC".
        rates: [{ from: 'bitcoin:BTC', to: 'ethereum:ETH', rate: '0.04535', kind: 'exchange' }],
        paymentMethod: 'crypto',
        times: { created: time, updated: '2026-11-28T09:40:00.000Z', completed: '2026-11-28T09:41:00.000Z' },
        chainTransactions: [
          {
            networkId: 'bitcoin',
            txId: 'a'.repeat(64),
            direction: 'out',
            amount: '1',
            assetId: 'bitcoin:BTC',
            blockTime: '2026-11-28T09:30:00.000Z',
          },
          {
            networkId: 'ethereum',
            txId: `0x${'c'.repeat(64)}`,
            direction: 'in',
            amount: '22',
            assetId: 'ethereum:ETH',
            blockTime: '2026-11-28T09:41:00.000Z',
          },
        ],
      },
      'h-buy': {
        ...entries[1],
        fees: [{ kind: 'dfx', currency: 'CHF', amount: '9.90' }],
        // 1000 CHF for 0.0125 BTC: 80000 CHF per BTC; the page shows "1 BTC = 80000 CHF".
        rates: [{ from: 'CHF', to: 'bitcoin:BTC', rate: '80000', kind: 'exchange' }],
        paymentMethod: 'bank',
        times: { created: entries[1].time, updated: entries[1].time },
        chainTransactions: [],
        dfx: { uid: 'B-48213', state: 'KycRequired', reason: 'KycDataNeeded' },
      },
      'f-cGF5b3V0LTc3MzE': {
        ...entries[3],
        fees: [],
        rates: [],
        // wallet-api answers every payout of the fiat balance as a bank payment, and an ended one with the time of its
        // last movement as completed.
        paymentMethod: 'bank',
        times: {
          created: entries[3].time,
          updated: '2026-11-27T10:00:00.000Z',
          completed: '2026-11-27T10:00:00.000Z',
        },
        chainTransactions: [],
        dfx: null,
        fiatMovements: [
          {
            id: 'm-1',
            type: 'PayoutReserved',
            currency: 'EUR',
            amount: '300.00',
            direction: 'out',
            time: entries[3].time,
          },
          {
            id: 'm-2',
            type: 'PayoutSent',
            currency: 'EUR',
            amount: '300.00',
            direction: 'out',
            time: '2026-11-26T15:00:00.000Z',
          },
          {
            id: 'm-3',
            type: 'PayoutReturned',
            currency: 'EUR',
            amount: '300.00',
            direction: 'in',
            time: '2026-11-27T10:00:00.000Z',
          },
        ],
      },
      'd-T48C2A19F3B': {
        ...entries[5],
        fees: [{ kind: 'bank', currency: 'EUR', amount: '1.00' }],
        rates: [],
        paymentMethod: 'bank',
        times: {
          created: entries[5].time,
          updated: '2026-11-26T09:00:00.000Z',
          completed: '2026-11-26T09:00:00.000Z',
        },
        chainTransactions: [],
        dfx: { uid: 'T48C2A19F3B', state: 'Returned', reason: 'AccountHolderMismatch' },
      },
    };
    const refuse = (route: Route, code: string) =>
      fulfillJson(route, { statusCode: REFUSAL_STATUS[code] ?? 400, code, message: code }, REFUSAL_STATUS[code] ?? 400);
    const file = (route: Route, contentType: string, name: string, body: string) =>
      route.fulfill({
        status: 200,
        contentType,
        headers: { 'content-disposition': `attachment; filename="${name}"` },
        body,
      });
    // Registered after openDesk's wallet-api routes, so it answers first; every other route falls back to them.
    await page.route('**/v1/wallet/**', async (route) => {
      const request = route.request();
      const target = businessCall(request.method(), new URL(request.url()).pathname);
      if (!target) return route.fallback();
      const mode = state.mode[target.call];
      if (mode === 'hold') return;
      if (mode === 'fail') return fulfillJson(route, { statusCode: 502, message: 'wallet-api did not answer' }, 502);
      if (mode) return refuse(route, mode);
      switch (target.call) {
        case 'getDfxLink': {
          const linked = LINK_STATES[state.history] === 'active';
          return fulfillJson(route, {
            state: LINK_STATES[state.history],
            linkedAt: linked ? time : null,
            lastSyncAt: linked ? time : null,
            lastError: null,
          });
        }
        case 'getHistory':
          return fulfillJson(route, {
            entries:
              state.history === 'empty'
                ? []
                : LINK_STATES[state.history] !== 'active'
                  ? entries.filter((entry) => entry.id.startsWith('c-'))
                  : entries,
            nextCursor: null,
            matchedAt: time,
          });
        case 'getHistoryEntry':
          return details[target.id as string]
            ? fulfillJson(route, details[target.id as string])
            : refuse(route, 'HistoryEntryNotFound');
        case 'getHistoryReceipt':
          return file(route, 'application/pdf', `dfx-receipt-${target.id}.pdf`, '%PDF-1.7');
        default:
          return file(route, 'text/csv', 'dfx-wallet-cointracking.csv', 'csv');
      }
    });
  }
  return state;
}

// openWallet with the business routes: installed after openDesk's wallet-api routes, so they answer first, and before
// the login, whose desk loads the history.
async function openWithBusinessHistory(
  page: Page,
  history: BusinessState['history'] = 'linked',
  mode: BusinessState['mode'] = {},
): Promise<BusinessState> {
  await page.setViewportSize(MOBILE);
  await openDesk(page, 'unlocked', true);
  const state = await installBusinessHistory(page, history);
  state.mode = mode;
  await registerThroughGuidance(page);
  await expect(page.getByRole('button', { name: 'Settings' })).toBeVisible();
  return state;
}

async function openBusinessWallet(page: Page): Promise<BusinessState> {
  const state = await openWithBusinessHistory(page);
  await expect(page.getByText('Swapped', { exact: true })).toBeVisible();
  return state;
}

async function openBusinessEntry(page: Page, name: RegExp, heading: string): Promise<BusinessState> {
  const state = await openBusinessWallet(page);
  await page.getByRole('button', { name }).click();
  await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
  return state;
}

test.describe('Passkey business history', () => {
  // The business history shots are about the history, its link notice, the exports and the entry pages, not the
  // portfolio above them: they keep the balance-chart desk of the switch walletPortfolio off (switched
  // off with the handbook flag of passkey-desk.tsx, which exists only outside production builds and can only switch
  // off), so the history stays inside the 844 px of the phone shot.
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      (window as unknown as { __dfxHandbookPortfolioOff?: boolean }).__dfxHandbookPortfolioOff = true;
    });
  });

  test('shows the merged history with a swap as one entry, a pending buy and an unassigned deposit', async ({
    page,
  }) => {
    await openBusinessWallet(page);
    await expect(page.getByText('Unassigned bank deposit', { exact: true })).toBeVisible();
    await expect(page.getByText('Failed', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Export without the DFX account (CSV)' })).toBeVisible();
    await shot(page, 'passkey-business-history.png');
  });

  test('lists a Lightning payment in the same history and shows what wallet-api names of it', async ({ page }) => {
    await openBusinessWallet(page);
    const row = page.getByRole('button', { name: /Received/ }).filter({ hasText: '0.00021' });
    // The home shows the newest entries first; the Lightning payment is older and comes with "Show more".
    const more = page.getByRole('button', { name: 'Show more', exact: true });
    while ((await row.count()) === 0 && (await more.count()) > 0) await more.click();
    await row.scrollIntoViewIfNeeded();
    await expect(row).toBeVisible();
    await shot(page, 'passkey-business-history-lightning.png');
    await row.click();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByText('Lightning invoice', { exact: true })).toBeVisible();
    await shot(page, 'passkey-business-detail-lightning.png');
  });

  test('shows the chain transactions only while the DFX account was never linked, with when it is linked', async ({
    page,
  }) => {
    await openWithBusinessHistory(page, 'chain-only');
    await expect(
      page.getByText('Your DFX account is not linked to this wallet. Only the transactions of this wallet are shown.', {
        exact: true,
      }),
    ).toBeVisible();
    await expect(page.getByText(/^Your DFX account is linked the next time you sign in to DFX/)).toBeVisible();
    // The grant belongs to the DFX login: no button and no consent screen on the history. (The second export button
    // names the DFX account too, so the check looks for a link or grant button.)
    await expect(page.getByRole('button', { name: /\b(link|connect|grant|allow)\b/i })).toHaveCount(0);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByText('Received', { exact: true })).toBeVisible();
    await shot(page, 'passkey-business-history-chain-only.png');
  });

  test('shows a removed link of the DFX account without offering a new one', async ({ page }) => {
    await openWithBusinessHistory(page, 'revoked');
    await expect(
      page.getByText('The link to your DFX account was removed. Only the transactions of this wallet are shown.', {
        exact: true,
      }),
    ).toBeVisible();
    await expect(page.getByText(/^Your DFX account is linked the next time/)).toHaveCount(0);
    await expect(page.getByText('Received', { exact: true })).toBeVisible();
    await shot(page, 'passkey-business-link-revoked.png');
  });

  for (const [history, notice] of [
    ['revoking', 'The link to your DFX account is being removed. Only the transactions of this wallet are shown.'],
    ['refused', 'DFX did not accept the link to your DFX account. Only the transactions of this wallet are shown.'],
  ] as const) {
    test(`shows the ${history} link of the DFX account without offering a new one`, async ({ page }) => {
      await openWithBusinessHistory(page, history);
      await expect(page.getByText(notice, { exact: true })).toBeVisible();
      await expect(page.getByText(/^Your DFX account is linked the next time/)).toHaveCount(0);
      await expect(page.getByText('Received', { exact: true })).toBeVisible();
      await shot(page, `passkey-business-link-${history}.png`);
    });
  }

  test('shows an empty merged history', async ({ page }) => {
    await openWithBusinessHistory(page, 'empty');
    await expect(page.getByText('No transactions yet.', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Export for CoinTracking (CSV)' })).toBeVisible();
    await shot(page, 'passkey-business-history-empty.png');
  });

  test('shows the loading and the failed history', async ({ page }) => {
    const business = await openWithBusinessHistory(page, 'linked', { getHistory: 'hold' });
    await expect(page.getByText('Loading transactions…', { exact: true })).toBeVisible();
    await shot(page, 'passkey-business-history-loading.png');
    business.mode = { getHistory: 'fail' };
    // Leave the home page and come back: the list loads anew and fails.
    await navigateInApp(page, '/wallet/receive?feature=Passkey');
    await navigateInApp(page, '/wallet?feature=Passkey');
    await expect(page.getByText('Could not load transactions.', { exact: true })).toBeVisible();
    await shot(page, 'passkey-business-history-error.png');
  });

  test('shows the CoinTracking export while it runs', async ({ page }) => {
    const business = await openBusinessWallet(page);
    business.mode.getCoinTrackingExport = 'hold';
    await page.getByRole('button', { name: 'Export for CoinTracking (CSV)' }).click();
    await expect(page.getByRole('button', { name: 'Preparing the export…' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Export without the DFX account (CSV)' })).toBeDisabled();
    await shot(page, 'passkey-business-export-busy.png');
  });

  test('shows a failed CoinTracking export', async ({ page }) => {
    const business = await openBusinessWallet(page);
    business.mode.getCoinTrackingExport = 'fail';
    await page.getByRole('button', { name: 'Export for CoinTracking (CSV)' }).click();
    await expect(page.getByText('The export could not be downloaded. Try again.', { exact: true })).toBeVisible();
    await shot(page, 'passkey-business-export-error.png');
  });

  test('shows a merged swap with fees, rate, times and both chain transactions', async ({ page }) => {
    await openBusinessEntry(page, /Swapped/, 'Swapped');
    await expect(page.getByRole('region', { name: 'Chain transactions' })).toBeVisible();
    await expect(page.getByText('1 ETH = 0.04535 BTC', { exact: true })).toBeVisible();
    await shot(page, 'passkey-business-detail-swap.png');
  });

  test('shows a returned bank payout of the fiat balance with what came back and its balance movements', async ({
    page,
  }) => {
    await openBusinessEntry(page, /Bank payout/, 'Bank payout');
    await expect(page.getByText('Returned to you', { exact: true })).toBeVisible();
    await expect(page.getByText('7731', { exact: true })).toBeVisible();
    await expect(page.getByText('Bank transfer', { exact: true })).toBeVisible();
    await expect(page.getByText('Completed', { exact: true })).toBeVisible();
    await expect(page.getByTestId('business-fiat-movement')).toHaveCount(3);
    await shot(page, 'passkey-business-detail-payout-returned.png');
  });

  test('shows a returned bank deposit with the deposit and the amount sent back to the sender', async ({ page }) => {
    await openBusinessWallet(page);
    // The sixth entry: the list shows five until Show more.
    await page.getByRole('button', { name: 'Show more' }).click();
    await page.getByRole('button', { name: /^Bank deposit/ }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Bank deposit' })).toBeVisible();
    await expect(page.getByText('+100.00 EUR / −99.00 EUR', { exact: true })).toBeVisible();
    await expect(page.getByText('Returned to you', { exact: true })).toHaveCount(0);
    await expect(page.getByText('Refunded', { exact: true })).toBeVisible();
    await expect(page.getByText('Account holder mismatch', { exact: true })).toBeVisible();
    await shot(page, 'passkey-business-detail-deposit-returned.png');
  });

  test('shows a pending buy with its bank payment', async ({ page }) => {
    await openBusinessEntry(page, /Bought/, 'Bought');
    await expect(page.getByText('Bank transfer', { exact: true })).toBeVisible();
    await expect(page.getByText('KYC required', { exact: true })).toBeVisible();
    await expect(page.getByText('KYC data needed', { exact: true })).toBeVisible();
    await expect(page.getByText('1 BTC = 80000 CHF', { exact: true })).toBeVisible();
    await shot(page, 'passkey-business-detail-buy.png');
  });

  test('shows the receipt download while it runs', async ({ page }) => {
    const business = await openBusinessEntry(page, /Bought/, 'Bought');
    business.mode.getHistoryReceipt = 'hold';
    await page.getByRole('button', { name: 'Download receipt (PDF)' }).click();
    await expect(page.getByRole('button', { name: 'Preparing the receipt…' })).toBeDisabled();
    await shot(page, 'passkey-business-receipt-busy.png');
  });

  test('shows the refused receipts', async ({ page }) => {
    const business = await openBusinessEntry(page, /Bought/, 'Bought');
    business.mode.getHistoryReceipt = 'TransactionDropped';
    await page.getByRole('button', { name: 'Download receipt (PDF)' }).click();
    await expect(
      page.getByText('This transaction was dropped by the network. There is no receipt for it.', { exact: true }),
    ).toBeVisible();
    await shot(page, 'passkey-business-receipt-error.png');
    business.mode.getHistoryReceipt = 'PricesNotSynced';
    await page.getByRole('button', { name: 'Download receipt (PDF)' }).click();
    await expect(
      page.getByText('No exchange rate is stored for this receipt yet. Try again later.', { exact: true }),
    ).toBeVisible();
    await shot(page, 'passkey-business-receipt-rate.png');
    business.mode.getHistoryReceipt = 'ReceiptRateLimited';
    await page.getByRole('button', { name: 'Download receipt (PDF)' }).click();
    await expect(
      page.getByText('Too many receipts were requested. Try again in a minute.', { exact: true }),
    ).toBeVisible();
    await shot(page, 'passkey-business-receipt-limited.png');
    business.mode.getHistoryReceipt = 'fail';
    await page.getByRole('button', { name: 'Download receipt (PDF)' }).click();
    await expect(page.getByText('The receipt could not be downloaded. Try again.', { exact: true })).toBeVisible();
    await shot(page, 'passkey-business-receipt-failed.png');
  });

  test('shows that the clipboard is not available on an entry', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
    });
    await openBusinessEntry(page, /Swapped/, 'Swapped');
    await page.getByRole('button', { name: 'Copy transaction ID' }).first().click();
    // The status line comes after the chain transactions, below the first screen of the phone: the shot shows it.
    const status = page.getByText('Clipboard is not available.', { exact: true });
    await expect(status).toBeVisible();
    await status.scrollIntoViewIfNeeded();
    await shot(page, 'passkey-business-detail-no-clipboard.png');
  });

  test('shows a copied chain transaction id', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await openBusinessEntry(page, /Swapped/, 'Swapped');
    await page.getByRole('button', { name: 'Copy transaction ID' }).first().click();
    // The status line comes after the chain transactions, below the first screen of the phone: the shot shows it.
    const status = page.getByText('Transaction ID copied', { exact: true });
    await expect(status).toBeVisible();
    await status.scrollIntoViewIfNeeded();
    await shot(page, 'passkey-business-detail-copied.png');
  });

  test('shows the loading, the failed and the unknown entry', async ({ page }) => {
    const business = await openBusinessWallet(page);
    business.mode.getHistoryEntry = 'hold';
    await navigateInApp(page, '/wallet/tx/h-swap?feature=Passkey');
    await expect(page.getByText('Loading transaction…', { exact: true })).toBeVisible();
    await shot(page, 'passkey-business-detail-loading.png');
    business.mode.getHistoryEntry = 'fail';
    await navigateInApp(page, '/wallet/tx/h-buy?feature=Passkey');
    await expect(page.getByText('Could not load the transaction.', { exact: true })).toBeVisible();
    await shot(page, 'passkey-business-detail-error.png');
    delete business.mode.getHistoryEntry;
    await navigateInApp(page, '/wallet/tx/h-unknown?feature=Passkey');
    await expect(
      page.getByText('This transaction is not in the history of this wallet.', { exact: true }),
    ).toBeVisible();
    await shot(page, 'passkey-business-detail-missing.png');
  });
});

// Cancel payment (switch walletBitcoinCancel, on in test.json): wallet-api's `cancellable` and `cancellation` of an
// outgoing payment and its prepared replacement are fixtures; the SDK verifies and signs that replacement.
test.describe('Passkey cancel payment', () => {
  const TXID = '7'.repeat(64);
  const sent = (change: Record<string, unknown> = {}) => ({
    ...deskOutgoing(TXID, 'broadcast'),
    broadcastAt: '2026-11-28T10:00:01.000Z',
    replacesTxid: null,
    cancellable: true,
    cancellation: null,
    ...change,
  });
  const cancellation = (state: string) => ({
    txid: '6'.repeat(64),
    state,
    fee: 392,
    refund: 99_608,
    reason: state === 'failed' ? 'insufficient fee' : null,
  });

  // The page scrolls inside its container and the picture is the viewport: a review card that fits is scrolled into
  // view whole, its border included, before its picture.
  async function showCancelCard(page: Page): Promise<void> {
    const card = page.getByTestId('passkey-cancel-payment');
    await card.evaluate((element) => element.scrollIntoView({ block: 'end' }));
    await expect(card).toBeInViewport({ ratio: 1 });
  }

  test('offers Cancel payment for a payment wallet-api can cancel, on the home page', async ({ page }) => {
    await openLoadedWallet(page, { account: { outgoing: [sent()] } });
    const list = page.getByTestId('passkey-outgoing');
    const cancel = list.getByRole('button', { name: 'Cancel payment' });
    await expect(cancel).toBeVisible();
    // The page scrolls inside its container: the state is in the picture only once it is scrolled into view.
    await cancel.scrollIntoViewIfNeeded();
    await expect(cancel).toBeInViewport();
    await shot(page, 'passkey-home-outgoing-cancel.png');
  });

  test('shows the review of the cancellation with the new fee and the refund, and the sent cancellation', async ({
    page,
  }) => {
    await openLoadedWallet(page, { account: { outgoing: [sent()] }, cancel: 'ok', submit: 'ok' });
    await navigateInApp(page, `/wallet/tx/${TXID}?feature=Passkey`);
    await page.getByRole('button', { name: 'Cancel payment' }).click();
    await expect(page.getByText('New network fee', { exact: true })).toBeVisible();
    // The refund, both fees and both buttons in the picture.
    const keep = page.getByTestId('passkey-cancel-payment').getByRole('button', { name: 'Keep payment' });
    await keep.scrollIntoViewIfNeeded();
    await expect(keep).toBeInViewport();
    await expect(page.getByText('Refund to your wallet', { exact: true })).toBeInViewport();
    await shot(page, 'passkey-tx-cancel-review.png');
    await page.getByTestId('passkey-cancel-payment').getByRole('button', { name: 'Cancel payment' }).click();
    await expect(page.getByText('The cancellation was sent. Its status is shown on this page.')).toBeVisible();
    // The page reloaded wallet-api's answer: the cancellation is pending and the payment is no longer offered.
    await expect(page.getByTestId('passkey-cancellation')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cancel payment' })).toHaveCount(0);
    await shot(page, 'passkey-tx-cancel-sent.png');
  });

  test('shows the review while wallet-api prepares the cancellation', async ({ page }) => {
    await openLoadedWallet(page, { account: { outgoing: [sent()] }, cancel: 'hold' });
    await navigateInApp(page, `/wallet/tx/${TXID}?feature=Passkey`);
    await page.getByRole('button', { name: 'Cancel payment' }).click();
    await expect(page.getByText('Preparing the cancellation…', { exact: true })).toBeVisible();
    await showCancelCard(page);
    await shot(page, 'passkey-tx-cancel-preparing.png');
  });

  test('shows the review while the cancellation is sent', async ({ page }) => {
    await openLoadedWallet(page, { account: { outgoing: [sent()] }, cancel: 'ok', submit: 'hold' });
    await navigateInApp(page, `/wallet/tx/${TXID}?feature=Passkey`);
    await page.getByRole('button', { name: 'Cancel payment' }).click();
    await page.getByTestId('passkey-cancel-payment').getByRole('button', { name: 'Cancel payment' }).click();
    await expect(page.getByText('Sending the cancellation…', { exact: true })).toBeVisible();
    await showCancelCard(page);
    await shot(page, 'passkey-tx-cancel-sending.png');
  });

  test('shows a cancellation whose submit wallet-api refused', async ({ page }) => {
    await openLoadedWallet(page, { account: { outgoing: [sent()] }, cancel: 'ok', submit: 'refused' });
    await navigateInApp(page, `/wallet/tx/${TXID}?feature=Passkey`);
    await page.getByRole('button', { name: 'Cancel payment' }).click();
    await page.getByTestId('passkey-cancel-payment').getByRole('button', { name: 'Cancel payment' }).click();
    await expect(page.getByTestId('passkey-cancel-payment').getByRole('alert')).toHaveText(
      'The cancellation was not sent. The payment is still waiting for confirmation.',
    );
    await showCancelCard(page);
    await shot(page, 'passkey-tx-cancel-submit-refused.png');
  });

  for (const [submit, name, text] of [
    [
      'other-txid',
      'passkey-tx-cancel-may-be-sent.png',
      'The cancellation may have been sent. Try again submits this same cancellation again.',
    ],
    [
      'retryable',
      'passkey-tx-cancel-submit-retryable.png',
      'The cancellation was not sent. The payment is still waiting for confirmation.',
    ],
    [
      'expired',
      'passkey-tx-cancel-expired.png',
      'This cancellation has expired. Nothing was sent. Cancel payment prepares a new one.',
    ],
  ] as const) {
    test(`shows a cancellation whose submit ended as ${submit}`, async ({ page }) => {
      await openLoadedWallet(page, { account: { outgoing: [sent()] }, cancel: 'ok', submit });
      await navigateInApp(page, `/wallet/tx/${TXID}?feature=Passkey`);
      await page.getByRole('button', { name: 'Cancel payment' }).click();
      const review = page.getByTestId('passkey-cancel-payment');
      await review.getByRole('button', { name: 'Cancel payment' }).click();
      await expect(review.getByRole('alert')).toHaveText(text);
      await expect(review.getByRole('button', { name: 'Try again' })).toHaveCount(submit === 'expired' ? 0 : 1);
      await showCancelCard(page);
      await shot(page, name);
    });
  }

  test('shows a payment being cancelled and a cancelled payment on the home page', async ({ page }) => {
    const cancelling = sent({ txid: '5'.repeat(64), cancellable: false, cancellation: cancellation('pending') });
    const cancelled = sent({ status: 'replaced', cancellable: false, cancellation: cancellation('cancelled') });
    await openLoadedWallet(page, { account: { outgoing: [cancelling, cancelled] } });
    const list = page.getByTestId('passkey-outgoing');
    await expect(list.getByText('Cancelling…', { exact: true })).toBeVisible();
    const cancelledRow = list.getByText('Cancelled', { exact: true });
    await expect(cancelledRow).toBeVisible();
    // Both rows in the picture.
    await cancelledRow.scrollIntoViewIfNeeded();
    await expect(cancelledRow).toBeInViewport();
    await expect(list.getByText('Cancelling…', { exact: true })).toBeInViewport();
    await shot(page, 'passkey-home-outgoing-cancelling.png');
  });

  test('shows the refusal of wallet-api in the review', async ({ page }) => {
    await openLoadedWallet(page, {
      account: { outgoing: [sent()] },
      cancel: { statusCode: 409, code: 'PaymentConfirmed', message: 'PaymentConfirmed', retryable: false },
    });
    await navigateInApp(page, `/wallet/tx/${TXID}?feature=Passkey`);
    await page.getByRole('button', { name: 'Cancel payment' }).click();
    await expect(page.getByRole('alert')).toBeVisible();
    await showCancelCard(page);
    await shot(page, 'passkey-tx-cancel-error.png');
  });

  for (const [state, status, name] of [
    ['pending', 'broadcast', 'passkey-tx-cancel-pending.png'],
    ['cancelled', 'replaced', 'passkey-tx-cancelled.png'],
    ['confirmedFirst', 'confirmed', 'passkey-tx-cancel-confirmed-first.png'],
    ['failed', 'broadcast', 'passkey-tx-cancel-failed.png'],
  ] as const) {
    test(`shows the cancellation state ${state} on the transaction page`, async ({ page }) => {
      // A payment confirmed first is in a block, with its time and height, as wallet-api answers it.
      const block = status === 'confirmed' ? { confirmedAt: '2026-11-28T10:10:00.000Z', blockHeight: 412 } : {};
      const row = sent({ status, ...block, cancellable: state === 'failed', cancellation: cancellation(state) });
      await openLoadedWallet(page, { account: { outgoing: [row] } });
      await navigateInApp(page, `/wallet/tx/${TXID}?feature=Passkey`);
      await expect(page.getByTestId('passkey-cancellation')).toBeVisible();
      await shot(page, name);
    });
  }
});

// A device account as `GET wallet/wallets?kind=xpub&blockchain=BitcoinRegtest` answers it (wallet-api filters: only
// the xpub wallets of the open network), with its account descriptor. A fixture: no device and no wallet-api derived it.
// The page sends the filter as a query, so the route takes the path with or without one.
const HARDWARE_WALLETS_ROUTE = /\/v1\/wallet\/wallets(\?.*)?$/;
const HARDWARE_TPUB =
  'tpubDC8msFGeGuwnKG9Upg7DM2b4DaRqg3CUZa5g8v2SRQ6K4NSkxUgd7HsL2XVWbVm39yBA4LAxysQAm397zwQSQoQgewGiYZqrA9DsP4zbQ1M';
const HARDWARE_WALLETS = {
  items: [
    {
      id: '0b7c2d4e-5f60-4a1b-9c2d-3e4f5a6b7c8d',
      kind: 'xpub',
      createdAt: '2026-12-01T10:00:00.000Z',
      blockchains: ['BitcoinRegtest'],
      watchOnly: true,
      spendableScriptTypes: [],
      readOnlyReason: 'WatchOnly',
      syncState: 'synced',
      descriptor: `wpkh([f23a9c01/84h/1h/0h]${HARDWARE_TPUB}/<0;1>/*)`,
      descriptors: [],
      addresses: [
        {
          blockchain: 'BitcoinRegtest',
          address: 'bcrt1q6rz28mcfaxtmd6v789l9rrlrusdprr9pz3cppk',
          scriptType: 'wpkh',
          descriptor: null,
          chain: 0,
          index: 0,
          syncing: false,
        },
      ],
      secret: null,
    },
  ],
};

// /wallet/hardware (switch hardwareWallets, on in test.json). The pinned @dfx.swiss/react has the wallet management
// calls, so an open wallet offers the devices this Chromium reaches and lists the device accounts of wallet-api. The
// states of a connected device (connecting, pairing, a connect error, the address check) need a device, which the
// visual run has none of; e2e/visual/passkey-catalog.json lists them as unreachable.
test.describe('Hardware wallets', () => {
  test('shows the hardware wallets before the wallet is open', async ({ page }) => {
    await page.setViewportSize(MOBILE);
    await installLoginRoutes(page);
    await page.goto('/wallet/hardware?lang=en');
    await expect(page.getByText('Open your wallet first to add a hardware wallet.', { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'BitBox02' })).toBeVisible();
    await shot(page, 'passkey-hardware-closed.png');
  });

  test('opens the hardware wallets of an open wallet from the settings, with its device accounts', async ({ page }) => {
    await openLoadedWallet(page);
    await page.route(HARDWARE_WALLETS_ROUTE, (route) => fulfillJson(route, HARDWARE_WALLETS));
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('button', { name: /Hardware wallets/ }).click();
    await expect(page.getByRole('region', { name: 'Your hardware wallet accounts' })).toBeVisible();
    await expect(page.getByText('Bitcoin account f23a9c01', { exact: true })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Devices' }).getByRole('button')).toHaveCount(3);
    await shot(page, 'passkey-hardware-open.png');

    // Receive shows the address wallet-api derived; without a connected device it cannot be checked here.
    await page.getByRole('button', { name: 'Receive', exact: true }).click();
    await expect(page.getByTestId('hardware-receive-address')).toHaveText(
      'bcrt1q6rz28mcfaxtmd6v789l9rrlrusdprr9pz3cppk',
    );
    await shot(page, 'passkey-hardware-receive.png');
  });

  test('says when the device accounts cannot be loaded', async ({ page }) => {
    await openLoadedWallet(page);
    await page.route(HARDWARE_WALLETS_ROUTE, (route) =>
      fulfillJson(route, { statusCode: 500, code: 'InternalError', message: 'Failed' }, 500),
    );
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('button', { name: /Hardware wallets/ }).click();
    await expect(
      page.getByText('Your hardware wallet accounts could not be loaded. Try again later.', { exact: true }),
    ).toBeVisible();
    await shot(page, 'passkey-hardware-load-error.png');
  });

  test.describe('in a browser without device access', () => {
    test.use({ userAgent: 'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0' });

    test('explains why no device can connect', async ({ page }) => {
      await page.setViewportSize(MOBILE);
      await installLoginRoutes(page);
      await page.goto('/wallet/hardware?lang=en');
      await expect(
        page.getByText('Firefox cannot connect to a hardware wallet. Open the wallet in Chrome, Edge or Brave.'),
      ).toHaveCount(3);
      await shot(page, 'passkey-hardware-unsupported.png');
    });
  });
});

// Further wallets (switch walletManagement, on in test.json): GET /v1/wallet/wallets and the balance of each wallet
// (POST account with its importId) are fixtures. These shots do not prove what wallet-api stores, encrypts or syncs.
test.describe('Passkey wallet list', () => {
  // The wallet list shots are about the settings and the wallets sheet, not the desk behind them: like the
  // password shots of passkey-login.spec.ts they keep the balance chart of a build with the portfolio off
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
  // 'swap-cap': the payment needs a leaf swap above the cap, which the device refuses before the user is asked.
  // 'lookup-expired': a send of a scan-to-pay lookup that wallet-api refuses with 410 SparkInvoiceExpired.
  // 'signed-before': the same payment intent again after the device signed a package of it (security review A1): the
  // package refuses it with spark-send-signed before anything is created.
  send?:
    | 'hold'
    | 'retryable'
    | 'final'
    | 'open'
    | 'swap-cap'
    | 'lookup-expired'
    | 'signed-before'
    | {
        // 'incomplete': the prepared send names no fee and no total. 'swap': it needs a leaf swap first.
        prepared: 'sats' | 'fiat' | 'renewed' | 'incomplete' | 'swap';
        outcome?: string;
        // wallet-api's code of a send that ended without a payment.
        errorCode?: string;
        passkey?: 'hold' | 'declined' | 'not-verified';
        // After the yes to a swap: it runs ('hold'), or the package after it is not the confirmed one ('changed').
        swap?: 'hold' | 'changed';
        // After the yes, the device's direct check of the scanned link gets no answer (owner decision D1).
        unreachable?: boolean;
        // The send of an invoice the device fetched itself from a third-party server (owner decision D2): no fiat
        // amount, no name, no lookup.
        address?: boolean;
      };
  // The device's own requests of a third-party Lightning address (owner decision D2, window.__dfxHandbookSparkLnurl):
  // the pay request answers and the invoice of the entered amount follows ('answers'), or the server cannot be asked
  // from the browser ('unreachable').
  lnurl?: 'answers' | 'unreachable';
  // A followed send reads as not signed yet ('open'); absent, following it never ends.
  follow?: 'open';
  // The sends wallet-api lists as not final (GET /v1/wallet/spark/sends), as it answers them.
  openSends?: Record<string, unknown>[];
  // How a decline of a listed send answers: wallet-api closes it ('closes': the list is empty afterwards) or
  // refuses ('refused', 409 SparkRequestClosed).
  decline?: 'closes' | 'refused';
  // The Lightning payments wallet-api lists (GET /v1/wallet/spark/payments): three of them ('list'), a full page so
  // that older ones may follow, whose next page never answers ('more'), a read that never answers ('hold') or fails
  // ('fails'); absent, wallet-api lists none.
  payments?: 'list' | 'more' | 'hold' | 'fails';
  // The wallet's own Lightning address as the device session answers it (`lightningAddress()` of the package with
  // DFXswiss/packages#363; the registered one only when it equals the device's own derivation).
  address?: { status: 'pending' } | { status: 'registered'; address: string } | { status: 'failed'; errorCode: string };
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
      // The wallet's own Lightning address (official DFX design, DFXswiss/packages#363): the state the device session
      // answers; absent, the session has none (a package without it).
      ...(spark.address ? { lightningAddress: () => Promise.resolve(spark.address) } : {}),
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
      payments: (query: { offset?: number; limit?: number } = {}) => {
        if (spark.payments === undefined) return Promise.resolve({ payments: [] });
        if (spark.payments === 'hold') return new Promise(() => undefined);
        if (spark.payments === 'fails') {
          return Promise.reject(
            Object.assign(new Error('unavailable'), { statusCode: 503, code: 'ServiceUnavailable' }),
          );
        }
        // As wallet-api answers a payment: every field is always present.
        const received = {
          id: '0b7c2d1e-3a4f-4b5c-8d6e-7f8091a2b3c4',
          direction: 'in',
          kind: 'lightning',
          status: 'completed',
          amountSats: 21000,
          feeSats: 0,
          time: '2026-12-01T10:07:30.000Z',
          invoice,
          address: null,
          description: 'Coffee',
        };
        const sent = {
          ...received,
          id: '1c8d3e2f-4b5a-4c6d-9e7f-8091a2b3c4d5',
          direction: 'out',
          status: 'pending',
          amountSats: 1500,
          feeSats: 12,
          time: '2026-12-01T09:00:00.000Z',
          description: null,
        };
        const toSpark = {
          ...sent,
          id: '2d9e4f30-5c6b-4d7e-8f80-91a2b3c4d5e6',
          kind: 'spark',
          status: 'failed',
          amountSats: 700,
          feeSats: 3,
          time: '2026-11-30T08:00:00.000Z',
          invoice: null,
          address,
        };
        if (spark.payments === 'list')
          return Promise.resolve({ payments: query.offset ? [] : [received, sent, toSpark] });
        // 'more': the first page is full, so older payments may follow; the read of the next page never answers.
        if (query.offset) return new Promise(() => undefined);
        return Promise.resolve({
          payments: Array.from({ length: query.limit ?? 20 }, (_, index) => ({
            ...received,
            id: `3e0f5a41-6d7c-4e8f-9a91-${String(index).padStart(12, '0')}`,
            amountSats: 21000 + index,
            description: `Coffee ${index + 1}`,
          })),
        });
      },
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
        request: {
          destination?: string;
          lookupId?: string;
          lnurlInvoice?: { bolt11: string; amountSats: number; address?: string; host: string };
          amountSats?: number;
          amountFiat?: { amount: string; currency: string };
        },
        // The package hands every confirmation its approval (`WalletPaymentApproval`): whether the click asks the
        // passkey, and `approve()`, which the hook calls in the confirming click. No ceremony runs here.
        confirm: (prepared: unknown, approval: { passkeyRequired: boolean; approve: () => void }) => Promise<unknown>,
        options: { onProgress: (progress: unknown) => void },
      ) => {
        const mode = spark.send;
        const clientRequestId = '3f2b0c9e-6d55-4c57-9a55-0d1f6f1f2a01';
        const sendId = '8a1e4c0d-5b7f-4f43-b1de-6c2a9d7e0b22';
        if (mode === 'retryable' || mode === 'final') throw refusal(mode === 'retryable');
        if (mode === 'open') {
          throw Object.assign(new Error('open'), { code: 'spark-send-open', sendId });
        }
        if (mode === 'lookup-expired') {
          throw Object.assign(new Error('SparkInvoiceExpired'), {
            statusCode: 410,
            code: 'SparkInvoiceExpired',
            retryable: false,
          });
        }
        // A send of a lookup, or of an invoice the device fetched itself (owner decision D2): the device decoded the
        // invoice and shows what it checked (`lnurl`).
        const fetched = request.lnurlInvoice;
        const lnurl = fetched
          ? {
              lookupId: '',
              kind: 'lightningAddress',
              address: fetched.address,
              description: 'Tips for Alice',
              merchant: null,
              fiat: null,
              host: fetched.host,
              amountSats: fetched.amountSats,
              paymentHash: '8f'.repeat(32),
              expiresAt: '2026-12-01T10:10:00.000Z',
            }
          : request.lookupId === undefined
            ? null
            : {
                lookupId: request.lookupId,
                kind: 'openCryptoPay',
                description: 'Café Paradeplatz - CHF 15.00',
                merchant: { displayName: 'Café Paradeplatz' },
                fiat: { asset: 'CHF', amount: 15 },
                host: 'dev.api.dfx.swiss',
                amountSats: 21000,
                paymentHash: '8f'.repeat(32),
                expiresAt: '2026-12-01T10:10:00.000Z',
              };
        options.onProgress({ stage: 'preparing', clientRequestId, sendId });
        if (mode === undefined || mode === 'hold') return new Promise(() => undefined);
        if (mode === 'signed-before') {
          throw Object.assign(new Error('This device already signed this payment'), { code: 'spark-send-signed' });
        }
        if (mode === 'swap-cap') {
          throw Object.assign(new Error('swap too large'), {
            code: 'spark-swap-too-large',
            sendId,
            swapSats: 2097152,
            maxSwapSats: 1000000,
          });
        }
        const fiat = mode.prepared === 'fiat';
        const amountSat = fiat ? 14481 : (request.amountSats ?? fetched?.amountSats ?? 21000);
        const feeSat = mode.prepared === 'renewed' ? 15 : 12;
        await confirm(
          {
            id: sendId,
            clientRequestId,
            destination: { kind: 'bolt11', invoice: request.destination ?? fetched?.bolt11 ?? invoice },
            amountSat,
            ...(mode.prepared === 'incomplete' ? {} : { feeSat, totalSat: amountSat + feeSat }),
            swapSats: mode.prepared === 'swap' ? 32768 : null,
            amountFiat: fiat ? { amount: '10.50', currency: 'chf' } : null,
            rate: fiat ? { currency: 'chf', price: 72514.31, time: '2026-12-01T10:00:00.000Z' } : null,
            invoiceExpiresAt: '2026-12-01T11:00:00.000Z',
            expiresAt: '2026-12-01T10:05:00.000Z',
            renewals: mode.prepared === 'renewed' ? 1 : 0,
            lnurl,
          },
          { passkeyRequired: mode.passkey !== undefined, approve: () => undefined },
        );
        if (mode.unreachable) {
          throw Object.assign(new Error('The device could not ask the server of the payment request itself'), {
            code: 'spark-lnurl-unreachable',
          });
        }
        if (mode.passkey) {
          options.onProgress({ stage: 'verifying', clientRequestId, sendId });
          if (mode.passkey === 'hold') return new Promise(() => undefined);
          // wallet-api could not verify the assertion (another key under this credential id): 400 ChallengeInvalid.
          if (mode.passkey === 'not-verified') {
            throw Object.assign(new Error('ChallengeInvalid'), { statusCode: 400, code: 'ChallengeInvalid' });
          }
          throw Object.assign(new Error('The passkey did not confirm'), { code: 'passkey-declined' });
        }
        if (mode.swap) {
          options.onProgress({ stage: 'swapping', clientRequestId, sendId });
          if (mode.swap === 'hold') return new Promise(() => undefined);
          throw Object.assign(new Error('changed'), { code: 'spark-swap-changed', sendId });
        }
        options.onProgress({ stage: 'signing', clientRequestId, sendId });
        const outcome = mode.outcome;
        if (outcome === undefined) return new Promise(() => undefined);
        const notPaid = outcome === 'failed' || outcome === 'refused' || outcome === 'expired';
        return {
          send: { id: sendId, amountSat, feeSat, errorCode: mode.errorCode ?? null },
          outcome,
          final: notPaid || outcome === 'published',
          mayPayAgain: notPaid,
        };
      },
      receive: (request: {
        method: string;
        amountSats?: number;
        amountFiat?: { amount: string; currency: string };
        description?: string;
      }) => {
        if (spark.receive === 'hold') return new Promise(() => undefined);
        if (spark.receive === 'retryable' || spark.receive === 'final') {
          return Promise.reject(refusal(spark.receive === 'retryable'));
        }
        const bolt11 = request.method === 'bolt11';
        // An invoice asked for in fiat: wallet-api's converted sats (10.50 CHF at the placeholder price, rounded up),
        // the amount as entered and the price.
        const fiat = request.amountFiat;
        lastReceive = {
          id: '5d0c7a52-7a0f-4a0e-9c53-2f1d8e3b6a11',
          method: request.method,
          amountSats: fiat ? 14480 : (request.amountSats ?? null),
          amountFiat: fiat ? { amount: '10.50', currency: fiat.currency } : null,
          rate: fiat ? { currency: fiat.currency, price: 72514.31, time: '2026-12-01T10:00:00.000Z' } : null,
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
    // The device's own requests of a third-party Lightning address (owner decision D2): scripted, no request leaves.
    if (spark.lnurl) {
      const payRequest = {
        kind: 'lightningAddress',
        address: 'alice@pay.example.com',
        link: 'https://pay.example.com/.well-known/lnurlp/alice',
        host: 'pay.example.com',
        metadata: '[["text/plain","Tips for Alice"]]',
        description: 'Tips for Alice',
        minSats: 1,
        maxSats: 100000,
        callback: 'https://pay.example.com/lnurlp/cb/alice',
      };
      (window as unknown as { __dfxHandbookSparkLnurl?: unknown }).__dfxHandbookSparkLnurl = {
        payRequest: () =>
          spark.lnurl === 'unreachable'
            ? Promise.reject(
                Object.assign(new Error('The device could not ask the server of the payment request itself'), {
                  code: 'spark-lnurl-unreachable',
                }),
              )
            : Promise.resolve(payRequest),
        invoice: (asked: typeof payRequest, amountSats: number) =>
          Promise.resolve({
            kind: asked.kind,
            address: asked.address,
            link: asked.link,
            host: asked.host,
            metadata: asked.metadata,
            bolt11: invoice,
            amountSats,
          }),
      };
    }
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
async function openSparkReceive(page: Page, fixture: SparkFixture, options: DeskRouteOptions = {}): Promise<Locator> {
  await openSparkWallet(page, fixture, options);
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

  test('counts the Lightning wallet in the total and lists it among the assets', async ({ page }) => {
    await openSparkWallet(page, SPARK_RUNNING, { portfolio: 'lightning' });
    // wallet-api's holding of the Spark wallet (source spark), shown as any registry asset; the total is wallet-api's.
    await expect(page.getByText('0.00021 BTC').first()).toBeVisible();
    await shot(page, 'passkey-spark-home-portfolio.png');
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

  // The Lightning payments of the History view (passkey-spark-history.tsx): the list wallet-api answers, as it is.
  async function openSparkHistory(page: Page, fixture: SparkFixture): Promise<Locator> {
    await openSparkWallet(page, fixture);
    const history = page.getByTestId('passkey-spark-history');
    await history.scrollIntoViewIfNeeded();
    await expect(history.getByRole('heading', { name: 'Lightning payments', exact: true })).toBeVisible();
    return history;
  }

  test('says that the Lightning payments are loading', async ({ page }) => {
    const history = await openSparkHistory(page, { status: 'running', payments: 'hold' });
    await expect(history.getByTestId('passkey-spark-history-loading')).toHaveText('Loading the Lightning payments…');
    await shot(page, 'passkey-spark-history-loading.png');
  });

  test('says that there are no Lightning payments yet', async ({ page }) => {
    const history = await openSparkHistory(page, SPARK_RUNNING);
    await expect(history.getByTestId('passkey-spark-history-empty')).toHaveText('No Lightning payments yet.');
    await shot(page, 'passkey-spark-history-empty.png');
  });

  test('says that the Lightning payments could not be updated', async ({ page }) => {
    const history = await openSparkHistory(page, { ...SPARK_RUNNING, payments: 'fails' });
    await expect(history.getByRole('alert')).toContainText('The Lightning payments could not be updated.');
    await expect(history.getByRole('button', { name: 'Try again', exact: true })).toBeVisible();
    await shot(page, 'passkey-spark-history-failed.png');
  });

  test('lists the received and sent Lightning payments and opens their detail view', async ({ page }) => {
    const history = await openSparkHistory(page, { ...SPARK_RUNNING, payments: 'list' });
    const rows = history.getByTestId('passkey-spark-payment');
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toContainText('Received');
    await expect(rows.nth(0)).toContainText('Coffee');
    await expect(rows.nth(0)).toContainText('21000 sats');
    await expect(rows.nth(1)).toContainText('Pending');
    await expect(rows.nth(2)).toContainText('Failed');
    await expect(history.getByTestId('passkey-spark-history-more')).toHaveCount(0);
    await shot(page, 'passkey-spark-history-list.png');

    await rows.nth(0).click();
    const detail = page.getByTestId('passkey-spark-payment-detail');
    await expect(detail).toContainText('Completed');
    await expect(detail.getByRole('button', { name: 'Copy invoice', exact: true })).toBeVisible();
    await shot(page, 'passkey-spark-history-detail-received.png');
    await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();
    await expect(detail).toHaveCount(0);

    await rows.nth(2).click();
    await expect(detail).toContainText('Spark address');
    await expect(detail.getByRole('button', { name: 'Copy address', exact: true })).toBeVisible();
    await shot(page, 'passkey-spark-history-detail-sent-spark.png');
  });

  test('offers older Lightning payments and says that they are loading', async ({ page }) => {
    const history = await openSparkHistory(page, { ...SPARK_RUNNING, payments: 'more' });
    await expect(history.getByTestId('passkey-spark-payment')).toHaveCount(20);
    const more = history.getByTestId('passkey-spark-history-more');
    await more.scrollIntoViewIfNeeded();
    await expect(more).toHaveText('Show more');
    await shot(page, 'passkey-spark-history-more.png');

    await more.click();
    await expect(more).toHaveText('Loading…');
    await expect(more).toBeDisabled();
    await shot(page, 'passkey-spark-history-more-loading.png');
  });

  test('shows the invoice form of the Lightning family', async ({ page }) => {
    const receive = await openSparkReceive(page, SPARK_RUNNING);
    await expect(receive.getByRole('button', { name: 'Create invoice', exact: true })).toBeEnabled();
    await shot(page, 'passkey-spark-receive-form.png');
    await receive.getByLabel('Amount (sats)').fill('1.5');
    await expect(receive.getByRole('button', { name: 'Create invoice', exact: true })).toBeDisabled();
    await shot(page, 'passkey-spark-receive-amount-invalid.png');
  });

  // The wallet's own Lightning address of the official DFX design (wallet-api docs/lightning-address.md of
  // DFXswiss/wallet-api#199, DFXswiss/packages#363): what the device session answers, as a third method of Receive.
  const OWN_ADDRESS = '0123456789abcdef@dfx.swiss';

  test('shows the registered Lightning address on Receive with QR code, Copy and the hint that it works while closed', async ({
    page,
  }) => {
    const receive = await openSparkReceive(page, {
      ...SPARK_RUNNING,
      address: { status: 'registered', address: OWN_ADDRESS },
    });
    await receive.getByRole('button', { name: 'Lightning address', exact: true }).click();
    await expect(page.getByTestId('passkey-lightning-address-value')).toHaveText(OWN_ADDRESS);
    await expect(receive.getByRole('button', { name: 'Copy address' })).toBeVisible();
    await expect(receive).toContainText('Anyone can pay this address, also while your wallet is closed.');
    await shot(page, 'passkey-spark-receive-lightning-address.png');
  });

  test('says on Receive that the Lightning address is being set up, without a name', async ({ page }) => {
    const receive = await openSparkReceive(page, { ...SPARK_RUNNING, address: { status: 'pending' } });
    await receive.getByRole('button', { name: 'Lightning address', exact: true }).click();
    await expect(page.getByTestId('passkey-lightning-address-pending')).toContainText(
      'Your Lightning address is being set up.',
    );
    await shot(page, 'passkey-spark-receive-lightning-address-pending.png');
  });

  test('says on Receive that the Lightning address is not available, without the code', async ({ page }) => {
    const receive = await openSparkReceive(page, {
      ...SPARK_RUNNING,
      address: { status: 'failed', errorCode: 'sign-timeout' },
    });
    await receive.getByRole('button', { name: 'Lightning address', exact: true }).click();
    const failed = page.getByTestId('passkey-lightning-address-failed');
    await expect(failed).toHaveAttribute('data-code', 'sign-timeout');
    await expect(failed).toContainText('Your Lightning address is not available right now.');
    await shot(page, 'passkey-spark-receive-lightning-address-failed.png');
  });

  test('shows the registered Lightning address in the settings with Copy', async ({ page }) => {
    await openSparkWallet(page, { ...SPARK_RUNNING, address: { status: 'registered', address: OWN_ADDRESS } });
    await page.getByRole('button', { name: 'Settings' }).click();
    const row = page.getByTestId('passkey-lightning-address-settings');
    await row.scrollIntoViewIfNeeded();
    await expect(row).toContainText(OWN_ADDRESS);
    await expect(page.getByRole('heading', { name: 'Lightning address' })).toBeVisible();
    await shot(page, 'passkey-settings-lightning-address.png');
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

  test('asks for the invoice in fiat and shows its sats with the amount and the price', async ({ page }) => {
    const receive = await openSparkReceive(page, { ...SPARK_RUNNING, receive: 'ready' }, { prices: true });
    await receive.getByRole('button', { name: 'CHF', exact: true }).click();
    await receive.getByLabel('Amount (CHF)').fill('10.50');
    await receive.getByLabel('Description').fill('Coffee');
    await shot(page, 'passkey-spark-receive-form-fiat.png');
    await receive.getByRole('button', { name: 'Create invoice', exact: true }).click();
    await expect(page.getByTestId('passkey-spark-receive-amount')).toHaveText('14480 sats');
    await expect(page.getByTestId('passkey-spark-receive-fiat')).toHaveText('10.50 CHF');
    await expect(page.getByTestId('passkey-spark-receive-rate')).toHaveText('1 BTC = 72,514.31 CHF');
    await shot(page, 'passkey-spark-receive-invoice-fiat-ready.png');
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
// Checksum-valid invoices and a Spark address of regtest: the device reads the scanned text itself and pays only
// what it read (passkey-scanned-destination.ts), so the text and the fixture answer must name the same destination.
const LN_INVOICE =
  'lnbcrt210u1pvjluezpp5378clru0378clru0378clru0378clru0378clru0378clru0378sdq2gdhkven9v5xqrqpuqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq4r3u7v';
const LN_INVOICE_OPEN =
  'lnbcrt1pvjluezpp5378clru0378clru0378clru0378clru0378clru0378clru0378sdq2gdhkven9v5xqrqpuqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqmexmcr';
const LN_FIXED = {
  kind: 'bolt11',
  family: 'spark',
  normalized: LN_INVOICE,
  amountSats: 21000,
  amountSource: 'invoice',
  expiresAt: '2026-12-01T11:00:00.000Z',
};
const LN_OPEN = {
  kind: 'bolt11',
  family: 'spark',
  normalized: LN_INVOICE_OPEN,
  expiresAt: '2026-12-01T11:00:00.000Z',
};
const LN_ADDRESS = {
  kind: 'sparkAddress',
  family: 'spark',
  normalized: 'sparkrt1pgss9x56n2df4x56n2df4x56n2df4x56n2df4x56n2df4x56n2df4x56ft8ssd',
};

// What was scanned for a destination answer of the fixtures: the text the device reads (a payment link's page link, a
// Lightning address); for every other answer the destination itself.
function scannedTextOf(destination: Record<string, unknown>): string {
  if (destination.normalized === SCAN_PAY_LINK.normalized) return SCAN_LINK;
  if (typeof destination.address === 'string') return destination.address;
  return String(destination.normalized);
}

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
  // The text entered; by default what was scanned for the destination. The device reads it and pays only what it
  // names (passkey-scanned-destination.ts).
  text = scannedTextOf(destination),
): Promise<Locator> {
  await openSparkWallet(page, fixture, { config: SPARK_CHECK_ON, destination, ...options });
  await enterDestination(page, text, 'Address or invoice');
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

  // The device reads the scanned text itself (passkey-scanned-destination.ts): an answer that names another address
  // than the code is refused and nothing is offered (security review, finding #1).
  test('refuses an answer that names another destination than the code', async ({ page }) => {
    await openLoadedWallet(page, {
      config: CHECK_ON,
      destination: {
        kind: 'bitcoinAddress',
        family: 'bitcoin',
        normalized: 'bcrt1qd7spv5q28348xl4myc8zmh983w5jx32cs707jh',
        blockchain: 'BitcoinRegtest',
      },
    });
    await enterDestination(page, 'bcrt1q6rz28mcfaxtmd6v789l9rrlrusdprr9pz3cppk', 'Bitcoin address');
    await expect(page.getByTestId('passkey-send-destination-error')).toContainText(
      'The server named another destination than the code you scanned. Nothing was paid.',
    );
    await shot(page, 'passkey-send-destination-not-scanned.png');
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
    // The amount opens in BTC (walletBtcAmount, on in test.json): the 10000 sats of the code are 0.0001 BTC.
    await expect(amount.getByLabel('Amount (BTC)')).toHaveValue('0.0001');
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

  test('labels a plain Bitcoin address as on-chain while Lightning can be paid as well', async ({ page }) => {
    await openSparkWallet(page, SPARK_RUNNING, {
      config: SPARK_CHECK_ON,
      destination: {
        kind: 'bitcoinAddress',
        family: 'bitcoin',
        normalized: SEND_DESTINATION,
        blockchain: 'BitcoinRegtest',
      },
    });
    await enterDestination(page, SEND_DESTINATION, 'Address or invoice');
    // The amount opens in BTC (walletBtcAmount, on in test.json).
    await expect(page.getByTestId('passkey-send-amount').getByLabel('Amount (BTC)')).toBeVisible();
    await expect(page.getByTestId('passkey-send-on-chain')).toHaveText(
      'Bitcoin (on-chain) This payment goes to the Bitcoin network, not over Lightning.',
    );
    await shot(page, 'passkey-send-on-chain.png');
  });

  // G1 (owner decision of 2026-12-17): a BIP-21 code whose Lightning part the wallet does not pay is paid to its
  // Bitcoin address only with this labelled on-chain confirmation, never silently; wallet-api names the reason.
  test('labels the fallback to the Bitcoin address of a code with its reason, on the amount and on the review', async ({
    page,
  }) => {
    const code = `bitcoin:${SEND_DESTINATION}?lightning=lnbc1expired`;
    await openSparkWallet(page, SPARK_RUNNING, {
      config: SPARK_CHECK_ON,
      prepare: true,
      destination: {
        kind: 'bitcoinAddress',
        family: 'bitcoin',
        normalized: SEND_DESTINATION,
        blockchain: 'BitcoinRegtest',
        fallback: { from: 'lightning', reason: 'expired' },
      },
    });
    await enterDestination(page, code, 'Address or invoice');
    const amount = page.getByTestId('passkey-send-amount');
    await expect(amount.getByLabel(/Amount/)).toBeVisible();
    const note = page.getByTestId('passkey-send-fallback');
    await expect(note).toHaveAttribute('data-reason', 'expired');
    await expect(note).toHaveText(
      'On-chain, not Lightning' +
        'The Lightning invoice of this code has expired.' +
        'This payment goes to the Bitcoin address of the code, on-chain. Check the on-chain network fee before you confirm.',
    );
    await expect(page.getByTestId('passkey-send-on-chain')).toHaveCount(0);
    await shot(page, 'passkey-send-fallback-amount.png');

    await amount.getByRole('button', { name: 'BTC, switch to sats' }).click();
    await amount.getByLabel('Amount (sats)').fill(String(SEND_AMOUNT));
    await amount.getByRole('button', { name: 'Continue', exact: true }).click();
    const review = page.getByTestId('passkey-send-review');
    await expect(review).toBeVisible();
    await expect(page.getByTestId('passkey-send-review-fallback')).toHaveText(
      'On-chain, not Lightning The Lightning invoice of this code has expired.',
    );
    await expect(review.getByRole('button', { name: 'Confirm and send' })).toBeEnabled();
    await shot(page, 'passkey-send-fallback-review.png');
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
    const view = await openLightning(
      page,
      SPARK_RUNNING,
      { ...LN_OPEN, amountSats: 4200, amountSource: 'uri' },
      {},
      `bitcoin:?amount=0.000042&lightning=${LN_INVOICE_OPEN}`,
    );
    await expect(view.getByTestId('passkey-spark-send-amount-from-code')).toBeVisible();
    await expect(view.getByRole('textbox')).toHaveCount(0);
    await expect(view.getByRole('button', { name: 'Continue', exact: true })).toBeEnabled();
    await shot(page, 'passkey-lightning-amount-from-code.png');
  });

  test('notes an amount of the code that contradicts the invoice', async ({ page }) => {
    const view = await openLightning(
      page,
      SPARK_RUNNING,
      { ...LN_FIXED, uriAmountSats: 99000 },
      {},
      `bitcoin:?amount=0.00099&lightning=${LN_INVOICE}`,
    );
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

  // A payment that needs a leaf swap first: its value, what it means and the limit of one confirmation (1,000,000
  // sats) stand on the confirm step; after the yes the swap runs.
  test('shows the leaf swap a payment needs before the confirmation, then the swap that runs', async ({ page }) => {
    const view = await startLightning(page, { ...SPARK_RUNNING, send: { prepared: 'swap', swap: 'hold' } });
    const swap = page.getByTestId('passkey-spark-send-swap');
    await expect(swap.getByText('32768 sats', { exact: true })).toBeVisible();
    await expect(page.getByTestId('passkey-spark-send-swap-limit')).toContainText('1,000,000 sats');
    await expect(page.getByTestId('passkey-spark-send-fee-binding')).toBeVisible();
    await shot(page, 'passkey-lightning-confirm-swap.png');
    await view.getByRole('button', { name: 'Confirm and send', exact: true }).click();
    await expect(page.getByTestId('passkey-spark-send-swapping')).toHaveText(
      'Exchanging sats with the service provider…',
    );
    await shot(page, 'passkey-lightning-swapping.png');
  });

  test('says that a payment needing a swap above the cap cannot be made, before anything is asked', async ({
    page,
  }) => {
    await startLightning(page, { ...SPARK_RUNNING, send: 'swap-cap' });
    await expect(page.getByTestId('passkey-spark-send-failed')).toContainText(
      'the wallet would have to exchange more than 1,000,000 sats with the service provider in one step',
    );
    await expect(page.getByRole('button', { name: 'Try again', exact: true })).toHaveCount(0);
    await shot(page, 'passkey-lightning-swap-cap.png');
  });

  // Security review A1: a payment this device signed before is never signed again; only a new scan, with the warning
  // that the earlier payment may still complete.
  test('says that the device already signed the payment, and offers only a new scan', async ({ page }) => {
    await startLightning(page, { ...SPARK_RUNNING, send: 'signed-before' });
    const failed = page.getByTestId('passkey-spark-send-failed');
    await expect(failed).toHaveAttribute('data-code', 'spark-send-signed');
    await expect(failed).toContainText('This device already signed this payment, and it may still complete.');
    await expect(page.getByRole('button', { name: 'Try again', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Scan the code again', exact: true })).toBeVisible();
    await shot(page, 'passkey-lightning-signed-before.png');
  });

  test('says that the package after the swap is not the confirmed payment, with a new offer', async ({ page }) => {
    const view = await startLightning(page, { ...SPARK_RUNNING, send: { prepared: 'swap', swap: 'changed' } });
    await view.getByRole('button', { name: 'Confirm and send', exact: true }).click();
    await expect(page.getByTestId('passkey-spark-send-failed')).toContainText(
      'The payment no longer matches what you confirmed.',
    );
    await expect(page.getByRole('button', { name: 'Show the new offer', exact: true })).toBeVisible();
    await shot(page, 'passkey-lightning-swap-changed.png');
  });

  test('says why a send ended when its swap was interrupted', async ({ page }) => {
    const view = await startLightning(page, {
      ...SPARK_RUNNING,
      send: { prepared: 'sats', outcome: 'failed', errorCode: 'swap-interrupted' },
    });
    await view.getByRole('button', { name: 'Confirm and send', exact: true }).click();
    await expect(page.getByTestId('passkey-spark-send-done')).toContainText(
      'The exchange with the service provider was interrupted.',
    );
    await shot(page, 'passkey-lightning-swap-interrupted.png');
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

// Scan to pay: wallet-api answers a payment link, an LNURL-pay or a Lightning address of a listed host as `lnurlPay` or
// `lightningAddress` (here the destination fixture), and its lookup (/v1/wallet/lnurl/lookups, here the lookup
// fixture) answers what the merchant's server offers. The payment is the handbook's fixed Spark session.
// The payment page's link with the LNURL of a payment link of the local DFX API (the handbook runs as `loc`, whose
// DFX API the device asks itself, D1); wallet-api answers the pay request URL in it.
const SCAN_LINK =
  'https://dev.app.dfx.swiss/pl?lightning=LNURL1DP68GUP69UHKCMMRV9KXSMMNWSARXVPSXQHHVVF0D3H82UNVWQHHQMZLXA3RZEPEVVDDJ77J';
const SCAN_PAY_LINK = { kind: 'lnurlPay', family: 'spark', normalized: 'http://localhost:3000/v1/lnurlp/pl_7b1d9c' };
// A Lightning address of a third-party server: wallet-api only classifies it (`resolver` `device`, owner decision D2).
const SCAN_ADDRESS = {
  kind: 'lightningAddress',
  family: 'spark',
  normalized: 'https://pay.example.com/.well-known/lnurlp/alice',
  resolver: 'device',
  address: 'alice@pay.example.com',
};
const SCAN_OFFER = {
  kind: 'openCryptoPay',
  link: 'https://dev.api.dfx.swiss/v1/lnurlp/pl_7b1d9c',
  host: 'dev.api.dfx.swiss',
  linkId: 'pl_7b1d9c',
  callback: 'https://dev.api.dfx.swiss/v1/lnurlp/cb/pl_7b1d9c',
  metadata: '[["text/plain","Café Paradeplatz - CHF 15.00"]]',
  description: 'Café Paradeplatz - CHF 15.00',
  merchant: { displayName: 'Café Paradeplatz' },
  minSendableMsat: 21000000,
  maxSendableMsat: 21000000,
  fiat: { asset: 'CHF', amount: 15 },
};

function scanLookup(patch: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: '6c1f2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b',
    kind: 'lnurlPay',
    target: SCAN_OFFER.link,
    address: null,
    amountSats: null,
    seenAmountSats: null,
    status: 'pending',
    errorCode: null,
    offer: null,
    requestedAt: '2026-12-01T10:00:00.000Z',
    resolvedAt: null,
    ...patch,
  };
}

function scanFailed(errorCode: string, offer: Record<string, unknown> | null = SCAN_OFFER): Record<string, unknown> {
  return scanLookup({ status: 'failed', errorCode, offer, resolvedAt: '2026-12-01T10:00:02.000Z' });
}

test.describe('Passkey scan to pay states', () => {
  test('shows the progress while the merchant is asked for the invoice', async ({ page }) => {
    const view = await openLightning(page, SPARK_RUNNING, SCAN_PAY_LINK, { lnurl: { create: 'hold' } });
    await expect(view.getByTestId('passkey-spark-lookup-looking').getByRole('status')).toHaveText(
      'Looking up the payment request…',
    );
    await shot(page, 'passkey-scan-looking.png');
  });

  test('says when the merchant has not answered yet, with Keep waiting', async ({ page }) => {
    const view = await openLightning(page, SPARK_RUNNING, SCAN_PAY_LINK, { lnurl: { create: scanLookup() } });
    await expect(view.getByTestId('passkey-spark-lookup-slow')).toContainText(
      "The merchant's server has not answered yet.",
    );
    await expect(view.getByRole('button', { name: 'Keep waiting', exact: true })).toBeVisible();
    await shot(page, 'passkey-scan-slow.png');
  });

  test('asks the amount only for an LNURL-pay of the DFX API that leaves it open', async ({ page }) => {
    const open = scanLookup({
      status: 'amountRequired',
      offer: {
        ...SCAN_OFFER,
        kind: 'lnurlPay',
        description: 'Donation to Café Paradeplatz',
        minSendableMsat: 1000,
        maxSendableMsat: 100000000,
        fiat: undefined,
      },
    });
    const view = await openLightning(page, SPARK_RUNNING, SCAN_PAY_LINK, { lnurl: { create: open } });
    const amount = view.getByTestId('passkey-spark-lookup-amount');
    await expect(amount).toContainText('Donation to Café Paradeplatz');
    await expect(amount).toContainText('dev.api.dfx.swiss');
    await amount.getByLabel('Amount (sats)').fill('1000');
    await expect(amount.getByRole('button', { name: 'Continue', exact: true })).toBeEnabled();
    await shot(page, 'passkey-scan-amount.png');
  });

  test('says that a payment link without Lightning is not supported', async ({ page }) => {
    const view = await openLightning(page, SPARK_RUNNING, SCAN_PAY_LINK, {
      lnurl: { create: scanFailed('noLightning') },
    });
    await expect(view.getByRole('alert')).toContainText('This payment request is not supported');
    await expect(view.getByRole('alert')).toContainText('This payment link offers no Lightning payment.');
    await shot(page, 'passkey-scan-no-lightning.png');
  });

  test('says that a voucher to withdraw is not supported', async ({ page }) => {
    const view = await openLightning(page, SPARK_RUNNING, SCAN_PAY_LINK, {
      lnurl: { create: scanFailed('notPayRequest', null) },
    });
    await expect(view.getByRole('alert')).toContainText('This code is not a payment request');
    await shot(page, 'passkey-scan-withdraw.png');
  });

  const refusals: [string, string, string][] = [
    ['hostNotAllowed', 'passkey-scan-host-not-allowed.png', 'leads to a server the wallet does not pay'],
    ['expired', 'passkey-scan-expired.png', 'This payment link has expired.'],
  ];
  for (const [code, name, sentence] of refusals) {
    test(`refuses a lookup that ended with ${code}`, async ({ page }) => {
      const view = await openLightning(page, SPARK_RUNNING, SCAN_PAY_LINK, { lnurl: { create: scanFailed(code) } });
      await expect(view.getByTestId('passkey-spark-lookup-failed')).toHaveAttribute('data-code', code);
      await expect(view.getByRole('alert')).toContainText(sentence);
      await shot(page, name);
    });
  }

  test("shows wallet-api's sentence when the lookup is refused, with Try again", async ({ page }) => {
    const view = await openLightning(page, SPARK_RUNNING, SCAN_PAY_LINK, {
      lnurl: {
        create: {
          statusCode: 429,
          code: 'LnurlLookupTooMany',
          message: 'LnurlLookupTooMany',
          userMessage: 'Other payment requests are still being looked up. Please wait a moment and try again.',
          retryable: true,
        },
      },
    });
    await expect(view.getByTestId('passkey-spark-lookup-error')).toContainText('Other payment requests');
    await shot(page, 'passkey-scan-refused.png');
  });

  test('gets a new invoice after the invoice ran out, and shows when the merchant changed the amount', async ({
    page,
  }) => {
    const invoiceLookup = scanLookup({ status: 'invoice', offer: SCAN_OFFER, resolvedAt: '2026-12-01T10:00:02.000Z' });
    const view = await openLightning(page, { ...SPARK_RUNNING, send: 'lookup-expired' }, SCAN_PAY_LINK, {
      lnurl: { create: invoiceLookup, renew: scanFailed('amountChanged') },
    });
    await expect(page.getByTestId('passkey-spark-send-failed')).toHaveAttribute('data-code', 'SparkInvoiceExpired');
    await expect(view.getByRole('button', { name: 'Get a new invoice', exact: true })).toBeVisible();
    await shot(page, 'passkey-scan-invoice-expired.png');
    await view.getByRole('button', { name: 'Get a new invoice', exact: true }).click();
    await expect(view.getByRole('alert')).toContainText('The receiver changed the amount since you saw it.');
    await expect(view.getByRole('button', { name: 'Show the new amount', exact: true })).toBeVisible();
    await shot(page, 'passkey-scan-amount-changed.png');
  });

  // The merchant confirmation of what the device checked (`lnurl` of the prepared send of the handbook's session): the
  // bound description, the fiat amount and the sats, fee, total, server and the time left. The page's clock stands
  // still, so the countdown of the picture does not move.
  const confirmLookup = scanLookup({ status: 'invoice', offer: SCAN_OFFER, resolvedAt: '2026-12-01T10:00:02.000Z' });

  test('shows the merchant confirmation with the time left, and pays in the click', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-01T10:05:55.000Z'));
    const view = await openLightning(page, { ...SPARK_RUNNING, send: { prepared: 'sats' } }, SCAN_PAY_LINK, {
      lnurl: { create: confirmLookup },
    });
    await expect(view.getByTestId('passkey-spark-merchant')).toHaveText('Café Paradeplatz - CHF 15.00');
    await expect(view.getByRole('timer')).toHaveText('Valid for 4:05');
    // Security review A2: the sats first, then the fiat amount the bound invoice text names, then the scanned server.
    await expect(view.locator('dt')).toHaveText([
      'Amount (sats)',
      'Fee',
      'Total',
      'Amount in the invoice text',
      'Server',
    ]);
    await shot(page, 'passkey-scan-confirm.png');
    await view.getByRole('button', { name: 'Confirm and send', exact: true }).click();
    await expect(page.getByTestId('passkey-spark-merchant-paying')).toContainText('Paying Café Paradeplatz');
    await shot(page, 'passkey-scan-paying.png');
  });

  test('offers only a new invoice once the invoice of the confirmation has run out', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-01T10:10:30.000Z'));
    const view = await openLightning(page, { ...SPARK_RUNNING, send: { prepared: 'sats' } }, SCAN_PAY_LINK, {
      lnurl: { create: confirmLookup },
    });
    await expect(view.getByTestId('passkey-spark-merchant-expired')).toContainText('This invoice has run out.');
    await expect(view.getByRole('button', { name: 'Confirm and send', exact: true })).toHaveCount(0);
    await shot(page, 'passkey-scan-confirm-expired.png');
  });

  test('says to whom the payment was paid', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-01T10:05:55.000Z'));
    const view = await openLightning(
      page,
      { ...SPARK_RUNNING, send: { prepared: 'sats', outcome: 'published' } },
      SCAN_PAY_LINK,
      { lnurl: { create: confirmLookup } },
    );
    await view.getByRole('button', { name: 'Confirm and send', exact: true }).click();
    await expect(page.getByTestId('passkey-spark-merchant-paid')).toContainText('Paid to Café Paradeplatz');
    await shot(page, 'passkey-scan-paid.png');
  });

  // Owner decision D1: after the yes the device asks the DFX API itself for the invoice; without an answer (offline,
  // CORS) nothing is signed and the page says so.
  test('says that the device could not check the invoice itself, and signs nothing', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-01T10:05:55.000Z'));
    const view = await openLightning(
      page,
      { ...SPARK_RUNNING, send: { prepared: 'sats', unreachable: true } },
      SCAN_PAY_LINK,
      { lnurl: { create: confirmLookup } },
    );
    await view.getByRole('button', { name: 'Confirm and send', exact: true }).click();
    await expect(page.getByTestId('passkey-spark-send-failed')).toHaveAttribute('data-code', 'spark-lnurl-unreachable');
    await expect(page.getByTestId('passkey-spark-send-failed')).toContainText(
      "The wallet could not check the invoice with the receiver's server itself.",
    );
    await shot(page, 'passkey-scan-unreachable.png');
  });

  // Owner decision D2, reversed flow: a Lightning address of a third-party server. wallet-api only classifies it; the
  // device fetches the pay request and the invoice of the entered amount itself (here scripted), and the send pays
  // exactly that invoice. The confirmation names the server; there is no fiat amount and no given name.
  test('shows the pay request the device fetched from a third-party server and asks the amount', async ({ page }) => {
    const view = await openLightning(page, { ...SPARK_RUNNING, lnurl: 'answers' }, SCAN_ADDRESS);
    const amount = view.getByTestId('passkey-spark-device-amount');
    await expect(amount).toContainText('Tips for Alice');
    await expect(amount).toContainText('alice@pay.example.com');
    await expect(amount).toContainText('pay.example.com');
    await expect(amount).toContainText('It accepts 1 to 100000 sats.');
    await amount.getByLabel('Amount (sats)').fill('21000');
    await expect(amount.getByRole('button', { name: 'Continue', exact: true })).toBeEnabled();
    await shot(page, 'passkey-scan-address-amount.png');
  });

  test('confirms a Lightning address of a third-party server with its server and without a fiat amount', async ({
    page,
  }) => {
    await page.clock.setFixedTime(new Date('2026-12-01T10:05:55.000Z'));
    const view = await openLightning(
      page,
      { ...SPARK_RUNNING, lnurl: 'answers', send: { prepared: 'sats', address: true } },
      SCAN_ADDRESS,
    );
    const amount = view.getByTestId('passkey-spark-device-amount');
    await amount.getByLabel('Amount (sats)').fill('21000');
    await amount.getByRole('button', { name: 'Continue', exact: true }).click();
    await expect(view.getByTestId('passkey-spark-merchant')).toHaveText('Tips for Alice');
    await expect(view.getByText('pay.example.com', { exact: true })).toBeVisible();
    await expect(view.getByTestId('passkey-spark-merchant-name')).toHaveCount(0);
    await shot(page, 'passkey-scan-confirm-address.png');
  });

  test('says that the device could not ask a third-party server that blocks the request of the browser', async ({
    page,
  }) => {
    const view = await openLightning(page, { ...SPARK_RUNNING, lnurl: 'unreachable' }, SCAN_ADDRESS);
    await expect(view.getByTestId('passkey-spark-device-error')).toContainText(
      "The wallet could not reach the receiver's server.",
    );
    await shot(page, 'passkey-scan-address-unreachable.png');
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
  // prepared one without a request id (decline or scan the code again: the package lists a send this device holds no
  // code of without its request id).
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
    await expect(list.getByRole('button', { name: 'Scan the code again', exact: true })).toHaveCount(1);
    await expect(list).toContainText('this device does not hold the code it was started with');
    await shot(page, 'passkey-lightning-open-list.png');
  });

  // Security review A1: wallet-api lists a payment this device signed before as unsigned again; the package lists it
  // decline-only with `deviceSigned`, and the page warns that the earlier payment may still complete.
  test('warns for a payment this device signed before, and never offers to continue it', async ({ page }) => {
    const list = await openList(page, {
      ...SPARK_RUNNING,
      openSends: [openSend({ clientRequestId: null, deviceSigned: true })],
    });
    const entry = list.getByTestId('passkey-spark-open-send');
    await expect(entry).toHaveAttribute('data-device-signed', 'true');
    await expect(entry).toContainText('This device already signed this payment, and it may still complete.');
    await expect(entry.getByRole('button', { name: 'Continue this payment', exact: true })).toHaveCount(0);
    await expect(entry.getByRole('button', { name: 'Scan the code again', exact: true })).toBeVisible();
    await shot(page, 'passkey-lightning-open-signed.png');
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

  test('says that the passkey could not be verified when wallet-api refuses its answer', async ({ page }) => {
    const view = await startLightning(page, { ...SPARK_RUNNING, send: { prepared: 'sats', passkey: 'not-verified' } });
    await view.getByRole('button', { name: 'Confirm and send', exact: true }).click();
    await expect(page.getByTestId('passkey-spark-send-failed')).toContainText(
      'Your passkey could not be verified. Nothing was sent or changed.',
    );
    await shot(page, 'passkey-lightning-passkey-not-verified.png');
  });
});
