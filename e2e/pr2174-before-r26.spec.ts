import { expect, test, type Page } from '@playwright/test';
import { CHF, EUR } from './helpers/handbook-api-fixtures';
import { openWalletBuy, type BuyScenario } from './helpers/wallet-buy-fixtures';

/**
 * Before images of DFXswiss/app#2174 for the six baselines its round 26 added (390×844): /wallet/buy on develop
 * c700e45d, where the switch walletBuyFlow does not exist and the wallet page frames the app's earlier buy form. The DFX
 * API is answered by the synthetic fixtures of the pull request (helpers/wallet-buy-fixtures.ts, copied from its branch;
 * the scenarios `trading`, `signin-wait` and `signin-failed` taken over from bbcee525): placeholder bank details of
 * zeros, no real IBAN, address or mail. The amounts are those of the after baselines (100 CHF, 5 CHF for the minimum),
 * typed into the old form, which starts at 300.
 *
 * Writes pr2174-before/wallet-buy-form-eur-fees-390.png, wallet-buy-loading-details-390.png,
 * wallet-buy-min-fees-390.png, wallet-buy-trading-390.png, wallet-buy-signin-pending-390.png and
 * wallet-buy-signin-failed-390.png. Not a gate: it compares nothing.
 */

const SIZE = { width: 390, height: 844 };
const OUT = 'pr2174-before';

async function rest(page: Page): Promise<void> {
  await page.mouse.move(0, 0);
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 200)))),
  );
}

async function shot(page: Page, name: string): Promise<void> {
  await rest(page);
  await page.screenshot({ path: `${OUT}/${name}.png`, animations: 'disabled', caret: 'hide' });
}

// The quote request of the old form for `amount` (its exact payload), started before the input that asks for it.
function quoteFor(page: Page, amount: number) {
  return page.waitForRequest(
    (request) =>
      request.method() === 'PUT' &&
      new URL(request.url()).pathname === '/v1/buy/paymentInfos' &&
      Number((request.postDataJSON() as { amount?: number } | null)?.amount) === amount,
    { timeout: 60_000 },
  );
}

// The old form on /wallet/buy (no wallet-buy-form exists on this commit), its amount field visible.
async function openOldForm(page: Page, scenario: BuyScenario, loginFiat?: unknown[]) {
  await page.setViewportSize(SIZE);
  await openWalletBuy(page, scenario, { form: false, loginFiat });
  const amount = page.getByRole('spinbutton').first();
  await expect(amount).toBeVisible({ timeout: 60_000 });
  return amount;
}

// The old form's fee details. On the wallet page the form has the wallet design: its "Exchange rate" is a <details>
// whose summary opens it (WalletRateDisclosure of src/components/exchange-rate.tsx), with the fees of the offer, or,
// while there is no offer, the line that fees are shown as soon as one is available (UnavailableFeeDisclosure). Without
// the wallet design it is the collapsible of the component library, opened by its title row, not by its label. Where
// the form shows neither, nothing is opened and the image shows the form as it is.
async function openFeeDetails(page: Page): Promise<boolean> {
  const summary = page.locator('summary', { hasText: 'Exchange rate' }).first();
  if (await summary.isVisible()) {
    await summary.click();
    await expect(page.locator('details.dfx-wallet-rate-details[open]').first()).toBeVisible();
    return true;
  }
  const title = page
    .locator('label', { hasText: 'Exchange rate' })
    .first()
    .locator('xpath=following-sibling::div[1]/div[1]');
  if (!(await title.isVisible())) return false;
  await title.click();
  return true;
}

test.use({ contextOptions: { reducedMotion: 'reduce' } });
test.describe.configure({ timeout: 180_000 });

test('form-eur-fees: 100 in EUR with the fee details open', async ({ page }) => {
  // The old form offers the currencies the app loaded at its start (useBuy().currencies, filtered by `sellable`,
  // buy.screen.tsx:364). The login routes answer GET /v1/fiat with CHF only, so the dropdown would hold one item, and
  // StyledDropdown of @dfx.swiss/react-components disables itself then (`items.length <= 1 && !forceEnable`); the
  // currency list the buy routes answer later is not read again. As the after baseline, the app starts with CHF and EUR.
  const amount = await openOldForm(page, 'ok', [CHF, EUR]);
  // The currency of the old form is its dropdown next to the amount (StyledDropdown: a button showing CHF), not a
  // segment; its open list names EUR.
  await page.locator('#dropDownButton', { hasText: 'CHF' }).first().click();
  await page.getByText('EUR', { exact: true }).last().click();
  await expect(page.locator('#dropDownButton', { hasText: 'EUR' }).first()).toBeVisible();
  const quoted = quoteFor(page, 100);
  await amount.fill('100');
  await quoted;
  await expect(page.getByText('Exchange rate', { exact: true }).first()).toBeVisible({ timeout: 30_000 });
  expect(await openFeeDetails(page), 'the old form shows its fee details').toBe(true);
  await shot(page, 'wallet-buy-form-eur-fees-390');
});

test('loading-details: the offer keeps loading, the fee details opened where shown', async ({ page }) => {
  const amount = await openOldForm(page, 'loading');
  const asked = quoteFor(page, 100);
  await amount.fill('100');
  await asked;
  // While the quote gets no answer the old form shows its spinner and an exchange rate without an offer; opened, it says
  // that fees are shown as soon as an offer is available (where the form shows no disclosure, the image shows it so).
  await openFeeDetails(page);
  await shot(page, 'wallet-buy-loading-details-390');
});

test('min-fees: 5 CHF below the minimum, the fee details opened where shown', async ({ page }) => {
  const amount = await openOldForm(page, 'min');
  const asked = quoteFor(page, 5);
  await amount.fill('5');
  await asked;
  // The old form names the minimum under the amount; for a refused amount it has no offer, so its opened exchange rate
  // says that fees are shown as soon as an offer is available (where it shows no disclosure, the image shows it so).
  await rest(page);
  await openFeeDetails(page);
  await shot(page, 'wallet-buy-min-fees-390');
});

test('trading: 100 CHF of an account that may not trade', async ({ page }) => {
  const amount = await openOldForm(page, 'trading');
  const asked = quoteFor(page, 100);
  await amount.fill('100');
  await asked;
  // The old form shows its own hint for TradingNotAllowed (setKycError of src/screens/buy.screen.tsx).
  await expect(page.getByRole('heading', { name: 'Payment Information' })).toHaveCount(0);
  await shot(page, 'wallet-buy-trading-390');
});

test('signin-pending: the page while its DFX sign-in waits', async ({ page }) => {
  await page.setViewportSize(SIZE);
  await openWalletBuy(page, 'signin-wait', { form: false });
  await expect(page.getByTestId('passkey-trade-pending')).toBeVisible({ timeout: 60_000 });
  await shot(page, 'wallet-buy-signin-pending-390');
});

test('signin-failed: the page when its DFX sign-in failed', async ({ page }) => {
  await page.setViewportSize(SIZE);
  await openWalletBuy(page, 'signin-failed', { form: false });
  const failed = page.getByTestId('passkey-trade-dfx');
  await expect(failed).toContainText('DFX could not be reached', { timeout: 60_000 });
  await shot(page, 'wallet-buy-signin-failed-390');
});
