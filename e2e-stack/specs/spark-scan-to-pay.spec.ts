/**
 * Full-Stack test for Lightning (never "E2E"), stage 2: scan to pay on the screens of the passkey wallet. Runs in the
 * project `spark-cases` of a run with the local Spark network (spark/README.md, "Scan to pay").
 *
 * Owns no route.
 *
 * The chain: a payment link with an amount, created through the local DFX API's own routes (POST /v1/paymentLink) ->
 * its QR code rendered as a PNG image -> the image played as the camera (Chromium's fake capture device,
 * fixtures/qr-camera.ts) -> the app's real camera scan path -> wallet-api's destination check -> its lookup, which the
 * sync service resolves at the local DFX API (pay request, quote, callback with the invoice) -> the merchant
 * confirmation of the app with what the device checked (merchant, fiat and sats, fee) -> the passkey -> Spark pays the
 * invoice of the DFX API -> the DFX API sees it paid and books it, and marks exactly this payment completed. The DFX
 * API's Lightning side is Alice's node (spark/patches/api-loc-lightning-node.patch): the API's own Spark wallet is
 * pinned to mainnet, and on the one local SSP its invoice would be one the SSP's node pays to itself (README).
 *
 * The Lightning address and the plain LNURL-pay are a merchant of Alice (spark/images/alice): the DFX API has no
 * Lightning-address route. Each case prints `CASE {...}` lines with the time of each step and, for a payment link,
 * the state of its payment in the DFX API at that step (`PL` facts: payment, quotes, activations, pay-ins).
 */

import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
import type { Browser, Page } from '@playwright/test';
import QRCode from 'qrcode';
import { expect, test } from './fixtures';
import { apiDelete, apiPost, apiPut } from './fixtures/api-client';
import { queryOne, queryRows } from './fixtures/db';
import { createPaymentLink, createUser } from './fixtures/factories';
import { fakeCameraArgs } from './fixtures/qr-camera';
import {
  alicePayment,
  describeRefusals,
  expectSparkBalance,
  keepWalletAwake,
  leaveSparkSend,
  newSparkWallet,
  receiveFromAlice,
  settleSparkLeaves,
  sparkSendFacts,
  type DeviceRefusal,
  type SparkWalletPage,
} from './fixtures/spark';
import { waitFor } from './fixtures/wallet-api';

// ---------------------------------------------------------------------------------------------------------------------
// The camera: a QR code rendered as a PNG image, shown to Chromium's fake capture device as the frames of a Y4M video.
// Chromium opens the file each time the page starts the camera, so each case writes its image before it opens Send.
// ---------------------------------------------------------------------------------------------------------------------

const WIDTH = 640;
const HEIGHT = 480;
const CAMERA = join(tmpdir(), `spark-scan-to-pay-${process.pid}.y4m`);

/** The gray values of a PNG (8 bits per channel, gray or RGB(A), not interlaced), as `qrcode` writes it. */
function decodePng(png: Buffer): { width: number; height: number; gray: Uint8Array } {
  let offset = 8;
  let width = 0;
  let height = 0;
  let channels = 0;
  const data: Buffer[] = [];
  while (offset < png.length) {
    const length = png.readUInt32BE(offset);
    const type = png.toString('ascii', offset + 4, offset + 8);
    const body = png.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      const [depth, colour, , , interlace] = [body[8], body[9], body[10], body[11], body[12]];
      if (depth !== 8 || interlace !== 0) throw new Error(`PNG with depth ${depth}, interlace ${interlace}`);
      channels = ({ 0: 1, 2: 3, 4: 2, 6: 4 } as Record<number, number>)[colour] ?? 0;
      if (!channels) throw new Error(`PNG colour type ${colour}`);
    } else if (type === 'IDAT') {
      data.push(body);
    }
    offset += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(data));
  const stride = width * channels;
  const pixels = new Uint8Array(height * stride);
  for (let row = 0; row < height; row += 1) {
    const filter = raw[row * (stride + 1)];
    const line = raw.subarray(row * (stride + 1) + 1, (row + 1) * (stride + 1));
    for (let i = 0; i < stride; i += 1) {
      const left = i >= channels ? pixels[row * stride + i - channels] : 0;
      const up = row > 0 ? pixels[(row - 1) * stride + i] : 0;
      const upLeft = row > 0 && i >= channels ? pixels[(row - 1) * stride + i - channels] : 0;
      let value = line[i];
      if (filter === 1) value += left;
      else if (filter === 2) value += up;
      else if (filter === 3) value += Math.floor((left + up) / 2);
      else if (filter === 4) {
        const p = left + up - upLeft;
        const [a, b, c] = [Math.abs(p - left), Math.abs(p - up), Math.abs(p - upLeft)];
        value += a <= b && a <= c ? left : b <= c ? up : upLeft;
      }
      pixels[row * stride + i] = value & 0xff;
    }
  }
  const gray = new Uint8Array(width * height);
  for (let i = 0; i < width * height; i += 1) {
    const p = i * channels;
    gray[i] = channels >= 3 ? Math.round(0.299 * pixels[p] + 0.587 * pixels[p + 1] + 0.114 * pixels[p + 2]) : pixels[p];
  }
  return { width, height, gray };
}

/** A Y4M video whose every frame shows the image in the middle of a white 640x480 frame. */
function imageVideo(image: { width: number; height: number; gray: Uint8Array } | undefined): Buffer {
  const luma = Buffer.alloc(WIDTH * HEIGHT, 0xff);
  if (image) {
    // Scaled down to fit (nearest pixel), never up.
    const scale = Math.min(1, (HEIGHT - 20) / image.height, (WIDTH - 20) / image.width);
    const w = Math.floor(image.width * scale);
    const h = Math.floor(image.height * scale);
    const left = Math.floor((WIDTH - w) / 2);
    const top = Math.floor((HEIGHT - h) / 2);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        luma[(top + y) * WIDTH + left + x] = image.gray[Math.floor(y / scale) * image.width + Math.floor(x / scale)];
      }
    }
  }
  const chroma = Buffer.alloc((WIDTH / 2) * (HEIGHT / 2) * 2, 0x80);
  const frame = Buffer.concat([Buffer.from('FRAME\n'), luma, chroma]);
  const header = Buffer.from(`YUV4MPEG2 W${WIDTH} H${HEIGHT} F10:1 Ip A1:1 C420jpeg\n`);
  return Buffer.concat([header, ...Array.from({ length: 10 }, () => frame)]);
}

/** Renders `text` as a QR code PNG image (as a merchant's screen or sticker shows it) and shows it to the camera. */
async function showOnCamera(text: string): Promise<{ pngBytes: number }> {
  const png = await QRCode.toBuffer(text, { type: 'png', errorCorrectionLevel: 'M', margin: 4, width: 420 });
  writeFileSync(CAMERA, imageVideo(decodePng(png)));
  return { pngBytes: png.length };
}

// The browser of this file starts with an empty (white) camera; every case shows its own image before it scans.
writeFileSync(CAMERA, imageVideo(undefined));
test.use({ launchOptions: { args: fakeCameraArgs(CAMERA) } });

// ---------------------------------------------------------------------------------------------------------------------
// Reporting
// ---------------------------------------------------------------------------------------------------------------------

const flat = (text: string) => text.replace(/\s+/g, ' ').trim();
const message = (error: unknown) => flat(error instanceof Error ? error.message : String(error)).slice(0, 300);

function record(name: string, step: string, values: Record<string, unknown> = {}) {
  console.log(`CASE ${JSON.stringify({ case: name, step, ...values })}`);
}

async function step<T>(
  name: string,
  stepName: string,
  run: () => Promise<T>,
  facts?: (result: T) => object | Promise<object>,
): Promise<T> {
  const started = Date.now();
  try {
    const result = await run();
    record(name, stepName, { ms: Date.now() - started, ...(facts ? await facts(result) : {}) });
    return result;
  } catch (error) {
    record(name, stepName, { ms: Date.now() - started, failed: message(error) });
    throw error;
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// The DFX API: merchant, payment link, payment and their state
// ---------------------------------------------------------------------------------------------------------------------

type PaymentLinkAnswer = {
  id: number;
  // the pay request (`http://localhost:3000/v1/lnurlp/pl_…` here) and its LNURL
  url: string;
  lnurl: string;
  payment?: { id: number; uniqueId?: string; status: string; amount: number; currency: string };
};

/**
 * The text of the link's QR code as the DFX API puts it on a merchant's sticker (OcpStickerService): the payment page
 * of the app with the link's LNURL, `<services>/pl?lightning=LNURL1…`.
 */
/** The link's own id (`pl_…`), the last part of its pay request URL. */
const uid = (link: PaymentLinkAnswer) => link.url.split('/').pop() as string;

const qrText = (link: PaymentLinkAnswer) => `http://frontend.e2e.test/pl?lightning=${link.lnurl}`;

// A payment of the cases is valid for an hour: without an expiry date the DFX API gives it its payment timeout
// (PAYMENT_TIMEOUT, 60 s), shorter than a case.
const HOUR = 60 * 60 * 1000;

type Merchant = { jwt: string; routeId: number; tag: string };

/** LNURL (LUD-01) of a URL: bech32 with the prefix `lnurl`, upper case as the DFX API writes it. */
function lnurlEncode(url: string): string {
  const CHARSET = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
  const polymod = (values: number[]) => {
    const GEN = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
    let chk = 1;
    for (const v of values) {
      const top = chk >> 25;
      chk = ((chk & 0x1ffffff) << 5) ^ v;
      for (let i = 0; i < 5; i += 1) if ((top >> i) & 1) chk ^= GEN[i];
    }
    return chk;
  };
  const hrp = 'lnurl';
  const bytes = Buffer.from(url, 'utf8');
  const words: number[] = [];
  let acc = 0;
  let bits = 0;
  for (const byte of bytes) {
    acc = (acc << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      words.push((acc >> bits) & 31);
    }
  }
  if (bits > 0) words.push((acc << (5 - bits)) & 31);
  const expanded = [...[...hrp].map((c) => c.charCodeAt(0) >> 5), 0, ...[...hrp].map((c) => c.charCodeAt(0) & 31)];
  const mod = polymod([...expanded, ...words, 0, 0, 0, 0, 0, 0]) ^ 1;
  const checksum = Array.from({ length: 6 }, (_, i) => (mod >> (5 * (5 - i))) & 31);
  return `${hrp}1${[...words, ...checksum].map((w) => CHARSET[w]).join('')}`.toUpperCase();
}

/**
 * A merchant of the local DFX API: a user with KYC level 30 and payment links allowed, and a Lightning sell route
 * whose deposit address is an LNURL of the API as its own deposit pool writes one (DepositService
 * .createLightningDeposits). The route comes from the factory's SQL (the harness's seed has no free Lightning deposit,
 * so POST /paymentLink cannot pick one); the payment link and every payment are created through the API's routes.
 */
async function newMerchant(tag: string): Promise<Merchant> {
  const user = await createUser({ tag, language: 'EN', kycLevel: 30, completePersonalData: true });
  const factory = await createPaymentLink(user.jwt, { tag: `${tag}-route`, amount: 1 });
  if (!factory.routeId) throw new Error('newMerchant: the factory created no route');
  // The factory's own link (a database row) stays unused: the cases create theirs through the API.
  await queryRows(`UPDATE payment_link SET status = 'Inactive' WHERE id = $1`, [factory.paymentLinkId]);
  const deposit = await queryOne<{ id: number; address: string }>(
    `SELECT d.id, d.address FROM deposit d JOIN deposit_route r ON r."depositId" = d.id WHERE r.id = $1`,
    [factory.routeId],
  );
  if (deposit && !deposit.address.startsWith('LNURL')) {
    const id = `${tag}${Date.now().toString(36)}`.replace(/[^a-zA-Z0-9]/g, '').slice(-16);
    await queryRows(`UPDATE deposit SET address = $1 WHERE id = $2`, [
      lnurlEncode(`http://localhost:3000/v1/lnurlp/${id}`),
      deposit.id,
    ]);
  }
  return { jwt: user.jwt, routeId: factory.routeId, tag };
}

/** POST /v1/paymentLink: a payment link of the merchant's route with a first payment of `amount` CHF. */
async function newPaymentLink(merchant: Merchant, label: string, amount: number, expiryDate?: Date) {
  return apiPost<PaymentLinkAnswer>(
    'paymentLink',
    {
      routeId: merchant.routeId,
      externalId: `${merchant.tag}-${label}-${Date.now()}`,
      label: `Full-Stack ${label}`,
      payment: {
        amount,
        currency: 'CHF',
        mode: 'Single',
        externalId: `${label}-1-${Date.now()}`,
        expiryDate: (expiryDate ?? new Date(Date.now() + HOUR)).toISOString(),
      },
    },
    { jwt: merchant.jwt },
  );
}

/** POST /v1/paymentLink/payment: a new payment of the link. */
async function newPayment(merchant: Merchant, linkId: number, amount: number) {
  return apiPost<PaymentLinkAnswer>(
    `paymentLink/payment?linkId=${linkId}`,
    {
      amount,
      currency: 'CHF',
      mode: 'Single',
      externalId: `p-${Date.now()}`,
      expiryDate: new Date(Date.now() + HOUR).toISOString(),
    },
    { jwt: merchant.jwt },
  );
}

/** DELETE /v1/paymentLink/payment: the merchant cancels the pending payment of the link. */
async function cancelPayment(merchant: Merchant, linkId: number) {
  return apiDelete<PaymentLinkAnswer>(`paymentLink/payment?linkId=${linkId}`, {
    jwt: merchant.jwt,
  });
}

type PaymentState = {
  payment: string;
  amount: number;
  quotes: { status: string }[];
  activations: { method: string; status: string; hash: string | null }[];
  payIns: { status: string | null; amount: number; txId: string }[];
};

/** The state of the newest payments of a link in the DFX API's database: payment, quotes, activations, pay-ins. */
async function linkPayments(linkUniqueId: string): Promise<(PaymentState & { id: number })[]> {
  return queryRows<PaymentState & { id: number }>(
    `SELECT p.id, p.status AS payment, p.amount,
       COALESCE((SELECT json_agg(json_build_object('status', q.status) ORDER BY q.id) FROM payment_quote q
                 WHERE q."paymentId" = p.id), '[]') AS quotes,
       COALESCE((SELECT json_agg(json_build_object('method', a.method, 'status', a.status, 'hash', a."paymentHash")
                 ORDER BY a.id) FROM payment_activation a WHERE a."paymentId" = p.id), '[]') AS activations,
       COALESCE((SELECT json_agg(json_build_object('status', c.status, 'amount', c.amount, 'txId', c."inTxId")
                 ORDER BY c.id) FROM crypto_input c WHERE c."paymentLinkPaymentId" = p.id), '[]') AS "payIns"
     FROM payment_link_payment p JOIN payment_link l ON l.id = p."linkId"
     WHERE l."uniqueId" = $1 ORDER BY p.id`,
    [linkUniqueId],
  );
}

/** The state of the link's payments as one fact of a CASE line. */
async function pl(linkUniqueId: string): Promise<{ PL: unknown }> {
  const rows = await linkPayments(linkUniqueId).catch((error) => [{ error: message(error) }]);
  return {
    PL: rows.map((row) =>
      'payment' in row
        ? {
            payment: row.payment,
            amount: Number(row.amount),
            quotes: row.quotes.map((q) => q.status),
            activations: row.activations.map((a) => `${a.method}:${a.status}`),
            payIns: row.payIns.map((c) => `${c.status}:${c.amount}`),
          }
        : row,
    ),
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// The wallet's screens
// ---------------------------------------------------------------------------------------------------------------------

/** Send from the desk: the camera opens by itself and reads the image the case showed it. */
async function scan(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Send', exact: true }).click();
}

const LOOKUP_END = [
  'passkey-spark-merchant-confirm',
  'passkey-spark-lookup-amount',
  'passkey-spark-lookup-failed',
  'passkey-spark-lookup-error',
  'passkey-spark-lookup-slow',
  'passkey-spark-send-off',
  'passkey-spark-send-failed',
];

/** What the screen shows once the scanned code was checked and looked up: its test id and text. */
async function lookupEnd(page: Page, timeout = 150_000): Promise<{ view: string; text: string; code?: string }> {
  const ends = page.getByTestId(new RegExp(`^(${LOOKUP_END.join('|')})$`));
  // A code the destination check refuses ends on the send view of the app itself (not the Lightning view).
  const refused = page.getByRole('alert');
  await expect(ends.or(refused).first()).toBeVisible({ timeout });
  if (
    await ends
      .first()
      .isVisible()
      .catch(() => false)
  ) {
    const end = ends.first();
    return {
      view: (await end.getAttribute('data-testid')) ?? '',
      text: flat(await end.innerText()),
      code: (await end.getAttribute('data-code')) ?? undefined,
    };
  }
  return { view: 'alert', text: flat(await refused.first().innerText()) };
}

type MerchantShown = { text: string; merchant: string; amountSats: number; fee: number; total: number; fiat?: string };

/** The merchant confirmation as the screen shows it. */
async function merchantShown(page: Page): Promise<MerchantShown> {
  const view = page.getByTestId('passkey-spark-merchant-confirm');
  await expect(view).toBeVisible({ timeout: 150_000 });
  // The amount, fee and total come with the prepared send.
  await expect(view.getByText(/^Fee$/)).toBeVisible({ timeout: 120_000 });
  const text = flat(await view.innerText());
  const sats = (label: string) =>
    Number((text.match(new RegExp(`${label} ([0-9][0-9'’,. ]*) sats`)) ?? [])[1]?.replace(/[^0-9]/g, ''));
  const fiat = (text.match(/Amount (CHF ?[0-9.,'’]+|[0-9.,'’]+ ?CHF)/) ?? [])[1];
  return {
    text,
    merchant: flat(await page.getByTestId('passkey-spark-merchant').innerText()),
    amountSats: sats('Amount \\(sats\\)'),
    fee: sats('Fee'),
    total: sats('Total'),
    ...(fiat ? { fiat } : {}),
  };
}

/** Confirm and send on the merchant confirmation, until the send view ends. */
async function confirmMerchant(page: Page): Promise<{ outcome: string; text: string }> {
  await page
    .getByTestId('passkey-spark-merchant-confirm')
    .getByRole('button', { name: 'Confirm and send', exact: true })
    .click();
  const done = page.getByTestId('passkey-spark-send-done');
  const failed = page.getByTestId('passkey-spark-send-failed');
  await expect(done.or(failed).first()).toBeVisible({ timeout: 240_000 });
  if (await done.isVisible()) {
    return { outcome: (await done.getAttribute('data-outcome')) ?? '', text: flat(await done.innerText()) };
  }
  return { outcome: 'failed-view', text: flat(await failed.innerText()) };
}

/** Back to the desk from whatever the send view shows. */
async function backToDesk(page: Page): Promise<void> {
  await page.keyboard.press('Escape').catch(() => undefined);
  for (const name of ['Done', 'Back']) {
    const button = page
      .getByTestId(/passkey-spark-(send-(done|failed|off)|lookup-(failed|error|amount|slow)|merchant-confirm)/)
      .getByRole('button', { name, exact: true })
      .first();
    if (await button.isVisible().catch(() => false)) {
      await button.click();
      break;
    }
  }
  await leaveSparkSend(page).catch(async () => {
    await page.goBack().catch(() => undefined);
  });
}

/** The account's sends in wallet-api since `before` rows. */
async function newSends(accountId: string, before: number) {
  return (await sparkSendFacts(accountId)).slice(before).map((send) => ({
    status: send.status,
    errorCode: send.error_code,
    amountSat: send.amount_sat,
    feeSat: send.fee_sat,
  }));
}

test.describe.configure({ mode: 'default' });

test.describe('Scan to pay, full stack: a payment link of the local DFX API, Lightning addresses and LNURL-pay', () => {
  let browser: Browser;
  let w: SparkWalletPage;
  let merchant: Merchant;
  const refusals: DeviceRefusal[] = [];
  const awake: (() => void)[] = [];

  test.beforeAll(async ({ browser: shared }) => {
    test.setTimeout(900_000);
    browser = shared;
    w = await step('scan-setup', 'wallet: new wallet with its Spark session', () =>
      newSparkWallet(browser, 'Scan payer', { refusals }),
    );
    awake.push(keepWalletAwake(w.page));
    await step('scan-setup', 'wallet: receive 200000 sats from Alice', () => receiveFromAlice(w.page, 200_000));
    await expectSparkBalance(w.page, 200_000);
    await step(
      'scan-setup',
      'wallet: leaves settled',
      () => settleSparkLeaves(w.accountId),
      (v) => ({
        leaves: v.length,
      }),
    );
    merchant = await step('scan-setup', 'DFX API: merchant with a Lightning route', () => newMerchant('scanpay'));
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
      `REFUSED-SUMMARY ${JSON.stringify({ set: 'scan-to-pay', total: described.length, byMethodJobReason: counts })}`,
    );
    await w?.context.close().catch(() => undefined);
  });

  test.afterEach(async () => {
    await backToDesk(w.page).catch(() => undefined);
  });

  test('payment link with an amount: scanned from its QR image, merchant, fiat, sats and fee shown, paid once, completed in the DFX API', async () => {
    test.setTimeout(600_000);
    const name = 'pl-pay';
    const sendsBefore = (await sparkSendFacts(w.accountId)).length;
    const link = await step(name, 'DFX API: payment link with 10.00 CHF created', () =>
      newPaymentLink(merchant, 'pay', 10),
    );
    record(name, 'created', { link: uid(link), qr: qrText(link), ...(await pl(uid(link))) });
    const image = await step(name, 'QR image of the link shown to the camera', () => showOnCamera(qrText(link)));
    record(name, 'image', image);
    await step(
      name,
      'scan: camera to the merchant confirmation',
      async () => {
        await scan(w.page);
        return lookupEnd(w.page);
      },
      async (end) => ({ view: end.view, ...(await pl(uid(link))) }),
    );
    const shown = await step(
      name,
      'merchant confirmation: amount, fee and total prepared',
      () => merchantShown(w.page),
      async (s) => ({
        merchant: s.merchant,
        fiat: s.fiat,
        amountSats: s.amountSats,
        fee: s.fee,
        total: s.total,
        ...(await pl(uid(link))),
      }),
    );
    expect(shown.merchant).toMatch(/ - CHF 10(\.00)?$/);
    expect(shown.fiat ?? shown.text).toMatch(/CHF ?10\.00|10\.00 ?CHF/);
    expect(shown.amountSats).toBeGreaterThan(0);
    expect(shown.total).toBe(shown.amountSats + shown.fee);
    const quoteInvoice = await queryOne<{ paymentRequest: string; amount: number }>(
      `SELECT a."paymentRequest", a.amount FROM payment_activation a JOIN payment_link_payment p ON p.id = a."paymentId"
       JOIN payment_link l ON l.id = p."linkId" WHERE l."uniqueId" = $1 AND a.method = 'Lightning' ORDER BY a.id DESC LIMIT 1`,
      [uid(link)],
    );
    expect(quoteInvoice, 'the DFX API issued the Lightning invoice of the quote').toBeTruthy();
    record(name, 'invoice issued', { activationBtc: Number(quoteInvoice!.amount), ...(await pl(uid(link))) });
    const end = await step(
      name,
      'confirm with the passkey until the end',
      () => confirmMerchant(w.page),
      async (e) => ({ outcome: e.outcome, text: e.text.slice(0, 160), ...(await pl(uid(link))) }),
    );
    expect(end.outcome).toBe('published');
    expect(end.text).toContain('Paid to');
    // Alice's node, the DFX API's Lightning side here, received exactly the invoice's amount.
    const received = await step(
      name,
      'the invoice of the DFX API paid at its node',
      () =>
        waitFor(
          'the invoice to be paid',
          () => alicePayment(quoteInvoice!.paymentRequest),
          (p) => p.found && p.status === 'SUCCEEDED',
          120_000,
        ),
      (p) => ({ sats: p.found ? p.sats : null }),
    );
    expect(received.found && received.sats).toBe(shown.amountSats);
    const completed = await step(
      name,
      'DFX API: payment completed',
      () =>
        waitFor(
          'the payment to be completed',
          () => linkPayments(uid(link)),
          (rows) => rows.at(-1)?.payment === 'Completed',
          180_000,
        ),
      async () => pl(uid(link)),
    );
    const payment = completed.at(-1)!;
    expect(payment.payment).toBe('Completed');
    expect(payment.payIns).toHaveLength(1);
    expect(await newSends(w.accountId, sendsBefore)).toEqual([
      expect.objectContaining({ status: 'published', amountSat: shown.amountSats }),
    ]);
  });

  test('payment link whose payment expired: nothing is offered and nothing is paid', async () => {
    test.setTimeout(400_000);
    const name = 'pl-expired';
    const sendsBefore = (await sparkSendFacts(w.accountId)).length;
    const link = await step(name, 'DFX API: payment link with 5.00 CHF, valid for 20 s', () =>
      newPaymentLink(merchant, 'expired', 5, new Date(Date.now() + 20_000)),
    );
    record(name, 'created', { link: uid(link), ...(await pl(uid(link))) });
    await step(
      name,
      'DFX API: the payment expired',
      () =>
        waitFor(
          'the payment to expire',
          () => linkPayments(uid(link)),
          (rows) => rows.at(-1)?.payment === 'Expired',
          240_000,
        ),
      async () => pl(uid(link)),
    ).catch(async () => record(name, 'still not expired after 240 s', await pl(uid(link))));
    await showOnCamera(qrText(link));
    const end = await step(
      name,
      'scan: what the screen says',
      async () => {
        await scan(w.page);
        return lookupEnd(w.page);
      },
      async (e) => ({ view: e.view, code: e.code, text: e.text.slice(0, 220), ...(await pl(uid(link))) }),
    );
    expect(['passkey-spark-lookup-failed', 'passkey-spark-lookup-error']).toContain(end.view);
    await expect(w.page.getByRole('button', { name: 'Confirm and send', exact: true })).toHaveCount(0);
    expect(await newSends(w.accountId, sendsBefore)).toEqual([]);
  });

  test('amount changed by the merchant: the new amount is shown before anything is paid, and that payment completes', async () => {
    test.setTimeout(900_000);
    const name = 'pl-amount-changed';
    const sendsBefore = (await sparkSendFacts(w.accountId)).length;
    const link = await step(name, 'DFX API: payment link with 10.00 CHF', () =>
      newPaymentLink(merchant, 'changed', 10),
    );
    await showOnCamera(qrText(link));
    await step(
      name,
      'scan: camera to the merchant confirmation',
      async () => {
        await scan(w.page);
        return lookupEnd(w.page);
      },
      async (e) => ({ view: e.view, ...(await pl(uid(link))) }),
    );
    const first = await step(
      name,
      'merchant confirmation of 10.00 CHF',
      () => merchantShown(w.page),
      async (s) => ({ amountSats: s.amountSats, fee: s.fee, fiat: s.fiat, ...(await pl(uid(link))) }),
    );
    await step(
      name,
      'merchant: cancels the payment and asks 12.50 CHF',
      async () => {
        await cancelPayment(merchant, link.id);
        return newPayment(merchant, link.id, 12.5);
      },
      async () => pl(uid(link)),
    );
    // The offer the user sees stays the one of the old quote until it runs out; then only a new invoice goes on.
    const renew = w.page
      .getByTestId('passkey-spark-merchant-confirm')
      .getByRole('button', { name: 'Get a new invoice', exact: true });
    await step(
      name,
      'the offer runs out (quote expiry of the DFX API)',
      () => expect(renew).toBeVisible({ timeout: 420_000 }),
      async () => pl(uid(link)),
    );
    await renew.click();
    const changed = await step(
      name,
      'new invoice: the screen says the amount changed',
      () => lookupEnd(w.page),
      async (e) => ({ view: e.view, code: e.code, text: e.text.slice(0, 200), ...(await pl(uid(link))) }),
    );
    expect(changed.code).toBe('amountChanged');
    expect(
      await newSends(w.accountId, sendsBefore).then((rows) => rows.filter((r) => r.status === 'published')),
    ).toEqual([]);
    await w.page.getByRole('button', { name: 'Show the new amount', exact: true }).click();
    const second = await step(
      name,
      'merchant confirmation of 12.50 CHF',
      () => merchantShown(w.page),
      async (s) => ({ amountSats: s.amountSats, fee: s.fee, fiat: s.fiat, ...(await pl(uid(link))) }),
    );
    expect(second.merchant).toMatch(/ - CHF 12\.5(0)?$/);
    expect(second.amountSats).toBeGreaterThan(first.amountSats);
    const end = await step(
      name,
      'confirm with the passkey until the end',
      () => confirmMerchant(w.page),
      async (e) => ({ outcome: e.outcome, ...(await pl(uid(link))) }),
    );
    expect(end.outcome).toBe('published');
    const rows = await step(
      name,
      'DFX API: the new payment completed, the old one cancelled',
      () =>
        waitFor(
          'the new payment to be completed',
          () => linkPayments(uid(link)),
          (r) => r.at(-1)?.payment === 'Completed',
          180_000,
        ),
      async () => pl(uid(link)),
    );
    expect(rows.map((r) => r.payment)).toEqual(['Cancelled', 'Completed']);
    expect(rows[0].payIns).toEqual([]);
    expect(await newSends(w.accountId, sendsBefore).then((r) => r.filter((s) => s.status === 'published'))).toEqual([
      expect.objectContaining({ amountSat: second.amountSats }),
    ]);
  });

  test('a payment link without Lightning: the screen says it is not supported', async () => {
    test.setTimeout(300_000);
    const name = 'pl-no-lightning';
    const sendsBefore = (await sparkSendFacts(w.accountId)).length;
    const link = await step(name, 'DFX API: payment link with 10.00 CHF', () =>
      newPaymentLink(merchant, 'nolightning', 10),
    );
    // The merchant offers the link on Ethereum only (PUT /v1/paymentLink config.blockchains, its own setting).
    await step(
      name,
      'merchant: link on Ethereum only',
      () => setLinkBlockchains(merchant, link.id, ['Ethereum']),
      async () => pl(uid(link)),
    );
    await showOnCamera(qrText(link));
    const end = await step(
      name,
      'scan: what the screen says',
      async () => {
        await scan(w.page);
        return lookupEnd(w.page);
      },
      async (e) => ({ view: e.view, code: e.code, text: e.text.slice(0, 220), ...(await pl(uid(link))) }),
    );
    expect(end.text).toContain('This payment request is not supported');
    expect(end.code).toBe('noLightning');
    expect(await newSends(w.accountId, sendsBefore)).toEqual([]);
  });

  test('a host not on the list: refused before anything is looked up, nothing paid', async () => {
    test.setTimeout(240_000);
    const name = 'host-not-listed';
    const sendsBefore = (await sparkSendFacts(w.accountId)).length;
    const code = lnurlEncode('https://shop.not-listed.e2e.test/lnurlp/plain');
    await showOnCamera(code);
    const end = await step(
      name,
      'scan: what the screen says',
      async () => {
        await scan(w.page);
        return lookupEnd(w.page);
      },
      (e) => ({ view: e.view, code: e.code, text: e.text.slice(0, 220) }),
    );
    // wallet-api refuses it in the destination check (DestinationUnsupported, reason hostNotAllowed), and the app shows
    // wallet-api's sentence for that reason, not the one of a kind of destination the wallet cannot pay yet.
    expect(end.text).toContain('This payment request leads to a server the wallet does not pay.');
    expect(end.text).not.toContain('yet');
    expect(await newSends(w.accountId, sendsBefore)).toEqual([]);
  });

  test('a Lightning address of a host not on the list: refused the same way, nothing paid', async () => {
    test.setTimeout(240_000);
    const name = 'address-not-listed';
    const sendsBefore = (await sparkSendFacts(w.accountId)).length;
    await showOnCamera('shop@not-listed.e2e.test');
    const end = await step(
      name,
      'scan: what the screen says',
      async () => {
        await scan(w.page);
        return lookupEnd(w.page);
      },
      (e) => ({ view: e.view, code: e.code, text: e.text.slice(0, 220) }),
    );
    expect(end.text).toContain('This payment request leads to a server the wallet does not pay.');
    expect(await newSends(w.accountId, sendsBefore)).toEqual([]);
  });

  test('a Lightning address (merchant stub of Alice on the list): amount asked, merchant shown, paid once', async () => {
    test.setTimeout(300_000);
    const name = 'lightning-address';
    const sendsBefore = (await sparkSendFacts(w.accountId)).length;
    await showOnCamera('shop@merchant.e2e.test');
    await step(
      name,
      'scan: the amount is asked',
      async () => {
        await scan(w.page);
        return lookupEnd(w.page);
      },
      (e) => ({ view: e.view, text: e.text.slice(0, 160) }),
    );
    const form = w.page.getByTestId('passkey-spark-lookup-amount');
    await expect(form).toBeVisible();
    await form.getByRole('textbox').fill('1500');
    await form.getByRole('button', { name: 'Continue', exact: true }).click();
    const shown = await step(
      name,
      'merchant confirmation',
      () => merchantShown(w.page),
      (s) => ({
        merchant: s.merchant,
        amountSats: s.amountSats,
        fee: s.fee,
        total: s.total,
      }),
    );
    expect(shown.merchant).toBe('Payment to shop@merchant.e2e.test');
    expect(shown.amountSats).toBe(1500);
    const end = await step(
      name,
      'confirm with the passkey until the end',
      () => confirmMerchant(w.page),
      (e) => ({ outcome: e.outcome }),
    );
    expect(end.outcome).toBe('published');
    const invoice = await lastMerchantInvoice('shop');
    const paid = await waitFor(
      'the merchant invoice to be paid',
      () => alicePayment(invoice),
      (p) => p.found && p.status === 'SUCCEEDED',
      120_000,
    );
    record(name, 'paid at the merchant', { sats: paid.found ? paid.sats : null });
    expect(paid.found && paid.sats).toBe(1500);
    expect(await newSends(w.accountId, sendsBefore)).toEqual([
      expect.objectContaining({ status: 'published', amountSat: 1500 }),
    ]);
  });

  test('a plain LNURL-pay (merchant stub of Alice on the list): amount asked, paid once', async () => {
    test.setTimeout(300_000);
    const name = 'lnurl-pay';
    const sendsBefore = (await sparkSendFacts(w.accountId)).length;
    await showOnCamera(lnurlEncode('https://merchant.e2e.test/lnurlp/plain'));
    await step(
      name,
      'scan: the amount is asked',
      async () => {
        await scan(w.page);
        return lookupEnd(w.page);
      },
      (e) => ({ view: e.view, text: e.text.slice(0, 160) }),
    );
    const form = w.page.getByTestId('passkey-spark-lookup-amount');
    await expect(form).toBeVisible();
    await form.getByRole('textbox').fill('2100');
    await form.getByRole('button', { name: 'Continue', exact: true }).click();
    const shown = await step(
      name,
      'merchant confirmation',
      () => merchantShown(w.page),
      (s) => ({
        merchant: s.merchant,
        amountSats: s.amountSats,
        fee: s.fee,
        total: s.total,
      }),
    );
    expect(shown.merchant).toBe('Coffee at the Full-Stack test shop');
    expect(shown.amountSats).toBe(2100);
    const end = await step(
      name,
      'confirm with the passkey until the end',
      () => confirmMerchant(w.page),
      (e) => ({ outcome: e.outcome }),
    );
    expect(end.outcome).toBe('published');
    const invoice = await lastMerchantInvoice('plain');
    const paid = await waitFor(
      'the merchant invoice to be paid',
      () => alicePayment(invoice),
      (p) => p.found && p.status === 'SUCCEEDED',
      120_000,
    );
    record(name, 'paid at the merchant', { sats: paid.found ? paid.sats : null });
    expect(paid.found && paid.sats).toBe(2100);
    expect(await newSends(w.accountId, sendsBefore)).toEqual([
      expect.objectContaining({ status: 'published', amountSat: 2100 }),
    ]);
  });
});

/** The newest invoice the merchant of Alice issued for `name`. */
async function lastMerchantInvoice(name: string): Promise<string> {
  const base = process.env.E2E_SPARK_ALICE_URL ?? 'http://spark-alice:8080';
  const list = (await (await fetch(`${base}/merchant/invoices`)).json()) as { name: string; invoice: string }[];
  const mine = list.filter((entry) => entry.name === name);
  if (!mine.length) throw new Error(`the merchant issued no invoice for ${name}`);
  return mine[mine.length - 1].invoice;
}

/** The merchant's own setting of the link: the blockchains it offers (PUT /v1/paymentLink?linkId=…, config). */
async function setLinkBlockchains(merchant: Merchant, linkId: number, blockchains: string[]): Promise<void> {
  await apiPut(`paymentLink?linkId=${linkId}`, { config: { blockchains } }, { jwt: merchant.jwt });
}
