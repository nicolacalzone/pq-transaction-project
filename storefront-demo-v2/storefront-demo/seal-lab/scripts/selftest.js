// Seal Lab — self test.
//
// Unit-checks the sealing math and the merchant policy, then drives the running
// app over HTTP: a genuine payment, a forged seal accepted under RS256, and the
// same forgery rejected once the policy moves to ES256.
//
//   npm run sandbox      # terminal 1
//   npm run seal-lab     # terminal 2
//   npm run seal-lab:test

import assert from 'node:assert/strict';

import { createSeal, generateEs256Key, generateToyRsaKey } from '../src/seal.js';
import { verifyInstruction } from '../src/merchant.js';
import { forgeSeal } from '../public/bench.js';

const SEAL_LAB_URL = process.env.SEAL_LAB_URL ?? 'http://localhost:3200';

function order(orderId = 'ORD-0421') {
  return { id: orderId, name: 'Aurum chronograph watch', priceEur: 1299, status: 'awaiting-payment' };
}

function claimsFor(target = order()) {
  return {
    iss: 'etri-bank',
    aud: 'acme-store',
    sub: 'alice.etri',
    order_id: target.id,
    amount_eur: target.priceEur,
    currency: 'EUR',
    status: 'succeeded',
    jti: crypto.randomUUID(),
  };
}

function check(name, condition, detail = '') {
  if (!condition) {
    console.error(`  [FAIL] ${name}${detail ? ` — ${detail}` : ''}`);
    process.exitCode = 1;
    return;
  }
  console.log(`  [PASS] ${name}${detail ? ` — ${detail}` : ''}`);
}

async function unitTests() {
  console.log('Sealing math and merchant policy');

  const rsaKey = generateToyRsaKey(80);
  check('toy RSA factors are consistent', rsaKey.p * rsaKey.q === rsaKey.n, `${rsaKey.modulusBits} bits`);

  const forged = await forgeSeal(rsaKey.publicJwk, claimsFor());
  check('Pollard rho recovers a factor', forged.factor * forged.otherFactor === forged.modulus);
  check('break is fast', forged.factoringMs < 5000, `${forged.factoringMs.toFixed(0)} ms`);

  const orders = [order()];
  const underRs256 = verifyInstruction(forged.token, {
    mode: 'rs256',
    trustedKeys: [rsaKey.publicJwk],
    orders,
    usedIdentifiers: new Set(),
  });
  check('forged RS256 seal is accepted under RS256', underRs256.accepted, underRs256.reason);

  const ecKey = generateEs256Key();
  const underEs256 = verifyInstruction(forged.token, {
    mode: 'es256',
    trustedKeys: [ecKey.publicJwk],
    orders,
    usedIdentifiers: new Set(),
  });
  check('same forged seal is rejected under ES256', !underEs256.accepted, underEs256.reason);

  const genuineEs256 = createSeal({ algorithm: 'ES256', key: ecKey, claims: claimsFor() });
  const genuineUnderEs256 = verifyInstruction(genuineEs256, {
    mode: 'es256',
    trustedKeys: [ecKey.publicJwk],
    orders,
    usedIdentifiers: new Set(),
  });
  check('genuine ES256 seal is accepted under ES256', genuineUnderEs256.accepted, genuineUnderEs256.reason);

  const genuineRs256 = createSeal({ algorithm: 'RS256', key: rsaKey, claims: claimsFor() });
  const genuineUnderRs256 = verifyInstruction(genuineRs256, {
    mode: 'rs256',
    trustedKeys: [rsaKey.publicJwk],
    orders,
    usedIdentifiers: new Set(),
  });
  check('genuine RS256 seal is accepted under RS256', genuineUnderRs256.accepted, genuineUnderRs256.reason);
}

async function httpJson(path, options = {}) {
  const response = await fetch(`${SEAL_LAB_URL}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(`${path}: ${payload.error ?? response.status}`);
  return payload;
}

async function httpTests() {
  console.log(`\nEnd to end against ${SEAL_LAB_URL}`);

  let state = await httpJson('/api/reset', { method: 'POST' });
  check('app starts on RS256', state.mode === 'rs256');

  const genuine = await httpJson('/api/pay', {
    method: 'POST',
    body: JSON.stringify({ orderId: 'ORD-1001' }),
  });
  check('genuine payment is accepted', genuine.verification.accepted, genuine.verification.reason);
  check('genuine payment moves money', genuine.ledger[0].moneyMoved === true);
  check('genuine payment balance increased', genuine.balances.merchant.balance > 500);

  const forgedToken = await forgeSeal(state.publishedRsaKey, claimsFor());
  const attackRs256 = await httpJson('/api/attack', {
    method: 'POST',
    body: JSON.stringify({ orderId: 'ORD-0421', token: forgedToken.token }),
  });
  check('forged seal is accepted under RS256', attackRs256.verification.accepted, attackRs256.verification.reason);
  check('forged order ships without payment', attackRs256.ledger[0].moneyMoved === false);

  state = await httpJson('/api/mode', { method: 'POST', body: JSON.stringify({ mode: 'es256' }) });
  check('app switches to ES256', state.mode === 'es256');

  const genuineEs256 = await httpJson('/api/pay', {
    method: 'POST',
    body: JSON.stringify({ orderId: 'ORD-1002' }),
  });
  check('genuine payment still works under ES256', genuineEs256.verification.accepted);

  const replayForgery = await forgeSeal(state.publishedRsaKey, claimsFor());
  const attackEs256 = await httpJson('/api/attack', {
    method: 'POST',
    body: JSON.stringify({ orderId: 'ORD-1003', token: replayForgery.token }),
  });
  check('forged seal is rejected under ES256', !attackEs256.verification.accepted, attackEs256.verification.reason);

  await httpJson('/api/mode', { method: 'POST', body: JSON.stringify({ mode: 'rs256' }) });
  await httpJson('/api/reset', { method: 'POST' });
}

await unitTests();
await httpTests();

if (process.exitCode) {
  console.error('\nSeal Lab self test failed.');
} else {
  console.log('\nAll Seal Lab checks passed.');
}
