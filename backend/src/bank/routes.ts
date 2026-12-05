import { Router } from 'express';
import { invalid, optional, parseOneOf } from '../http/validation.js';
import { ALGORITHM_IDS, POST_QUANTUM_ALGORITHMS } from '../seal/index.js';
import type { BankService } from './bank.js';
import { MIGRATION_MODES } from './types.js';

export function createBankRouter(bank: BankService): Router {
  const router = Router();

  router.get('/state', async (_req, res) => {
    res.json(await bank.snapshot());
  });

  router.get('/policy', (_req, res) => {
    res.json(bank.policy());
  });

  router.put('/policy', (req, res) => {
    const body = req.body ?? {};
    const mode = optional(body.mode, (v) => parseOneOf(v, MIGRATION_MODES, 'mode'));
    const pqAlgorithm = optional(body.pqAlgorithm, (v) => parseOneOf(v, POST_QUANTUM_ALGORITHMS, 'pqAlgorithm'));
    if (!mode && !pqAlgorithm) invalid('send mode and/or pqAlgorithm');
    res.json(bank.setPolicy({ mode, pqAlgorithm }));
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
