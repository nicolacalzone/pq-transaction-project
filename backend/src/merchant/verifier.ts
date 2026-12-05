import { performance } from 'node:perf_hooks';
import { decodeJws, isAlgorithmId, verifyJwsSignature, type DecodedJws, type PublicJwk } from '../seal/index.js';
import type { Check, Order, Verification, VerifyContext } from './types.js';

const check = (name: string, ok: boolean, detail: string): Check => ({ name, ok, detail });

const toCents = (value: unknown) => Math.round(Number(value) * 100);

function signatureChecks(jws: DecodedJws, ctx: VerifyContext): { checks: Check[]; verifyMs: number } {
  const published = ctx.jwks.keys.map((k) => k.alg);
  const algPublished = (published as string[]).includes(jws.header.alg);
  const key: PublicJwk | undefined = ctx.jwks.keys.find((k) => k.kid === jws.header.kid);
  const started = performance.now();
  const signatureOk = key ? verifyJwsSignature(jws, key, ctx.algorithms) : false;
  const verifyMs = performance.now() - started;
  return {
    verifyMs,
    checks: [
      check(
        'Algorithm published by the bank',
        algPublished,
        algPublished ? `${jws.header.alg} is in the bank JWKS` : `${jws.header.alg} is not accepted any more (bank publishes ${published.join(' + ') || 'nothing'})`,
      ),
      check('Key id trusted', Boolean(key), key ? `${jws.header.kid} found in the bank JWKS` : `${jws.header.kid ?? 'no kid'} is not a bank key`),
      check(
        'Signature valid',
        signatureOk,
        signatureOk ? `${jws.header.alg} signature verifies against the bank key` : key ? 'signature does not match: the token was not signed by the bank or was altered' : 'no trusted key to check against',
      ),
    ],
  };
}

function claimChecks(claims: Record<string, unknown>, ctx: VerifyContext): Check[] {
  const issuerOk = claims.iss === ctx.issuer && claims.aud === ctx.audience;
  const exp = Number(claims.exp);
  const fresh = Number.isFinite(exp) && exp + ctx.clockSkewSeconds >= ctx.nowSeconds;
  const succeeded = claims.status === 'succeeded';
  const order: Order | undefined = ctx.orders.find((o) => o.id === claims.order_id);
  const jti = typeof claims.jti === 'string' ? claims.jti : '';
  const checks = [
    check('Issuer and audience', issuerOk, issuerOk ? `${ctx.issuer} → ${ctx.audience}` : 'wrong issuer or audience'),
    check('Not expired', fresh, fresh ? `valid until ${new Date(exp * 1000).toLocaleTimeString('en-GB')}` : 'receipt expired'),
    check('Payment succeeded', succeeded, `status = ${String(claims.status)}`),
    check('Order exists', Boolean(order), order ? `${order.id}` : `unknown order ${String(claims.order_id)}`),
  ];
  if (order) {
    const amountOk = toCents(claims.amount) === toCents(order.total.amount) && claims.currency === order.total.currency;
    checks.push(check('Amount matches the order', amountOk, amountOk ? `€${order.total.amount}` : `receipt €${String(claims.amount)} vs order €${order.total.amount}`));
    const payable = order.status === 'awaiting-payment';
    checks.push(check('Order not already paid', payable, payable ? 'awaiting payment' : `already ${order.status}`));
  }
  const unseen = jti !== '' && !ctx.seenTokenIds.has(jti);
  checks.push(check('Not a replay', unseen, unseen ? 'first time this receipt is seen' : 'receipt id already used'));
  return checks;
}

export function verifyReceipt(token: string, ctx: VerifyContext): Verification {
  const decoded = decodeJws(token);
  if (!decoded.ok) {
    return {
      accepted: false,
      reason: decoded.reason,
      checks: [check('Token parses', false, decoded.reason)],
      algorithm: null,
      kid: null,
      family: null,
      quantumSafe: null,
      signatureBytes: 0,
      verifyMs: 0,
      claims: null,
    };
  }
  const { jws } = decoded;
  const signature = signatureChecks(jws, ctx);
  const checks = [check('Token parses', true, 'three base64url JSON segments'), ...signature.checks, ...claimChecks(jws.payload, ctx)];
  const failed = checks.find((c) => !c.ok);
  const info = isAlgorithmId(jws.header.alg) ? ctx.algorithms.get(jws.header.alg)?.info : undefined;
  return {
    accepted: !failed,
    reason: failed ? `${failed.name}: ${failed.detail}` : 'all checks passed',
    checks,
    algorithm: jws.header.alg,
    kid: jws.header.kid ?? null,
    family: info?.family ?? null,
    quantumSafe: info?.quantumSafe ?? null,
    signatureBytes: jws.signature.length,
    verifyMs: signature.verifyMs,
    claims: jws.payload,
  };
}
