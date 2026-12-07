import { PaymentsError, type Money } from '../payments/index.js';
import type { AlgorithmId } from '../seal/index.js';
import { checkAuthenticity, verifyReceipt } from './verifier.js';
import type { CryptoPolicy, Delivery, MerchantDeps, MerchantSnapshot, Order, OrderLine, PolicyChange } from './types.js';

const MAX_DELIVERIES = 60;

const toCents = (amount: string) => Math.round(Number(amount) * 100);
const euros = (cents: number): Money => ({ currency: 'EUR', amount: (cents / 100).toFixed(2) });

export function createMerchant(deps: MerchantDeps) {
  let orders: Order[] = [];
  let deliveries: Delivery[] = [];
  const seenTokenIds = new Set<string>();
  let orderCounter = 1000;

  const findOrder = (id: string) => orders.find((o) => o.id === id);

  const reconcileDelivery = async (delivery: Delivery): Promise<void> => {
    const claims = delivery.claims ?? {};
    const outcome = await deps.reconcile({
      paymentId: String(claims.payment_id ?? ''),
      amount: { currency: String(claims.currency ?? 'EUR'), amount: String(claims.amount ?? '0') },
    });
    delivery.reconciliation = outcome;
  };

  return {
    createOrder(lines: OrderLine[], total: Money): Order {
      orderCounter += 1;
      const order: Order = {
        id: `ORD-${orderCounter}`,
        lines,
        total,
        status: 'awaiting-payment',
        createdAt: deps.clock.now().toISOString(),
        paidByDelivery: null,
      };
      orders = [order, ...orders];
      return order;
    },

    receiveReceipt(token: string): Delivery {
      const verification = verifyReceipt(token, {
        jwks: deps.fetchJwks(),
        algorithms: deps.algorithms,
        legacyReceipts: deps.fetchLegacyReceipts(),
        orders,
        seenTokenIds,
        nowSeconds: Math.floor(deps.clock.now().getTime() / 1000),
        issuer: deps.identity.issuer,
        audience: deps.identity.audience,
        clockSkewSeconds: deps.clockSkewSeconds,
      });
      const orderId = typeof verification.claims?.order_id === 'string' ? verification.claims.order_id : null;
      const delivery: Delivery = {
        ...verification,
        id: deps.ids.next(),
        receivedAt: deps.clock.now().toISOString(),
        token,
        orderId,
        reconciliation: { status: 'not-checked', detail: 'Not reconciled with the bank yet.' },
        recheck: null,
      };
      const order = orderId ? findOrder(orderId) : undefined;
      if (verification.accepted && order) {
        order.status = 'shipped';
        order.paidByDelivery = delivery.id;
        const jti = verification.claims?.jti;
        if (typeof jti === 'string') seenTokenIds.add(jti);
      }
      deliveries = [delivery, ...deliveries].slice(0, MAX_DELIVERIES);
      return delivery;
    },

    async reconcile(deliveryId?: string): Promise<Delivery[]> {
      const targets = deliveries.filter((d) => d.accepted && (!deliveryId || d.id === deliveryId));
      if (deliveryId && targets.length === 0) throw new PaymentsError(404, 'NOT_FOUND', `No accepted delivery ${deliveryId}.`);
      await Promise.all(targets.map(reconcileDelivery));
      return targets;
    },

    recheck(): Delivery[] {
      const ctx = {
        jwks: deps.fetchJwks(),
        algorithms: deps.algorithms,
        legacyReceipts: deps.fetchLegacyReceipts(),
        issuer: deps.identity.issuer,
      };
      const at = deps.clock.now().toISOString();
      for (const delivery of deliveries) delivery.recheck = checkAuthenticity(delivery.token, ctx, at);
      return deliveries;
    },

    snapshot(): MerchantSnapshot {
      const accepted = deliveries.filter((d) => d.accepted);
      const revenueCents = accepted.reduce((sum, d) => sum + toCents(String(d.claims?.amount ?? '0')), 0);
      return {
        orders,
        deliveries,
        trustedAlgorithms: deps.fetchJwks().keys.map((k) => k.alg as AlgorithmId),
        policy: deps.getPolicy(),
        stats: {
          shipped: accepted.length,
          rejected: deliveries.length - accepted.length,
          defrauded: accepted.filter((d) => d.reconciliation.status === 'missing').length,
          revenue: euros(revenueCents),
        },
      };
    },

    order(id: string): Order {
      const order = findOrder(id);
      if (!order) throw new PaymentsError(404, 'NOT_FOUND', `Unknown order ${id}.`);
      return order;
    },

    // Demo control: the merchant console can flip the bank's signing policy, the same switch the bank page has.
    setPolicy(change: PolicyChange): CryptoPolicy {
      return deps.setPolicy(change);
    },

    reset(): void {
      orders = [];
      deliveries = [];
      seenTokenIds.clear();
      orderCounter = 1000;
    },
  };
}

export type MerchantService = ReturnType<typeof createMerchant>;
