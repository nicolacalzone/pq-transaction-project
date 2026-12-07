import { useCallback, useEffect, useRef, useState } from 'react';
import { BrandMark, SITES, type SiteId } from './brand';
import { decodeSegment } from './forge';
import type { Check, MigrationMode, Money } from './types';

export const eur = (money: Money | null | undefined) =>
  money ? new Intl.NumberFormat('en-IE', { style: 'currency', currency: money.currency }).format(Number(money.amount)) : '—';

export const time = (iso: string) => new Date(iso).toLocaleTimeString('en-GB');

export const errorText = (err: unknown) => (err instanceof Error ? err.message : 'Something went wrong');

export function usePolling<T>(load: () => Promise<T>, intervalMs: number) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const loadRef = useRef(load);
  loadRef.current = load;

  const refresh = useCallback(async () => {
    try {
      setData(await loadRef.current());
      setError(null);
    } catch (err) {
      setError(errorText(err));
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), intervalMs);
    return () => clearInterval(timer);
  }, [refresh, intervalMs]);

  return { data, error, refresh };
}

const PQ_PREFIXES = ['ML-DSA', 'SLH-DSA'];

export function AlgBadge({ alg, size = 'md', tag = true }: { alg: string | null; size?: 'sm' | 'md' | 'lg'; tag?: boolean }) {
  if (!alg) return <span className={`sf-alg sf-alg-${size} sf-alg-unknown`}>no alg</span>;
  const pq = PQ_PREFIXES.some((p) => alg.startsWith(p));
  return (
    <span className={`sf-alg sf-alg-${size} ${pq ? 'sf-alg-pq' : 'sf-alg-classic'}`} title={pq ? 'Post-quantum signature' : 'Classical signature: breakable by a quantum computer'}>
      <span className="sf-alg-dot" />
      {alg}
      {tag && <span className="sf-alg-tag">{pq ? 'quantum-safe' : 'quantum-vulnerable'}</span>}
    </span>
  );
}

export function CheckList({ checks }: { checks: Check[] }) {
  return (
    <ul className="sf-checks">
      {checks.map((c) => (
        <li key={c.name} className={c.ok ? 'ok' : 'fail'}>
          <span className="sf-check-icon">{c.ok ? '✓' : '✕'}</span>
          <span className="sf-check-name">{c.name}</span>
          <span className="sf-check-detail">{c.detail}</span>
        </li>
      ))}
    </ul>
  );
}

const shorten = (text: string, max: number) => (text.length > max ? `${text.slice(0, max)}…(${text.length - max} more chars)` : text);

export function TokenView({ token, maxSignature = 180 }: { token: string; maxSignature?: number }) {
  const [header = '', payload = '', signature = ''] = token.split('.');
  return (
    <div className="sf-token">
      <div className="sf-token-raw">
        <span className="h">{header}</span>.<span className="p">{payload}</span>.<span className="s">{shorten(signature, maxSignature)}</span>
      </div>
      <div className="sf-token-decoded">
        <div>
          <div className="sf-token-label h">Header</div>
          <pre>{JSON.stringify(decodeSegment(header), null, 2)}</pre>
        </div>
        <div>
          <div className="sf-token-label p">Payload</div>
          <pre>{JSON.stringify(decodeSegment(payload), null, 2)}</pre>
        </div>
      </div>
    </div>
  );
}

const SCREENS: { hash: string; label: string; site: SiteId }[] = [
  { hash: '#/store', label: 'Store', site: 'shop' },
  { hash: '#/merchant', label: 'Merchant', site: 'merchant' },
  { hash: '#/bank', label: 'Bank', site: 'bank' },
];

const SIGNING_MODES: { id: MigrationMode; label: string; hint: string }[] = [
  { id: 'classical', label: 'Classical', hint: 'RS256 only: a broken RSA key forges receipts' },
  { id: 'hybrid', label: 'Hybrid', hint: 'Post-quantum receipts; RSA honoured only for pre-switch receipts' },
];

/** The bank's signing mode, switchable from the merchant console and the bank console. */
export function BackendSwitch({ mode, busy, onChange }: { mode: MigrationMode | null; busy: boolean; onChange: (mode: MigrationMode) => void }) {
  return (
    <div className="sf-mode-switch" role="radiogroup" aria-label="Bank signing mode">
      <span className="sf-mode-switch-label">Bank mode</span>
      {SIGNING_MODES.map((m) => (
        <button
          key={m.id}
          type="button"
          role="radio"
          aria-checked={mode === m.id}
          className={mode === m.id ? 'active' : ''}
          disabled={busy || mode === null}
          onClick={() => onChange(m.id)}
          title={m.hint}
        >
          {m.label}
        </button>
      ))}
    </div>
  );
}

export function ScreenNav({ current }: { current: string }) {
  return (
    <nav className="sf-screen-nav" aria-label="Demo screens">
      {SCREENS.map((s) => (
        <a key={s.hash} href={s.hash} className={current === s.hash ? 'active' : ''} aria-current={current === s.hash ? 'page' : undefined}>
          <BrandMark site={s.site} size={16} />
          <strong>{s.label}</strong>
          <span>{s.site === 'merchant' ? SITES.merchant.area : SITES[s.site].name}</span>
        </a>
      ))}
    </nav>
  );
}
