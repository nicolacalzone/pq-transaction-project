import type { Money, PaymentRequest } from '../types';

export type { Money, PaymentRequest };

export type AlgorithmId = 'RS256' | 'ML-DSA-44' | 'ML-DSA-65' | 'ML-DSA-87' | 'SLH-DSA-SHA2-128f';
export type PostQuantumAlgorithmId = Exclude<AlgorithmId, 'RS256'>;
export type MigrationMode = 'classical' | 'hybrid' | 'pq-only';
export type AlgorithmFamily = 'classical' | 'post-quantum';

export const PQ_ALGORITHMS: PostQuantumAlgorithmId[] = ['ML-DSA-44', 'ML-DSA-65', 'ML-DSA-87', 'SLH-DSA-SHA2-128f'];

export interface RsaPublicJwk {
  kty: 'RSA';
  kid: string;
  alg: 'RS256';
  use: 'sig';
  n: string;
  e: string;
  modulus_bits: number;
}

export interface AkpPublicJwk {
  kty: 'AKP';
  kid: string;
  alg: PostQuantumAlgorithmId;
  use: 'sig';
  pub: string;
}

export type PublicJwk = RsaPublicJwk | AkpPublicJwk;

export interface Jwks {
  keys: PublicJwk[];
}

export interface Product {
  id: string;
  name: string;
  kind: string;
  description: string;
  price: Money;
  image: string;
  badge: string | null;
}

export interface OrderLine {
  productId: string;
  name: string;
  quantity: number;
  unitPrice: Money;
}

export interface Order {
  id: string;
  lines: OrderLine[];
  total: Money;
  status: 'awaiting-payment' | 'paid' | 'shipped';
  createdAt: string;
  paidByDelivery: string | null;
}

export interface Check {
  name: string;
  ok: boolean;
  detail: string;
}

export interface Recheck {
  at: string;
  ok: boolean;
  detail: string;
  checks: Check[];
}

export interface Delivery {
  id: string;
  receivedAt: string;
  token: string;
  orderId: string | null;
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
  reconciliation: { status: 'not-checked' | 'settled' | 'missing'; detail: string };
  recheck: Recheck | null;
}

export interface MerchantSnapshot {
  orders: Order[];
  deliveries: Delivery[];
  trustedAlgorithms: AlgorithmId[];
  policy: CryptoPolicy;
  stats: { shipped: number; rejected: number; defrauded: number; revenue: Money };
}

export type CheckoutResult =
  | { kind: 'paid'; order: Order; payment: PaymentRequest; receiptToken: string; delivery: Delivery }
  | { kind: 'otp-required'; order: Order; payment: PaymentRequest; allowedAttempts: number };

export interface CryptoPolicy {
  mode: MigrationMode;
  pqAlgorithm: PostQuantumAlgorithmId;
  signingAlgorithm: AlgorithmId;
  publishedAlgorithms: AlgorithmId[];
  changedAt: string;
}

export interface IssuedReceipt {
  token: string;
  orderId: string;
  paymentId: string;
  amount: Money;
  algorithm: AlgorithmId;
  kid: string;
  signatureBytes: number;
  signMs: number;
  issuedAt: string;
}

export interface BankEvent {
  at: string;
  kind: string;
  detail: string;
}

export interface BankSnapshot {
  policy: CryptoPolicy;
  customer: { account: { bankId: string; accountId: string }; balance: Money | null };
  merchant: { account: { bankId: string; accountId: string }; received: Money };
  receipts: IssuedReceipt[];
  legacyReceipts: { count: number; signedWith: AlgorithmId; frozenAt: string } | null;
  events: BankEvent[];
}

export interface AlgorithmProfile {
  id: AlgorithmId;
  family: AlgorithmFamily;
  standard: string;
  hardProblem: string;
  quantumSafe: boolean;
  note: string;
  kid: string;
  publicKeyBytes: number;
  signatureBytes: number;
  signMs: number | null;
  verifyMs: number | null;
  published: boolean;
  signing: boolean;
}
