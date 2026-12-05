import { useState } from 'react';
import { storeApi } from './api';
import { AlgBadge, ScreenNav, errorText, eur, time, usePolling } from './shared';
import { PQ_ALGORITHMS, type AlgorithmProfile, type MigrationMode, type PostQuantumAlgorithmId } from './types';

const POLL_MS = 1500;

const MODES: { id: MigrationMode; label: string; signs: string; publishes: string; risk: string }[] = [
  {
    id: 'classical',
    label: 'Classical',
    signs: 'Signs receipts with RSA',
    publishes: 'JWKS: RSA only',
    risk: 'A quantum attacker who factors the RSA key can forge any receipt.',
  },
  {
    id: 'hybrid',
    label: 'Hybrid (migration)',
    signs: 'Signs new receipts with PQ',
    publishes: 'JWKS: RSA + PQ',
    risk: 'Old receipts keep verifying, so forged RSA receipts still pass. A window, not a destination.',
  },
  {
    id: 'pq-only',
    label: 'Post-quantum enforced',
    signs: 'Signs receipts with PQ',
    publishes: 'JWKS: PQ only, RSA retired',
    risk: 'Forged RSA receipts are rejected by every merchant. Payments never stopped.',
  },
];

const ms = (value: number | null) => (value === null ? '—' : value < 1 ? `${(value * 1000).toFixed(0)} µs` : `${value.toFixed(1)} ms`);
const bytes = (value: number) => (value >= 1024 ? `${(value / 1024).toFixed(1)} KB` : `${value} B`);

function AlgorithmTable({ profiles, onBenchmark, benchmarking }: { profiles: AlgorithmProfile[]; onBenchmark: () => void; benchmarking: boolean }) {
  const maxSig = Math.max(...profiles.map((p) => p.signatureBytes), 1);
  return (
    <section className="sf-panel dark">
      <div className="sf-panel-head">
        <h2>Algorithm registry</h2>
        <button className="sf-btn dark" onClick={onBenchmark} disabled={benchmarking}>{benchmarking ? 'Benchmarking…' : '⏱ Run live benchmark'}</button>
      </div>
      <table className="sf-table dark">
        <thead>
          <tr>
            <th>Algorithm</th>
            <th>Hard problem</th>
            <th className="num">Public key</th>
            <th>Signature size</th>
            <th className="num">Sign</th>
            <th className="num">Verify</th>
            <th>State</th>
          </tr>
        </thead>
        <tbody>
          {profiles.map((p) => (
            <tr key={p.id} className={p.signing ? 'signing' : ''}>
              <td>
                <AlgBadge alg={p.id} size="sm" />
                <div className="sf-small">{p.standard}</div>
              </td>
              <td className="sf-small">{p.hardProblem}</td>
              <td className="num">{bytes(p.publicKeyBytes)}</td>
              <td>
                <div className="sf-bar"><span style={{ width: `${Math.max((p.signatureBytes / maxSig) * 100, 1.5)}%` }} /></div>
                <span className="sf-small">{bytes(p.signatureBytes)}</span>
              </td>
              <td className="num">{ms(p.signMs)}</td>
              <td className="num">{ms(p.verifyMs)}</td>
              <td>
                {p.signing && <span className="sf-pill signing">signing</span>} {p.published && <span className="sf-pill published">in JWKS</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="sf-small sf-muted-dark">
        RS256 uses a toy-sized modulus so it can be factored live; it stands in for RSA-2048 against a quantum computer running Shor's algorithm.
        Post-quantum signatures cost bytes and CPU, not trust.
      </p>
    </section>
  );
}

export function BankConsole() {
  const state = usePolling(storeApi.bankState, POLL_MS);
  const algorithms = usePolling(storeApi.algorithms, POLL_MS * 2);
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const policy = state.data?.policy;

  const act = async (label: string, action: () => Promise<unknown>) => {
    setBusy(label);
    setActionError(null);
    try {
      await action();
      await Promise.all([state.refresh(), algorithms.refresh()]);
    } catch (err) {
      setActionError(errorText(err));
    } finally {
      setBusy(null);
    }
  };

  const setMode = (mode: MigrationMode) => act(`mode:${mode}`, () => storeApi.setPolicy({ mode }));
  const setPq = (pqAlgorithm: PostQuantumAlgorithmId) => act(`pq:${pqAlgorithm}`, () => storeApi.setPolicy({ pqAlgorithm }));
  const profiles = algorithms.data ?? [];

  return (
    <div className="sf-bank">
      <ScreenNav current="#/bank" dark />
      <header className="sf-dash-header dark">
        <div>
          <span className="sf-dash-kicker">Dystopia Bank · Crypto-agility console</span>
          <h1>🏦 Payment receipt signing policy</h1>
        </div>
        <div className="sf-bank-balances">
          <div><span>Customer (Giulia) balance</span><strong>{eur(state.data?.customer.balance)}</strong></div>
          <div><span>Paid to brain.rot</span><strong>{eur(state.data?.merchant.received)}</strong></div>
          <button className="sf-btn dark" disabled={busy !== null} onClick={() => act('reset', storeApi.resetDemo)}>↺ Reset demo</button>
        </div>
      </header>

      {(state.error || actionError) && <div className="sf-error sf-wrap">{state.error ?? actionError}</div>}

      <section className="sf-wrap">
        <h2 className="sf-section-title light">1 · Migration mode <span>(runtime switch, no restart, no dropped payments)</span></h2>
        <div className="sf-modes">
          {MODES.map((m, i) => (
            <button key={m.id} className={`sf-mode ${policy?.mode === m.id ? 'active' : ''} ${m.id}`} disabled={busy !== null} onClick={() => setMode(m.id)}>
              <span className="sf-mode-step">{i + 1}</span>
              <strong>{m.label}</strong>
              <span>{m.signs}</span>
              <span>{m.publishes}</span>
              <em>{m.risk}</em>
            </button>
          ))}
        </div>
      </section>

      <section className="sf-wrap">
        <h2 className="sf-section-title light">2 · Post-quantum algorithm <span>(swap any time: strategy registry on the backend)</span></h2>
        <div className="sf-pq-picker">
          {PQ_ALGORITHMS.map((id) => {
            const profile = profiles.find((p) => p.id === id);
            return (
              <button key={id} className={policy?.pqAlgorithm === id ? 'active' : ''} disabled={busy !== null} onClick={() => setPq(id)}>
                <strong>{id}</strong>
                <span>{profile?.standard ?? ''}</span>
                <span className="sf-small">{profile ? `${bytes(profile.signatureBytes)} signature` : ''}</span>
              </button>
            );
          })}
        </div>
      </section>

      <div className="sf-bank-grid sf-wrap">
        <section className="sf-panel dark">
          <div className="sf-panel-head">
            <h2>Published JWKS</h2>
            <code className="sf-small">/.well-known/jwks.json</code>
          </div>
          <div className="sf-now-signing">
            Now signing with {policy && <AlgBadge alg={policy.signingAlgorithm} size="lg" />}
          </div>
          <ul className="sf-jwks">
            {profiles.filter((p) => p.published).map((p) => (
              <li key={p.id}>
                <AlgBadge alg={p.id} size="sm" />
                <code>{p.kid}</code>
                <span>{bytes(p.publicKeyBytes)} key</span>
                <button className="sf-link light" disabled={busy !== null} onClick={() => act(`rotate:${p.id}`, () => storeApi.rotateKey(p.id))}>rotate</button>
              </li>
            ))}
          </ul>
        </section>

        <section className="sf-panel dark">
          <div className="sf-panel-head">
            <h2>Receipts issued</h2>
            <span className="sf-small sf-muted-dark">every real payment gets a signed receipt</span>
          </div>
          <ul className="sf-feed">
            {(state.data?.receipts ?? []).map((r) => (
              <li key={r.token.slice(-24)}>
                <span>{time(r.issuedAt)}</span>
                <strong>{r.orderId}</strong>
                <span>{eur(r.amount)}</span>
                <AlgBadge alg={r.algorithm} size="sm" />
                <span className="sf-small">{bytes(r.signatureBytes)} · {ms(r.signMs)}</span>
              </li>
            ))}
            {(state.data?.receipts ?? []).length === 0 && <li className="sf-muted-dark">No payments yet.</li>}
          </ul>
        </section>
      </div>

      <div className="sf-wrap">
        <AlgorithmTable profiles={profiles} benchmarking={busy === 'bench'} onBenchmark={() => act('bench', storeApi.benchmark)} />
      </div>

      <section className="sf-panel dark sf-wrap">
        <div className="sf-panel-head"><h2>Audit events</h2></div>
        <ul className="sf-events">
          {(state.data?.events ?? []).map((e, i) => (
            <li key={`${e.at}-${i}`}>
              <span>{time(e.at)}</span>
              <code>{e.kind}</code>
              <span>{e.detail}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
