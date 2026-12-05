import { Router } from 'express';
import { parsePolicyChange } from '../bank/index.js';
import { optional, parseId, parseToken } from '../http/validation.js';
import type { MerchantService } from './merchant.js';

export function createMerchantRouter(merchant: MerchantService): Router {
  const router = Router();

  router.get('/state', (_req, res) => {
    res.json(merchant.snapshot());
  });

  router.post('/webhooks/payment-receipt', (req, res) => {
    const delivery = merchant.receiveReceipt(parseToken((req.body ?? {}).token));
    res.status(delivery.accepted ? 201 : 422).json(delivery);
  });

  router.post('/recheck', (_req, res) => {
    res.json(merchant.recheck());
  });

  router.post('/reconcile', async (req, res) => {
    const deliveryId = optional((req.body ?? {}).deliveryId, (v) => parseId(v, 'deliveryId'));
    res.json(await merchant.reconcile(deliveryId));
  });

  // Demo control surface: the merchant console shows and flips the bank's signing mode.
  router.put('/policy', (req, res) => {
    res.json(merchant.setPolicy(parsePolicyChange(req.body ?? {})));
  });

  return router;
}
