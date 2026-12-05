const elements = {
  stripeMode: document.getElementById('stripe-mode'),
  reset: document.getElementById('reset'),
  railStatus: document.getElementById('rail-status'),
  receipt: document.getElementById('receipt'),
  products: document.getElementById('products'),
  cartTotal: document.getElementById('cart-total'),
  pay: document.getElementById('pay'),
  merchantRevenue: document.getElementById('merchant-revenue'),
  merchantCount: document.getElementById('merchant-count'),
  orders: document.getElementById('orders'),
  bankStatus: document.getElementById('bank-status'),
  bankError: document.getElementById('bank-error'),
  accounts: document.getElementById('accounts'),
};

let appState = null;
const cart = new Map();

const euro = new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR' });

function formatEuro(value) {
  return euro.format(Number(value));
}

function formatWhen(isoString) {
  return new Date(isoString).toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

async function api(path, options = {}) {
  const response = await fetch(path, { headers: { 'Content-Type': 'application/json' }, ...options });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error ?? `request failed (${response.status})`);
  return payload;
}

async function load() {
  appState = await api('/api/state');
  render();
}

function cartItems() {
  return [...cart.entries()].map(([id, quantity]) => ({ id, quantity }));
}

function cartTotal() {
  return [...cart.entries()].reduce((sum, [id, quantity]) => {
    const product = appState.products.find((entry) => entry.id === id);
    return sum + product.priceEur * quantity;
  }, 0);
}

function render() {
  const state = appState;

  elements.stripeMode.textContent = `stripe ${state.stripeMode}${state.stripeMockPort ? ` :${state.stripeMockPort}` : ''}`;
  elements.stripeMode.classList.toggle('live', state.stripeMode === 'live');

  if (state.bankError) {
    elements.railStatus.className = 'rail-status error';
    elements.railStatus.innerHTML = `bank unreachable — start it with <b>npm run sandbox</b> (${state.bankError})`;
  } else {
    elements.railStatus.className = 'rail-status';
    elements.railStatus.innerHTML = `stripe <b>${state.stripeMode}</b> · bank <b>connected</b> · card rail ready`;
  }

  renderProducts(state);
  renderCart();
  renderMerchant(state);
  renderBank(state);
}

function renderProducts(state) {
  elements.products.innerHTML = state.products
    .map((product) => {
      const quantity = cart.get(product.id) ?? 0;
      return `
        <li class="product">
          <div class="info">
            <div class="name">${product.name}</div>
            <div class="blurb">${product.blurb}</div>
          </div>
          <div class="price">${formatEuro(product.priceEur)}</div>
          <div class="stepper">
            <button data-remove="${product.id}" ${quantity === 0 ? 'disabled' : ''} aria-label="Remove one">−</button>
            <span class="qty">${quantity}</span>
            <button data-add="${product.id}" ${quantity >= 10 ? 'disabled' : ''} aria-label="Add one">+</button>
          </div>
        </li>`;
    })
    .join('');

  for (const button of elements.products.querySelectorAll('[data-add]')) {
    button.addEventListener('click', () => changeQuantity(button.dataset.add, 1));
  }
  for (const button of elements.products.querySelectorAll('[data-remove]')) {
    button.addEventListener('click', () => changeQuantity(button.dataset.remove, -1));
  }
}

function changeQuantity(productId, delta) {
  const next = (cart.get(productId) ?? 0) + delta;
  if (next <= 0) cart.delete(productId);
  else if (next <= 10) cart.set(productId, next);
  renderProducts(appState);
  renderCart();
}

function renderCart() {
  const total = cartTotal();
  elements.cartTotal.textContent = formatEuro(total);
  elements.pay.disabled = total <= 0;
  elements.pay.textContent = total <= 0 ? 'Add something to the cart' : `Pay ${formatEuro(total)} with card`;
}

function renderMerchant(state) {
  elements.merchantRevenue.textContent = formatEuro(state.stats.revenueEur);
  elements.merchantCount.textContent = String(state.stats.count);

  if (state.orders.length === 0) {
    elements.orders.innerHTML = '<li class="empty">no orders yet</li>';
    return;
  }

  elements.orders.innerHTML = state.orders
    .map(
      (order) => `
      <li class="order">
        <div class="top">
          <span class="id">${order.id}</span>
          <span class="amount">${formatEuro(order.totalEur)}</span>
        </div>
        <div class="items">${order.items.map((item) => `${item.quantity}× ${item.name}`).join(', ')}</div>
        <div class="ids">
          <span>stripe <b>${order.stripeChargeId}</b> · <span class="paid">${order.stripeStatus}</span></span>
          <span>bank ${order.bankTransactionRequestId}</span>
        </div>
      </li>`,
    )
    .join('');
}

function renderBank(state) {
  if (!state.bank) {
    elements.bankError.hidden = false;
    elements.bankError.textContent = state.bankError ?? 'bank snapshot unavailable';
    elements.accounts.innerHTML = '';
    return;
  }
  elements.bankError.hidden = true;
  elements.bankStatus.textContent = 'ledger';

  const account = (title, summary) => `
    <div class="account">
      <div class="who">${title}</div>
      <div class="label">${summary.label} · ${summary.accountId}</div>
      <div class="balance">${formatEuro(summary.balance)}</div>
      <table class="tx-table">
        <thead><tr><th>when</th><th>movement</th><th>counterparty</th><th>value</th></tr></thead>
        <tbody>
          ${summary.transactions
            .map(
              (transaction) => `
            <tr>
              <td class="mono">${formatWhen(transaction.posted)}</td>
              <td>${transaction.description}</td>
              <td>${transaction.counterparty}</td>
              <td class="value ${transaction.value < 0 ? 'neg' : 'pos'}">${transaction.value > 0 ? '+' : ''}${formatEuro(transaction.value)}</td>
            </tr>`,
            )
            .join('')}
        </tbody>
      </table>
    </div>`;

  elements.accounts.innerHTML =
    account('Customer · Alice', state.bank.customer) + account('Merchant · Acme Store', state.bank.merchant);
}

function showReceipt(result) {
  elements.receipt.hidden = false;
  elements.receipt.innerHTML = `
    <p class="receipt-title">Card accepted — ${formatEuro(result.order.totalEur)} settled in the bank</p>
    <p class="receipt-body">
      Stripe charge <code>${result.charge.id}</code> (${result.charge.status}) ·
      order <code>${result.order.id}</code> ·
      bank transaction <code>${result.order.bankTransactionRequestId}</code>
    </p>`;
}

async function pay() {
  const items = cartItems();
  if (items.length === 0) return;
  elements.pay.disabled = true;
  elements.pay.textContent = 'Charging the card…';
  try {
    const result = await api('/api/checkout', { method: 'POST', body: JSON.stringify({ items }) });
    appState = result;
    cart.clear();
    render();
    showReceipt(result);
  } catch (error) {
    window.alert(`Payment failed: ${error.message}`);
    renderCart();
  }
}

async function reset() {
  try {
    appState = await api('/api/reset', { method: 'POST' });
  } catch (error) {
    window.alert(`Reset failed: ${error.message}`);
    return;
  }
  cart.clear();
  elements.receipt.hidden = true;
  render();
}

elements.pay.addEventListener('click', pay);
elements.reset.addEventListener('click', reset);

load().catch((error) => {
  elements.railStatus.className = 'rail-status error';
  elements.railStatus.textContent = `could not load state: ${error.message}`;
});
