import { Router } from 'express';
import { invalid, parseId, parseOtp } from '../http/validation.js';
import type { ShopService } from './shop.js';
import type { CartLine } from './types.js';

const MAX_CART_LINES = 20;

function parseCart(value: unknown): CartLine[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_CART_LINES) {
    invalid(`items must be a list of 1 to ${MAX_CART_LINES} { productId, quantity } entries`);
  }
  return value.map((raw: unknown) => {
    const line = (raw ?? {}) as { productId?: unknown; quantity?: unknown };
    const quantity = Number(line.quantity ?? 1);
    if (!Number.isInteger(quantity) || quantity < 1) invalid('quantity must be a whole number of at least 1');
    return { productId: parseId(line.productId, 'productId'), quantity };
  });
}

export function createShopRouter(shop: ShopService): Router {
  const router = Router();

  router.get('/products', (_req, res) => {
    res.json(shop.products());
  });

  router.post('/checkout', async (req, res) => {
    const result = await shop.checkout(parseCart((req.body ?? {}).items));
    res.status(result.kind === 'paid' ? 201 : 202).json(result);
  });

  router.post('/orders', (req, res) => {
    res.status(201).json(shop.placeOrder(parseCart((req.body ?? {}).items)));
  });

  router.post('/orders/:orderId/otp', async (req, res) => {
    const result = await shop.confirmOtp(parseId(req.params.orderId, 'orderId'), parseOtp((req.body ?? {}).answer));
    res.json(result);
  });

  return router;
}
