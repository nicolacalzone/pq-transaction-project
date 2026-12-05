// Seal Lab — sample app.
//
// A payment is an instruction with a seal. This app runs a real (sandbox)
// payment through the Open Bank Project rail, then shows what happens when the
// seal — an RS256 JWT — can be forged because its modulus can be factored.
// Switch the seal to ES256 and the same forgery is rejected.
//
// Run from the hack-the-transaction directory:
//   npm run sandbox      # terminal 1, the bank on :4010
//   npm run seal-lab     # terminal 2, this app on :3200
//
// The RSA key is an 80-bit toy. It exists to be broken. Never use it for real.

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';

import { createSeal, generateEs256Key, generateToyRsaKey } from './src/seal.js';
import { verifyInstruction } from './src/merchant.js';
import { Bank } from './src/bank.js';

const publicDirectory = fileURLToPath(new URL('./public/', import.meta.url));
const port = Number(process.env.SEAL_LAB_PORT ?? 3200);
const bank = new Bank(process.env);

const CATALOG = [
  { id: 'ORD-1001', name: 'Mechanical keyboard', priceEur: 129.0 },
  { id: 'ORD-1002', name: 'Noise-cancelling headphones', priceEur: 279.0 },
  { id: 'ORD-1003', name: 'Espresso machine', priceEur: 549.0 },
  { id: 'ORD-0421', name: 'Aurum chronograph watch', priceEur: 250.0 },
];

const rsaKey = generateToyRsaKey(80);
const ecKey = generateEs256Key();

const state = {
  mode: 'rs256',
  orders: CATALOG.map((item) => ({ ...item, status: 'awaiting-payment', settledBy: null })),
  ledger: [],
  audit: [],
  usedIdentifiers: new Set(),
};

function trustedKeysFor(mode) {
  if (mode === 'rs256') return [rsaKey.publicJwk];
  if (mode === 'es256') return [ecKey.publicJwk];
  return [rsaKey.publicJwk, ecKey.publicJwk];
}

function activeKeyFor(mode) {
  return mode === 'es256' ? ecKey : rsaKey;
}

function record(event, detail) {
  state.audit.unshift({ at: new Date().toISOString(), event, detail });
  state.audit = state.audit.slice(0, 60);
}

function instructionClaims(order) {
  return {
    iss: 'etri-bank',
    aud: 'acme-store',
    sub: 'alice.etri',
    order_id: order.id,
    amount_eur: order.priceEur,
    currency: 'EUR',
    status: 'succeeded',
    jti: randomUUID(),
  };
}

async function readBalances() {
  try {
    return { balances: await bank.balances(), balancesError: null };
  } catch (error) {
    return { balances: null, balancesError: error.message };
  }
}

async function publicState() {
  const { balances, balancesError } = await readBalances();
  return {
    mode: state.mode,
    publishedRsaKey: rsaKey.publicJwk,
    trustedKeys: trustedKeysFor(state.mode),
    orders: state.orders,
    ledger: state.ledger,
    audit: state.audit,
    balances,
    balancesError,
    catalog: CATALOG,
    sandboxUrl: bank.baseUrl,
  };
}

// --- request handlers -------------------------------------------------------

async function handleState(response) {
  sendJson(response, 200, await publicState());
}

async function handlePay(request, response) {
  const body = await readJson(request);
  const order = state.orders.find((entry) => entry.id === body.orderId);
  if (!order) return sendError(response, 404, 'order not found');
  if (order.status !== 'awaiting-payment') {
    return sendError(response, 409, `order is already ${order.status}`);
  }

  const payment = await bank.pay({ amount: order.priceEur, description: order.name });

  const token = createSeal({
    algorithm: state.mode === 'rs256' ? 'RS256' : state.mode === 'es256' ? 'ES256' : 'HYBRID',
    key: activeKeyFor(state.mode),
    keys: [rsaKey, ecKey],
    claims: instructionClaims(order),
  });

  const verification = verifyInstruction(token, {
    mode: state.mode,
    trustedKeys: trustedKeysFor(state.mode),
    orders: state.orders,
    usedIdentifiers: state.usedIdentifiers,
  });
  if (!verification.accepted) {
    // A genuine payment that the merchant cannot verify is a bug, not a demo.
    throw new Error(`genuine payment failed verification: ${verification.reason}`);
  }

  state.usedIdentifiers.add(verification.payload.jti);
  order.status = 'shipped';
  order.settledBy = 'real';
  state.ledger.unshift({
    at: new Date().toISOString(),
    origin: 'real',
    orderId: order.id,
    amountEur: order.priceEur,
    moneyMoved: true,
    accepted: true,
    reason: 'genuine payment, genuine seal',
    transactionRequestId: payment.transactionRequestId,
  });
  record('PAYMENT_SETTLED', `${order.id} paid €${order.priceEur.toFixed(2)}; OTP ${payment.challengeAnswered ? 'answered' : 'not needed'}`);

  sendJson(response, 200, {
    token,
    verification,
    payment,
    order,
    ...(await publicState()),
  });
}

async function handleAttack(request, response) {
  const body = await readJson(request);
  const order = state.orders.find((entry) => entry.id === body.orderId);
  if (!order) return sendError(response, 404, 'order not found');

  const verification = verifyInstruction(body.token, {
    mode: state.mode,
    trustedKeys: trustedKeysFor(state.mode),
    orders: state.orders,
    usedIdentifiers: state.usedIdentifiers,
  });

  let moneyMoved = false;
  if (verification.accepted) {
    state.usedIdentifiers.add(verification.payload.jti);
    order.status = 'shipped';
    order.settledBy = 'forged';
    moneyMoved = false;
  }

  state.ledger.unshift({
    at: new Date().toISOString(),
    origin: 'forged',
    orderId: order.id,
    amountEur: order.priceEur,
    moneyMoved,
    accepted: verification.accepted,
    reason: verification.reason,
  });
  record(
    verification.accepted ? 'FORGED_SEAL_ACCEPTED' : 'FORGED_SEAL_REJECTED',
    `${order.id} — ${verification.reason}`,
  );

  sendJson(response, 200, { verification, order, ...(await publicState()) });
}

async function handleMode(request, response) {
  const body = await readJson(request);
  if (body.mode !== 'rs256' && body.mode !== 'hybrid' && body.mode !== 'es256') {
    return sendError(response, 400, 'mode must be rs256, hybrid or es256');
  }
  state.mode = body.mode;
  record('SEAL_ALGORITHM_CHANGED', `merchant policy and bank seal now use ${body.mode.toUpperCase()}`);
  sendJson(response, 200, await publicState());
}

async function handleReset(response) {
  // Reseed the shared OBP sandbox first, so Alice is back to €2,500 and the
  // merchant to €500. If the bank is unreachable, fail loudly rather than
  // reporting a reset that did not recharge the accounts.
  await bank.resetSandbox();
  state.mode = 'rs256';
  state.orders = CATALOG.map((item) => ({ ...item, status: 'awaiting-payment', settledBy: null }));
  state.ledger = [];
  state.audit = [];
  state.usedIdentifiers.clear();
  record('RESET', 'orders, ledger and replay cache reset; bank reseeded to €2,500 / €500');
  sendJson(response, 200, await publicState());
}

// --- plumbing ---------------------------------------------------------------

function sendJson(response, status, payload) {
  const body = JSON.stringify(payload);
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  response.end(body);
}

function sendError(response, status, message) {
  sendJson(response, status, { error: message });
}

async function readJson(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString('utf8');
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw Object.assign(new Error('request body is not valid JSON'), { status: 400 });
  }
}

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
};

async function serveStatic(response, pathname) {
  const relative = pathname === '/' ? 'index.html' : pathname.slice(1);
  const resolved = normalize(join(publicDirectory, relative));
  const root = publicDirectory.endsWith(sep) ? publicDirectory : publicDirectory + sep;
  if (!resolved.startsWith(root)) {
    response.writeHead(403).end('forbidden');
    return;
  }
  try {
    const content = await readFile(resolved);
    response.writeHead(200, { 'Content-Type': mimeTypes[extname(resolved)] ?? 'application/octet-stream' });
    response.end(content);
  } catch {
    response.writeHead(404).end('not found');
  }
}

const routes = {
  'GET /api/state': (request, response) => handleState(response),
  'POST /api/pay': (request, response) => handlePay(request, response),
  'POST /api/attack': (request, response) => handleAttack(request, response),
  'POST /api/mode': (request, response) => handleMode(request, response),
  'POST /api/reset': (request, response) => handleReset(response),
};

createServer(async (request, response) => {
  const pathname = new URL(request.url, 'http://localhost').pathname;
  try {
    if (request.method === 'GET' && pathname === '/.well-known/jwks.json') {
      return sendJson(response, 200, { keys: trustedKeysFor(state.mode) });
    }
    const handler = routes[`${request.method} ${pathname}`];
    if (handler) return await handler(request, response);
    if (request.method === 'GET') return await serveStatic(response, pathname);
    sendError(response, 404, 'not found');
  } catch (error) {
    console.error('[seal-lab]', error);
    sendError(response, error.status ?? 500, error.message);
  }
}).listen(port, '127.0.0.1', () => {
  console.log(`[seal-lab] http://localhost:${port}`);
  console.log(`[seal-lab] bank at ${bank.baseUrl} · seal RS256 · toy modulus ${rsaKey.modulusBits} bits`);
});
