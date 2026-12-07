// Seal Lab — the sealing layer.
//
// A payment is an instruction, and the instruction is trusted because it is
// sealed. This module produces and verifies two kinds of seal:
//
//   RS256 — RSA over a toy 80-bit modulus with a truncated SHA-256 digest,
//           deliberately small enough to factor on stage. Same exponentiation
//           as real RS256; only the size is shrunk. Never use this for real.
//   ES256 — ECDSA P-256 over SHA-256, a real key from node:crypto. This is the
//           algorithm-agile replacement the RSA audit recommends.
//
// The toy key is generated here (not by node:crypto) because node:crypto
// refuses to make RSA keys this small — and the small size is the whole point.

import {
  createHash,
  createPublicKey,
  generateKeyPairSync,
  randomBytes,
  sign as cryptoSign,
  timingSafeEqual,
  verify as cryptoVerify,
} from 'node:crypto';

const PUBLIC_EXPONENT = 65537n;

// --- big-integer helpers ----------------------------------------------------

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

function gcd(left, right) {
  let a = left < 0n ? -left : left;
  let b = right < 0n ? -right : right;
  while (b !== 0n) [a, b] = [b, a % b];
  return a;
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
  if (oldR !== 1n) throw new Error('value is not invertible modulo modulus');
  return ((oldS % modulus) + modulus) % modulus;
}

function bitLength(value) {
  return value === 0n ? 0 : value.toString(2).length;
}

function bytesToBigInt(bytes) {
  const hex = Buffer.from(bytes).toString('hex');
  return hex.length === 0 ? 0n : BigInt(`0x${hex}`);
}

function bigIntToBuffer(value, byteLength) {
  const hex = value.toString(16).padStart(byteLength * 2, '0');
  return Buffer.from(hex, 'hex');
}

function randomBigInt(byteLength) {
  return BigInt(`0x${randomBytes(byteLength).toString('hex')}`);
}

function randomOddOfBits(bits) {
  const byteLength = Math.ceil(bits / 8);
  const value = randomBigInt(byteLength) | (1n << BigInt(bits - 1)) | 1n;
  return value & ((1n << BigInt(bits)) - 1n);
}

function randomBetween(minimum, maximum) {
  const range = maximum - minimum + 1n;
  const byteLength = Math.ceil(bitLength(range) / 8) + 8;
  return minimum + (randomBigInt(byteLength) % range);
}

function isProbablePrime(candidate, rounds = 32) {
  if (candidate < 2n) return false;
  for (const smallPrime of [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n]) {
    if (candidate % smallPrime === 0n) return candidate === smallPrime;
  }
  let oddPart = candidate - 1n;
  let powerOfTwo = 0n;
  while ((oddPart & 1n) === 0n) {
    oddPart >>= 1n;
    powerOfTwo += 1n;
  }
  for (let round = 0; round < rounds; round += 1) {
    const base = randomBetween(2n, candidate - 2n);
    let witness = modPow(base, oddPart, candidate);
    if (witness === 1n || witness === candidate - 1n) continue;
    let composite = true;
    for (let step = 1n; step < powerOfTwo; step += 1n) {
      witness = (witness * witness) % candidate;
      if (witness === candidate - 1n) {
        composite = false;
        break;
      }
    }
    if (composite) return false;
  }
  return true;
}

function randomPrime(bits) {
  for (;;) {
    const candidate = randomOddOfBits(bits);
    if (isProbablePrime(candidate)) return candidate;
  }
}

// --- toy RSA ----------------------------------------------------------------

// A real RSA key whose modulus is small enough to factor on stage. The modulus
// is published as a JWK, exactly like a real RS256 issuer publishes its JWKS.
//
// A spec-compliant RS256 signature needs a modulus of at least ~496 bits just
// to hold the SHA-256 DigestInfo, and that cannot be factored live. So this toy
// uses the same RSA exponentiation with an 80-bit modulus and a truncated
// digest. The forgery is identical; only the size is shrunk to fit the stage.
function generateToyRsaKey(modulusBits = 80) {
  const halfBits = Math.ceil(modulusBits / 2);
  for (;;) {
    const p = randomPrime(halfBits);
    const q = randomPrime(halfBits);
    if (p === q) continue;
    const n = p * q;
    const phi = (p - 1n) * (q - 1n);
    if (gcd(PUBLIC_EXPONENT, phi) !== 1n) continue;
    const d = modInverse(PUBLIC_EXPONENT, phi);
    const modulusByteLength = Math.ceil(bitLength(n) / 8);
    const kid = `rsa-toy-${randomBytes(4).toString('hex')}`;
    return {
      kind: 'rsa',
      kid,
      modulusBits: bitLength(n),
      modulusByteLength,
      n,
      e: PUBLIC_EXPONENT,
      d,
      p,
      q,
      publicJwk: {
        kty: 'RSA',
        use: 'sig',
        alg: 'RS256',
        kid,
        n: bigIntToBuffer(n, modulusByteLength).toString('base64url'),
        e: bigIntToBuffer(PUBLIC_EXPONENT, 3).toString('base64url'),
      },
    };
  }
}

const TOY_MESSAGE_PREFIX = Buffer.from([0x00, 0x01, 0x00]);

// Toy encoding: 0x00 0x01 0x00 || truncated SHA-256. It keeps the RSA
// structure (the encoded message is smaller than the modulus, and the signature
// is encoded^d mod n) while fitting inside a modulus small enough to factor.
function encodeToyMessage(message, modulusByteLength) {
  const digest = createHash('sha256').update(message).digest();
  const digestLength = modulusByteLength - TOY_MESSAGE_PREFIX.length;
  if (digestLength < 4) throw new Error('toy modulus is too small for the toy seal');
  return Buffer.concat([TOY_MESSAGE_PREFIX, digest.subarray(0, digestLength)]);
}

function signRs256(signingInput, rsaKey) {
  const encodedMessage = encodeToyMessage(Buffer.from(signingInput, 'utf8'), rsaKey.modulusByteLength);
  const signature = modPow(bytesToBigInt(encodedMessage), rsaKey.d, rsaKey.n);
  return bigIntToBuffer(signature, rsaKey.modulusByteLength);
}

function verifyRs256(signingInput, signature, publicJwk) {
  const n = bytesToBigInt(Buffer.from(publicJwk.n, 'base64url'));
  const e = bytesToBigInt(Buffer.from(publicJwk.e, 'base64url'));
  const modulusByteLength = Math.ceil(bitLength(n) / 8);
  const expected = encodeToyMessage(Buffer.from(signingInput, 'utf8'), modulusByteLength);
  const recovered = bigIntToBuffer(modPow(bytesToBigInt(signature), e, n), modulusByteLength);
  return recovered.length === expected.length && timingSafeEqual(recovered, expected);
}

// --- ES256 (real key) -------------------------------------------------------

function generateEs256Key() {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const exported = publicKey.export({ format: 'jwk' });
  const kid = `ec-p256-${randomBytes(4).toString('hex')}`;
  return {
    kind: 'ec',
    kid,
    privateKey,
    publicKey,
    publicJwk: {
      kty: 'EC',
      use: 'sig',
      alg: 'ES256',
      kid,
      crv: exported.crv,
      x: exported.x,
      y: exported.y,
    },
  };
}

function signEs256(signingInput, ecKey) {
  return cryptoSign('sha256', Buffer.from(signingInput, 'utf8'), {
    key: ecKey.privateKey,
    dsaEncoding: 'ieee-p1363',
  });
}

function verifyEs256(signingInput, signature, publicJwk) {
  const key = createPublicKey({
    key: { kty: publicJwk.kty, crv: publicJwk.crv, x: publicJwk.x, y: publicJwk.y },
    format: 'jwk',
  });
  return cryptoVerify(
    'sha256',
    Buffer.from(signingInput, 'utf8'),
    { key, dsaEncoding: 'ieee-p1363' },
    signature,
  );
}

// --- JWT --------------------------------------------------------------------

function encodeJson(value) {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');
}

function decodeJson(segment) {
  return JSON.parse(Buffer.from(segment, 'base64url').toString('utf8'));
}

function createSeal({ algorithm, key, keys, claims }) {
  const issuedAt = Math.floor(Date.now() / 1000);
  const payload = { ...claims, iat: issuedAt, exp: issuedAt + 300 };
  const payloadSegment = encodeJson(payload);

  // Hybrid: the same instruction carries two independent signatures. The
  // merchant accepts it only when both verify, so a broken RSA key alone is
  // never enough. Format: rsaHeader.payload.rsaSignature.ecHeader.ecSignature
  if (algorithm === 'HYBRID') {
    const [rsaKey, ecKey] = keys;
    const rsaHeaderSegment = encodeJson({ alg: 'RS256', typ: 'JWT', kid: rsaKey.kid });
    const ecHeaderSegment = encodeJson({ alg: 'ES256', typ: 'JWT', kid: ecKey.kid });
    const rsaSignature = signRs256(`${rsaHeaderSegment}.${payloadSegment}`, rsaKey);
    const ecSignature = signEs256(`${ecHeaderSegment}.${payloadSegment}`, ecKey);
    return [
      rsaHeaderSegment,
      payloadSegment,
      rsaSignature.toString('base64url'),
      ecHeaderSegment,
      ecSignature.toString('base64url'),
    ].join('.');
  }

  const header = { alg: algorithm, typ: 'JWT', kid: key.kid };
  const signingInput = `${encodeJson(header)}.${payloadSegment}`;
  const signature =
    algorithm === 'RS256' ? signRs256(signingInput, key) : signEs256(signingInput, key);
  return `${signingInput}.${signature.toString('base64url')}`;
}

function decodeToken(token) {
  const segments = String(token).split('.');
  if (segments.length === 3) {
    return { header: decodeJson(segments[0]), payload: decodeJson(segments[1]), segmentCount: 3 };
  }
  if (segments.length === 5) {
    return { header: decodeJson(segments[0]), payload: decodeJson(segments[1]), segmentCount: 5 };
  }
  throw new Error('a seal has three segments (one signature) or five (hybrid, two signatures)');
}

/** Hybrid seal: verifies the RSA half and the post-quantum half independently. */
function verifyHybridSeal(token, rsaJwk, ecJwk) {
  const segments = String(token).split('.');
  if (segments.length !== 5) {
    return {
      valid: false,
      reason: `hybrid seals carry two signatures (five segments), this one has ${segments.length}`,
      rsaValid: false,
      ecValid: false,
    };
  }
  const [rsaHeaderSegment, payloadSegment, rsaSignatureSegment, ecHeaderSegment, ecSignatureSegment] = segments;
  let rsaHeader;
  let ecHeader;
  let payload;
  try {
    rsaHeader = decodeJson(rsaHeaderSegment);
    ecHeader = decodeJson(ecHeaderSegment);
    payload = decodeJson(payloadSegment);
  } catch (error) {
    return { valid: false, reason: `malformed hybrid seal: ${error.message}`, rsaValid: false, ecValid: false };
  }
  if (rsaHeader.alg !== 'RS256' || ecHeader.alg !== 'ES256') {
    return { valid: false, reason: 'hybrid needs one RS256 and one ES256 signature', rsaValid: false, ecValid: false };
  }
  const rsaValid =
    rsaHeader.kid === rsaJwk.kid &&
    verifyRs256(`${rsaHeaderSegment}.${payloadSegment}`, Buffer.from(rsaSignatureSegment, 'base64url'), rsaJwk);
  const ecValid =
    ecHeader.kid === ecJwk.kid &&
    verifyEs256(`${ecHeaderSegment}.${payloadSegment}`, Buffer.from(ecSignatureSegment, 'base64url'), ecJwk);
  return {
    valid: rsaValid && ecValid,
    reason: rsaValid && ecValid ? 'both signatures verify' : !rsaValid ? 'the RSA half does not verify' : 'the ES256 half does not verify',
    rsaValid,
    ecValid,
    header: rsaHeader,
    payload,
  };
}

function verifySeal(token, publicJwk) {
  let header;
  let payload;
  try {
    ({ header, payload } = decodeToken(token));
  } catch (error) {
    return { valid: false, reason: `malformed token: ${error.message}` };
  }
  if (!header || !header.alg) return { valid: false, reason: 'token has no algorithm' };
  if (publicJwk.alg !== header.alg) {
    return { valid: false, reason: `alg ${header.alg} does not match trusted key ${publicJwk.alg}` };
  }
  const [headerSegment, payloadSegment, signatureSegment] = String(token).split('.');
  const signingInput = `${headerSegment}.${payloadSegment}`;
  const signature = Buffer.from(signatureSegment, 'base64url');
  let valid = false;
  try {
    valid =
      header.alg === 'RS256'
        ? verifyRs256(signingInput, signature, publicJwk)
        : verifyEs256(signingInput, signature, publicJwk);
  } catch (error) {
    return { valid: false, reason: `signature check failed: ${error.message}` };
  }
  return valid
    ? { valid: true, header, payload }
    : { valid: false, reason: 'signature does not match', header, payload };
}

export {
  createSeal,
  decodeToken,
  generateEs256Key,
  generateToyRsaKey,
  verifyHybridSeal,
  verifySeal,
};
