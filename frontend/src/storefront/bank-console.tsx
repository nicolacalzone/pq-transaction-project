import { useState } from 'react';
import { storeApi } from './api';
import { BrandMark, SITES, useSiteIdentity } from './brand';
import { RotateIcon, TimerIcon } from './icons';
import { AlgBadge, ScreenNav, errorText, eur, time, usePolling } from './shared';
import { PQ_ALGORITHMS, type AlgorithmProfile, type MigrationMode, type PostQuantumAlgorithmId } from './types';
import './bank.css';

const POLL_MS = 1500;

const MODES: { id: MigrationMode; label: string; config: string; outcome: string; forgerySafe: boolean; detail: string }[] = [
  {
    id: 'classical',
    label: 'Classical',
    config: 'Signs RS256 · JWKS: RSA',
    outcome: 'Forged receipts accepted',
    forgerySafe: false,
    detail: 'Whoever factors the RSA key can forge any receipt.',
  },
  {
    id: 'hybrid',
    label: 'Hybrid',
    config: 'Signs post-quantum · RSA only for receipts issued before the switch',
    outcome: 'Forged receipts rejected, old receipts still valid',
    forgerySafe: true,
    detail: 'The bank lists its pre-switch RSA receipts and signs the list post-quantum. A forged RSA receipt is not on it.',
  },
  // Post-quantum only is hidden from the demo UI: it also rejects every genuine pre-switch RSA receipt. The backend
  // still supports it; to restore it, uncomment this entry and set .sf-bank-track to repeat(3, 1fr) in bank.css.
  // {
  //   id: 'pq-only',
  //   label: 'Post-quantum only',
  //   config: 'Signs post-quantum · JWKS: PQ, RSA retired',
  //   outcome: 'Forged receipts rejected',
  //   forgerySafe: true,
  //   detail: 'Merchants stop trusting RSA. Real payments keep flowing.',
  // },
];

const ms = (value: number | null) => (value === null ? '—' : value < 1 ? `${(value * 1000).toFixed(0)} µs` : `${value.toFixed(1)} ms`);
const bytes = (value: number) => (value >= 1024 ? `${(value / 1024).toFixed(1)} KB` : `${value} B`);

function SectionHead({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="sf-bank-section-head">
      <h2>{title}</h2>
      <p>{hint}</p>
    </div>
  );
}

function AlgorithmTable({ profiles, onBenchmark, benchmarking }: { profiles: AlgorithmProfile[]; onBenchmark: () => void; benchmarking: boolean }) {
  const maxSig = Math.max(...profiles.map((p) => p.signatureBytes), 1);
  return (
    <section className="sf-bank-panel">
      <div className="sf-bank-panel-head">
        <h2>Algorithm registry</h2>
        <button className="sf-bank-btn sf-bank-btn-outline" onClick={onBenchmark} disabled={benchmarking}>
          {benchmarking ? <span className="sf-bank-spinner" /> : <TimerIcon size={16} />}
          {benchmarking ? 'Benchmarking…' : 'Run live benchmark'}
        </button>
      </div>
      <div className="sf-bank-table-wrap">
        <table className="sf-bank-table">
          <thead>
            <tr>
              <th>Algorithm</th>
              <th>Hard problem</th>
              <th className="num">Public key</th>
              <th>Signature</th>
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
                  <div className="sf-bank-sub">{p.standard}</div>
                </td>
                <td className="sf-bank-sub">{p.hardProblem}</td>
                <td className="num">{bytes(p.publicKeyBytes)}</td>
                <td>
                  <div className="sf-bank-sigbar">
                    <span className={p.quantumSafe ? 'safe' : 'unsafe'} style={{ width: `${Math.max((p.signatureBytes / maxSig) * 100, 1.5)}%` }} />
                  </div>
                  <span className="sf-bank-sub num">{bytes(p.signatureBytes)}</span>
                </td>
                <td className="num">{ms(p.signMs)}</td>
                <td className="num">{ms(p.verifyMs)}</td>
                <td>
                  {p.signing ? (
                    <span className="sf-bank-state signing"><span className="sf-bank-dot" />Signing</span>
                  ) : p.published ? (
                    <span className="sf-bank-state"><span className="sf-bank-dot" />Published</span>
                  ) : (
                    <span className="sf-bank-sub">Not trusted</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="sf-bank-caption">
        RS256 uses a toy-sized modulus so it can be factored live. It stands in for RSA-2048 against a quantum computer running Shor's algorithm.
        Post-quantum signatures cost bytes and CPU, not trust.
      </p>
    </section>
  );
}

export function BankConsole() {
  useSiteIdentity('bank');
  const state = usePolling(storeApi.bankState, POLL_MS);
  const algorithms = usePolling(storeApi.algorithms, POLL_MS * 2);
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const policy = state.data?.policy;
  const profiles = algorithms.data ?? [];
  const published = profiles.filter((p) => p.published);
  const receipts = state.data?.receipts ?? [];
  const events = state.data?.events ?? [];
  const legacy = state.data?.legacyReceipts ?? null;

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

  return (
    <div className="sf-bank">
      <ScreenNav current="#/bank" />

      <header className="sf-bank-masthead">
        <div className="sf-bank-container sf-bank-masthead-inner">
          <a className="sf-bank-brand" href="#/bank" aria-label={`${SITES.bank.name} ${SITES.bank.area}`}>
            <BrandMark site="bank" size={32} />
            <span className="sf-bank-brand-name">{SITES.bank.name}</span>
            <span className="sf-bank-brand-area">{SITES.bank.area}</span>
          </a>
          <button className="sf-bank-btn sf-bank-btn-quiet" disabled={busy !== null} onClick={() => act('reset', storeApi.resetDemo)}>
            <RotateIcon size={16} /> Reset demo
          </button>
        </div>
      </header>

      <div className="sf-bank-header sf-bank-container">
        <div>
          <p className="sf-bank-crumb">Payment receipts</p>
          <h1>Signing policy</h1>
        </div>
        <dl className="sf-bank-kpis">
          <div>
            <dt>Giulia's balance</dt>
            <dd>{eur(state.data?.customer.balance)}</dd>
          </div>
          <div>
            <dt>Paid to brainrot.store</dt>
            <dd>{eur(state.data?.merchant.received)}</dd>
          </div>
        </dl>
      </div>

      <main className="sf-bank-container sf-bank-main">
        {(state.error || actionError) && <div className="sf-bank-alert" role="alert">{state.error ?? actionError}</div>}

        <section>
          <SectionHead title="Migration mode" hint="Switches live. No restart, no dropped payments." />
          <div className="sf-bank-track" role="radiogroup" aria-label="Migration mode">
            {MODES.map((m, i) => {
              const active = policy?.mode === m.id;
              return (
                <button
                  key={m.id}
                  role="radio"
                  aria-checked={active}
                  className={`sf-bank-step ${active ? 'active' : ''} ${m.forgerySafe ? 'safe' : 'unsafe'}`}
                  disabled={busy !== null}
                  onClick={() => setMode(m.id)}
                >
                  <span className="sf-bank-step-index">Step {i + 1}</span>
                  <strong>{m.label}</strong>
                  <span className="sf-bank-step-config">{m.config}</span>
                  <span className="sf-bank-step-outcome"><span className="sf-bank-dot" />{m.outcome}</span>
                  <span className="sf-bank-step-detail">{m.detail}</span>
                </button>
              );
            })}
          </div>
          <div className="sf-bank-status">
            <span>Now signing with</span>
            {policy && <AlgBadge alg={policy.signingAlgorithm} size="lg" />}
            <span className="sf-bank-status-sep" aria-hidden="true" />
            <span>Merchants trust</span>
            {published.map((p) => <AlgBadge key={p.id} alg={p.id} size="sm" tag={false} />)}
            {legacy && <span className="sf-bank-sub">RS256 only for {legacy.count} pre-switch receipt{legacy.count === 1 ? '' : 's'}</span>}
          </div>
        </section>

        <section>
          <SectionHead
            title="Post-quantum algorithm"
            hint={policy?.mode === 'classical' ? 'Takes effect in hybrid mode.' /* with pq-only shown: 'Takes effect in hybrid and post-quantum modes.' */ : 'Swap any time. Each algorithm is a plug-in on the backend.'}
          />
          <div className="sf-bank-picker" role="radiogroup" aria-label="Post-quantum algorithm">
            {PQ_ALGORITHMS.map((id) => {
              const profile = profiles.find((p) => p.id === id);
              const active = policy?.pqAlgorithm === id;
              return (
                <button key={id} role="radio" aria-checked={active} className={active ? 'active' : ''} disabled={busy !== null} onClick={() => setPq(id)}>
                  <strong>{id}</strong>
                  <span>{profile?.standard ?? ''}</span>
                  <span className="num">{profile ? `${bytes(profile.signatureBytes)} signature` : ''}</span>
                </button>
              );
            })}
          </div>
        </section>

        <div className="sf-bank-grid">
          <section className="sf-bank-panel">
            <div className="sf-bank-panel-head">
              <h2>Published keys</h2>
              <code>/.well-known/jwks.json</code>
            </div>
            <ul className="sf-bank-keys">
              {published.map((p) => (
                <li key={p.id}>
                  <AlgBadge alg={p.id} size="sm" tag={false} />
                  <code>{p.kid}</code>
                  <span className="num">{bytes(p.publicKeyBytes)}</span>
                  <button className="sf-bank-btn sf-bank-btn-quiet sf-bank-btn-sm" disabled={busy !== null} onClick={() => act(`rotate:${p.id}`, () => storeApi.rotateKey(p.id))}>
                    <RotateIcon size={14} /> Rotate
                  </button>
                </li>
              ))}
            </ul>
            {legacy && (
              <div className="sf-bank-legacy">
                <strong>Pre-switch RSA receipts</strong>
                <span>
                  {legacy.count} receipt fingerprint{legacy.count === 1 ? '' : 's'}, frozen at {time(legacy.frozenAt)}, signed with
                </span>
                <AlgBadge alg={legacy.signedWith} size="sm" tag={false} />
                <code>/api/bank/legacy-receipts</code>
              </div>
            )}
          </section>

          <section className="sf-bank-panel">
            <div className="sf-bank-panel-head">
              <h2>Receipts issued</h2>
              <span className="sf-bank-sub">One signed receipt per real payment</span>
            </div>
            {receipts.length === 0 ? (
              <p className="sf-bank-empty">No payments yet. Buy something in the shop.</p>
            ) : (
              <ul className="sf-bank-rows sf-bank-receipts">
                {receipts.map((r) => (
                  <li key={r.token.slice(-24)}>
                    <span className="sf-bank-time">{time(r.issuedAt)}</span>
                    <strong>{r.orderId}</strong>
                    <span className="num">{eur(r.amount)}</span>
                    <AlgBadge alg={r.algorithm} size="sm" tag={false} />
                    <span className="sf-bank-sub num">{bytes(r.signatureBytes)} · {ms(r.signMs)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <AlgorithmTable profiles={profiles} benchmarking={busy === 'bench'} onBenchmark={() => act('bench', storeApi.benchmark)} />

        <section className="sf-bank-panel">
          <div className="sf-bank-panel-head"><h2>Audit log</h2></div>
          {events.length === 0 ? (
            <p className="sf-bank-empty">Nothing yet.</p>
          ) : (
            <ul className="sf-bank-rows sf-bank-events">
              {events.map((e, i) => (
                <li key={`${e.at}-${i}`}>
                  <span className="sf-bank-time">{time(e.at)}</span>
                  <code>{e.kind}</code>
                  <span>{e.detail}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}
