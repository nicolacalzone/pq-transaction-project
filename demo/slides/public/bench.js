// Seal Lab — the break bench (runs in the browser).
//
// Given the published RSA public key, this factors the modulus with Pollard's
// rho, recovers the private exponent, and mints an RS256 seal that the merchant
// cannot distinguish from a genuine one. No server help: the whole attack is
// client-side, which is the point — the public key is public.

const TOY_MESSAGE_PREFIX = Uint8Array.from([0x00, 0x01, 0x00]);

function gcd(left, right) {
  let a = left < 0n ? -left : left;
  let b = right < 0n ? -right : right;
  while (b !== 0n) {
    const remainder = a % b;
    a = b;
    b = remainder;
  }
  return a;
}

function modPow(base, exponent, modulus) {
  let result = 1n;
  let baseReduced = base % modulus;
  let exponentRemaining = exponent;
  while (exponentRemaining > 0n) {
    if (exponentRemaining & 1n) result = (result * baseReduced) % modulus;
    baseReduced = (baseReduced * baseReduced) % modulus;
    exponentRemaining >>= 1n;
  }
  return result;
}

function modInverse(value, modulus) {
  let oldR = value % modulus;
  let r = modulus;
  let oldS = 1n;
  let s = 0n;
  while (r !== 0n) {
    const quotient = oldR / r;
    [oldR, r] = [r, oldR - quotient * r];
    [oldS, s] = [s, oldS - quotient * s];
  }
  if (oldR !== 1n) throw new Error('no modular inverse exists');
  return ((oldS % modulus) + modulus) % modulus;
}

function bytesToBigInt(bytes) {
  let hex = '';
  for (const byte of bytes) hex += byte.toString(16).padStart(2, '0');
  return hex.length === 0 ? 0n : BigInt(`0x${hex}`);
}

function bigIntToBytes(value, byteLength) {
  const hex = value.toString(16).padStart(byteLength * 2, '0');
  const bytes = new Uint8Array(byteLength);
  for (let index = 0; index < byteLength; index += 1) {
    bytes[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

function base64urlToBytes(segment) {
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function bytesToBase64url(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function jsonToBase64url(value) {
  return bytesToBase64url(new TextEncoder().encode(JSON.stringify(value)));
}

// Pollard's rho. Small trial division first, then the cycle-finding walk. For a
// 80-bit modulus this is milliseconds; for RSA-2048 it is the reason the world
// still uses RSA.
function pollardRho(composite) {
  if (composite % 2n === 0n) return 2n;
  const trialPrimes = [3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n, 41n, 43n, 47n];
  for (const prime of trialPrimes) {
    if (composite % prime === 0n) return prime;
  }
  for (let constant = 1n; ; constant += 1n) {
    const step = (value) => (value * value + constant) % composite;
    let tortoise = 2n;
    let hare = 2n;
    let divisor = 1n;
    while (divisor === 1n) {
      tortoise = step(tortoise);
      hare = step(step(hare));
      divisor = gcd(tortoise > hare ? tortoise - hare : hare - tortoise, composite);
    }
    if (divisor !== composite) return divisor;
  }
}

async function sha256(bytes) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
}

function concatBytes(...arrays) {
  const total = arrays.reduce((sum, array) => sum + array.length, 0);
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const array of arrays) {
    merged.set(array, offset);
    offset += array.length;
  }
  return merged;
}

async function encodeToyMessage(messageBytes, modulusByteLength) {
  const digest = await sha256(messageBytes);
  const digestLength = modulusByteLength - TOY_MESSAGE_PREFIX.length;
  if (digestLength < 4) throw new Error('modulus is too small for the toy seal');
  return concatBytes(TOY_MESSAGE_PREFIX, digest.subarray(0, digestLength));
}

// The full attack. Takes the published JWK and the claims to mint, returns a
// signed RS256 JWT plus the recovered factors so the UI can show the work.
async function forgeSeal(publicJwk, claims) {
  const modulus = bytesToBigInt(base64urlToBytes(publicJwk.n));
  const exponent = bytesToBigInt(base64urlToBytes(publicJwk.e));
  const modulusByteLength = Math.ceil(modulus.toString(2).length / 8);

  const factoringStarted = performance.now();
  const factor = pollardRho(modulus);
  const otherFactor = modulus / factor;
  if (factor * otherFactor !== modulus) throw new Error('factoring produced a non-factor');
  const phi = (factor - 1n) * (otherFactor - 1n);
  const privateExponent = modInverse(exponent, phi);
  const factoringMs = performance.now() - factoringStarted;

  const issuedAt = Math.floor(Date.now() / 1000);
  const header = { alg: 'RS256', typ: 'JWT', kid: publicJwk.kid };
  const payload = { ...claims, iat: issuedAt, exp: issuedAt + 300 };
  const signingInput = `${jsonToBase64url(header)}.${jsonToBase64url(payload)}`;

  const encodedMessage = await encodeToyMessage(
    new TextEncoder().encode(signingInput),
    modulusByteLength,
  );
  const signature = modPow(bytesToBigInt(encodedMessage), privateExponent, modulus);
  const token = `${signingInput}.${bytesToBase64url(bigIntToBytes(signature, modulusByteLength))}`;

  return {
    token,
    factor,
    otherFactor,
    privateExponent,
    modulus,
    exponent,
    modulusBits: modulus.toString(2).length,
    factoringMs,
  };
}

export { forgeSeal };
