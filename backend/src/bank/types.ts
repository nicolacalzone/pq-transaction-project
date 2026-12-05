import type { AccountRef, Money, PaymentRequest, PaymentsClient } from '../payments/index.js';
import type { AlgorithmId, AlgorithmInfo, Keyring, PostQuantumAlgorithmId } from '../seal/index.js';

export const MIGRATION_MODES = ['classical', 'hybrid', 'pq-only'] as const;
export type MigrationMode = (typeof MIGRATION_MODES)[number];

export const isMigrationMode = (value: unknown): value is MigrationMode =>
  typeof value === 'string' && (MIGRATION_MODES as readonly string[]).includes(value);

export interface CryptoPolicy {
  mode: MigrationMode;
  pqAlgorithm: PostQuantumAlgorithmId;
  signingAlgorithm: AlgorithmId;
  publishedAlgorithms: AlgorithmId[];
  changedAt: string;
}

export interface PolicyChange {
  mode?: MigrationMode;
  pqAlgorithm?: PostQuantumAlgorithmId;
}

export interface ReceiptClaims {
  iss: string;
  aud: string;
  sub: string;
  jti: string;
  iat: number;
  exp: number;
  status: 'succeeded';
  order_id: string;
  payment_id: string;
  transaction_id: string | null;
  amount: string;
  currency: string;
  approved_by: 'auto' | 'otp';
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

export type PayResult =
  | { kind: 'completed'; payment: PaymentRequest; receipt: IssuedReceipt }
  | { kind: 'challenge'; payment: PaymentRequest; challengeId: string; allowedAttempts: number };

export interface OrderPayment {
  orderId: string;
  amount: Money;
  description: string;
}

export type Reconciliation =
  | { status: 'settled'; detail: string }
  | { status: 'missing'; detail: string };

export interface ReconcileQuery {
  paymentId: string;
  amount: Money;
}

export interface LegacyReceiptsClaims {
  iss: string;
  typ: 'legacy-receipts';
  retired_alg: AlgorithmId;
  frozen_at: string;
  receipts: string[];
}

export interface LegacyReceiptsSummary {
  count: number;
  signedWith: AlgorithmId;
  frozenAt: string;
}

export type BankEventKind = 'POLICY_CHANGED' | 'KEY_ROTATED' | 'PAYMENT_COMPLETED' | 'OTP_REQUIRED' | 'RECEIPT_ISSUED' | 'RESET';

export interface BankEvent {
  at: string;
  kind: BankEventKind;
  detail: string;
}

export interface AlgorithmProfile extends AlgorithmInfo {
  kid: string;
  publicKeyBytes: number;
  signatureBytes: number;
  signMs: number | null;
  verifyMs: number | null;
  published: boolean;
  signing: boolean;
}

export interface BankSnapshot {
  policy: CryptoPolicy;
  customer: { account: AccountRef; balance: Money | null };
  merchant: { account: AccountRef; received: Money };
  receipts: IssuedReceipt[];
  legacyReceipts: LegacyReceiptsSummary | null;
  events: BankEvent[];
}

export interface Clock {
  now(): Date;
}

export interface IdSource {
  next(): string;
}

export interface BankIdentity {
  issuer: string;
  audience: string;
}

export interface BankDeps {
  payments: PaymentsClient;
  keyring: Keyring;
  clock: Clock;
  ids: IdSource;
  identity: BankIdentity;
  customer: AccountRef;
  merchant: AccountRef;
  receiptTtlSeconds: number;
  initialPolicy: { mode: MigrationMode; pqAlgorithm: PostQuantumAlgorithmId };
}
