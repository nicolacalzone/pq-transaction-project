import { performance } from 'node:perf_hooks';
import { PaymentsError, type Money, type PaymentRequest } from '../payments/index.js';
import { signJws, fromBase64urlLength, tokenFingerprint, type AlgorithmId } from '../seal/index.js';
import { publishedAlgorithms, signingAlgorithm } from './policy.js';
import { createProfiler } from './profiles.js';
import type {
  BankDeps,
  BankEvent,
  BankEventKind,
  BankSnapshot,
  CryptoPolicy,
  IssuedReceipt,
  LegacyReceiptsClaims,
  LegacyReceiptsSummary,
  OrderPayment,
  PayResult,
  PolicyChange,
  ReceiptClaims,
  ReconcileQuery,
  Reconciliation,
} from './types.js';

const MAX_EVENTS = 80;
const MAX_RECEIPTS = 50;

interface PendingChallenge {
  order: OrderPayment;
  payment: PaymentRequest;
}

const sameAccount = (a: { bankId: string; accountId: string } | null, b: { bankId: string; accountId: string }) =>
  a !== null && a.bankId === b.bankId && a.accountId === b.accountId;

const toCents = (amount: string) => Math.round(Number(amount) * 100);
const fromCents = (cents: number) => (cents / 100).toFixed(2);

export function createBank(deps: BankDeps) {
  const { payments, keyring, clock, ids, identity } = deps;
  const profiler = createProfiler(keyring);
  let policyState = { ...deps.initialPolicy, changedAt: clock.now().toISOString() };
  let events: BankEvent[] = [];
  let receipts: IssuedReceipt[] = [];
  const pending = new Map<string, PendingChallenge>();
  const settledPayments = new Map<string, Money>();
  const classicalReceipts = new Set<string>();
  let legacyCache: { key: string; token: string } | null = null;

  const record = (kind: BankEventKind, detail: string) => {
    events = [{ at: clock.now().toISOString(), kind, detail }, ...events].slice(0, MAX_EVENTS);
  };

  const policy = (): CryptoPolicy => ({
    mode: policyState.mode,
    pqAlgorithm: policyState.pqAlgorithm,
    signingAlgorithm: signingAlgorithm(policyState.mode, policyState.pqAlgorithm),
    publishedAlgorithms: publishedAlgorithms(policyState.mode, policyState.pqAlgorithm),
    changedAt: policyState.changedAt,
  });

  const isQuantumSafe = (algorithm: AlgorithmId) => keyring.algorithms.get(algorithm)?.info.quantumSafe === true;

  const legacyReceipts = (): string | null => {
    if (policyState.mode !== 'hybrid') return null;
    const key = keyring.key(policyState.pqAlgorithm);
    const cacheKey = `${key.publicJwk.kid}:${classicalReceipts.size}:${policyState.changedAt}`;
    if (legacyCache?.key === cacheKey) return legacyCache.token;
    const claims: LegacyReceiptsClaims = {
      iss: identity.issuer,
      typ: 'legacy-receipts',
      retired_alg: 'RS256',
      frozen_at: policyState.changedAt,
      receipts: [...classicalReceipts],
    };
    legacyCache = { key: cacheKey, token: signJws(key, { ...claims }) };
    return legacyCache.token;
  };

  const legacySummary = (): LegacyReceiptsSummary | null =>
    policyState.mode === 'hybrid'
      ? { count: classicalReceipts.size, signedWith: policyState.pqAlgorithm, frozenAt: policyState.changedAt }
      : null;

  const policyDetail = (next: CryptoPolicy) => {
    const base = `mode ${next.mode}: signing ${next.signingAlgorithm}, JWKS publishes ${next.publishedAlgorithms.join(' + ')}`;
    return next.mode === 'hybrid'
      ? `${base}; RSA honoured only for the ${classicalReceipts.size} receipts issued before the switch (list signed with ${next.pqAlgorithm})`
      : base;
  };

  const buildClaims = (order: OrderPayment, payment: PaymentRequest, approvedBy: ReceiptClaims['approved_by']): ReceiptClaims => {
    const iat = Math.floor(clock.now().getTime() / 1000);
    return {
      iss: identity.issuer,
      aud: identity.audience,
      sub: `${deps.customer.bankId}/${deps.customer.accountId}`,
      jti: ids.next(),
      iat,
      exp: iat + deps.receiptTtlSeconds,
      status: 'succeeded',
      order_id: order.orderId,
      payment_id: payment.id,
      transaction_id: payment.transactionIds[0] ?? null,
      amount: order.amount.amount,
      currency: order.amount.currency,
      approved_by: approvedBy,
    };
  };

  const issueReceipt = (order: OrderPayment, payment: PaymentRequest, approvedBy: ReceiptClaims['approved_by']): IssuedReceipt => {
    const algorithm: AlgorithmId = policy().signingAlgorithm;
    const key = keyring.key(algorithm);
    const started = performance.now();
    const token = signJws(key, { ...buildClaims(order, payment, approvedBy) });
    const signMs = performance.now() - started;
    const receipt: IssuedReceipt = {
      token,
      orderId: order.orderId,
      paymentId: payment.id,
      amount: order.amount,
      algorithm,
      kid: key.publicJwk.kid,
      signatureBytes: fromBase64urlLength(token.split('.')[2] ?? ''),
      signMs,
      issuedAt: clock.now().toISOString(),
    };
    receipts = [receipt, ...receipts].slice(0, MAX_RECEIPTS);
    if (!isQuantumSafe(algorithm)) classicalReceipts.add(tokenFingerprint(token));
    settledPayments.set(payment.id, order.amount);
    record('RECEIPT_ISSUED', `${order.orderId} sealed with ${algorithm} (${receipt.signatureBytes} B signature)`);
    return receipt;
  };

  const settle = (order: OrderPayment, payment: PaymentRequest, approvedBy: ReceiptClaims['approved_by']): PayResult => {
    record('PAYMENT_COMPLETED', `${order.orderId}: €${order.amount.amount} moved to the merchant (${approvedBy === 'otp' ? 'OTP confirmed' : 'no OTP needed'})`);
    return { kind: 'completed', payment, receipt: issueReceipt(order, payment, approvedBy) };
  };

  const outcome = (order: OrderPayment, payment: PaymentRequest, approvedBy: ReceiptClaims['approved_by']): PayResult => {
    if (payment.status === 'COMPLETED') {
      pending.delete(order.orderId);
      return settle(order, payment, approvedBy);
    }
    if (payment.challenge) {
      pending.set(order.orderId, { order, payment });
      record('OTP_REQUIRED', `${order.orderId}: €${order.amount.amount} needs the customer's OTP`);
      return { kind: 'challenge', payment, challengeId: payment.challenge.id, allowedAttempts: payment.challenge.allowedAttempts };
    }
    throw new PaymentsError(502, 'PAYMENT_NOT_COMPLETED', `The bank left payment ${payment.id} in status ${payment.status}.`);
  };

  return {
    policy,

    setPolicy(change: PolicyChange): CryptoPolicy {
      policyState = {
        mode: change.mode ?? policyState.mode,
        pqAlgorithm: change.pqAlgorithm ?? policyState.pqAlgorithm,
        changedAt: clock.now().toISOString(),
      };
      const next = policy();
      record('POLICY_CHANGED', policyDetail(next));
      return next;
    },

    rotateKey(algorithm: AlgorithmId): CryptoPolicy {
      const key = keyring.rotate(algorithm);
      record('KEY_ROTATED', `${algorithm} key rotated, new kid ${key.publicJwk.kid}`);
      return policy();
    },

    jwks: () => keyring.jwks(policy().publishedAlgorithms),

    legacyReceipts,

    algorithms: () => profiler.profiles(policy()),

    benchmark() {
      profiler.benchmark();
      return profiler.profiles(policy());
    },

    async payOrder(order: OrderPayment): Promise<PayResult> {
      const payment = await payments.createPayment({
        from: deps.customer,
        to: deps.merchant,
        value: order.amount,
        description: order.description,
      });
      return outcome(order, payment, 'auto');
    },

    async confirmPayment(orderId: string, answer: string): Promise<PayResult> {
      const waiting = pending.get(orderId);
      if (!waiting?.payment.challenge) throw new PaymentsError(409, 'NO_PENDING_OTP', `Order ${orderId} has no payment waiting for an OTP.`);
      const payment = await payments.answerChallenge({
        ...deps.customer,
        requestId: waiting.payment.id,
        challengeId: waiting.payment.challenge.id,
        answer,
      });
      return outcome(waiting.order, payment, 'otp');
    },

    async reconcile(query: ReconcileQuery): Promise<Reconciliation> {
      const requests = await payments.listPaymentRequests(deps.customer);
      const match = requests.find((r) => r.id === query.paymentId);
      if (!match) return { status: 'missing', detail: `The bank has no payment ${query.paymentId}: no money was ever sent.` };
      if (match.status !== 'COMPLETED') return { status: 'missing', detail: `Payment ${match.id} is ${match.status}, not completed.` };
      if (!sameAccount(match.to, deps.merchant)) return { status: 'missing', detail: `Payment ${match.id} went to another account.` };
      if (toCents(match.value.amount) !== toCents(query.amount.amount)) {
        return { status: 'missing', detail: `Payment ${match.id} moved €${match.value.amount}, not €${query.amount.amount}.` };
      }
      return { status: 'settled', detail: `€${match.value.amount} received in payment ${match.id}.` };
    },

    async snapshot(): Promise<BankSnapshot> {
      const accounts = await payments.listAccounts().catch(() => []);
      const customer = accounts.find((a) => sameAccount({ bankId: a.bankId, accountId: a.id }, deps.customer));
      const receivedCents = [...settledPayments.values()].reduce((sum, m) => sum + toCents(m.amount), 0);
      return {
        policy: policy(),
        customer: { account: deps.customer, balance: customer?.balance ?? null },
        merchant: { account: deps.merchant, received: { currency: 'EUR', amount: fromCents(receivedCents) } },
        receipts,
        legacyReceipts: legacySummary(),
        events,
      };
    },

    reset(): CryptoPolicy {
      policyState = { ...deps.initialPolicy, changedAt: clock.now().toISOString() };
      receipts = [];
      events = [];
      pending.clear();
      settledPayments.clear();
      classicalReceipts.clear();
      legacyCache = null;
      record('RESET', 'Demo reset: policy back to the initial mode, receipts cleared.');
      return policy();
    },
  };
}

export type BankService = ReturnType<typeof createBank>;
