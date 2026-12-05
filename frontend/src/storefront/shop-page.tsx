import { useEffect, useState } from 'react';
import { AttackerPanel } from './attacker-panel';
import { storeApi } from './api';
import { BrandMark, SITES, useSiteIdentity } from './brand';
import { BagIcon, CheckIcon, CloseIcon, LockIcon, TerminalIcon } from './icons';
import { AlgBadge, CheckList, ScreenNav, TokenView, errorText, eur } from './shared';
import type { CheckoutResult, Product } from './types';
import './shop.css';

type CheckoutStep =
  | { step: 'card' }
  | { step: 'paying' }
  | { step: 'otp'; orderId: string; total: string; busy: boolean; error?: string }
  | { step: 'done'; result: Extract<CheckoutResult, { kind: 'paid' }> }
  | { step: 'error'; message: string };


function useEscape(onEscape: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onEscape();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onEscape]);
}

function ProductCard({ product, onBuy }: { product: Product; onBuy: () => void }) {
  return (
    <article className="sf-shop-card">
      <button type="button" className="sf-shop-card-media" onClick={onBuy} aria-label={`Buy ${product.name} now`}>
        <img src={product.image} alt={product.name} loading="lazy" />
        {product.badge && <span className="sf-shop-card-tag">{product.badge}</span>}
      </button>
      <div className="sf-shop-card-body">
        <div className="sf-shop-card-title">
          <h3>{product.name}</h3>
          <span className="sf-shop-num">{eur(product.price)}</span>
        </div>
        <p className="sf-shop-card-kind">{product.kind}</p>
        <p className="sf-shop-card-desc">{product.description}</p>
        <button className="sf-shop-btn sf-shop-btn-primary" onClick={onBuy} aria-label={`Buy ${product.name} now`}>
          <BagIcon size={16} /> Buy now!
        </button>
      </div>
    </article>
  );
}

function OrderSummary({ product }: { product: Product }) {
  return (
    <ul className="sf-shop-summary">
      <li>
        <img src={product.image} alt="" />
        <span>{product.name}</span>
        <span className="sf-shop-num">{eur(product.price)}</span>
      </li>
      <li className="sf-shop-summary-total">
        <span>Total</span>
        <span className="sf-shop-num">{eur(product.price)}</span>
      </li>
    </ul>
  );
}

function CheckoutModal({ product, onClose }: { product: Product; onClose: () => void }) {
  const [state, setState] = useState<CheckoutStep>({ step: 'card' });
  const [otp, setOtp] = useState('');
  useEscape(onClose);

  const handle = (result: CheckoutResult) => {
    if (result.kind === 'otp-required') {
      setState({ step: 'otp', orderId: result.order.id, total: result.order.total.amount, busy: false });
      return;
    }
    setState({ step: 'done', result });
  };

  const pay = async () => {
    setState({ step: 'paying' });
    try {
      handle(await storeApi.checkout([{ productId: product.id, quantity: 1 }]));
    } catch (err) {
      setState({ step: 'error', message: errorText(err) });
    }
  };

  const confirm = async (orderId: string, total: string) => {
    setState({ step: 'otp', orderId, total, busy: true });
    try {
      handle(await storeApi.confirmOtp(orderId, otp));
    } catch (err) {
      setState({ step: 'otp', orderId, total, busy: false, error: errorText(err) });
    }
  };

  return (
    <div className="sf-shop-overlay sf-shop-overlay-center" onClick={onClose}>
      <div className="sf-shop-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="sf-checkout-title">
        <button className="sf-shop-icon-btn sf-shop-modal-close" onClick={onClose} aria-label="Close checkout">
          <CloseIcon />
        </button>

        {(state.step === 'card' || state.step === 'paying') && (
          <>
            <h2 id="sf-checkout-title" className="sf-shop-modal-title"><LockIcon size={20} /> Checkout</h2>
            <OrderSummary product={product} />
            <p className="sf-shop-muted">Paid from Giulia's Dystopia Bank account. Sandbox card, no real money.</p>
            <div className="sf-shop-form">
              <label>Card number<input value="4242 4242 4242 4242" readOnly /></label>
              <div className="sf-shop-form-row">
                <label>Expiry<input value="12 / 29" readOnly /></label>
                <label>CVC<input value="123" readOnly /></label>
              </div>
              <label>Name on card<input value="Giulia Demo" readOnly /></label>
            </div>
            <button className="sf-shop-btn sf-shop-btn-primary sf-shop-btn-block" disabled={state.step === 'paying'} onClick={pay}>
              {state.step === 'paying' ? <><span className="sf-shop-spinner" /> Contacting the bank…</> : `Pay ${eur(product.price)}`}
            </button>
          </>
        )}

        {state.step === 'otp' && (
          <>
            <div className="sf-shop-bank-step">
              <BrandMark site="bank" size={24} />
              <span>{SITES.bank.name} · secure payment check</span>
            </div>
            <h2 id="sf-checkout-title" className="sf-shop-modal-title">Confirm with your bank</h2>
            <p className="sf-shop-muted">
              Dystopia Bank sent a one-time code to approve {eur({ currency: 'EUR', amount: state.total })}. Sandbox code: 123.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                confirm(state.orderId, state.total);
              }}
            >
              <input
                className="sf-shop-otp"
                autoFocus
                inputMode="numeric"
                autoComplete="one-time-code"
                aria-label="One-time code"
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                maxLength={8}
              />
              {state.error && <div className="sf-shop-alert" role="alert">{state.error}</div>}
              <button type="submit" className="sf-shop-btn sf-shop-btn-primary sf-shop-btn-block" disabled={state.busy || otp.length === 0}>
                {state.busy ? <><span className="sf-shop-spinner" /> Confirming…</> : 'Confirm payment'}
              </button>
            </form>
          </>
        )}

        {state.step === 'done' && (
          <>
            <div className="sf-shop-success" aria-hidden="true"><CheckIcon size={28} /></div>
            <h2 id="sf-checkout-title" className="sf-shop-modal-title">Order {state.result.order.id} confirmed</h2>
            <p className="sf-shop-muted">Paid and verified. Your bank signed a payment receipt and brainrot.store checked it before shipping.</p>
            <div className="sf-shop-receipt">
              <span>Receipt signed with</span>
              <AlgBadge alg={state.result.delivery.algorithm} />
            </div>
            <details className="sf-shop-details">
              <summary>Signed receipt and merchant checks</summary>
              <TokenView token={state.result.receiptToken} />
              <CheckList checks={state.result.delivery.checks} />
            </details>
            <button className="sf-shop-btn sf-shop-btn-outline sf-shop-btn-block" onClick={onClose}>Continue shopping</button>
          </>
        )}

        {state.step === 'error' && (
          <>
            <h2 id="sf-checkout-title" className="sf-shop-modal-title">Payment failed</h2>
            <div className="sf-shop-alert" role="alert">{state.message}</div>
            <button className="sf-shop-btn sf-shop-btn-primary sf-shop-btn-block" onClick={() => setState({ step: 'card' })}>Try again</button>
          </>
        )}
      </div>
    </div>
  );
}

export function ShopPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [buying, setBuying] = useState<Product | null>(null);
  const [attackerOpen, setAttackerOpen] = useState(false);
  useSiteIdentity('shop');

  useEffect(() => {
    storeApi.products().then(setProducts, (err) => setError(errorText(err)));
  }, []);

  return (
    <div className="sf-shop">
      <ScreenNav current="#/shop" />
      <header className="sf-shop-header">
        <a className="sf-shop-wordmark" href="#/shop" aria-label="brainrot.store home">
          <BrandMark site="shop" size={30} />
          brainrot.store
        </a>
        <nav className="sf-shop-header-actions" aria-label="Shop">
          <button className="sf-shop-btn sf-shop-btn-quiet" onClick={() => setAttackerOpen(true)}>
            <TerminalIcon size={16} /> Attacker
          </button>
        </nav>
      </header>

      <main>
        {error && <div className="sf-shop-alert sf-shop-container" role="alert">{error}</div>}

        <section className="sf-shop-container sf-shop-collection" aria-labelledby="sf-collection-title">
          <div className="sf-shop-section-head">
            <h2 id="sf-collection-title">The collection</h2>
            {products.length > 0 && <span className="sf-shop-muted">{products.length} pieces</span>}
          </div>
          <div className="sf-shop-grid">
            {products.map((p) => (
              <ProductCard key={p.id} product={p} onBuy={() => setBuying(p)} />
            ))}
          </div>
        </section>
      </main>

      <footer className="sf-shop-footer">
        <span className="sf-shop-wordmark sf-shop-wordmark-sm">brainrot.store</span>
        <span className="sf-shop-muted">Demo store. No real goods, no real money.</span>
      </footer>

      {buying && <CheckoutModal product={buying} onClose={() => setBuying(null)} />}

      {attackerOpen && <AttackerPanel products={products} onClose={() => setAttackerOpen(false)} />}
    </div>
  );
}
