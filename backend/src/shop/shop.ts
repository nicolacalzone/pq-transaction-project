import type { OrderLine, Order } from '../merchant/index.js';
import { PaymentsError, type Money } from '../payments/index.js';
import type { CartLine, CheckoutResult, PayResult, Product, ShopDeps } from './types.js';

const toCents = (amount: string) => Math.round(Number(amount) * 100);
const euros = (cents: number): Money => ({ currency: 'EUR', amount: (cents / 100).toFixed(2) });

export function createShop(deps: ShopDeps) {
  const product = (id: string): Product => {
    const found = deps.catalog.find((p) => p.id === id);
    if (!found) throw new PaymentsError(400, 'INVALID_INPUT', `Unknown product ${id}.`);
    return found;
  };

  const toOrderLines = (cart: CartLine[]): OrderLine[] => {
    const merged = new Map<string, number>();
    for (const line of cart) merged.set(line.productId, (merged.get(line.productId) ?? 0) + line.quantity);
    return [...merged].map(([productId, quantity]) => {
      if (quantity > deps.maxQuantity) throw new PaymentsError(400, 'INVALID_INPUT', `At most ${deps.maxQuantity} of each product.`);
      const p = product(productId);
      return { productId, name: p.name, quantity, unitPrice: p.price };
    });
  };

  const describe = (order: Order) =>
    `brainrot.store ${order.id}: ${order.lines.map((l) => `${l.quantity}x ${l.name}`).join(', ')}`.slice(0, 200);

  const toResult = (order: Order, result: PayResult): CheckoutResult => {
    if (result.kind === 'challenge') return { kind: 'otp-required', order, payment: result.payment, allowedAttempts: result.allowedAttempts };
    const delivery = deps.merchant.receiveReceipt(result.receipt.token);
    return { kind: 'paid', order: deps.merchant.order(order.id), payment: result.payment, receiptToken: result.receipt.token, delivery };
  };

  function placeOrder(cart: CartLine[]): Order {
    if (cart.length === 0) throw new PaymentsError(400, 'INVALID_INPUT', 'The cart is empty.');
    const lines = toOrderLines(cart);
    const total = euros(lines.reduce((sum, l) => sum + toCents(l.unitPrice.amount) * l.quantity, 0));
    return deps.merchant.createOrder(lines, total);
  }

  return {
    products: (): readonly Product[] => deps.catalog,

    placeOrder,

    async checkout(cart: CartLine[]): Promise<CheckoutResult> {
      const order = placeOrder(cart);
      const result = await deps.bank.payOrder({ orderId: order.id, amount: order.total, description: describe(order) });
      return toResult(order, result);
    },

    async confirmOtp(orderId: string, answer: string): Promise<CheckoutResult> {
      const order = deps.merchant.order(orderId);
      return toResult(order, await deps.bank.confirmPayment(orderId, answer));
    },
  };
}

export type ShopService = ReturnType<typeof createShop>;
