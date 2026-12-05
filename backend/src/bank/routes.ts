import { Router } from 'express';
import { parseOneOf } from '../http/validation.js';
import { ALGORITHM_IDS } from '../seal/index.js';
import type { BankService } from './bank.js';
import { parsePolicyChange } from './policy.js';

export function createBankRouter(bank: BankService): Router {
  const router = Router();

  router.get('/state', async (_req, res) => {
    res.json(await bank.snapshot());
  });

  router.get('/policy', (_req, res) => {
    res.json(bank.policy());
  });

  router.put('/policy', (req, res) => {
    res.json(bank.setPolicy(parsePolicyChange(req.body ?? {})));
  });

  router.post('/keys/:algorithm/rotate', (req, res) => {
    res.json(bank.rotateKey(parseOneOf(req.params.algorithm, ALGORITHM_IDS, 'algorithm')));
  });

  router.get('/jwks', (_req, res) => {
    res.json(bank.jwks());
  });

  router.get('/legacy-receipts', (_req, res) => {
    res.json({ list: bank.legacyReceipts() });
  });

  router.get('/algorithms', (_req, res) => {
    res.json(bank.algorithms());
  });

  router.post('/benchmark', (_req, res) => {
    res.json(bank.benchmark());
  });

  return router;
}
