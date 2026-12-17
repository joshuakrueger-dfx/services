/**
 * Third-party LNURL servers for the Full-Stack test for Lightning (owner decision D2): a Lightning address or an
 * LNURL-pay of a host that is not on the DFX list, whose pay request and invoice the device fetches itself from the
 * browser. The servers are routes of Alice's control service (spark/images/alice, `/third/<host>/...`): every callback
 * issues a new invoice of Alice, with CORS for any origin, and without CORS for a host that starts with `nocors.`.
 *
 * The browser reaches them over the network as it would a real server: its launch arguments map both names onto
 * tls-edge (`THIRD_PARTY_RESOLVER_ARGS`), which answers them over HTTPS with the run's certificate and passes each
 * request to Alice's control service. So the browser's own CORS check decides what the app may read. (A Playwright
 * `route.fulfill` would skip that check: the answer without CORS was read by the app in a first try.) wallet-api and
 * its sync service never ask these servers.
 */
import type { Page } from '@playwright/test';

const ALICE_URL = process.env.E2E_SPARK_ALICE_URL ?? 'http://spark-alice:8080';

/** The third-party hosts of the cases: one with CORS, one without. */
export const THIRD_PARTY_HOST = 'thirdparty.e2e.test';
export const NO_CORS_HOST = 'nocors.thirdparty.e2e.test';
/**
 * Alice's merchant (Lightning address `shop@merchant.e2e.test` and a plain LNURL-pay, spark/images/alice). Since owner
 * decision D2 it is a third-party server too: only DFX API hosts are resolved by wallet-api, the device asks every
 * other server itself (with CORS, as Alice's merchant answers).
 */
export const MERCHANT_HOST = 'merchant.e2e.test';
/** Every LNURL server name the browser reaches through tls-edge. */
export const LNURL_SERVER_HOSTS: readonly string[] = [MERCHANT_HOST, THIRD_PARTY_HOST, NO_CORS_HOST];

/** Chromium launch arguments: the LNURL server names to tls-edge (images/tls-edge/nginx.conf). */
export const LNURL_SERVER_RESOLVER_ARGS: readonly string[] = [
  `--host-resolver-rules=${LNURL_SERVER_HOSTS.map((host) => `MAP ${host} tls-edge`).join(', ')}`,
];

/** Lets `page` reach the LNURL server names (the `page` fixture answers every host outside the stack with an empty page). */
export async function allowLnurlServers(page: Page): Promise<void> {
  await page.route(
    (url) => LNURL_SERVER_HOSTS.includes(url.hostname),
    (route) => route.continue(),
  );
}

/** An answer the browser got from a third-party host (`status` 0: the browser failed the request, `failure` says why). */
export type ThirdPartyRequest = { host: string; path: string; status: number; cors: boolean; failure?: string };

/**
 * Lets `page` reach the third-party hosts (the `page` fixture answers every host outside the stack with an empty
 * page) and records every answer they gave the browser: status, and whether it allowed the app's origin (CORS).
 */
export async function routeThirdParty(
  page: Page,
  hosts: readonly string[] = [THIRD_PARTY_HOST, NO_CORS_HOST],
): Promise<ThirdPartyRequest[]> {
  const seen: ThirdPartyRequest[] = [];
  await page.route(
    (url) => hosts.includes(url.hostname),
    (route) => route.continue(),
  );
  page.on('response', (response) => {
    const url = new URL(response.url());
    if (!hosts.includes(url.hostname)) return;
    seen.push({
      host: url.hostname,
      path: url.pathname,
      status: response.status(),
      cors: 'access-control-allow-origin' in response.headers(),
    });
  });
  // An answer the browser's CORS check refuses reaches the page as a failed request, not as a response.
  page.on('requestfailed', (request) => {
    const url = new URL(request.url());
    if (!hosts.includes(url.hostname)) return;
    seen.push({
      host: url.hostname,
      path: url.pathname,
      status: 0,
      cors: false,
      failure: request.failure()?.errorText,
    });
  });
  return seen;
}

/** What a third-party server itself answers for `path` (asked from the tests' process, without a browser). */
export async function thirdPartyAnswer(host: string, path: string): Promise<{ status: number; cors: boolean }> {
  const response = await fetch(`${ALICE_URL}/third/${host}${path}`);
  return { status: response.status, cors: response.headers.has('access-control-allow-origin') };
}

export type ThirdPartyInvoice = { host: string; name: string; invoice: string; msat: number };

/** The invoices the third-party servers issued, newest last. */
export async function thirdPartyInvoices(): Promise<ThirdPartyInvoice[]> {
  return (await (await fetch(`${ALICE_URL}/third/invoices`)).json()) as ThirdPartyInvoice[];
}

/** Makes the DFX proxy of wallet-api and its sync service lie for the payment link `id` (owner decision D1). */
export async function dfxProxyLie(id: string): Promise<void> {
  const response = await fetch(`${ALICE_URL}/dfx-proxy/lie`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id }),
  });
  if (!response.ok) throw new Error(`dfx-proxy/lie: HTTP ${response.status}`);
}

/** What the DFX proxy substituted, by payment link id. */
export async function dfxProxyLies(): Promise<
  Record<string, { original: string; substitute: string; msat: number }[]>
> {
  return (await (await fetch(`${ALICE_URL}/dfx-proxy/lies`)).json()) as Record<
    string,
    { original: string; substitute: string; msat: number }[]
  >;
}
