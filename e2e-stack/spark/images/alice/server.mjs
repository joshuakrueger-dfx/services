// Alice, the second Lightning node of the local Spark network, for the tests: she pays the wallet's invoice and
// issues the invoices the wallet pays. Every route runs the node's own CLI (ldk-server-cli) against Alice's node.
//   GET  /health                         200 once Alice's channel with the SSP's node carries payments
//   POST /invoice {sats?, description?, expirySeconds?}  -> {invoice}; without sats an invoice that names no
//                                        amount, without expirySeconds one that is valid for a day
//   POST /pay {invoice}                  -> the node's answer
//   GET  /balance                        -> {sats}: Alice's Lightning balance
//   GET  /payments                       -> the node's list of payments
//   GET  /totals                         -> {receivedSats, paidSats}: the sums of her succeeded payments
//   GET  /channels                       -> the node's list of channels
//   POST /decode {invoice}               -> the fields of a BOLT11 invoice
//   POST /payment {invoice}              -> {found, direction, status, sats}: the payment of that invoice
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import http from 'node:http';

const PORT = Number(process.env.PORT ?? 8080);
const CONFIG = process.env.ALICE_CONFIG ?? '/local/ldk-alice.toml';
const BASE_URL = process.env.ALICE_BASE_URL ?? 'spark-ldk-alice:3536';
const READY_FILE = process.env.LIGHTNING_READY_FILE ?? '/local/lightning-ready';

function cli(...args) {
  return new Promise((resolve, reject) => {
    execFile(
      'ldk-server-cli',
      ['--config', CONFIG, '--base-url', BASE_URL, ...args],
      { encoding: 'utf8', timeout: 60_000, maxBuffer: 16 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error) return reject(new Error(`ldk-server-cli ${args[0]}: ${(stderr || error.message).trim()}`));
        try {
          resolve(JSON.parse(stdout));
        } catch {
          reject(new Error(`ldk-server-cli ${args[0]}: no JSON answer`));
        }
      },
    );
  });
}

function json(res, status, body) {
  const text = JSON.stringify(body);
  res.writeHead(status, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(text) });
  res.end(text);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 16384) {
        reject(new Error('body too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        resolve(body === '' ? {} : JSON.parse(body));
      } catch {
        reject(new Error('body must be JSON'));
      }
    });
    req.on('error', reject);
  });
}

const pick = (object, ...keys) => keys.map((key) => object?.[key]).find((value) => value !== undefined);

http
  .createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://spark-alice');
    try {
      if (req.method === 'GET' && url.pathname === '/health') {
        return existsSync(READY_FILE)
          ? json(res, 200, { status: 'ok' })
          : json(res, 503, { status: 'the channel does not carry payments yet' });
      }
      if (req.method === 'POST' && url.pathname === '/invoice') {
        const { sats, description, expirySeconds } = await readBody(req);
        // Without `sats` the invoice names no amount: the payer chooses it.
        if (sats !== undefined && (!Number.isSafeInteger(sats) || sats <= 0)) {
          return json(res, 400, { error: 'sats must be a positive integer' });
        }
        // Without `expirySeconds` the node's default (a day); a short one for the expired-invoice cases.
        if (expirySeconds !== undefined && (!Number.isSafeInteger(expirySeconds) || expirySeconds <= 0)) {
          return json(res, 400, { error: 'expirySeconds must be a positive integer' });
        }
        const amount = sats === undefined ? [] : [`${sats * 1000}msat`];
        const expiry = expirySeconds === undefined ? [] : ['-e', String(expirySeconds)];
        const answer = await cli(
          'bolt11-receive',
          ...amount,
          '-d',
          String(description ?? 'full-stack test'),
          ...expiry,
        );
        return json(res, 200, { invoice: answer.invoice });
      }
      if (req.method === 'POST' && url.pathname === '/pay') {
        const { invoice } = await readBody(req);
        if (typeof invoice !== 'string' || !/^ln[a-z0-9]+$/.test(invoice)) {
          return json(res, 400, { error: 'invoice must be a BOLT11 invoice' });
        }
        return json(res, 200, await cli('bolt11-send', invoice));
      }
      if (req.method === 'GET' && url.pathname === '/balance') {
        const balances = await cli('get-balances');
        return json(res, 200, {
          sats: Number(pick(balances, 'total_lightning_balance_sats', 'totalLightningBalanceSats')),
        });
      }
      if (req.method === 'GET' && url.pathname === '/payments') {
        return json(res, 200, await cli('list-payments'));
      }
      // The sum of every payment her node holds as succeeded: what she received and what she paid, in sats. An
      // exact counter for "what arrived at Alice", which her channel balance is not.
      if (req.method === 'GET' && url.pathname === '/totals') {
        const payments = (await cli('list-payments', '-n', '1000000')).list ?? [];
        const sum = (direction) =>
          payments
            .filter((payment) => payment.direction === direction && payment.status === 'SUCCEEDED')
            .reduce((total, payment) => total + Number(payment.amount_msat ?? 0), 0) / 1000;
        return json(res, 200, { receivedSats: sum('INBOUND'), paidSats: sum('OUTBOUND'), payments: payments.length });
      }
      // Her channels as her node lists them: after a Lightning node was stopped and started, the tests wait here
      // until the channel with the SSP's node is usable again.
      if (req.method === 'GET' && url.pathname === '/channels') {
        return json(res, 200, await cli('list-channels'));
      }
      // What her node knows about the payment of one invoice, hers or one she paid: {found, direction, status,
      // sats}. The exact proof of what arrived: her channel balance also moves with the channel's fee rate.
      if (req.method === 'POST' && url.pathname === '/payment') {
        const { invoice } = await readBody(req);
        if (typeof invoice !== 'string' || !/^ln[a-z0-9]+$/.test(invoice)) {
          return json(res, 400, { error: 'invoice must be a BOLT11 invoice' });
        }
        const hash = (await cli('decode-invoice', invoice)).payment_hash;
        let payment;
        try {
          payment = (await cli('get-payment-details', hash)).payment;
        } catch {
          payment = undefined;
        }
        if (!payment) return json(res, 200, { found: false });
        return json(res, 200, {
          found: true,
          direction: payment.direction,
          status: payment.status,
          sats: payment.amount_msat == null ? null : Number(payment.amount_msat) / 1000,
        });
      }
      // The fields of a BOLT11 invoice as her node reads them (amount, expiry, timestamp).
      if (req.method === 'POST' && url.pathname === '/decode') {
        const { invoice } = await readBody(req);
        if (typeof invoice !== 'string' || !/^ln[a-z0-9]+$/.test(invoice)) {
          return json(res, 400, { error: 'invoice must be a BOLT11 invoice' });
        }
        return json(res, 200, await cli('decode-invoice', invoice));
      }
      json(res, 404, { error: 'not found' });
    } catch (error) {
      json(res, 502, { error: String(error instanceof Error ? error.message : error) });
    }
  })
  .listen(PORT, '0.0.0.0');
