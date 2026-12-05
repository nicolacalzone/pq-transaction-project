import type { Money } from '../payments/index.js';
import type { AlgorithmFamily, AlgorithmId, Jwks, SealAlgorithm } from '../seal/index.js';

export interface OrderLine {
  productId: string;
  name: string;
  quantity: number;
  unitPrice: Money;
}

export type OrderStatus = 'awaiting-payment' | 'paid' | 'shipped';

export interface Order {
  id: string;
  lines: OrderLine[];
  total: Money;
  status: OrderStatus;
  createdAt: string;
  paidByDelivery: string | null;
}

export interface Check {
  name: string;
  ok: boolean;
  detail: string;
}

export interface Verification {
  accepted: boolean;
  reason: string;
  checks: Check[];
  algorithm: string | null;
  kid: string | null;
  family: AlgorithmFamily | null;
  quantumSafe: boolean | null;
  signatureBytes: number;
  verifyMs: number;
  claims: Record<string, unknown> | null;
}

export type ReconciliationStatus = 'not-checked' | 'settled' | 'missing';

export interface Delivery extends Verification {
  id: string;
  receivedAt: string;
  token: string;
  orderId: string | null;
  reconciliation: { status: ReconciliationStatus; detail: string };
}

export interface MerchantSnapshot {
  orders: Order[];
  deliveries: Delivery[];
  trustedAlgorithms: AlgorithmId[];
  stats: { shipped: number; rejected: number; defrauded: number; revenue: Money };
}

export interface VerifyContext {
  jwks: Jwks;
  algorithms: ReadonlyMap<AlgorithmId, SealAlgorithm>;
  orders: readonly Order[];
  seenTokenIds: ReadonlySet<string>;
  nowSeconds: number;
  issuer: string;
  audience: string;
  clockSkewSeconds: number;
}

export interface ReconcileRequest {
  paymentId: string;
  amount: Money;
}

export type ReconcileOutcome = { status: 'settled' | 'missing'; detail: string };

export interface MerchantDeps {
  fetchJwks(): Jwks;
  reconcile(request: ReconcileRequest): Promise<ReconcileOutcome>;
  algorithms: ReadonlyMap<AlgorithmId, SealAlgorithm>;
  clock: { now(): Date };
  ids: { next(): string };
  identity: { issuer: string; audience: string };
  clockSkewSeconds: number;
}
