// Client-side JWT helpers for the token panel: split, decode, verify against the JWKS,
// and tamper (for the demo). Verification really happens in the browser:
//  - RS256 with WebCrypto (RSASSA-PKCS1-v1_5 + SHA-256);
//  - ML-DSA-65 with @noble/post-quantum, loaded on demand so the main bundle stays small.

import type { Jwks, SigningAlg } from './types';

export type JwtParts = { header: string; payload: string; signature: string };
export type Verdict = 'valid' | 'invalid' | 'unknown-key';

export interface AlgInfo {
  name: string;
  family: 'Classical' | 'Post-quantum';
  summary: string;
  detail: string;
}

export const ALG_INFO: Record<SigningAlg, AlgInfo> = {
  RS256: {
    name: 'RS256',
    family: 'Classical',
    summary: 'RSA PKCS#1 v1.5 with SHA-256, 2048-bit key',
    detail: 'Security rests on factoring large numbers, which a large quantum computer could do with Shor’s algorithm.',
  },
  'ML-DSA-65': {
    name: 'ML-DSA-65',
    family: 'Post-quantum',
    summary: 'Module-lattice signature, NIST FIPS 204, security level 3',
    detail: 'Security rests on lattice problems with no known efficient quantum attack. Larger keys and signatures are the cost.',
  },
};

/** Fixed signature sizes: RSA-2048 PKCS#1 v1.5 and ML-DSA-65 (FIPS 204). */
export const SIGNATURE_BYTES: Record<SigningAlg, number> = { RS256: 256, 'ML-DSA-65': 3309 };

export function splitJwt(token: string): JwtParts | null {
  const parts = token.split('.');
  if (parts.length !== 3 || parts.some((p) => !p)) return null;
  const [header, payload, signature] = parts;
  return { header, payload, signature };
}

export function b64urlToBytes(s: string): Uint8Array<ArrayBuffer> {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=');
  const bin = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToB64url(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeSegment<T = Record<string, unknown>>(segment: string): T | null {
  try {
    return JSON.parse(new TextDecoder().decode(b64urlToBytes(segment))) as T;
  } catch {
    return null;
  }
}

/** Decoded byte length of a base64url segment. */
export const segmentBytes = (segment: string) => Math.floor((segment.length * 3) / 4);

export async function verifyJwt(token: string, jwks: Jwks): Promise<Verdict> {
  const parts = splitJwt(token);
  if (!parts) return 'invalid';
  const header = decodeSegment<{ alg?: string; kid?: string }>(parts.header);
  const jwk = jwks.keys.find((k) => k.kid === header?.kid);
  if (!header || !jwk || jwk.alg !== header.alg) return 'unknown-key';

  const data = new TextEncoder().encode(`${parts.header}.${parts.payload}`);
  let signature: Uint8Array<ArrayBuffer>;
  try {
    signature = b64urlToBytes(parts.signature);
  } catch {
    return 'invalid';
  }

  try {
    if (jwk.kty === 'RSA') {
      const key = await crypto.subtle.importKey(
        'jwk',
        { kty: 'RSA', n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
        { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
        false,
        ['verify'],
      );
      return (await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, signature, data)) ? 'valid' : 'invalid';
    }
    const { ml_dsa65 } = await import('@noble/post-quantum/ml-dsa.js');
    return ml_dsa65.verify(signature, data, b64urlToBytes(jwk.pub)) ? 'valid' : 'invalid';
  } catch {
    return 'invalid';
  }
}

/**
 * Demo attack: multiply the payment amount by 100 inside the payload and re-encode it,
 * keeping the original signature. Returns null if the payload has no amount.
 */
export function tamperAmount(token: string): { token: string; from: string; to: string } | null {
  const parts = splitJwt(token);
  const claims = parts && decodeSegment<{ txn?: { amount?: string } }>(parts.payload);
  const from = claims?.txn?.amount;
  if (!parts || !claims?.txn || !from) return null;
  const to = Number.isFinite(Number(from)) ? (Number(from) * 100).toFixed(2) : '9999.00';
  const payload = bytesToB64url(new TextEncoder().encode(JSON.stringify({ ...claims, txn: { ...claims.txn, amount: to } })));
  return { token: `${parts.header}.${payload}.${parts.signature}`, from, to };
}
