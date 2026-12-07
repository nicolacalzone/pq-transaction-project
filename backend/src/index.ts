import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { authz, isSigningAlg, type ApprovedBy } from './authz/index.js';
import { config, repoRoot } from './config.js';
import { payments, PaymentsError, type AccountRef, type PaymentRequest } from './payments/index.js';
import { createStorefront } from './storefront.js';

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '32kb' }));

// ---- input validation ------------------------------------------------------

const ID_RE = /^[A-Za-z0-9._:@-]{1,128}$/;
const AMOUNT_RE = /^\d{1,9}(\.\d{1,2})?$/;
const CURRENCY_RE = /^[A-Z]{3}$/;

function bad(message: string): never {
  throw new PaymentsError(400, 'INVALID_INPUT', message);
}

function id(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value) bad(`${field} is missing`);
  if (!ID_RE.test(value)) {
    bad(`${field} "${value.slice(0, 40)}" is not a valid ID: use letters, digits and . _ - : @ only (no spaces), e.g. test-bank`);
  }
  return value;
}

/** Signs the payment authorization once a payment completes. Never fails the payment itself. */
function authorize(request: PaymentRequest, approvedBy: ApprovedBy) {
  if (request.status !== 'COMPLETED') return;
  try {
    authz.issue(request, approvedBy, payments.name);
  } catch (err) {
    console.error('Could not issue the payment authorization:', err);
  }
}

function accountRef(req: Request): AccountRef {
  return { bankId: id(req.params.bankId, 'bankId'), accountId: id(req.params.accountId, 'accountId') };
}

// ---- routes ----------------------------------------------------------------

app.get('/api/status', (_req, res) => {
  res.json({
    backend: payments.name,
    host: payments.name === 'obp' ? config.obp.host : null,
    apiVersion: payments.name === 'obp' ? config.obp.apiVersion : null,
  });
});

app.get('/api/banks', async (_req, res) => {
  res.json(await payments.listBanks());
});

app.get('/api/accounts', async (_req, res) => {
  res.json(await payments.listAccounts());
});

app.get('/api/accounts/:bankId/:accountId/transactions', async (req, res) => {
  res.json(await payments.listTransactions(accountRef(req)));
});

app.get('/api/accounts/:bankId/:accountId/payments', async (req, res) => {
  res.json(await payments.listPaymentRequests(accountRef(req)));
});

app.post('/api/accounts/:bankId/:accountId/payments', async (req, res) => {
  const from = accountRef(req);
  const body = req.body ?? {};
  const amount = typeof body.amount === 'string' ? body.amount.trim() : '';
  if (!AMOUNT_RE.test(amount) || Number(amount) <= 0) bad('amount must be a positive number with at most 2 decimals');
  const currency = typeof body.currency === 'string' ? body.currency.trim().toUpperCase() : '';
  if (!CURRENCY_RE.test(currency)) bad('currency must be a 3-letter ISO code');
  const description = typeof body.description === 'string' ? body.description.trim().slice(0, 500) : '';

  const result = await payments.createPayment({
    from,
    to: { bankId: id(body.toBankId, 'toBankId'), accountId: id(body.toAccountId, 'toAccountId') },
    value: { currency, amount },
    description: description || 'Payment',
  });
  authorize(result, 'auto');
  res.status(201).json(result);
});

app.post('/api/accounts/:bankId/:accountId/payments/:requestId/challenge', async (req, res) => {
  const ref = accountRef(req);
  const body = req.body ?? {};
  const answer = typeof body.answer === 'string' ? body.answer.trim() : '';
  if (!answer || answer.length > 32) bad('answer is required');
  const result = await payments.answerChallenge({
    ...ref,
    requestId: id(req.params.requestId, 'requestId'),
    challengeId: id(body.challengeId, 'challengeId'),
    answer,
  });
  authorize(result, 'otp');
  res.json(result);
});

// ---- payment authorizations (signed JWTs) and the signing policy ---------------

app.get('/api/authorizations', (_req, res) => {
  res.json(authz.list(50));
});

const storefront = createStorefront(config.storefront, payments);
app.use('/api/shop', storefront.routers.shop);
app.use('/api/merchant', storefront.routers.merchant);
app.use('/api/bank', storefront.routers.bank);
app.use('/api/demo', storefront.routers.demo);
app.get('/.well-known/jwks.json', (_req, res) => {
  res.json(storefront.bank.jwks());
});

app.get('/api/jwks', (_req, res) => {
  res.json(authz.jwks());
});

app.get('/api/crypto-policy', (_req, res) => {
  res.json(authz.getPolicy());
});

app.put('/api/crypto-policy', (req, res) => {
  const active = (req.body ?? {}).active;
  if (!isSigningAlg(active)) bad(`active must be one of: ${authz.getPolicy().available.join(', ')}`);
  res.json(authz.setPolicy(active));
});

app.use('/api', (_req, res) => {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Unknown API route' } });
});

// Serve the built frontend if present (npm run build), so the demo can run as one process.
const frontendDist = path.join(repoRoot, 'frontend', 'dist');
if (fs.existsSync(frontendDist)) {
  app.use(express.static(frontendDist));
  app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(frontendDist, 'index.html')));
}

// ---- errors ----------------------------------------------------------------

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof PaymentsError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message } });
    return;
  }
  if (err instanceof SyntaxError) {
    res.status(400).json({ error: { code: 'INVALID_JSON', message: 'Request body is not valid JSON' } });
    return;
  }
  console.error(err);
  res.status(500).json({ error: { code: 'INTERNAL', message: 'Unexpected server error' } });
});

app.listen(config.port, '127.0.0.1', () => {
  const target = payments.name === 'obp' ? `OBP sandbox ${config.obp.host} (${config.obp.apiVersion})` : `mock bank (SQLite ${config.mock.dbPath})`;
  console.log(`Backend on http://localhost:${config.port}, payments via ${target}`);
});
