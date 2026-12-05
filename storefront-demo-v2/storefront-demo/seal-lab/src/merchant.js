// Seal Lab — the merchant side.
//
// The merchant ships goods when it receives a sealed "payment succeeded"
// instruction. It does not move money itself; it trusts the seal. This module
// holds the verification policy that decides whether a seal is good enough.
//
// The policy is the lesson: in RS256 mode the merchant trusts the published RSA
// key, so a forged seal verifies. In ES256 mode the merchant trusts only an
// ECDSA key and pins the algorithm, so an RSA forgery is rejected even though
// it is a mathematically perfect RS256 signature.

import { verifyHybridSeal, verifySeal } from './seal.js';

const CLOCK_SKEW_SECONDS = 60;

function check(name, ok, detail) {
  return { name, ok, detail };
}

// Returns a full verification trace so the UI can show exactly which check
// passed or failed, instead of a single opaque "rejected".
function verifyInstruction(token, { mode, trustedKeys, orders, usedIdentifiers }) {
  const checks = [];

  let header;
  let payload;
  try {
    const segments = String(token).split('.');
    if (segments.length !== 3 && segments.length !== 5) {
      throw new Error(`expected three segments (one signature) or five (hybrid), got ${segments.length}`);
    }
    header = JSON.parse(Buffer.from(segments[0], 'base64url').toString('utf8'));
    payload = JSON.parse(Buffer.from(segments[1], 'base64url').toString('utf8'));
  } catch (error) {
    return {
      accepted: false,
      reason: `malformed token (${error.message})`,
      checks: [check('Token parses', false, error.message)],
      payload: null,
      order: null,
    };
  }

  const rsaKey = trustedKeys.find((key) => key.alg === 'RS256');
  const ecKey = trustedKeys.find((key) => key.alg === 'ES256');
  const segmentCount = String(token).split('.').length;
  let signatureResult = { valid: false, reason: 'no trusted key to verify against' };

  if (mode === 'hybrid') {
    // Hybrid is AND: the instruction must carry the RSA signature and the
    // post-quantum one, and the merchant checks both. One half is never enough,
    // so a factored RSA key cannot forge a receipt on its own.
    checks.push(
      check(
        'Both signatures present',
        segmentCount === 5,
        segmentCount === 5
          ? 'RS256 and ES256 halves are both attached'
          : `one signature only (${segmentCount} segments): the other half is missing`,
      ),
    );
    const hybrid = rsaKey && ecKey
      ? verifyHybridSeal(token, rsaKey, ecKey)
      : { valid: false, rsaValid: false, ecValid: false, reason: 'the bank does not publish both keys' };
    checks.push(
      check('RSA half verifies', hybrid.rsaValid, hybrid.rsaValid ? 'RS256 signature verifies against the bank key' : 'RS256 half does not verify'),
    );
    checks.push(
      check('ES256 half verifies', hybrid.ecValid, hybrid.ecValid ? 'ES256 signature verifies against the bank key' : 'ES256 half does not verify'),
    );
    signatureResult = { valid: hybrid.valid, reason: hybrid.reason };
  } else {
    const allowedAlgorithms = mode === 'rs256' ? ['RS256'] : ['ES256'];
    const algorithmAllowed = allowedAlgorithms.includes(header.alg);
    checks.push(
      check(
        'Algorithm allowed by policy',
        algorithmAllowed,
        algorithmAllowed ? `${header.alg} is accepted` : `${header.alg} is not accepted (policy: ${allowedAlgorithms.join(' or ')})`,
      ),
    );

    const trustedKey = trustedKeys.find((key) => key.kid === header.kid);
    checks.push(
      check(
        'Key id is trusted',
        Boolean(trustedKey),
        trustedKey ? `${header.kid} is in the JWKS` : `${header.kid} is not in the JWKS`,
      ),
    );

    if (trustedKey) signatureResult = verifySeal(token, trustedKey);
    checks.push(
      check(
        'Signature verifies',
        signatureResult.valid,
        signatureResult.valid ? 'seal is mathematically valid' : signatureResult.reason,
      ),
    );
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  const issuerOk = payload.iss === 'etri-bank' && payload.aud === 'acme-store';
  checks.push(
    check('Issuer and audience', issuerOk, issuerOk ? 'etri-bank → acme-store' : 'wrong issuer or audience'),
  );
  const notExpired = Number.isFinite(payload.exp) && payload.exp + CLOCK_SKEW_SECONDS >= nowSeconds;
  checks.push(
    check('Not expired', notExpired, notExpired ? `valid until ${new Date(payload.exp * 1000).toISOString()}` : 'token expired'),
  );
  const succeeded = payload.status === 'succeeded';
  checks.push(
    check('Instruction says succeeded', succeeded, succeeded ? 'status = succeeded' : `status = ${payload.status}`),
  );

  const order = orders.find((entry) => entry.id === payload.order_id) ?? null;
  checks.push(
    check(
      'Order exists',
      Boolean(order),
      order ? `${order.id} — ${order.name}` : `unknown order ${payload.order_id}`,
    ),
  );
  if (order) {
    const amountMatches = Math.abs(Number(payload.amount_eur) - order.priceEur) < 0.005;
    checks.push(
      check(
        'Amount matches the order',
        amountMatches,
        amountMatches
          ? `€${Number(payload.amount_eur).toFixed(2)}`
          : `instruction €${Number(payload.amount_eur).toFixed(2)} vs order €${order.priceEur.toFixed(2)}`,
      ),
    );
    const stillPayable = order.status === 'awaiting-payment';
    checks.push(
      check(
        'Order not already settled',
        stillPayable,
        stillPayable ? 'awaiting payment' : `already ${order.status}`,
      ),
    );
  }

  const freshIdentifier = typeof payload.jti === 'string' && !usedIdentifiers.has(payload.jti);
  checks.push(
    check('Instruction not replayed', freshIdentifier, freshIdentifier ? 'first time seen' : 'jti already used'),
  );

  const failed = checks.find((entry) => !entry.ok);
  return {
    accepted: !failed,
    reason: failed ? failed.detail : 'all checks passed',
    checks,
    payload,
    order,
  };
}

export { verifyInstruction };
