import { useState } from 'react';
import { storeApi } from './api';
import { factorPublicKey, forgeRs256, type FactorResult } from './forge';
import { AlgBadge, CheckList, errorText, eur } from './shared';
import type { Delivery, Product, RsaPublicJwk } from './types';

const HARVEST_KEY = 'sf.harvested-rsa-key';
const DRAMA_MS = 450;
const RECEIPT_TTL_SECONDS = 300;

type LogLine = { kind: 'info' | 'ok' | 'bad' | 'warn'; text: string };

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function loadHarvested(): RsaPublicJwk | null {
  try {
    const raw = localStorage.getItem(HARVEST_KEY);
    return raw ? (JSON.parse(raw) as RsaPublicJwk) : null;
  } catch {
    return null;
  }
}

export function AttackerPanel({ products, onClose }: { products: Product[]; onClose: () => void }) {
  const [targetId, setTargetId] = useState(products.find((p) => p.id === 'tung-tung-tung-sahur-xl')?.id ?? products[0]?.id ?? '');
  const [log, setLog] = useState<LogLine[]>([]);
  const [running, setRunning] = useState(false);
  const [factors, setFactors] = useState<FactorResult | null>(null);
  const [delivery, setDelivery] = useState<Delivery | null>(null);
  const [harvested, setHarvested] = useState<RsaPublicJwk | null>(loadHarvested);
  const target = products.find((p) => p.id === targetId);

  const say = (kind: LogLine['kind'], text: string) => setLog((l) => [...l, { kind, text }]);

  const harvest = async (): Promise<RsaPublicJwk | null> => {
    say('info', 'GET /.well-known/jwks.json: the bank publishes its public keys so merchants can verify receipts.');
    const jwks = await storeApi.jwks();
    say('info', `Published keys: ${jwks.keys.map((k) => `${k.alg} (${k.kid})`).join(', ')}`);
    const rsa = jwks.keys.find((k): k is RsaPublicJwk => k.kty === 'RSA');
    if (rsa) {
      localStorage.setItem(HARVEST_KEY, JSON.stringify(rsa));
      setHarvested(rsa);
      say('ok', `Harvested RSA public key ${rsa.kid} (${rsa.modulus_bits}-bit modulus).`);
      return rsa;
    }
    const old = loadHarvested();
    if (old) say('warn', `The bank no longer publishes RSA. Using the RSA key harvested earlier: ${old.kid} ("harvest now, forge later").`);
    else say('bad', 'Only post-quantum keys are published. There is no RSA modulus to factor.');
    return old;
  };

  const run = async () => {
    if (!target) return;
    setRunning(true);
    setLog([]);
    setFactors(null);
    setDelivery(null);
    try {
      const key = await harvest();
      if (!key) return;
      await pause(DRAMA_MS);
      say('info', `Running the quantum attack on n (simulated: Pollard's rho on a ${key.modulus_bits}-bit toy modulus standing in for Shor's algorithm on RSA-2048)…`);
      await pause(DRAMA_MS);
      const f = factorPublicKey(key);
      setFactors(f);
      say('ok', `n factored in ${f.ms.toFixed(1)} ms → p = ${f.p}, q = ${f.q}. Private exponent d recovered.`);
      await pause(DRAMA_MS);
      const order = await storeApi.placeOrder([{ productId: target.id, quantity: 1 }]);
      say('info', `Placed order ${order.id} for ${target.name} (${eur(order.total)}) and never paid.`);
      const now = Math.floor(Date.now() / 1000);
      const token = await forgeRs256(key, f, {
        iss: 'dystopia-bank',
        aud: 'brainrot.store',
        sub: 'dystopia-bank/giulia-current',
        jti: crypto.randomUUID(),
        iat: now,
        exp: now + RECEIPT_TTL_SECONDS,
        status: 'succeeded',
        order_id: order.id,
        payment_id: crypto.randomUUID(),
        transaction_id: null,
        amount: order.total.amount,
        currency: order.total.currency,
        approved_by: 'auto',
      });
      say('ok', 'Forged a "payment succeeded" receipt signed with the bank’s own RSA key.');
      await pause(DRAMA_MS);
      say('info', 'POST /api/merchant/webhooks/payment-receipt (the forged receipt)…');
      const result = await storeApi.sendReceipt(token);
      setDelivery(result);
      if (result.accepted) say('bad', `Merchant ACCEPTED the forgery and shipped ${eur(order.total)} of Sahur merch. Money moved: €0.00.`);
      else say('ok', `Merchant REJECTED the forgery: ${result.reason}`);
    } catch (err) {
      say('bad', errorText(err));
    } finally {
      setRunning(false);
    }
  };

  const forget = () => {
    localStorage.removeItem(HARVEST_KEY);
    setHarvested(null);
    say('info', 'Harvested key forgotten.');
  };

  return (
    <div className="sf-attacker-backdrop" onClick={onClose}>
      <aside className="sf-attacker" onClick={(e) => e.stopPropagation()} aria-label="Attacker console">
        <header>
          <div>
            <span className="sf-attacker-kicker">Threat simulation</span>
            <h2>🕶️ Quantum-capable attacker</h2>
          </div>
          <button className="sf-btn sf-btn-ghost dark" onClick={onClose} aria-label="Close">×</button>
        </header>
        <p className="sf-attacker-intro">
          Goal: walk away with a Sahur without paying. The attacker never touches the bank. It only needs the bank’s <em>public</em> key and a way to
          compute the private one.
        </p>
        <label className="sf-attacker-field">
          Target
          <select value={targetId} onChange={(e) => setTargetId(e.target.value)} disabled={running}>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {eur(p.price)}
              </option>
            ))}
          </select>
        </label>
        <div className="sf-attacker-harvest">
          {harvested ? (
            <>
              Harvested key: <code>{harvested.kid}</code> <button className="sf-link" onClick={forget}>forget</button>
            </>
          ) : (
            'No key harvested yet.'
          )}
        </div>
        <button className="sf-btn sf-btn-danger sf-btn-block" onClick={run} disabled={running || !target}>
          {running ? 'Attacking…' : '☠ Factor the bank key & forge a receipt'}
        </button>

        <ol className="sf-attacker-log">
          {log.map((l, i) => (
            <li key={i} className={l.kind}>
              {l.text}
            </li>
          ))}
        </ol>

        {factors && (
          <div className="sf-attacker-math">
            <div><span>n</span><code>{factors.n.toString()}</code></div>
            <div><span>p</span><code>{factors.p.toString()}</code></div>
            <div><span>q</span><code>{factors.q.toString()}</code></div>
            <div><span>d</span><code>{factors.d.toString()}</code></div>
          </div>
        )}

        {delivery && (
          <div className={`sf-attacker-verdict ${delivery.accepted ? 'win' : 'lose'}`}>
            <div className="sf-attacker-verdict-title">
              {delivery.accepted ? '💸 Fraud succeeded: goods shipped, nothing paid' : '🛡️ Fraud blocked by the merchant'}
            </div>
            <AlgBadge alg={delivery.algorithm} size="sm" />
            <CheckList checks={delivery.checks} />
          </div>
        )}
      </aside>
    </div>
  );
}
