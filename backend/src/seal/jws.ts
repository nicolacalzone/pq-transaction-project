import { createHash } from 'node:crypto';
import { fromBase64url, toBase64url, utf8 } from './encoding.js';
import type { AlgorithmId, PublicJwk, SealAlgorithm, SealKey } from './types.js';

export interface JwsHeader {
  alg: string;
  typ?: string;
  kid?: string;
}

export interface DecodedJws {
  header: JwsHeader;
  payload: Record<string, unknown>;
  signingInput: string;
  signature: Uint8Array;
}

export type DecodeResult = { ok: true; jws: DecodedJws } | { ok: false; reason: string };

export function signJws(key: SealKey, claims: Record<string, unknown>): string {
  const header: JwsHeader = { alg: key.algorithm, typ: 'JWT', kid: key.publicJwk.kid };
  const signingInput = `${toBase64url(JSON.stringify(header))}.${toBase64url(JSON.stringify(claims))}`;
  return `${signingInput}.${toBase64url(key.sign(utf8(signingInput)))}`;
}

export const tokenFingerprint = (token: string): string => createHash('sha256').update(token).digest('base64url');

const parseSegment = (segment: string): unknown => JSON.parse(Buffer.from(segment, 'base64url').toString('utf8'));

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function decodeJws(token: string): DecodeResult {
  const parts = token.split('.');
  if (parts.length !== 3) return { ok: false, reason: 'a JWT has three dot-separated segments' };
  const [h, p, s] = parts;
  try {
    const header = parseSegment(h);
    const payload = parseSegment(p);
    if (!isRecord(header) || typeof header.alg !== 'string') return { ok: false, reason: 'header has no alg' };
    if (!isRecord(payload)) return { ok: false, reason: 'payload is not a JSON object' };
    const kid = typeof header.kid === 'string' ? header.kid : undefined;
    return { ok: true, jws: { header: { alg: header.alg, kid }, payload, signingInput: `${h}.${p}`, signature: fromBase64url(s) } };
  } catch {
    return { ok: false, reason: 'segments are not valid base64url JSON' };
  }
}

export function verifyJwsSignature(
  jws: DecodedJws,
  publicJwk: PublicJwk,
  algorithms: ReadonlyMap<AlgorithmId, SealAlgorithm>,
): boolean {
  if (jws.header.alg !== publicJwk.alg) return false;
  const algorithm = algorithms.get(publicJwk.alg);
  return algorithm ? algorithm.verify(publicJwk, utf8(jws.signingInput), jws.signature) : false;
}
