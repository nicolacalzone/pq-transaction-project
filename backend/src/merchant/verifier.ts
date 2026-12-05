import { performance } from 'node:perf_hooks';
import { decodeJws, isAlgorithmId, tokenFingerprint, verifyJwsSignature, type DecodedJws, type PublicJwk } from '../seal/index.js';
import type { AuthenticityContext, Check, Order, Recheck, Verification, VerifyContext } from './types.js';

const LEGACY_CHECK = 'Issued before RSA was frozen';

const check = (name: string, ok: boolean, detail: string): Check => ({ name, ok, detail });

const toCents = (value: unknown) => Math.round(Number(value) * 100);

const algorithmInfo = (alg: string, ctx: AuthenticityContext) => (isAlgorithmId(alg) ? ctx.algorithms.get(alg)?.info : undefined);

type LegacyList = { ok: true; alg: string; fingerprints: ReadonlySet<string> } | { ok: false; reason: string };

function readLegacyList(list: string, ctx: AuthenticityContext): LegacyList {
  const decoded = decodeJws(list);
  if (!decoded.ok) return { ok: false, reason: `the bank's legacy list does not parse: ${decoded.reason}` };
  const { jws } = decoded;
  if (algorithmInfo(jws.header.alg, ctx)?.quantumSafe !== true) return { ok: false, reason: 'the legacy list is not signed with a post-quantum key' };
  const key = ctx.jwks.keys.find((k) => k.kid === jws.header.kid);
  if (!key || !verifyJwsSignature(jws, key, ctx.algorithms)) return { ok: false, reason: 'the legacy list signature does not verify against the bank JWKS' };
  const receipts = jws.payload.receipts;
  if (jws.payload.iss !== ctx.issuer || !Array.isArray(receipts)) return { ok: false, reason: 'the legacy list was not issued by the bank' };
  return { ok: true, alg: jws.header.alg, fingerprints: new Set(receipts.filter((r): r is string => typeof r === 'string')) };
}

function legacyCheck(token: string, jws: DecodedJws, ctx: AuthenticityContext): Check[] {
  if (!ctx.legacyReceipts || algorithmInfo(jws.header.alg, ctx)?.quantumSafe !== false) return [];
  const list = readLegacyList(ctx.legacyReceipts, ctx);
  if (!list.ok) return [check(LEGACY_CHECK, false, list.reason)];
  const listed = list.fingerprints.has(tokenFingerprint(token));
  return [
    check(
      LEGACY_CHECK,
      listed,
      listed
        ? `${jws.header.alg} receipt is on the bank's list of pre-switch receipts, signed with ${list.alg}`
        : `not on the bank's ${list.alg}-signed list of pre-switch ${jws.header.alg} receipts: the bank never issued it`,
    ),
  ];
}

function signatureChecks(token: string, jws: DecodedJws, ctx: AuthenticityContext): { checks: Check[]; verifyMs: number } {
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
      ...legacyCheck(token, jws, ctx),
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
  const signature = signatureChecks(token, jws, ctx);
  const checks = [check('Token parses', true, 'three base64url JSON segments'), ...signature.checks, ...claimChecks(jws.payload, ctx)];
  const failed = checks.find((c) => !c.ok);
  const info = algorithmInfo(jws.header.alg, ctx);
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

export function checkAuthenticity(token: string, ctx: AuthenticityContext, at: string): Recheck {
  const decoded = decodeJws(token);
  if (!decoded.ok) return { at, ok: false, detail: decoded.reason, checks: [check('Token parses', false, decoded.reason)] };
  const { checks } = signatureChecks(token, decoded.jws, ctx);
  const failed = checks.find((c) => !c.ok);
  return { at, ok: !failed, detail: failed ? `${failed.name}: ${failed.detail}` : 'still verifies with the bank keys published today', checks };
}
