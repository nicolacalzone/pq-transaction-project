import { forwardRef, useEffect, useState } from 'react';
import { formatDateTime, formatMoney, formatTime } from '../format';
import { ALG_INFO, SIGNATURE_BYTES, decodeSegment, segmentBytes, splitJwt, tamperAmount, verifyJwt, type Verdict } from '../jwt';
import type { AccountRef, Authorization, CryptoPolicy, Jwks, PublicJwk, SigningAlg } from '../types';
import { CheckIcon, CloseIcon, CopyIcon, KeyIcon } from './icons';
import { JsonView } from './json-view';

interface Props {
  authorizations: Authorization[] | null;
  selectedId: string | null;
  onSelect: (id: string) => void;
  policy: CryptoPolicy | null;
  onPolicyChange: (alg: SigningAlg) => Promise<void>;
  jwks: Jwks | null;
  payeeName: (ref: AccountRef | null) => string;
  onClose: () => void;
}

interface Claims {
  iat?: number;
  txn?: { amount?: string; currency?: string; to?: string | null };
  [key: string]: unknown;
}

type Tab = 'token' | 'jwks';

const nf = new Intl.NumberFormat('en-IE');
const bytes = (n: number) => `${nf.format(n)} B`;

const parseRef = (s?: string | null): AccountRef | null => {
  const [bankId, accountId] = (s ?? '').split('/');
  return bankId && accountId ? { bankId, accountId } : null;
};

/** Devtools-style bottom dock that shows a payment authorization JWT, decoded and verified. */
export const TokenDock = forwardRef<HTMLElement, Props>(function TokenDock(
  { authorizations, selectedId, onSelect, policy, onPolicyChange, jwks, payeeName, onClose },
  ref,
) {
  const [tab, setTab] = useState<Tab>('token');
  const list = authorizations ?? [];
  const selected = list.find((a) => a.id === selectedId) ?? list[0] ?? null;

  const label = (a: Authorization) => {
    const parts = splitJwt(a.token);
    const claims = parts ? decodeSegment<Claims>(parts.payload) : null;
    const amount = claims?.txn?.amount ? formatMoney({ amount: claims.txn.amount, currency: claims.txn.currency ?? 'EUR' }) : '—';
    return `${amount} → ${payeeName(parseRef(claims?.txn?.to))} · ${formatTime(a.issuedAt)} · ${a.alg}`;
  };

  return (
    <section id="token-dock" ref={ref} className="dock" role="region" aria-label="Authorization token panel" tabIndex={-1}>
      <header className="dock-head">
        <div className="dock-title">
          <KeyIcon size={16} />
          <h2>Authorization token</h2>
          {list.length > 0 && selected && (
            <select className="dock-select" value={selected.id} onChange={(e) => onSelect(e.target.value)} aria-label="Choose a token">
              {list.map((a) => (
                <option key={a.id} value={a.id}>
                  {label(a)}
                </option>
              ))}
            </select>
          )}
        </div>
        <div className="dock-tools">
          <div className="dock-seg" role="tablist" aria-label="View">
            {(['token', 'jwks'] as const).map((t) => (
              <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>
                {t === 'token' ? 'Token' : 'JWKS'}
              </button>
            ))}
          </div>
          <button type="button" className="dock-icon-btn" onClick={onClose} aria-label="Close token panel" title="Close (Esc)">
            <CloseIcon size={16} />
          </button>
        </div>
      </header>

      <div className="dock-body">
        {tab === 'jwks' ? (
          <JwksView jwks={jwks} usedKid={selected?.kid ?? null} />
        ) : selected ? (
          <TokenView key={selected.id} auth={selected} jwks={jwks} policy={policy} onPolicyChange={onPolicyChange} />
        ) : (
          <div className="dock-empty">
            <p>
              {authorizations === null
                ? 'Loading tokens…'
                : 'No tokens yet. Send a payment: its signed authorization appears here as soon as it completes.'}
            </p>
            <PolicyControl policy={policy} onChange={onPolicyChange} />
          </div>
        )}
      </div>
    </section>
  );
});

// ---- token tab -------------------------------------------------------------------

function TokenView({
  auth,
  jwks,
  policy,
  onPolicyChange,
}: {
  auth: Authorization;
  jwks: Jwks | null;
  policy: CryptoPolicy | null;
  onPolicyChange: (alg: SigningAlg) => Promise<void>;
}) {
  const [tampered, setTampered] = useState<ReturnType<typeof tamperAmount>>(null);
  const [verdict, setVerdict] = useState<Verdict | 'checking'>('checking');
  const [fullSig, setFullSig] = useState(false);
  const [copied, setCopied] = useState(false);

  const token = tampered?.token ?? auth.token;
  const parts = splitJwt(token);
  const header = parts ? decodeSegment<Record<string, unknown>>(parts.header) : null;
  const claims = parts ? decodeSegment<Claims>(parts.payload) : null;
  const info = ALG_INFO[auth.alg];

  useEffect(() => {
    if (!jwks) return;
    let live = true;
    setVerdict('checking');
    verifyJwt(token, jwks).then((v) => live && setVerdict(v));
    return () => {
      live = false;
    };
  }, [token, jwks]);

  const sizes = parts
    ? { header: segmentBytes(parts.header), payload: segmentBytes(parts.payload), signature: segmentBytes(parts.signature) }
    : null;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(token);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked: nothing to do */
    }
  };

  if (!parts || !sizes) return <p className="dock-empty">This token is malformed: it does not have three parts.</p>;

  const other: SigningAlg = auth.alg === 'RS256' ? 'ML-DSA-65' : 'RS256';
  const ratio = SIGNATURE_BYTES['ML-DSA-65'] / SIGNATURE_BYTES.RS256;

  return (
    <div className="dock-grid">
      {/* Encoded */}
      <div className="dock-col">
        <div className="dock-col-head">
          <h3>Encoded</h3>
          <span className={`alg-tag ${auth.alg === 'RS256' ? 'classical' : 'pq'}`}>
            {auth.alg} · {info.family}
          </span>
          <button type="button" className="dock-icon-btn sm" onClick={copy} aria-label="Copy token" title="Copy token">
            {copied ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
          </button>
        </div>

        <p className="jwt-encoded" aria-label="Encoded token, three parts separated by dots">
          <span className="seg-h">{parts.header}</span>
          <span className="jwt-dot">.</span>
          <span className={`seg-p${tampered ? ' is-tampered' : ''}`}>{parts.payload}</span>
          <span className="jwt-dot">.</span>
          <span className="seg-s">{parts.signature}</span>
        </p>

        <div className="size-block">
          <div className="size-bar" role="img" aria-label={`Header ${sizes.header} bytes, payload ${sizes.payload} bytes, signature ${sizes.signature} bytes`}>
            <span className="seg-h-bg" style={{ flexGrow: sizes.header }} />
            <span className="seg-p-bg" style={{ flexGrow: sizes.payload }} />
            <span className="seg-s-bg" style={{ flexGrow: sizes.signature }} />
          </div>
          <dl className="size-legend">
            <div>
              <dt><i className="sw seg-h-bg" />Header</dt>
              <dd>{bytes(sizes.header)}</dd>
            </div>
            <div>
              <dt><i className="sw seg-p-bg" />Payload</dt>
              <dd>{bytes(sizes.payload)}</dd>
            </div>
            <div>
              <dt><i className="sw seg-s-bg" />Signature</dt>
              <dd>{bytes(sizes.signature)}</dd>
            </div>
            <div className="total">
              <dt>Token</dt>
              <dd>{nf.format(token.length)} chars</dd>
            </div>
          </dl>
          <p className="dock-note">
            The same claims signed with {other} would carry a {bytes(SIGNATURE_BYTES[other])} signature (
            {auth.alg === 'RS256' ? `${ratio.toFixed(0)}× larger` : `${ratio.toFixed(0)}× smaller, but not quantum-safe`}).
          </p>
        </div>

        <PolicyControl policy={policy} onChange={onPolicyChange} />
      </div>

      {/* Decoded */}
      <div className="dock-col">
        <section className="part part-h" aria-label="Header">
          <h3>
            Header <span className="part-sub">algorithm and key</span>
          </h3>
          <JsonView value={header} highlight={['alg', 'kid']} />
          <p className="alg-note">
            <strong>{info.name}</strong> · {info.summary}. {info.detail}
          </p>
        </section>

        <section className="part part-p" aria-label="Payload">
          <h3>
            Payload <span className="part-sub">what was authorised</span>
          </h3>
          <JsonView
            value={claims}
            changed={tampered ? ['amount'] : []}
            notes={claims?.iat ? { iat: formatDateTime(new Date(claims.iat * 1000).toISOString()) } : {}}
          />
        </section>

        <section className="part part-s" aria-label="Signature">
          <h3>
            Signature <span className="part-sub">{bytes(sizes.signature)}</span>
          </h3>
          <VerdictLine verdict={jwks ? verdict : 'checking'} kid={auth.kid} tampered={tampered} />
          <p className="sig-raw">
            {fullSig || parts.signature.length <= 96 ? parts.signature : `${parts.signature.slice(0, 96)}…`}
          </p>
          <div className="part-actions">
            {parts.signature.length > 96 && (
              <button type="button" className="dock-btn ghost" onClick={() => setFullSig((v) => !v)}>
                {fullSig ? 'Show less' : `Show all ${nf.format(parts.signature.length)} chars`}
              </button>
            )}
            <button
              type="button"
              className={`dock-btn${tampered ? '' : ' danger'}`}
              onClick={() => setTampered(tampered ? null : tamperAmount(auth.token))}
              disabled={verdict === 'checking'}
            >
              {tampered ? 'Restore original' : 'Tamper with amount'}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}

function VerdictLine({ verdict, kid, tampered }: { verdict: Verdict | 'checking'; kid: string; tampered: ReturnType<typeof tamperAmount> }) {
  if (verdict === 'checking') {
    return (
      <p className="verdict checking" role="status">
        <span className="spinner" aria-hidden="true" /> Checking signature…
      </p>
    );
  }
  if (verdict === 'valid') {
    return (
      <p className="verdict ok" role="status">
        <CheckIcon size={15} />
        <span>
          <strong>Valid signature.</strong> Checked in this browser with key <code>{kid.slice(0, 10)}…</code> from the JWKS.
        </span>
      </p>
    );
  }
  return (
    <p className="verdict bad" role="status">
      <CloseIcon size={15} />
      <span>
        <strong>{verdict === 'unknown-key' ? 'Unknown key.' : 'Invalid signature.'}</strong>{' '}
        {verdict === 'unknown-key'
          ? 'No key with this kid in the JWKS.'
          : tampered
            ? `The payload changed after signing: amount ${tampered.from} → ${tampered.to}. The bank rejects it.`
            : 'The token does not match its signature.'}
      </span>
    </p>
  );
}

// ---- signing policy --------------------------------------------------------------

function PolicyControl({ policy, onChange }: { policy: CryptoPolicy | null; onChange: (alg: SigningAlg) => Promise<void> }) {
  const [busy, setBusy] = useState<SigningAlg | null>(null);
  const [error, setError] = useState<string | null>(null);

  const choose = async (alg: SigningAlg) => {
    if (!policy || alg === policy.active || busy) return;
    setBusy(alg);
    setError(null);
    try {
      await onChange(alg);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not change the policy');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="policy">
      <div className="policy-row">
        <span className="policy-label" id="policy-label">
          Sign new payments with
        </span>
        <div className="dock-seg" role="group" aria-labelledby="policy-label">
          {(policy?.available ?? ['RS256', 'ML-DSA-65']).map((alg) => (
            <button
              key={alg}
              type="button"
              aria-pressed={policy?.active === alg}
              className={policy?.active === alg ? 'on' : ''}
              disabled={!policy || busy !== null}
              onClick={() => choose(alg)}
            >
              {busy === alg ? <span className="spinner" aria-hidden="true" /> : null}
              {alg}
            </button>
          ))}
        </div>
      </div>
      <p className="dock-note">{error ?? 'Applies from the next payment. Existing tokens keep their algorithm and still verify.'}</p>
    </div>
  );
}

// ---- JWKS tab --------------------------------------------------------------------

/** Shortens long key material so the JSON stays readable. */
function abbreviate(jwk: PublicJwk): Record<string, string> {
  return Object.fromEntries(
    Object.entries(jwk).map(([k, v]) => [k, typeof v === 'string' && v.length > 64 ? `${v.slice(0, 28)}…${v.slice(-12)} (${nf.format(v.length)} chars)` : v]),
  );
}

function JwksView({ jwks, usedKid }: { jwks: Jwks | null; usedKid: string | null }) {
  if (!jwks) return <p className="dock-empty">Loading the key set…</p>;
  return (
    <div className="dock-grid">
      <div className="dock-col">
        <div className="dock-col-head">
          <h3>Published keys</h3>
          <code className="dock-path">/.well-known/jwks.json</code>
        </div>
        <ul className="key-list">
          {jwks.keys.map((k) => {
            const info = ALG_INFO[k.alg];
            const keyBytes = k.kty === 'RSA' ? segmentBytes(k.n) : segmentBytes(k.pub);
            return (
              <li key={k.kid} className={`key-row${k.kid === usedKid ? ' used' : ''}`}>
                <div className="key-main">
                  <span className={`alg-tag ${k.alg === 'RS256' ? 'classical' : 'pq'}`}>
                    {k.alg} · {info.family}
                  </span>
                  {k.kid === usedKid && <span className="key-used">Signed the selected token</span>}
                </div>
                <dl className="key-meta">
                  <div>
                    <dt>kid</dt>
                    <dd className="mono" title={k.kid}>
                      {k.kid.slice(0, 16)}…
                    </dd>
                  </div>
                  <div>
                    <dt>kty</dt>
                    <dd className="mono">{k.kty}</dd>
                  </div>
                  <div>
                    <dt>Public key</dt>
                    <dd className="mono">{bytes(keyBytes)}</dd>
                  </div>
                </dl>
              </li>
            );
          })}
        </ul>
        <p className="dock-note">
          Both keys stay published, so tokens signed before a policy switch keep verifying. ML-DSA uses the IETF JOSE draft format (kty
          "AKP").
        </p>
      </div>
      <div className="dock-col">
        <div className="part part-k">
          <h3>
            Key set <span className="part-sub">JSON, key material shortened</span>
          </h3>
          <JsonView value={{ keys: jwks.keys.map(abbreviate) }} highlight={['alg', 'kid']} />
        </div>
      </div>
    </div>
  );
}
