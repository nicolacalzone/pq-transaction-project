import { useState } from 'react';
import { storeApi } from './api';
import { AlgBadge, CheckList, ScreenNav, TokenView, errorText, eur, time, usePolling } from './shared';
import type { Delivery, Order } from './types';

const POLL_MS = 1500;

function Verdict({ delivery }: { delivery: Delivery }) {
  const fraud = delivery.accepted && delivery.reconciliation.status === 'missing';
  const cls = fraud ? 'fraud' : delivery.accepted ? 'valid' : 'invalid';
  const title = fraud
    ? 'VALID SIGNATURE, BUT NO MONEY: you were defrauded'
    : delivery.accepted
      ? 'VALID receipt: payment confirmed, ship it'
      : 'INVALID receipt: fraud attempt blocked';
  return (
    <div className={`sf-verdict ${cls}`}>
      <div className="sf-verdict-icon">{fraud ? '💸' : delivery.accepted ? '✓' : '⛔'}</div>
      <div>
        <div className="sf-verdict-title">{title}</div>
        <div className="sf-verdict-sub">
          {delivery.orderId ?? 'unknown order'} · received {time(delivery.receivedAt)} · {delivery.reason}
        </div>
        {delivery.reconciliation.status !== 'not-checked' && <div className="sf-verdict-sub">Bank reconciliation: {delivery.reconciliation.detail}</div>}
      </div>
    </div>
  );
}

function RecheckTag({ delivery }: { delivery: Delivery }) {
  if (!delivery.recheck) return null;
  return (
    <span className={`sf-recheck-tag ${delivery.recheck.ok ? 'ok' : 'fail'}`} title={delivery.recheck.detail}>
      {delivery.recheck.ok ? 'still valid' : 'not valid now'}
    </span>
  );
}

function RecheckPanel({ delivery }: { delivery: Delivery }) {
  if (!delivery.recheck) return null;
  return (
    <div className={`sf-recheck ${delivery.recheck.ok ? 'ok' : 'fail'}`}>
      <div className="sf-recheck-title">
        {delivery.recheck.ok ? 'Re-checked: still authentic with today’s bank keys' : 'Re-checked: not authentic with today’s bank keys'}
        <span className="sf-muted"> · {time(delivery.recheck.at)}</span>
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
      <td><span className={`sf-pill ${order.status}`}>{order.status}</span></td>
      <td>{delivery ? <AlgBadge alg={delivery.algorithm} size="sm" /> : '—'}</td>
      <td>
        {rec === 'settled' && <span className="sf-pill settled">money received</span>}
        {rec === 'missing' && <span className="sf-pill missing">NO MONEY: fraud</span>}
        {(!rec || rec === 'not-checked') && <span className="sf-muted">{delivery ? 'not reconciled' : '—'}</span>}
      </td>
    </tr>
  );
}

export function MerchantPage() {
  const { data, error, refresh } = usePolling(storeApi.merchantState, POLL_MS);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [rechecking, setRechecking] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const deliveries = data?.deliveries ?? [];
  const selected = deliveries.find((d) => d.id === selectedId) ?? deliveries[0];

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
    <div className="sf-merchant">
      <ScreenNav current="#/merchant" />
      <header className="sf-dash-header">
        <div>
          <span className="sf-dash-kicker">Merchant dashboard</span>
          <h1>brainrot.store</h1>
        </div>
        <div className="sf-dash-trust">
          <span>Trusting bank keys from JWKS:</span>
          {(data?.trustedAlgorithms ?? []).map((a) => (
            <AlgBadge key={a} alg={a} size="sm" />
          ))}
        </div>
      </header>

      {(error || actionError) && <div className="sf-error sf-wrap">{error ?? actionError}</div>}

      <section className="sf-stats sf-wrap">
        <div><span>Orders shipped</span><strong>{data?.stats.shipped ?? 0}</strong></div>
        <div><span>Receipts rejected</span><strong className="bad">{data?.stats.rejected ?? 0}</strong></div>
        <div><span>Defrauded (shipped, unpaid)</span><strong className="bad">{data?.stats.defrauded ?? 0}</strong></div>
        <div><span>Revenue (per signed receipts)</span><strong>{eur(data?.stats.revenue)}</strong></div>
      </section>

      <div className="sf-merchant-grid sf-wrap">
        <section className="sf-panel">
          <div className="sf-panel-head">
            <h2>Incoming payment receipts</h2>
            <button className="sf-btn sf-btn-sm" onClick={recheck} disabled={rechecking || deliveries.length === 0} title="Verify every stored receipt again with the keys the bank publishes now">
              {rechecking ? 'Re-checking…' : '🔁 Re-check with today’s bank keys'}
            </button>
          </div>
          {deliveries.length === 0 && <p className="sf-muted">No receipts yet. Buy something in the shop.</p>}
          <ul className="sf-delivery-list">
            {deliveries.map((d) => {
              const fraud = d.accepted && d.reconciliation.status === 'missing';
              return (
                <li key={d.id}>
                  <button className={`${selected?.id === d.id ? 'active' : ''} ${fraud ? 'fraud' : d.accepted ? 'valid' : 'invalid'}`} onClick={() => setSelectedId(d.id)}>
                    <span className="sf-dl-icon">{fraud ? '💸' : d.accepted ? '✓' : '⛔'}</span>
                    <span className="sf-dl-main">
                      <strong>{d.orderId ?? '?'}</strong>
                      <span>{time(d.receivedAt)} · €{String(d.claims?.amount ?? '?')}</span>
                    </span>
                    <RecheckTag delivery={d} />
                    <AlgBadge alg={d.algorithm} size="sm" />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="sf-panel">
          {selected ? (
            <>
              <Verdict delivery={selected} />
              <div className="sf-meta-row">
                <AlgBadge alg={selected.algorithm} size="lg" />
                <span>kid <code>{selected.kid ?? '—'}</code></span>
                <span>signature {selected.signatureBytes.toLocaleString('en')} B</span>
                <span>verified in {selected.verifyMs.toFixed(2)} ms</span>
              </div>
              <CheckList checks={selected.checks} />
              <RecheckPanel delivery={selected} />
              <details className="sf-details">
                <summary>Raw token</summary>
                <TokenView token={selected.token} />
              </details>
            </>
          ) : (
            <p className="sf-muted">Select a receipt.</p>
          )}
        </section>
      </div>

      <section className="sf-panel sf-wrap">
        <div className="sf-panel-head">
          <h2>Orders</h2>
          <button className="sf-btn" onClick={reconcile} disabled={busy}>
            {busy ? 'Asking the bank…' : '🏦 Reconcile with the bank ledger'}
          </button>
        </div>
        <table className="sf-table">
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
      </section>
    </div>
  );
}
