import { useState } from 'react';
import { storeApi } from './api';
import { BrandMark, SITES, useSiteIdentity } from './brand';
import { AlertIcon, BagIcon, BanIcon, BankIcon, CheckIcon, LockIcon, RotateIcon } from './icons';
import { AlgBadge, BackendSwitch, CheckList, ScreenNav, TokenView, errorText, eur, time, usePolling } from './shared';
import type { Delivery, MigrationMode, Order } from './types';
import './shop.css';
import './merchant.css';

const POLL_MS = 1500;

type Outcome = 'valid' | 'invalid' | 'fraud';

const outcomeOf = (d: Delivery): Outcome => (d.accepted && d.reconciliation.status === 'missing' ? 'fraud' : d.accepted ? 'valid' : 'invalid');

const OUTCOME_TITLE: Record<Outcome, string> = {
  fraud: 'Valid signature, but no money: you were defrauded',
  valid: 'Valid receipt: payment confirmed, ship it',
  invalid: 'Invalid receipt: fraud attempt blocked',
};

const ORDER_STATUS: Record<Order['status'], string> = {
  'awaiting-payment': 'Awaiting payment',
  paid: 'Paid',
  shipped: 'Shipped',
};

function OutcomeIcon({ outcome, size }: { outcome: Outcome; size?: number }) {
  if (outcome === 'fraud') return <AlertIcon size={size} />;
  if (outcome === 'valid') return <CheckIcon size={size} />;
  return <BanIcon size={size} />;
}

function Verdict({ delivery }: { delivery: Delivery }) {
  const outcome = outcomeOf(delivery);
  return (
    <div className={`sf-m-verdict ${outcome}`}>
      <div className="sf-m-verdict-icon" aria-hidden="true"><OutcomeIcon outcome={outcome} size={26} /></div>
      <div>
        <div className="sf-m-verdict-title">{OUTCOME_TITLE[outcome]}</div>
        <div className="sf-m-verdict-sub">
          {delivery.orderId ?? 'unknown order'} · received {time(delivery.receivedAt)} · {delivery.reason}
        </div>
        {delivery.reconciliation.status !== 'not-checked' && <div className="sf-m-verdict-sub">Bank reconciliation: {delivery.reconciliation.detail}</div>}
      </div>
    </div>
  );
}

function RecheckTag({ delivery }: { delivery: Delivery }) {
  if (!delivery.recheck) return null;
  return (
    <span className={`sf-m-tag ${delivery.recheck.ok ? 'ok' : 'fail'}`} title={delivery.recheck.detail}>
      {delivery.recheck.ok ? 'still valid' : 'not valid now'}
    </span>
  );
}

function RecheckPanel({ delivery }: { delivery: Delivery }) {
  if (!delivery.recheck) return null;
  return (
    <div className={`sf-m-recheck ${delivery.recheck.ok ? 'ok' : 'fail'}`}>
      <div className="sf-m-recheck-title">
        {delivery.recheck.ok ? 'Re-checked: still authentic with today’s bank keys' : 'Re-checked: not authentic with today’s bank keys'}
        <span className="sf-m-muted"> · {time(delivery.recheck.at)}</span>
      </div>
      <CheckList checks={delivery.recheck.checks} />
    </div>
  );
}

function OrderRow({ order, delivery }: { order: Order; delivery: Delivery | undefined }) {
  const rec = delivery?.reconciliation.status;
  return (
    <tr>
      <td><code>{order.id}</code></td>
      <td>{order.lines.map((l) => `${l.quantity}× ${l.name}`).join(', ')}</td>
      <td className="num">{eur(order.total)}</td>
      <td><span className={`sf-m-state ${order.status}`}><span className="sf-m-dot" />{ORDER_STATUS[order.status]}</span></td>
      <td>{delivery ? <AlgBadge alg={delivery.algorithm} size="sm" /> : <span className="sf-m-muted">—</span>}</td>
      <td>
        {rec === 'settled' && <span className="sf-m-state settled"><span className="sf-m-dot" />Money received</span>}
        {rec === 'missing' && <span className="sf-m-state missing"><AlertIcon size={16} />No money: fraud</span>}
        {(!rec || rec === 'not-checked') && <span className="sf-m-muted">{delivery ? 'Not reconciled' : '—'}</span>}
      </td>
    </tr>
  );
}

export function MerchantPage() {
  useSiteIdentity('merchant');
  const { data, error, refresh } = usePolling(storeApi.merchantState, POLL_MS);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [rechecking, setRechecking] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const deliveries = data?.deliveries ?? [];
  const selected = deliveries.find((d) => d.id === selectedId) ?? deliveries[0];
  const rejected = data?.stats.rejected ?? 0;
  const defrauded = data?.stats.defrauded ?? 0;

  const reconcile = async () => {
    setBusy(true);
    setActionError(null);
    try {
      await storeApi.reconcile();
      await refresh();
    } catch (err) {
      setActionError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const setMode = async (mode: MigrationMode) => {
    setSwitching(true);
    setActionError(null);
    try {
      await storeApi.setMerchantPolicy({ mode });
      await refresh();
    } catch (err) {
      setActionError(errorText(err));
    } finally {
      setSwitching(false);
    }
  };

  const recheck = async () => {
    setRechecking(true);
    setActionError(null);
    try {
      await storeApi.recheck();
      await refresh();
    } catch (err) {
      setActionError(errorText(err));
    } finally {
      setRechecking(false);
    }
  };

  return (
    <div className="sf-shop sf-merchant">
      <ScreenNav current="#/merchant" />
      <header className="sf-shop-header">
        <div className="sf-m-brandline">
          <a className="sf-shop-wordmark" href="#/merchant" aria-label={`${SITES.merchant.name} ${SITES.merchant.area} home`}>
            <BrandMark site="shop" size={30} />
            {SITES.merchant.name}
          </a>
          <span className="sf-m-env"><LockIcon size={13} />{SITES.merchant.area}</span>
        </div>
        <nav className="sf-shop-header-actions" aria-label="Seller console">
          <a className="sf-shop-btn sf-shop-btn-quiet sf-m-viewstore" href="#/store" aria-label="View store">
            <BagIcon size={16} /><span>View store</span>
          </a>
        </nav>
      </header>
      <div className="sf-m-staffbar">
        <div className="sf-shop-container sf-m-staffbar-inner">
          <span>Staff view. Customers never see this page.</span>
          <span className="sf-m-trust">
            Bank keys trusted (JWKS)
            {(data?.trustedAlgorithms ?? []).map((a) => (
              <AlgBadge key={a} alg={a} size="sm" />
            ))}
          </span>
        </div>
      </div>

      <main className="sf-shop-container sf-m-main">
        <div className="sf-m-pagehead">
          <h1 className="sf-m-title">Receipt verification</h1>
          <div className="sf-m-pagehead-actions">
            <BackendSwitch mode={data?.policy.mode ?? null} busy={switching} onChange={setMode} />
            <button
              className="sf-shop-btn sf-shop-btn-outline"
              onClick={recheck}
              disabled={rechecking || deliveries.length === 0}
              title="Verify every stored receipt again with the keys the bank publishes now"
            >
              {rechecking ? <span className="sf-shop-spinner" /> : <RotateIcon size={16} />}
              {rechecking ? 'Re-checking…' : 'Re-check with today’s bank keys'}
            </button>
          </div>
        </div>

        {(error || actionError) && <div className="sf-m-alert" role="alert">{error ?? actionError}</div>}

        <dl className="sf-m-kpis">
          <div><dt>Orders shipped</dt><dd>{data?.stats.shipped ?? 0}</dd></div>
          <div><dt>Receipts rejected</dt><dd className={rejected > 0 ? 'invalid' : ''}>{rejected}</dd></div>
          <div><dt>Defrauded (shipped, unpaid)</dt><dd className={defrauded > 0 ? 'fraud' : ''}>{defrauded}</dd></div>
          <div><dt>Revenue (per signed receipts)</dt><dd>{eur(data?.stats.revenue)}</dd></div>
        </dl>

        <div className="sf-m-split">
          <section className="sf-m-panel" aria-labelledby="sf-m-incoming">
            <div className="sf-m-panel-head">
              <h2 id="sf-m-incoming">Incoming receipts</h2>
              {deliveries.length > 0 && <span className="sf-m-muted num">{deliveries.length}</span>}
            </div>
            {deliveries.length === 0 && <p className="sf-m-empty">No receipts yet. Buy something in the shop.</p>}
            <ul className="sf-m-list">
              {deliveries.map((d) => {
                const outcome = outcomeOf(d);
                return (
                  <li key={d.id}>
                    <button className={`${outcome} ${selected?.id === d.id ? 'active' : ''}`} onClick={() => setSelectedId(d.id)} aria-pressed={selected?.id === d.id}>
                      <span className="sf-m-list-icon" aria-label={outcome}><OutcomeIcon outcome={outcome} size={16} /></span>
                      <span className="sf-m-list-main">
                        <span className="sf-m-list-row">
                          <strong>{d.orderId ?? '?'}</strong>
                          <span className="num">€{String(d.claims?.amount ?? '?')}</span>
                        </span>
                        <span className="sf-m-list-row">
                          <span className="sf-m-list-time num">{time(d.receivedAt)}</span>
                          <span className="sf-m-list-tags">
                            <RecheckTag delivery={d} />
                            <AlgBadge alg={d.algorithm} size="sm" />
                          </span>
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="sf-m-panel" aria-label="Selected receipt">
            {selected ? (
              <>
                <Verdict delivery={selected} />
                <div className="sf-m-meta">
                  <AlgBadge alg={selected.algorithm} size="lg" />
                  <span>kid <code>{selected.kid ?? '—'}</code></span>
                  <span className="num">signature {selected.signatureBytes.toLocaleString('en')} B</span>
                  <span className="num">verified in {selected.verifyMs.toFixed(2)} ms</span>
                </div>
                <CheckList checks={selected.checks} />
                <RecheckPanel delivery={selected} />
                <details className="sf-m-details">
                  <summary>Raw token</summary>
                  <TokenView token={selected.token} />
                </details>
              </>
            ) : (
              <p className="sf-m-empty">Select a receipt.</p>
            )}
          </section>
        </div>

        <section className="sf-m-panel" aria-labelledby="sf-m-orders">
          <div className="sf-m-panel-head">
            <h2 id="sf-m-orders">Orders</h2>
            <button className="sf-shop-btn sf-shop-btn-primary" onClick={reconcile} disabled={busy}>
              {busy ? <span className="sf-shop-spinner" /> : <BankIcon size={16} />}
              {busy ? 'Asking the bank…' : 'Reconcile with the bank ledger'}
            </button>
          </div>
          <div className="sf-m-table-wrap">
            <table className="sf-m-table">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Items</th>
                  <th className="num">Total</th>
                  <th>Status</th>
                  <th>Receipt</th>
                  <th>Money</th>
                </tr>
              </thead>
              <tbody>
                {(data?.orders ?? []).map((o) => (
                  <OrderRow key={o.id} order={o} delivery={deliveries.find((d) => d.id === o.paidByDelivery)} />
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      <footer className="sf-shop-footer">
        <span className="sf-shop-wordmark sf-shop-wordmark-sm">{SITES.merchant.name}</span>
        <span className="sf-shop-muted">Merchant console. Staff only, demo data.</span>
      </footer>
    </div>
  );
}
