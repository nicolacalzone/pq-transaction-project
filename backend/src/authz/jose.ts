// Minimal compact JWS for the two signing algorithms we demo:
//  - RS256: RSASSA-PKCS1-v1_5 + SHA-256 (classical), via node:crypto.
//  - ML-DSA-65: FIPS 204 lattice signature (post-quantum), via @noble/post-quantum.
//    JOSE representation follows the IETF draft (draft-ietf-cose-dilithium):
//    JWS alg "ML-DSA-65", JWK { kty: "AKP", alg: "ML-DSA-65", pub }.
// @noble/post-quantum is unaudited: fine for a hackathon PoC, not for production.

import crypto, { type KeyObject } from 'node:crypto';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';

export const SIGNING_ALGS = ['RS256', 'ML-DSA-65'] as const;
export type SigningAlg = (typeof SIGNING_ALGS)[number];

export const isSigningAlg = (value: unknown): value is SigningAlg =>
  typeof value === 'string' && (SIGNING_ALGS as readonly string[]).includes(value);

export interface RsaPublicJwk {
  kty: 'RSA';
  kid: string;
  alg: 'RS256';
  use: 'sig';
  n: string;
  e: string;
}

export interface AkpPublicJwk {
  kty: 'AKP';
  kid: string;
  alg: 'ML-DSA-65';
  use: 'sig';
  pub: string;
}

export type PublicJwk = RsaPublicJwk | AkpPublicJwk;

/** A loaded signing key: public JWK plus whatever the algorithm needs to sign. */
export type SigningKey =
  | { alg: 'RS256'; jwk: RsaPublicJwk; privateKey: KeyObject }
  | { alg: 'ML-DSA-65'; jwk: AkpPublicJwk; secretKey: Uint8Array };

export const b64url = (data: Uint8Array | string) => Buffer.from(data).toString('base64url');
const fromB64url = (s: string) => new Uint8Array(Buffer.from(s, 'base64url'));

/** RFC 7638 JWK thumbprint (required members in lexicographic order); AKP uses alg, kty, pub per the draft. */
function thumbprint(members: Record<string, string>): string {
  const canonical = JSON.stringify(Object.fromEntries(Object.entries(members).sort(([a], [b]) => a.localeCompare(b))));
  return crypto.createHash('sha256').update(canonical).digest('base64url');
}

// ---- key generation / loading ------------------------------------------------

/** New RS256 key. Returns the key plus the private material to persist (PKCS#8 PEM). */
export function generateRs256(): { key: SigningKey; secret: string } {
  const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const secret = privateKey.export({ type: 'pkcs8', format: 'pem' }) as string;
  return { key: loadRs256(secret), secret };
}

export function loadRs256(pem: string): SigningKey {
  const privateKey = crypto.createPrivateKey(pem);
  const { n, e } = crypto.createPublicKey(privateKey).export({ format: 'jwk' }) as { n: string; e: string };
  const kid = thumbprint({ e, kty: 'RSA', n });
  return { alg: 'RS256', privateKey, jwk: { kty: 'RSA', kid, alg: 'RS256', use: 'sig', n, e } };
}

/** New ML-DSA-65 key. The persisted secret is the 32-byte seed; keys are re-derived from it. */
export function generateMlDsa65(): { key: SigningKey; secret: string } {
  const secret = b64url(crypto.randomBytes(32));
  return { key: loadMlDsa65(secret), secret };
}

export function loadMlDsa65(seed: string): SigningKey {
  const { publicKey, secretKey } = ml_dsa65.keygen(fromB64url(seed));
  const pub = b64url(publicKey);
  const kid = thumbprint({ alg: 'ML-DSA-65', kty: 'AKP', pub });
  return { alg: 'ML-DSA-65', secretKey, jwk: { kty: 'AKP', kid, alg: 'ML-DSA-65', use: 'sig', pub } };
}

// ---- sign / verify -------------------------------------------------------------

export function signJwt(key: SigningKey, claims: Record<string, unknown>): string {
  const header = { alg: key.alg, typ: 'JWT', kid: key.jwk.kid };
  const signingInput = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(claims))}`;
  const data = new TextEncoder().encode(signingInput);
  const signature =
    key.alg === 'RS256' ? crypto.sign('sha256', data, key.privateKey) : ml_dsa65.sign(data, key.secretKey);
  return `${signingInput}.${b64url(signature)}`;
}

/** Verifies a compact JWS against one public JWK. Returns false on any malformation. */
export function verifyJwt(token: string, jwk: PublicJwk): boolean {
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [h, p, s] = parts;
  try {
    const header = JSON.parse(Buffer.from(h, 'base64url').toString('utf8')) as { alg?: string };
    if (header.alg !== jwk.alg) return false;
    const data = new TextEncoder().encode(`${h}.${p}`);
    const signature = fromB64url(s);
    if (jwk.kty === 'RSA') {
      const publicKey = crypto.createPublicKey({ key: { kty: 'RSA', n: jwk.n, e: jwk.e }, format: 'jwk' });
      return crypto.verify('sha256', data, publicKey, signature);
    }
    return ml_dsa65.verify(signature, data, fromB64url(jwk.pub));
  } catch {
    return false;
  }
}
