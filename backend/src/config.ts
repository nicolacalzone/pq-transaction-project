import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config as loadEnv } from 'dotenv';

// The .env file lives at the repo root (shared with scripts/). Both src/ and dist/
// sit two levels below it.
const here = path.dirname(fileURLToPath(import.meta.url));
export const repoRoot = path.resolve(here, '../..');
loadEnv({ path: path.join(repoRoot, '.env'), quiet: true });

function env(name: string, fallback = ''): string {
  return (process.env[name] ?? fallback).trim();
}

function envNumber(name: string, fallback: number): number {
  const raw = env(name);
  const value = Number(raw);
  return raw && Number.isFinite(value) ? value : fallback;
}

function dbPath(value: string): string {
  return value === ':memory:' ? value : path.resolve(repoRoot, value);
}

function accountRef(value: string): { bankId: string; accountId: string } {
  const [bankId, accountId] = value.split('/');
  if (!bankId || !accountId) throw new Error(`Account "${value}" must look like bankId/accountId`);
  return { bankId, accountId };
}

export type PaymentsBackend = 'obp' | 'mock';

const backend = env('PAYMENTS_BACKEND', 'obp').toLowerCase();
if (backend !== 'obp' && backend !== 'mock') {
  throw new Error(`PAYMENTS_BACKEND must be "obp" or "mock", got "${backend}"`);
}

export const config = {
  port: envNumber('BACKEND_PORT', 4000),
  paymentsBackend: backend as PaymentsBackend,
  obp: {
    host: env('OBP_HOST', 'https://apisandbox.openbankproject.com').replace(/\/+$/, ''),
    apiVersion: env('OBP_API_VERSION', 'v5.1.0'),
    viewId: env('OBP_VIEW_ID', 'owner'),
    username: env('OBP_USERNAME'),
    password: env('OBP_PASSWORD'),
    consumerKey: env('OBP_CONSUMER_KEY'),
    token: env('OBP_TOKEN'),
    timeoutMs: envNumber('OBP_TIMEOUT_MS', 15000),
  },
  mock: {
    // Payments at or above this amount need an OTP, like the sandbox challenge threshold.
    challengeThreshold: envNumber('MOCK_CHALLENGE_THRESHOLD', 100),
    latencyMs: envNumber('MOCK_LATENCY_MS', 250),
    // SQLite file holding the mock bank's state; relative paths are from the repo root.
    dbPath: dbPath(env('MOCK_DB_PATH', 'data/mock-bank.sqlite')),
  },
  storefront: {
    rsaModulusBits: Math.min(Math.max(envNumber('SEAL_RSA_BITS', 80), 64), 128),
    initialMode: env('SEAL_MODE', 'classical'),
    initialPqAlgorithm: env('SEAL_PQ_ALG', 'ML-DSA-65'),
    customerAccount: accountRef(env('SHOP_CUSTOMER_ACCOUNT', 'dystopia-bank/giulia-current')),
    merchantAccount: accountRef(env('SHOP_MERCHANT_ACCOUNT', 'merchant-bank/brainrot-bazaar')),
    receiptTtlSeconds: envNumber('RECEIPT_TTL_SECONDS', 300),
    clockSkewSeconds: envNumber('RECEIPT_CLOCK_SKEW_SECONDS', 60),
    issuer: env('RECEIPT_ISSUER', 'dystopia-bank'),
    audience: env('RECEIPT_AUDIENCE', 'brainrot.store'),
    maxQuantity: envNumber('SHOP_MAX_QUANTITY', 10),
  },
  authz: {
    // Signing keys, the active signing policy and issued payment-authorization tokens.
    dbPath: dbPath(env('AUTHZ_DB_PATH', 'data/authz.sqlite')),
    // Algorithm used until someone switches it from the token panel: RS256 | ML-DSA-65.
    defaultAlg: env('AUTHZ_DEFAULT_ALG', 'RS256') === 'ML-DSA-65' ? ('ML-DSA-65' as const) : ('RS256' as const),
  },
};

export type ObpConfig = typeof config.obp;
export type StorefrontConfig = typeof config.storefront;
export type MockConfig = typeof config.mock;
