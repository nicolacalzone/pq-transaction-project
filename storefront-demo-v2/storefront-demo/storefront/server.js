// Storefront — a simple store.
//
// The card is charged by Stripe (the real Node SDK against a local stripe-mock
// by default), and the money settles in the Open Bank Project sandbox. The
// point of the demo: a payment accepted by the card rail is visible in the
// merchant's store and on the bank ledger, with the money actually moving.
//
// Run from the hack-the-transaction directory:
//   npm run stripe-mock   # terminal 1, Stripe's local API on :12111
//   npm run sandbox       # terminal 2, the bank on :4010
//   npm run storefront    # terminal 3, this app on :3300

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';

import { chargeCard, createStripeClient } from './src/stripe.js';
import { Bank } from './src/bank.js';

const publicDirectory = fileURLToPath(new URL('./public/', import.meta.url));
const port = Number(process.env.STORE_PORT ?? 3300);
const stripe = createStripeClient(process.env);
const bank = new Bank(process.env);

const CATALOG = [
  { id: 'espresso', name: 'Espresso machine', priceEur: 549.0, blurb: 'Dual boiler, PID, quiet pump.' },
  { id: 'headphones', name: 'Noise-cancelling headphones', priceEur: 279.0, blurb: 'Over-ear, 40 h battery.' },
  { id: 'keyboard', name: 'Mechanical keyboard', priceEur: 129.0, blurb: '75%, hot-swap, brown switches.' },
  { id: 'watch', name: 'Aurum chronograph', priceEur: 1299.0, blurb: 'Automatic, sapphire, 100 m.' },
];

const state = { orders: [] };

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

function normalizeItems(rawItems) {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    throw Object.assign(new Error('the cart is empty'), { status: 400 });
  }
  const quantityById = new Map();
  for (const rawItem of rawItems) {
    const product = CATALOG.find((entry) => entry.id === rawItem?.id);
    if (!product) {
      throw Object.assign(new Error(`unknown product ${rawItem?.id}`), { status: 400 });
    }
    const quantity = Number(rawItem.quantity ?? 1);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10) {
      throw Object.assign(new Error(`quantity for ${product.name} must be 1–10`), { status: 400 });
    }
    quantityById.set(product.id, (quantityById.get(product.id) ?? 0) + quantity);
  }
  return [...quantityById.entries()].map(([id, quantity]) => {
    const product = CATALOG.find((entry) => entry.id === id);
    return { id, name: product.name, priceEur: product.priceEur, quantity };
  });
}

function orderStats() {
  return {
    count: state.orders.length,
    revenueEur: state.orders.reduce((sum, order) => sum + order.totalEur, 0),
  };
}

async function publicState() {
  let bankSnapshot = null;
  let bankError = null;
  try {
    bankSnapshot = await bank.snapshot();
  } catch (error) {
    bankError = error.message;
  }
  return {
    stripeMode: stripe.mode,
    stripeMockPort: stripe.port ?? null,
    products: CATALOG,
    orders: state.orders,
    stats: orderStats(),
    bank: bankSnapshot,
    bankError,
  };
}

async function handleState(response) {
  sendJson(response, 200, await publicState());
}

async function handleCheckout(request, response) {
  const body = await readJson(request);
  const items = normalizeItems(body.items);
  const totalEur = items.reduce((sum, item) => sum + item.priceEur * item.quantity, 0);
  const amountCents = Math.round(totalEur * 100);
  if (amountCents <= 0) return sendError(response, 400, 'the cart total must be positive');

  const description = items.map((item) => `${item.quantity}× ${item.name}`).join(', ');

  // Check the bank before charging the card. If Alice cannot settle, the card
  // must not be charged at all — a charged card with a failed settlement is a
  // real inconsistency, not a demo state.
  const balance = await bank.customerBalance();
  if (balance < totalEur) {
    return sendJson(response, 409, {
      error:
        `insufficient bank balance: Alice has ${balance.toFixed(2)} EUR, ` +
        `needs ${totalEur.toFixed(2)} EUR — reset the demo to recharge`,
      needsRecharge: true,
      balance,
      required: totalEur,
    });
  }

  const charge = await chargeCard({
    client: stripe.client,
    amountCents,
    currency: 'eur',
    description,
    metadata: { source: 'storefront' },
  });

  if (charge.status !== 'succeeded' || !charge.paid) {
    // No bank movement on a declined card: the card rail is the gate.
    return sendError(response, 402, `card not accepted (${charge.status})`);
  }

  const orderId = `ord_${randomUUID().slice(0, 8)}`;
  let settlement;
  try {
    settlement = await bank.settle({
      amountEur: totalEur,
      description: `Storefront ${orderId}: ${description}`,
    });
  } catch (error) {
    // The card was charged but the bank did not settle. Never hide this.
    throw new Error(
      `charge ${charge.id} succeeded for €${totalEur.toFixed(2)} but bank settlement failed: ${error.message}`,
    );
  }

  const order = {
    id: orderId,
    items,
    totalEur,
    currency: 'EUR',
    status: 'paid',
    stripeChargeId: charge.id,
    stripeStatus: charge.status,
    bankTransactionRequestId: settlement.transactionRequestId,
    createdAt: new Date().toISOString(),
  };
  state.orders.unshift(order);

  sendJson(response, 200, {
    charge: {
      id: charge.id,
      status: charge.status,
      paid: charge.paid,
      amount: charge.amount,
      currency: charge.currency,
    },
    order,
    ...(await publicState()),
  });
}

async function handleReset(response) {
  // Reseed the shared bank first, so the customer is back to the seed balance.
  await bank.resetSandbox();
  state.orders = [];
  sendJson(response, 200, await publicState());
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
  'POST /api/checkout': (request, response) => handleCheckout(request, response),
  'POST /api/reset': (request, response) => handleReset(response),
};

createServer(async (request, response) => {
  const pathname = new URL(request.url, 'http://localhost').pathname;
  try {
    const handler = routes[`${request.method} ${pathname}`];
    if (handler) return await handler(request, response);
    if (request.method === 'GET') return await serveStatic(response, pathname);
    sendError(response, 404, 'not found');
  } catch (error) {
    console.error('[storefront]', error);
    sendError(response, error.status ?? 500, error.message);
  }
}).listen(port, '127.0.0.1', () => {
  console.log(`[storefront] http://localhost:${port}`);
  console.log(`[storefront] stripe mode=${stripe.mode}${stripe.port ? ` on :${stripe.port}` : ''} · bank at ${bank.baseUrl}`);
});
