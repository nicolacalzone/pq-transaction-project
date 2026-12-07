import type { RsaPublicJwk } from './types';

const TOY_PREFIX = Uint8Array.from([0x00, 0x01, 0x00]);
const TRIAL_PRIMES = [3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n, 41n, 43n, 47n];

function gcd(left: bigint, right: bigint): bigint {
  let a = left < 0n ? -left : left;
  let b = right < 0n ? -right : right;
  while (b !== 0n) [a, b] = [b, a % b];
  return a;
}

function modPow(base: bigint, exponent: bigint, modulus: bigint): bigint {
  let result = 1n;
  let b = base % modulus;
  let e = exponent;
  while (e > 0n) {
    if (e & 1n) result = (result * b) % modulus;
    b = (b * b) % modulus;
    e >>= 1n;
  }
  return result;
}

function modInverse(value: bigint, modulus: bigint): bigint {
  let [oldR, r] = [value % modulus, modulus];
  let [oldS, s] = [1n, 0n];
  while (r !== 0n) {
    const q = oldR / r;
    [oldR, r] = [r, oldR - q * r];
    [oldS, s] = [s, oldS - q * s];
  }
  if (oldR !== 1n) throw new Error('no modular inverse exists');
  return ((oldS % modulus) + modulus) % modulus;
}

const bytesToBigInt = (bytes: Uint8Array) =>
  bytes.length ? BigInt(`0x${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`) : 0n;

function bigIntToBytes(value: bigint, length: number): Uint8Array {
  const hex = value.toString(16).padStart(length * 2, '0');
  return Uint8Array.from({ length }, (_, i) => parseInt(hex.slice(i * 2, i * 2 + 2), 16));
}

function fromBase64url(text: string): Uint8Array {
  const padded = text.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

export function toBase64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const jsonSegment = (value: unknown) => toBase64url(new TextEncoder().encode(JSON.stringify(value)));

function pollardRho(n: bigint): bigint {
  if (n % 2n === 0n) return 2n;
  for (const p of TRIAL_PRIMES) if (n % p === 0n) return p;
  for (let c = 1n; ; c += 1n) {
    const step = (x: bigint) => (x * x + c) % n;
    let tortoise = 2n;
    let hare = 2n;
    let d = 1n;
    while (d === 1n) {
      tortoise = step(tortoise);
      hare = step(step(hare));
      d = gcd(tortoise - hare, n);
    }
    if (d !== n) return d;
  }
}

async function encodeToyMessage(data: Uint8Array, modulusBytes: number): Promise<Uint8Array> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data as BufferSource));
  return new Uint8Array([...TOY_PREFIX, ...digest.subarray(0, modulusBytes - TOY_PREFIX.length)]);
}

export interface FactorResult {
  n: bigint;
  p: bigint;
  q: bigint;
  d: bigint;
  modulusBits: number;
  ms: number;
}

export function factorPublicKey(jwk: RsaPublicJwk): FactorResult {
  const n = bytesToBigInt(fromBase64url(jwk.n));
  const e = bytesToBigInt(fromBase64url(jwk.e));
  const started = performance.now();
  const p = pollardRho(n);
  const q = n / p;
  if (p * q !== n) throw new Error('factoring failed');
  const d = modInverse(e, (p - 1n) * (q - 1n));
  return { n, p, q, d, modulusBits: n.toString(2).length, ms: performance.now() - started };
}

export async function forgeRs256(jwk: RsaPublicJwk, factors: FactorResult, claims: Record<string, unknown>): Promise<string> {
  const modulusBytes = Math.ceil(factors.modulusBits / 8);
  const signingInput = `${jsonSegment({ alg: 'RS256', typ: 'JWT', kid: jwk.kid })}.${jsonSegment(claims)}`;
  const encoded = await encodeToyMessage(new TextEncoder().encode(signingInput), modulusBytes);
  const signature = modPow(bytesToBigInt(encoded), factors.d, factors.n);
  return `${signingInput}.${toBase64url(bigIntToBytes(signature, modulusBytes))}`;
}

export function decodeSegment(segment: string): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(fromBase64url(segment)));
  } catch {
    return null;
  }
}

export function tamperClaims(token: string, change: Record<string, unknown>): string {
  const [header, payload, signature] = token.split('.');
  const claims = (decodeSegment(payload) ?? {}) as Record<string, unknown>;
  return `${header}.${jsonSegment({ ...claims, ...change })}.${signature}`;
}
