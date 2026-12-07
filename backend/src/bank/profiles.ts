import { performance } from 'node:perf_hooks';
import { ALGORITHM_IDS, fromBase64urlLength, type AlgorithmId, type Keyring, type PublicJwk } from '../seal/index.js';
import type { AlgorithmProfile, CryptoPolicy } from './types.js';

const BENCH_PAYLOAD = new TextEncoder().encode(
  JSON.stringify({ iss: 'bench', order_id: 'ORD-BENCH', amount: '49.90', currency: 'EUR', status: 'succeeded' }),
);
const FAST_ITERATIONS = 20;
const SLOW_ITERATIONS = 3;
const SLOW_ALGORITHMS: readonly AlgorithmId[] = ['SLH-DSA-SHA2-128f'];

interface Timing {
  signMs: number;
  verifyMs: number;
  signatureBytes: number;
}

const publicKeyBytes = (jwk: PublicJwk) => (jwk.kty === 'RSA' ? fromBase64urlLength(jwk.n) : fromBase64urlLength(jwk.pub));

function measure(keyring: Keyring, id: AlgorithmId, iterations: number): Timing {
  const key = keyring.key(id);
  const algorithm = keyring.algorithms.get(id);
  if (!algorithm) throw new Error(`No implementation registered for ${id}`);
  let signature = key.sign(BENCH_PAYLOAD);
  const signStart = performance.now();
  for (let i = 0; i < iterations; i += 1) signature = key.sign(BENCH_PAYLOAD);
  const signMs = (performance.now() - signStart) / iterations;
  const verifyStart = performance.now();
  for (let i = 0; i < iterations; i += 1) algorithm.verify(key.publicJwk, BENCH_PAYLOAD, signature);
  const verifyMs = (performance.now() - verifyStart) / iterations;
  return { signMs, verifyMs, signatureBytes: signature.length };
}

export function createProfiler(keyring: Keyring) {
  const timings = new Map<AlgorithmId, Timing>();
  const signatureSizes = new Map<AlgorithmId, number>(
    ALGORITHM_IDS.map((id) => [id, keyring.key(id).sign(BENCH_PAYLOAD).length]),
  );

  return {
    benchmark(): void {
      for (const id of ALGORITHM_IDS) {
        const timing = measure(keyring, id, SLOW_ALGORITHMS.includes(id) ? SLOW_ITERATIONS : FAST_ITERATIONS);
        timings.set(id, timing);
        signatureSizes.set(id, timing.signatureBytes);
      }
    },

    profiles(policy: CryptoPolicy): AlgorithmProfile[] {
      return ALGORITHM_IDS.map((id) => {
        const algorithm = keyring.algorithms.get(id);
        if (!algorithm) throw new Error(`No implementation registered for ${id}`);
        const jwk = keyring.key(id).publicJwk;
        const timing = timings.get(id);
        return {
          ...algorithm.info,
          kid: jwk.kid,
          publicKeyBytes: publicKeyBytes(jwk),
          signatureBytes: signatureSizes.get(id) ?? 0,
          signMs: timing?.signMs ?? null,
          verifyMs: timing?.verifyMs ?? null,
          published: policy.publishedAlgorithms.includes(id),
          signing: policy.signingAlgorithm === id,
        };
      });
    },
  };
}

export type Profiler = ReturnType<typeof createProfiler>;
