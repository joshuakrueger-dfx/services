// Stand-in for front-api and the DFX API in the reduced Full-Stack run. NOT part of the chain under test.
//
// The app has one API address. Below /v1/wallet/ it talks to wallet-api (front-api forwards that path unchanged in
// every environment); everything else is the DFX API, which is a private repository this run cannot start. So:
//   :3000  /v1/wallet/*  -> wallet-api (127.0.0.1:3100), byte for byte, as front-api's wallet link does
//          anything else -> an empty answer with CORS headers, and the path is logged (what the app shell asked for)
//   :3001  the app's production build as static files, with the single-page fallback
// What this leaves untested: front-api itself and every DFX API route.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const WALLET_API = { hostname: '127.0.0.1', port: 3100 };
const BUILD = process.env.APP_BUILD ?? '/root/fs/app/build';
const LOG = process.env.STANDIN_LOG ?? '/root/fs/run/standin.log';
const agent = new http.Agent({ keepAlive: false });
const seen = new Map();

function note(line) {
  fs.appendFileSync(LOG, `${new Date().toISOString()} ${line}\n`);
}

http
  .createServer((req, res) => {
    if (req.url.startsWith('/v1/wallet/') || req.url === '/v1/wallet') {
      const proxied = http.request(
        { ...WALLET_API, agent, method: req.method, path: req.url, headers: req.headers },
        (answer) => {
          res.writeHead(answer.statusCode ?? 502, answer.rawHeaders);
          answer.pipe(res);
        },
      );
      proxied.on('error', () => res.socket?.destroy());
      req.pipe(proxied);
      return;
    }
    const key = `${req.method} ${req.url.split('?')[0]}`;
    seen.set(key, (seen.get(key) ?? 0) + 1);
    if (seen.get(key) === 1) note(`not wallet-api: ${key}`);
    const cors = {
      'access-control-allow-origin': req.headers.origin ?? '*',
      'access-control-allow-credentials': 'true',
      'access-control-allow-headers': req.headers['access-control-request-headers'] ?? '*',
      'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    };
    if (req.method === 'OPTIONS') {
      res.writeHead(204, cors);
      res.end();
      return;
    }
    // The five public routes the app shell reads when it starts get the smallest answer it starts with; everything
    // else is "not found". No DFX feature works in this run.
    const route = req.url.split('?')[0];
    const START = {
      '/v1/language': [{ id: 1, symbol: 'EN', name: 'English', foreignName: 'English', enable: true }],
      '/v1/fiat': ['CHF', 'EUR', 'USD'].map((name, index) => ({ id: index + 1, name, buyable: true, sellable: true, cardBuyable: false, cardSellable: false, instantBuyable: false, instantSellable: false })),
      '/v1/country': [{ id: 1, symbol: 'CH', name: 'Switzerland', foreignName: 'Schweiz', locationAllowed: true, kycAllowed: true, nationalityAllowed: true, bankAllowed: true, cardAllowed: true }],
      '/v1/asset': [],
      '/v1/setting/infoBanner': null,
    };
    const known = Object.prototype.hasOwnProperty.call(START, route);
    res.writeHead(known ? 200 : 404, { ...cors, 'content-type': 'application/json' });
    res.end(known ? JSON.stringify(START[route]) : JSON.stringify({ statusCode: 404, message: 'Not part of this run' }));
  })
  .listen(3000, '127.0.0.1');

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };

http
  .createServer((req, res) => {
    const clean = decodeURIComponent(req.url.split('?')[0]);
    let file = path.join(BUILD, path.normalize(clean));
    if (!file.startsWith(BUILD) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(BUILD, 'index.html');
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  })
  .listen(3001, '127.0.0.1');

note('stand-in up: 3000 (API address), 3001 (app)');
