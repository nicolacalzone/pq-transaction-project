import { useEffect, useRef, useState } from 'react';
import { AttackerPanel } from './attacker-panel';
import { storeApi, type CartItem } from './api';
import { BagIcon, CheckIcon, CloseIcon, LockIcon, MinusIcon, PlusIcon, TerminalIcon } from './icons';
import { AlgBadge, CheckList, ScreenNav, TokenView, errorText, eur } from './shared';
import type { CheckoutResult, Product } from './types';
import './shop.css';

const HERO_PRODUCT_ID = 'tung-tung-tung-sahur';
const MAX_QUANTITY = 10;

type CheckoutStep =
  | { step: 'card' }
  | { step: 'paying' }
  | { step: 'otp'; orderId: string; total: string; busy: boolean; error?: string }
  | { step: 'done'; result: Extract<CheckoutResult, { kind: 'paid' }> }
  | { step: 'error'; message: string };

const money = (amount: number) => eur({ currency: 'EUR', amount: amount.toFixed(2) });
const unitPrice = (products: Product[], productId: string) => Number(products.find((p) => p.id === productId)?.price.amount ?? 0);
const cartTotal = (items: CartItem[], products: Product[]) => items.reduce((sum, i) => sum + unitPrice(products, i.productId) * i.quantity, 0);

function useEscape(onEscape: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onEscape();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onEscape]);
}

function ProductCard({ product, inCart, onAdd }: { product: Product; inCart: number; onAdd: () => void }) {
  return (
    <article className="sf-shop-card">
      <div className="sf-shop-card-media">
        <img src={product.image} alt={product.name} loading="lazy" />
        {product.badge && <span className="sf-shop-card-tag">{product.badge}</span>}
      </div>
      <div className="sf-shop-card-body">
        <div className="sf-shop-card-title">
          <h3>{product.name}</h3>
          <span className="sf-shop-num">{eur(product.price)}</span>
        </div>
        <p className="sf-shop-card-kind">{product.kind}</p>
        <p className="sf-shop-card-desc">{product.description}</p>
        <button className="sf-shop-btn sf-shop-btn-outline" onClick={onAdd} aria-label={`Add ${product.name} to cart`}>
          {inCart > 0 ? <CheckIcon size={16} /> : <PlusIcon size={16} />}
          {inCart > 0 ? `In cart (${inCart}) · add one` : 'Add to cart'}
        </button>
      </div>
    </article>
  );
}

function OrderSummary({ items, products }: { items: CartItem[]; products: Product[] }) {
  return (
    <ul className="sf-shop-summary">
      {items.map((i) => {
        const p = products.find((x) => x.id === i.productId);
        if (!p) return null;
        return (
          <li key={i.productId}>
            <img src={p.image} alt="" />
            <span>{p.name} <span className="sf-shop-muted">× {i.quantity}</span></span>
            <span className="sf-shop-num">{money(Number(p.price.amount) * i.quantity)}</span>
          </li>
        );
      })}
      <li className="sf-shop-summary-total">
        <span>Total</span>
        <span className="sf-shop-num">{money(cartTotal(items, products))}</span>
      </li>
    </ul>
  );
}

function CheckoutModal({ items, products, onClose, onPaid }: { items: CartItem[]; products: Product[]; onClose: () => void; onPaid: () => void }) {
  const [state, setState] = useState<CheckoutStep>({ step: 'card' });
  const [otp, setOtp] = useState('');
  useEscape(onClose);

  const handle = (result: CheckoutResult) => {
    if (result.kind === 'otp-required') {
      setState({ step: 'otp', orderId: result.order.id, total: result.order.total.amount, busy: false });
      return;
    }
    setState({ step: 'done', result });
    onPaid();
  };

  const pay = async () => {
    setState({ step: 'paying' });
    try {
      handle(await storeApi.checkout(items));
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
            <OrderSummary items={items} products={products} />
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
              {state.step === 'paying' ? <><span className="sf-shop-spinner" /> Contacting the bank…</> : `Pay ${money(cartTotal(items, products))}`}
            </button>
          </>
        )}

        {state.step === 'otp' && (
          <>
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
            <p className="sf-shop-muted">Paid and verified. Your bank signed a payment receipt and brain.rot checked it before shipping.</p>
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

function CartDrawer({
  items,
  products,
  onClose,
  onQuantity,
  onCheckout,
}: {
  items: CartItem[];
  products: Product[];
  onClose: () => void;
  onQuantity: (productId: string, quantity: number) => void;
  onCheckout: () => void;
}) {
  useEscape(onClose);
  return (
    <div className="sf-shop-overlay" onClick={onClose}>
      <aside className="sf-shop-drawer" onClick={(e) => e.stopPropagation()} aria-label="Cart">
        <div className="sf-shop-drawer-head">
          <h2>Cart</h2>
          <button className="sf-shop-icon-btn" onClick={onClose} aria-label="Close cart"><CloseIcon /></button>
        </div>
        {items.length === 0 && <p className="sf-shop-muted sf-shop-drawer-empty">Your cart is empty. Tung tung tung…</p>}
        <ul className="sf-shop-lines">
          {items.map((i) => {
            const p = products.find((x) => x.id === i.productId);
            if (!p) return null;
            return (
              <li key={i.productId}>
                <img src={p.image} alt="" />
                <div className="sf-shop-line-main">
                  <strong>{p.name}</strong>
                  <span className="sf-shop-muted sf-shop-num">{eur(p.price)}</span>
                  <div className="sf-shop-stepper" role="group" aria-label={`Quantity of ${p.name}`}>
                    <button onClick={() => onQuantity(p.id, i.quantity - 1)} aria-label="One less"><MinusIcon size={14} /></button>
                    <span className="sf-shop-num" aria-live="polite">{i.quantity}</span>
                    <button onClick={() => onQuantity(p.id, i.quantity + 1)} disabled={i.quantity >= MAX_QUANTITY} aria-label="One more"><PlusIcon size={14} /></button>
                  </div>
                </div>
                <button className="sf-shop-link" onClick={() => onQuantity(p.id, 0)}>Remove</button>
              </li>
            );
          })}
        </ul>
        {items.length > 0 && (
          <div className="sf-shop-drawer-foot">
            <div className="sf-shop-drawer-total">
              <span>Total</span>
              <strong className="sf-shop-num">{money(cartTotal(items, products))}</strong>
            </div>
            <button className="sf-shop-btn sf-shop-btn-primary sf-shop-btn-block" onClick={onCheckout}>Checkout</button>
            <p className="sf-shop-muted sf-shop-fine">Orders of €100 or more are confirmed with a one-time code from your bank.</p>
          </div>
        )}
      </aside>
    </div>
  );
}

export function ShopPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [checkout, setCheckout] = useState(false);
  const [attackerOpen, setAttackerOpen] = useState(false);
  const collectionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    storeApi.products().then(setProducts, (err) => setError(errorText(err)));
  }, []);

  const quantityOf = (productId: string) => cart.find((i) => i.productId === productId)?.quantity ?? 0;
  const setQuantity = (productId: string, quantity: number) =>
    setCart((c) => {
      const clamped = Math.min(Math.max(quantity, 0), MAX_QUANTITY);
      if (clamped === 0) return c.filter((i) => i.productId !== productId);
      return c.some((i) => i.productId === productId)
        ? c.map((i) => (i.productId === productId ? { ...i, quantity: clamped } : i))
        : [...c, { productId, quantity: clamped }];
    });
  const add = (productId: string) => {
    setQuantity(productId, quantityOf(productId) + 1);
    setCartOpen(true);
  };
  const count = cart.reduce((s, i) => s + i.quantity, 0);
  const hero = products.find((p) => p.id === HERO_PRODUCT_ID) ?? products[0];

  return (
    <div className="sf-shop">
      <ScreenNav current="#/shop" />
      <header className="sf-shop-header">
        <a className="sf-shop-wordmark" href="#/shop" aria-label="brain.rot home">brain.rot</a>
        <nav className="sf-shop-header-actions" aria-label="Shop">
          <button className="sf-shop-btn sf-shop-btn-quiet" onClick={() => setAttackerOpen(true)}>
            <TerminalIcon size={16} /> Attacker
          </button>
          <button className="sf-shop-btn sf-shop-btn-outline" onClick={() => setCartOpen(true)} aria-label={`Cart, ${count} items`}>
            <BagIcon size={16} /> Cart
            {count > 0 && <span className="sf-shop-count sf-shop-num">{count}</span>}
          </button>
        </nav>
      </header>

      <main>
        {hero && (
          <section className="sf-shop-hero">
            <div className="sf-shop-hero-copy">
              <h1>Tung Tung Tung Sahur, now articulated.</h1>
              <p>Seven joints, a bat that stays in his hand and the stare you already know. Printed and hand-finished in Milano.</p>
              <div className="sf-shop-hero-actions">
                <button className="sf-shop-btn sf-shop-btn-primary sf-shop-btn-lg" onClick={() => add(hero.id)}>
                  Add to cart · {eur(hero.price)}
                </button>
                <button className="sf-shop-link" onClick={() => collectionRef.current?.scrollIntoView({ behavior: 'smooth' })}>
                  Browse the collection
                </button>
              </div>
              <p className="sf-shop-fine sf-shop-muted">Free shipping over €50 · Ships in 2 days from Milano</p>
            </div>
            <div className="sf-shop-hero-media">
              <img src="/products/ttt1.jpg" alt="Tung Tung Tung Sahur articulated figure standing on a wooden fence in a field" />
            </div>
          </section>
        )}

        {error && <div className="sf-shop-alert sf-shop-container" role="alert">{error}</div>}

        <section className="sf-shop-container sf-shop-collection" ref={collectionRef} aria-labelledby="sf-collection-title">
          <div className="sf-shop-section-head">
            <h2 id="sf-collection-title">The collection</h2>
            {products.length > 0 && <span className="sf-shop-muted">{products.length} pieces</span>}
          </div>
          <div className="sf-shop-grid">
            {products.map((p) => (
              <ProductCard key={p.id} product={p} inCart={quantityOf(p.id)} onAdd={() => add(p.id)} />
            ))}
          </div>
        </section>
      </main>

      <footer className="sf-shop-footer">
        <span className="sf-shop-wordmark sf-shop-wordmark-sm">brain.rot</span>
        <span className="sf-shop-muted">Demo store. No real goods, no real money.</span>
      </footer>

      {cartOpen && (
        <CartDrawer
          items={cart}
          products={products}
          onClose={() => setCartOpen(false)}
          onQuantity={setQuantity}
          onCheckout={() => {
            setCartOpen(false);
            setCheckout(true);
          }}
        />
      )}

      {checkout && (
        <CheckoutModal
          items={cart}
          products={products}
          onClose={() => setCheckout(false)}
          onPaid={() => setCart([])}
        />
      )}

      {attackerOpen && <AttackerPanel products={products} onClose={() => setAttackerOpen(false)} />}
    </div>
  );
}
