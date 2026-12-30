import { test, type Locator } from '@playwright/test';

/**
 * For a spec file that has a private key or recovery words on the page: Playwright keeps nothing of its pages, also when
 * a test fails. No trace, no video, no screenshot and no page snapshot (error-context.md, which has only this variable;
 * `trace` belongs to the worker, so these files run in workers of their own and no other file loses its snapshot).
 * Call it once at the top level of the file. secrets.unit.spec.ts finds a file without it.
 */
export function keepSecretsOutOfArtifacts(): void {
  test.use({ trace: 'off', video: 'off', screenshot: 'off' });
  test.beforeAll(() => {
    process.env.PLAYWRIGHT_NO_COPY_PROMPT = '1';
  });
}

/**
 * Enters a key or recovery words without the text in the report: `fill` writes it into the title of its step and into the
 * call log of a failure.
 */
export async function fillSecret(field: Locator, secret: string): Promise<void> {
  await field.click();
  await field.evaluate((element, text) => {
    const input = element as HTMLInputElement | HTMLTextAreaElement;
    // The setter of the element itself: React listens to it only through the event that follows.
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value')?.set?.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, secret);
}
