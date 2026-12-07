import { forgeSeal } from './bench.js';
import { createScenes } from './animations.js';

const slides = [...document.querySelectorAll('.slide')];
const scenes = createScenes(slides);
const sceneFor = (selector) => {
  const index = slides.findIndex((slide) => slide.querySelector(selector));
  return index >= 0 ? scenes[index] : null;
};
const counter = document.getElementById('counter');
const previousButton = document.getElementById('prev');
const nextButton = document.getElementById('next');

const euro = new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR' });
let current = 0;
let activeScene = null;
let forged = null;

function formatEuro(value) {
  return euro.format(Number(value));
}

function fitStage() {
  const embed = document.body.classList.contains('embed');
  const scale = embed
    ? Math.min(window.innerWidth / 1440, window.innerHeight / 810)
    : Math.min((window.innerWidth - 64) / 1440, (window.innerHeight - 120) / 810);
  document.documentElement.style.setProperty('--scale', String(Math.max(scale, 0.2)));
}

function playSeal() {
  const demo = document.getElementById('seal-demo');
  demo.classList.remove('playing');
  void demo.offsetWidth;
  demo.classList.add('playing');
  const sealScene = sceneFor('#seal-visual');
  if (sealScene) sealScene.time = 0;
}

function revealPhases() {
  for (const phases of document.querySelectorAll('.phases')) phases.classList.remove('revealed');
  const phases = slides[current].querySelector('.phases');
  if (!phases) return;
  void phases.offsetWidth;
  phases.classList.add('revealed');
}

function show(index) {
  current = Math.max(0, Math.min(slides.length - 1, index));
  if (activeScene) activeScene.stop();
  slides.forEach((slide, slideIndex) => slide.classList.toggle('active', slideIndex === current));
  counter.textContent = `${current + 1} / ${slides.length}`;
  previousButton.disabled = current === 0;
  nextButton.disabled = current === slides.length - 1;
  if (slides[current].querySelector('#seal-visual')) playSeal();
  revealPhases();
  if (slides[current].querySelector('#flag-visual')) syncFlagMode();
  activeScene = scenes[current] ?? null;
  if (activeScene) activeScene.start();
}

async function readJson(response) {
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error ?? `request failed (${response.status})`);
  return payload;
}

// Part 1 — a real Stripe charge settled in OBP. If Alice cannot cover the
// payment, reseed the bank first so the card is never charged without a
// settlement.
const PAYMENT_PRICE = 250;
let paymentCount = 0;

async function checkout() {
  return readJson(
    await fetch('/api/store/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: [{ id: 'watch', quantity: 1 }] }),
    }),
  );
}

async function runPayment() {
  const button = document.getElementById('pay');
  const result = document.getElementById('pay-result');
  button.disabled = true;
  let recharged = false;
  try {
    const state = await readJson(await fetch('/api/store/state'));
    if (!state.bank || state.bank.customer.balance < PAYMENT_PRICE) {
      result.textContent = 'recharging the bank…';
      await readJson(await fetch('/api/store/reset', { method: 'POST' }));
      recharged = true;
    }
    result.textContent = 'charging the card…';
    let payload;
    try {
      payload = await checkout();
    } catch (error) {
      if (!String(error.message).includes('insufficient bank balance')) throw error;
      await readJson(await fetch('/api/store/reset', { method: 'POST' }));
      recharged = true;
      payload = await checkout();
    }
    paymentCount += 1;
    result.textContent =
      `#${paymentCount}${recharged ? ' · bank recharged' : ''} · ` +
      `Stripe ${payload.charge.id} ${payload.charge.status} · ` +
      `Alice ${formatEuro(payload.bank.customer.balance)} · ` +
      `Merchant ${formatEuro(payload.bank.merchant.balance)}`;
  } catch (error) {
    result.textContent = `payment failed: ${error.message}`;
  } finally {
    button.disabled = false;
  }
}

async function resetStore() {
  const result = document.getElementById('pay-result');
  try {
    const state = await readJson(await fetch('/api/store/reset', { method: 'POST' }));
    paymentCount = 0;
    result.textContent =
      `bank reseeded · Alice ${formatEuro(state.bank.customer.balance)} · ` +
      `Merchant ${formatEuro(state.bank.merchant.balance)}`;
  } catch (error) {
    result.textContent = `reset failed: ${error.message}`;
  }
}

// Part 3 — factor the published modulus and forge the seal.
async function ensureForgeryTarget() {
  let state = await readJson(await fetch('/api/seal/state'));
  if (state.mode !== 'rs256') {
    state = await readJson(
      await fetch('/api/seal/mode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'rs256' }),
      }),
    );
  }
  let order = state.orders.find((entry) => entry.status === 'awaiting-payment');
  if (!order) {
    state = await readJson(await fetch('/api/seal/reset', { method: 'POST' }));
    order = state.orders.find((entry) => entry.status === 'awaiting-payment');
  }
  if (!order) throw new Error('Seal Lab has no unpaid order to target');
  return { state, order };
}

async function runForgery() {
  const button = document.getElementById('forge');
  const sendButton = document.getElementById('send-forged');
  const result = document.getElementById('forge-result');
  button.disabled = true;
  sendButton.disabled = true;
  forged = null;
  result.textContent = 'reading the published key…';
  try {
    const { state, order } = await ensureForgeryTarget();
    const breakScene = sceneFor('#break-visual');
    if (breakScene) breakScene.factor();
    result.textContent = 'factoring the modulus…';
    const claims = {
      iss: 'etri-bank',
      aud: 'acme-store',
      sub: 'alice.etri',
      order_id: order.id,
      amount_eur: order.priceEur,
      currency: 'EUR',
      status: 'succeeded',
      jti: crypto.randomUUID(),
    };
    const breakResult = await forgeSeal(state.publishedRsaKey, claims);
    forged = { token: breakResult.token, orderId: order.id };
    result.textContent =
      `${breakResult.modulusBits}-bit modulus factored in ${breakResult.factoringMs.toFixed(0)} ms · ` +
      `private exponent recovered`;
    sendButton.disabled = false;
  } catch (error) {
    result.textContent = `break failed: ${error.message}`;
  } finally {
    button.disabled = false;
  }
}

async function sendForgery() {
  if (!forged) return;
  const button = document.getElementById('send-forged');
  const result = document.getElementById('forge-result');
  button.disabled = true;
  try {
    const payload = await readJson(
      await fetch('/api/seal/attack', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(forged),
      }),
    );
    const breakScene = sceneFor('#break-visual');
    if (breakScene) breakScene.send(payload.verification.accepted);
    if (payload.verification.accepted) {
      result.textContent =
        `Accepted — the store ships ${formatEuro(payload.order.priceEur)}. The bank moved €0.00.`;
    } else {
      result.textContent = `Rejected — ${payload.verification.reason}`;
    }
  } catch (error) {
    result.textContent = `attack failed: ${error.message}`;
  }
}

let flagMode = 'rs256';

function applyFlagMode(mode) {
  flagMode = mode;
  for (const button of document.querySelectorAll('[data-flag-mode]')) {
    button.classList.toggle('active', button.dataset.flagMode === mode);
  }
  const thumb = document.getElementById('switch-thumb');
  if (thumb) {
    const order = { rs256: 0, hybrid: 1, es256: 2 };
    thumb.className = `switch-thumb ${mode}`;
    thumb.style.transform = `translateX(${order[mode] * 100}%)`;
  }
  const result = document.getElementById('flag-result');
  if (result) {
    result.textContent = `policy: ${
      mode === 'rs256'
        ? 'old · RS256 only'
        : mode === 'hybrid'
          ? 'hybrid · RS256 and ES256, both required'
          : 'new · ES256 only, old signature rejected'
    }`;
  }
  const flagScene = sceneFor('#flag-visual');
  if (flagScene) flagScene.setMode(mode);
}

async function syncFlagMode() {
  try {
    const state = await readJson(await fetch('/api/seal/state'));
    applyFlagMode(state.mode);
  } catch (error) {
    const result = document.getElementById('flag-result');
    if (result) result.textContent = `flag unavailable: ${error.message}`;
  }
}

async function setFlagMode(mode) {
  try {
    await readJson(
      await fetch('/api/seal/mode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode }),
      }),
    );
    applyFlagMode(mode);
  } catch (error) {
    const result = document.getElementById('flag-result');
    if (result) result.textContent = `mode failed: ${error.message}`;
  }
}

async function testOldSeal() {
  const button = document.getElementById('test-seal');
  const result = document.getElementById('flag-result');
  button.disabled = true;
  try {
    let state = await readJson(await fetch('/api/seal/state'));
    let order = state.orders.find((entry) => entry.status === 'awaiting-payment');
    if (!order) {
      state = await readJson(await fetch('/api/seal/reset', { method: 'POST' }));
      order = state.orders.find((entry) => entry.status === 'awaiting-payment');
      applyFlagMode(state.mode);
    }
    if (!order) throw new Error('no unpaid order to target');
    const claims = {
      iss: 'etri-bank',
      aud: 'acme-store',
      sub: 'alice.etri',
      order_id: order.id,
      amount_eur: order.priceEur,
      currency: 'EUR',
      status: 'succeeded',
      jti: crypto.randomUUID(),
    };
    const forgedResult = await forgeSeal(state.publishedRsaKey, claims);
    const payload = await readJson(
      await fetch('/api/seal/attack', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: order.id, token: forgedResult.token }),
      }),
    );
    const accepted = payload.verification.accepted;
    const flagScene = sceneFor('#flag-visual');
    if (flagScene) flagScene.setResult(accepted);
    result.textContent = accepted
      ? 'Accepted — the old signature still verifies. The bank moved €0.00.'
      : `Rejected — ${payload.verification.reason}`;
  } catch (error) {
    result.textContent = `test failed: ${error.message}`;
  } finally {
    button.disabled = false;
  }
}

previousButton.addEventListener('click', () => show(current - 1));
nextButton.addEventListener('click', () => show(current + 1));
document.getElementById('pay').addEventListener('click', runPayment);
document.getElementById('reset-store').addEventListener('click', resetStore);
document.getElementById('replay-seal')?.addEventListener('click', playSeal);
document.getElementById('forge')?.addEventListener('click', runForgery);
document.getElementById('send-forged')?.addEventListener('click', sendForgery);
for (const button of document.querySelectorAll('[data-flag-mode]')) {
  button.addEventListener('click', () => setFlagMode(button.dataset.flagMode));
}
document.getElementById('test-seal')?.addEventListener('click', testOldSeal);

window.addEventListener('resize', fitStage);
window.addEventListener('keydown', (event) => {
  if (event.key === 'ArrowRight' || event.key === ' ') {
    event.preventDefault();
    show(current + 1);
  } else if (event.key === 'ArrowLeft') {
    event.preventDefault();
    show(current - 1);
  }
});

if (new URLSearchParams(window.location.search).has('embed')) {
  document.body.classList.add('embed');
}
fitStage();
show(0);
