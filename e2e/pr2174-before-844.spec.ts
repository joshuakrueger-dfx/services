import { expect, test, type Page } from '@playwright/test';
import { openWalletBuy } from './helpers/wallet-buy-fixtures';

/**
 * Before images of DFXswiss/app#2174 for its two baselines held across (844×390): /wallet/buy on develop c700e45d,
 * where the switch walletBuyFlow does not exist and the wallet page frames the app's earlier buy form. The DFX API is
 * answered by the synthetic fixtures of the pull request (helpers/wallet-buy-fixtures.ts, copied from its branch,
 * scenario `ok`): placeholder bank details of zeros, no real IBAN, address or mail. 100 CHF are typed into the old
 * form, which then shows its Payment Information; the images show it as text and as the CHF QR code, each scrolled into
 * the window, as the 390 before images of this branch do.
 *
 * Writes pr2174-before/wallet-buy-transfer-844.png and pr2174-before/wallet-buy-transfer-qr-844.png. Not a gate: it
 * compares nothing.
 */

const SIZE = { width: 844, height: 390 };
const OUT = 'pr2174-before';

async function rest(page: Page): Promise<void> {
  await page.mouse.move(0, 0);
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 200)))),
  );
}

test.use({ contextOptions: { reducedMotion: 'reduce' } });
test.describe.configure({ timeout: 180_000 });

test('before images of the transfer held across (844x390)', async ({ page }) => {
  await page.setViewportSize(SIZE);
  // The old form: no wallet-buy-form exists on this commit.
  await openWalletBuy(page, 'ok', { form: false });

  const amount = page.getByRole('spinbutton').first();
  await expect(amount).toBeVisible({ timeout: 60_000 });
  await amount.fill('100');

  const info = page.getByRole('heading', { name: 'Payment Information' });
  await expect(info).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText('CH00 0000 0000 0000 0000 0').first()).toBeVisible({ timeout: 30_000 });

  // As text.
  await info.scrollIntoViewIfNeeded();
  await rest(page);
  await page.screenshot({ path: `${OUT}/wallet-buy-transfer-844.png`, animations: 'disabled', caret: 'hide' });

  // As the QR code of the CHF quote (the API's Swiss QR bill).
  await page.getByText('QR Code', { exact: true }).click();
  const bill = page.getByRole('img', { name: 'Swiss QR Bill' });
  await expect(bill).toBeVisible({ timeout: 30_000 });
  await bill.scrollIntoViewIfNeeded();
  await rest(page);
  await page.screenshot({ path: `${OUT}/wallet-buy-transfer-qr-844.png`, animations: 'disabled', caret: 'hide' });
});
