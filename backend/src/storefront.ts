import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { createBank, createBankRouter, isMigrationMode } from './bank/index.js';
import type { StorefrontConfig } from './config.js';
import { createMerchant, createMerchantRouter } from './merchant/index.js';
import type { PaymentsClient } from './payments/index.js';
import { createKeyring, isPostQuantumAlgorithmId } from './seal/index.js';
import { CATALOG, createShop, createShopRouter } from './shop/index.js';

export function createStorefront(cfg: StorefrontConfig, payments: PaymentsClient) {
  const clock = { now: () => new Date() };
  const ids = { next: () => randomUUID() };
  const identity = { issuer: cfg.issuer, audience: cfg.audience };
  const keyring = createKeyring({ rsaModulusBits: cfg.rsaModulusBits });

  const bank = createBank({
    payments,
    keyring,
    clock,
    ids,
    identity,
    customer: cfg.customerAccount,
    merchant: cfg.merchantAccount,
    receiptTtlSeconds: cfg.receiptTtlSeconds,
    initialPolicy: {
      mode: isMigrationMode(cfg.initialMode) ? cfg.initialMode : 'classical',
      pqAlgorithm: isPostQuantumAlgorithmId(cfg.initialPqAlgorithm) ? cfg.initialPqAlgorithm : 'ML-DSA-65',
    },
  });

  const merchant = createMerchant({
    fetchJwks: () => bank.jwks(),
    fetchLegacyReceipts: () => bank.legacyReceipts(),
    reconcile: (request) => bank.reconcile(request),
    algorithms: keyring.algorithms,
    clock,
    ids,
    identity,
    clockSkewSeconds: cfg.clockSkewSeconds,
    getPolicy: () => bank.policy(),
    setPolicy: (change) => bank.setPolicy(change),
  });

  const shop = createShop({ catalog: CATALOG, bank, merchant, maxQuantity: cfg.maxQuantity });

  const demo = Router();
  demo.post('/reset', (_req, res) => {
    merchant.reset();
    res.json({ policy: bank.reset() });
  });

  return {
    bank,
    routers: {
      shop: createShopRouter(shop),
      merchant: createMerchantRouter(merchant),
      bank: createBankRouter(bank),
      demo,
    },
  };
}
