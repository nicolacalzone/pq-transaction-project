import { forgeSeal } from './bench.js';

if (new URLSearchParams(location.search).get('embed') === '1') {
  document.body.classList.add('embed');
}

const elements = {
  modeRs256: document.getElementById('mode-rs256'),
  modeHybrid: document.getElementById('mode-hybrid'),
  modeEs256: document.getElementById('mode-es256'),
  reset: document.getElementById('reset'),
  railStatus: document.getElementById('rail-status'),
  balances: document.getElementById('balances'),
  orders: document.getElementById('orders'),
  jwks: document.getElementById('jwks'),
  policyTag: document.getElementById('policy-tag'),
  verdict: document.getElementById('verdict'),
  checks: document.getElementById('checks'),
  tokenBox: document.getElementById('token-box'),
  token: document.getElementById('token'),
  attackOrder: document.getElementById('attack-order'),
  forge: document.getElementById('forge'),
  sendForged: document.getElementById('send-forged'),
  benchProgress: document.getElementById('bench-progress'),
  benchOutput: document.getElementById('bench-output'),
  factBits: document.getElementById('fact-bits'),
  factTime: document.getElementById('fact-time'),
  factP: document.getElementById('fact-p'),
  factQ: document.getElementById('fact-q'),
  factD: document.getElementById('fact-d'),
  ledger: document.getElementById('ledger'),
  audit: document.getElementById('audit'),
};

let appState = null;
let initialBalances = null;
let forged = null;

const euro = new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR' });

function formatEuro(value) {
  return euro.format(Number(value));
}

function formatTime(isoString) {
  return new Date(isoString).toLocaleTimeString('en-GB', { hour12: false });
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error ?? `request failed (${response.status})`);
  return payload;
}

async function load() {
  appState = await api('/api/state');
  renderState();
}

function renderState() {
  const state = appState;

  elements.modeRs256.classList.toggle('active', state.mode === 'rs256');
  elements.modeHybrid.classList.toggle('active', state.mode === 'hybrid');
  elements.modeEs256.classList.toggle('active', state.mode === 'es256');
  elements.policyTag.textContent = `policy: ${state.mode.toUpperCase()}`;

  renderRailStatus(state);
  renderBalances(state);
  renderOrders(state);
  renderJwks(state);
  renderAttackOptions(state);
  renderLedger(state);
  renderAudit(state);
}

function renderRailStatus(state) {
  if (state.balancesError) {
    elements.railStatus.className = 'rail-status error';
    elements.railStatus.innerHTML =
      `bank unreachable at ${state.sandboxUrl} — start it with <b>npm run sandbox</b> (${state.balancesError})`;
    return;
  }
  elements.railStatus.className = 'rail-status';
  elements.railStatus.innerHTML =
    `bank connected · <b>${state.sandboxUrl}</b> · real money moves in the Open Bank Project sandbox`;
}

function renderBalances(state) {
  if (!state.balances) {
    elements.balances.innerHTML = '<div class="balance"><span class="who">bank</span><span class="amount">offline</span></div>';
    return;
  }
  if (!initialBalances) initialBalances = state.balances;
  const accounts = [
    ['Alice (payer)', state.balances.alice, initialBalances.alice],
    ['Acme Store (merchant)', state.balances.merchant, initialBalances.merchant],
  ];
  elements.balances.innerHTML = accounts
    .map(([who, current, baseline]) => {
      const delta = Number((current.balance - baseline.balance).toFixed(2));
      const deltaClass = delta > 0 ? 'up' : 'flat';
      const deltaText = delta === 0 ? 'no change' : `${delta > 0 ? '+' : ''}${formatEuro(delta)}`;
      return `
        <div class="balance">
          <span class="who">${who}</span>
          <div class="amount">${formatEuro(current.balance)}</div>
          <div class="delta ${deltaClass}">${deltaText}</div>
        </div>`;
    })
    .join('');
}

function renderOrders(state) {
  elements.orders.innerHTML = state.orders
    .map((order) => {
      const settled =
        order.status === 'awaiting-payment'
          ? ''
          : `<span class="state ${order.settledBy}">${
              order.settledBy === 'forged' ? 'shipped · forged seal' : 'paid · genuine'
            }</span>`;
      const action =
        order.status === 'awaiting-payment'
          ? `<button class="pay-btn" data-pay="${order.id}">Pay ${formatEuro(order.priceEur)}</button>`
          : '';
      return `
        <li class="order ${order.status === 'awaiting-payment' ? '' : 'shipped'}">
          <div class="meta">
            <div class="name">${order.name}</div>
            <div class="id">${order.id}</div>
          </div>
          <div class="price">${formatEuro(order.priceEur)}</div>
          ${settled}
          ${action}
        </li>`;
    })
    .join('');

  for (const button of elements.orders.querySelectorAll('[data-pay]')) {
    button.addEventListener('click', () => payOrder(button.dataset.pay, button));
  }
}

function renderJwks(state) {
  elements.jwks.textContent = JSON.stringify({ keys: state.trustedKeys }, null, 2);
  if (state.mode === 'hybrid') {
    elements.jwks.textContent +=
      '\n\n// hybrid: the bank signs with both keys, the merchant requires both signatures';
  } else if (state.mode === 'es256') {
    elements.jwks.textContent +=
      '\n\n// the RSA key is no longer trusted; the bench kept the copy it was published with';
  }
}

function renderAttackOptions(state) {
  const payable = state.orders.filter((order) => order.status === 'awaiting-payment');
  const previous = elements.attackOrder.value;
  elements.attackOrder.innerHTML = payable
    .map((order) => `<option value="${order.id}">${order.name} — ${formatEuro(order.priceEur)}</option>`)
    .join('');
  if (payable.some((order) => order.id === previous)) elements.attackOrder.value = previous;
  const canForge = payable.length > 0;
  elements.forge.disabled = !canForge;
  if (!canForge) elements.attackOrder.innerHTML = '<option>no unpaid orders left — reset</option>';
}

function renderLedger(state) {
  if (state.ledger.length === 0) {
    elements.ledger.innerHTML =
      '<tr><td colspan="7" class="empty">nothing has moved yet</td></tr>';
    return;
  }
  elements.ledger.innerHTML = state.ledger
    .map(
      (entry) => `
      <tr>
        <td class="mono">${formatTime(entry.at)}</td>
        <td><span class="origin ${entry.origin}">${entry.origin}</span></td>
        <td class="mono">${entry.orderId}</td>
        <td class="mono">${formatEuro(entry.amountEur)}</td>
        <td class="${entry.accepted ? 'yes' : 'no'}">${entry.accepted ? 'yes' : 'no'}</td>
        <td class="${entry.moneyMoved ? 'yes' : 'no'}">${entry.moneyMoved ? 'yes' : 'no'}</td>
        <td>${entry.reason}</td>
      </tr>`,
    )
    .join('');
}

function renderAudit(state) {
  elements.audit.innerHTML = state.audit
    .map(
      (entry) => `
      <li>
        <span class="at">${formatTime(entry.at)}</span>
        <span class="event">${entry.event}</span>
        <span class="detail">${entry.detail}</span>
      </li>`,
    )
    .join('');
}

function renderResult(verification, origin) {
  const forgedAccepted = origin === 'forged' && verification.accepted;
  const rejected = !verification.accepted;

  elements.verdict.className = 'verdict';
  if (forgedAccepted) elements.verdict.classList.add('accepted');
  else if (rejected) elements.verdict.classList.add('rejected');
  else elements.verdict.classList.add('genuine');

  const title = forgedAccepted
    ? 'Forged seal accepted — goods shipped'
    : rejected
      ? 'Instruction rejected'
      : 'Genuine payment accepted — goods released';
  const body = forgedAccepted
    ? `The merchant shipped ${formatEuro(verification.order.priceEur)}. The bank moved €0.00.`
    : rejected
      ? verification.reason
      : `The bank moved ${formatEuro(verification.order.priceEur)} and the seal verified.`;
  elements.verdict.innerHTML = `<p class="verdict-title">${title}</p><p class="verdict-body">${body}</p>`;

  elements.checks.innerHTML = verification.checks
    .map(
      (entry) => `
      <li class="check ${entry.ok ? 'ok' : 'bad'}">
        <span class="icon">${entry.ok ? '✓' : '✗'}</span>
        <span>
          <span class="label">${entry.name}</span>
          <div class="detail">${entry.detail}</div>
        </span>
      </li>`,
    )
    .join('');

  if (verification.payload) {
    elements.tokenBox.hidden = false;
    elements.token.textContent = JSON.stringify(verification.payload, null, 2);
  }
}

async function payOrder(orderId, button) {
  button.disabled = true;
  button.textContent = 'paying…';
  try {
    const result = await api('/api/pay', {
      method: 'POST',
      body: JSON.stringify({ orderId }),
    });
    appState = result;
    renderState();
    renderResult(result.verification, 'genuine');
    forged = null;
    elements.sendForged.disabled = true;
  } catch (error) {
    window.alert(`Payment failed: ${error.message}`);
    button.disabled = false;
  }
}

async function factorAndForge() {
  const orderId = elements.attackOrder.value;
  const order = appState.orders.find((entry) => entry.id === orderId);
  if (!order) return;

  elements.forge.disabled = true;
  elements.sendForged.disabled = true;
  elements.benchProgress.hidden = false;
  elements.benchOutput.hidden = true;
    elements.benchProgress.textContent = 'factoring the published modulus in this tab…';

  try {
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
    const result = await forgeSeal(appState.publishedRsaKey, claims);
    forged = { token: result.token, orderId: order.id };

    elements.benchProgress.hidden = true;
    elements.benchOutput.hidden = false;
    elements.factBits.textContent = `${result.modulusBits} bits`;
    elements.factTime.textContent = `${result.factoringMs.toFixed(0)} ms`;
    elements.factP.textContent = result.factor.toString();
    elements.factQ.textContent = result.otherFactor.toString();
    elements.factD.textContent = result.privateExponent.toString();
    elements.sendForged.disabled = false;
  } catch (error) {
    elements.benchProgress.textContent = `break failed: ${error.message}`;
  } finally {
    elements.forge.disabled = false;
  }
}

async function sendForged() {
  if (!forged) return;
  elements.sendForged.disabled = true;
  try {
    const result = await api('/api/attack', {
      method: 'POST',
      body: JSON.stringify({ orderId: forged.orderId, token: forged.token }),
    });
    appState = result;
    renderState();
    renderResult(result.verification, 'forged');
  } catch (error) {
    window.alert(`Attack failed: ${error.message}`);
  }
}

async function setMode(mode) {
  appState = await api('/api/mode', { method: 'POST', body: JSON.stringify({ mode }) });
  renderState();
  forged = null;
  elements.sendForged.disabled = true;
}

async function reset() {
  try {
    appState = await api('/api/reset', { method: 'POST' });
  } catch (error) {
    window.alert(`Reset failed: ${error.message}`);
    return;
  }
  forged = null;
  initialBalances = appState.balances;
  elements.sendForged.disabled = true;
  elements.benchOutput.hidden = true;
  elements.benchProgress.hidden = true;
  elements.verdict.className = 'verdict';
  elements.verdict.innerHTML =
    '<p class="verdict-title">Waiting for an instruction</p><p class="verdict-body">Pay an order, or forge a seal, to see the merchant\'s decision.</p>';
  elements.checks.innerHTML = '';
  elements.tokenBox.hidden = true;
  renderState();
}

elements.modeRs256.addEventListener('click', () => setMode('rs256'));
elements.modeHybrid.addEventListener('click', () => setMode('hybrid'));
elements.modeEs256.addEventListener('click', () => setMode('es256'));
elements.reset.addEventListener('click', reset);
elements.forge.addEventListener('click', factorAndForge);
elements.sendForged.addEventListener('click', sendForged);

load().catch((error) => {
  elements.railStatus.className = 'rail-status error';
  elements.railStatus.textContent = `could not load state: ${error.message}`;
});
