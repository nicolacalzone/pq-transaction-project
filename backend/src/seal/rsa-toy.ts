import crypto from 'node:crypto';
import { fromBase64url, shortKid, toBase64url } from './encoding.js';
import type { PublicJwk, SealAlgorithm, SealKey } from './types.js';

const PUBLIC_EXPONENT = 65537n;
const TOY_PREFIX = Uint8Array.from([0x00, 0x01, 0x00]);
const MIN_DIGEST_BYTES = 4;
const MILLER_RABIN_ROUNDS = 32;
const SMALL_PRIMES = [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n];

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

function gcd(left: bigint, right: bigint): bigint {
  let a = left;
  let b = right;
  while (b !== 0n) [a, b] = [b, a % b];
  return a;
}

function modInverse(value: bigint, modulus: bigint): bigint {
  let [oldR, r] = [value % modulus, modulus];
  let [oldS, s] = [1n, 0n];
  while (r !== 0n) {
    const q = oldR / r;
    [oldR, r] = [r, oldR - q * r];
    [oldS, s] = [s, oldS - q * s];
  }
  if (oldR !== 1n) throw new Error('value is not invertible');
  return ((oldS % modulus) + modulus) % modulus;
}

const bitLength = (value: bigint) => value.toString(2).length;
const byteLength = (value: bigint) => Math.ceil(bitLength(value) / 8);
const toBigInt = (bytes: Uint8Array) => (bytes.length ? BigInt(`0x${Buffer.from(bytes).toString('hex')}`) : 0n);
const toBytes = (value: bigint, length: number) => new Uint8Array(Buffer.from(value.toString(16).padStart(length * 2, '0'), 'hex'));
const randomBigInt = (bytes: number) => toBigInt(crypto.randomBytes(bytes));

function randomBetween(min: bigint, max: bigint): bigint {
  const range = max - min + 1n;
  return min + (randomBigInt(byteLength(range) + 8) % range);
}

function isProbablePrime(candidate: bigint): boolean {
  if (candidate < 2n) return false;
  for (const p of SMALL_PRIMES) if (candidate % p === 0n) return candidate === p;
  let d = candidate - 1n;
  let r = 0n;
  while ((d & 1n) === 0n) {
    d >>= 1n;
    r += 1n;
  }
  for (let round = 0; round < MILLER_RABIN_ROUNDS; round += 1) {
    let x = modPow(randomBetween(2n, candidate - 2n), d, candidate);
    if (x === 1n || x === candidate - 1n) continue;
    let composite = true;
    for (let i = 1n; i < r && composite; i += 1n) {
      x = (x * x) % candidate;
      if (x === candidate - 1n) composite = false;
    }
    if (composite) return false;
  }
  return true;
}

function randomPrime(bits: number): bigint {
  const mask = (1n << BigInt(bits)) - 1n;
  for (;;) {
    const candidate = (randomBigInt(Math.ceil(bits / 8)) | (1n << BigInt(bits - 1)) | 1n) & mask;
    if (isProbablePrime(candidate)) return candidate;
  }
}

function encodeToyMessage(data: Uint8Array, modulusBytes: number): Uint8Array {
  const digestBytes = modulusBytes - TOY_PREFIX.length;
  if (digestBytes < MIN_DIGEST_BYTES) throw new Error('toy RSA modulus is too small to hold the digest');
  const digest = crypto.createHash('sha256').update(data).digest().subarray(0, digestBytes);
  return new Uint8Array([...TOY_PREFIX, ...digest]);
}

function generateToyKey(modulusBits: number): SealKey {
  const half = Math.ceil(modulusBits / 2);
  for (;;) {
    const p = randomPrime(half);
    const q = randomPrime(half);
    const phi = (p - 1n) * (q - 1n);
    if (p === q || gcd(PUBLIC_EXPONENT, phi) !== 1n) continue;
    const n = p * q;
    const d = modInverse(PUBLIC_EXPONENT, phi);
    const length = byteLength(n);
    const nEncoded = toBase64url(toBytes(n, length));
    const publicJwk: PublicJwk = {
      kty: 'RSA',
      kid: shortKid(`rsa${bitLength(n)}`, nEncoded),
      alg: 'RS256',
      use: 'sig',
      n: nEncoded,
      e: toBase64url(toBytes(PUBLIC_EXPONENT, 3)),
      modulus_bits: bitLength(n),
    };
    return {
      algorithm: 'RS256',
      publicJwk,
      sign: (data) => toBytes(modPow(toBigInt(encodeToyMessage(data, length)), d, n), length),
    };
  }
}

function verifyToy(publicJwk: PublicJwk, data: Uint8Array, signature: Uint8Array): boolean {
  if (publicJwk.kty !== 'RSA') return false;
  const n = toBigInt(fromBase64url(publicJwk.n));
  const e = toBigInt(fromBase64url(publicJwk.e));
  const length = byteLength(n);
  const expected = encodeToyMessage(data, length);
  const recovered = toBytes(modPow(toBigInt(signature), e, n), length);
  return recovered.length === expected.length && crypto.timingSafeEqual(recovered, expected);
}

export function createToyRsaAlgorithm(modulusBits: number): SealAlgorithm {
  return {
    info: {
      id: 'RS256',
      family: 'classical',
      standard: 'RFC 7518 (RSASSA, toy-sized)',
      hardProblem: 'Integer factorisation',
      quantumSafe: false,
      note: `${modulusBits}-bit modulus so it can be factored live on stage. It stands in for RSA-2048 against a quantum computer running Shor's algorithm.`,
    },
    generateKey: () => generateToyKey(modulusBits),
    verify: verifyToy,
  };
}
