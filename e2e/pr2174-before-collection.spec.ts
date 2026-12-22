import { expect, test, type Page } from '@playwright/test';
import { openWalletBuy, type BuyScenario } from './helpers/wallet-buy-fixtures';

/**
 * Before image of DFXswiss/app#2174 for its baseline wallet-buy-transfer-collection-390 (390×844, added in round 34):
 * /wallet/buy on develop c700e45d, where the switch walletBuyFlow does not exist and the wallet page frames the app's
 * earlier buy form. The DFX API is answered by the synthetic fixtures of the pull request (helpers/wallet-buy-fixtures.ts,
 * copied from its branch; the scenario `collection` taken over from f00fed32): a verified account with its Yapeal IBAN
 * gets Bank Frick by default, and the Bank Frick answer names its remittance info, so the form offers the shared
 * collection IBAN. Placeholder bank details of zeros, no real IBAN, address or mail. The amount is that of the after
 * baseline (100 CHF), typed into the old form, which starts at 300.
 *
 * Writes pr2174-before/wallet-buy-transfer-collection-390.png. Not a gate: it compares nothing.
 *
 * Before image of the baseline wallet-buy-personal-iban-unrecognized-390 (390×844, added in round 39): the link
 * /buy?personal-iban=unknown in the old form, opened as the wallet frames it (/wallet/buy?personal-iban=unknown, the
 * same BuyScreen and its usePersonalIbanSelection), scenario `ok`. The old form names the provider as not recognized and
 * offers "Continue without personal IBAN" (src/screens/buy.screen.tsx of c700e45d). Writes
 * pr2174-before/wallet-buy-personal-iban-unrecognized-390.png.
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

// The old form on /wallet/buy (no wallet-buy-form exists on this commit), its amount field visible.
async function openOldForm(page: Page, scenario: BuyScenario, search?: string) {
  await page.setViewportSize(SIZE);
  await openWalletBuy(page, scenario, { form: false, search });
  const amount = page.getByRole('spinbutton').first();
  await expect(amount).toBeVisible({ timeout: 60_000 });
  return amount;
}

test.use({ contextOptions: { reducedMotion: 'reduce' } });
test.describe.configure({ timeout: 180_000 });

test('transfer-collection: 100 CHF to the personal Bank Frick IBAN, switched to the collection IBAN', async ({
  page,
}) => {
  const amount = await openOldForm(page, 'collection');
  await amount.fill('100');

  // The payment details of the personal Bank Frick IBAN (LI0000000000000000000 of the fixture), with its remittance info.
  const info = page.getByRole('heading', { name: 'Payment Information' });
  await expect(info).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(/LI00\s?0000/).first()).toBeVisible({ timeout: 30_000 });

  // The IBAN switch of the old form (PaymentInformationContent of src/components/payment/payment-info-buy.tsx): its
  // first target is the collection IBAN. Without it this is no before image of the collection IBAN: the case fails.
  const toCollection = page.getByRole('button', { name: 'Show collection IBAN' });
  expect(
    await toCollection.count(),
    'the old form offers no "Show collection IBAN" for this answer, so there is no before image of the collection IBAN',
  ).toBeGreaterThan(0);
  await toCollection.first().click();

  // The CHF collection IBAN LI32088110105923K000C (FRICK_COLLECTION_IBANS of src/util/personal-iban.ts) stands.
  await expect(page.getByText(/LI32\s?0881/).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/LI00\s?0000/)).toHaveCount(0);
  await info.scrollIntoViewIfNeeded();
  await shot(page, 'wallet-buy-transfer-collection-390');
});

test('personal-iban-unrecognized: the link ?personal-iban=unknown in the old form', async ({ page }) => {
  await openOldForm(page, 'ok', '?personal-iban=unknown');

  // The notice of the old form and its way on (isUnrecognizedBlocked of src/screens/buy.screen.tsx). Without them this
  // is no before image of the unrecognized provider: the case fails.
  await expect(page.getByText('The requested personal IBAN provider is not recognized.')).toBeVisible({
    timeout: 60_000,
  });
  const onward = page.getByRole('button', { name: 'Continue without personal IBAN' });
  await expect(onward).toBeVisible({ timeout: 30_000 });
  await onward.scrollIntoViewIfNeeded();
  await shot(page, 'wallet-buy-personal-iban-unrecognized-390');
});
