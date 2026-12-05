import { ml_dsa44, ml_dsa65, ml_dsa87 } from '@noble/post-quantum/ml-dsa.js';
import { slh_dsa_sha2_128f } from '@noble/post-quantum/slh-dsa.js';
import { fromBase64url, shortKid, toBase64url } from './encoding.js';
import type { AlgorithmInfo, PostQuantumAlgorithmId, SealAlgorithm } from './types.js';

interface NobleSigner {
  keygen(seed?: Uint8Array): { publicKey: Uint8Array; secretKey: Uint8Array };
  sign(message: Uint8Array, secretKey: Uint8Array): Uint8Array;
  verify(signature: Uint8Array, message: Uint8Array, publicKey: Uint8Array): boolean;
}

const LATTICE = 'Module lattices (MLWE / MSIS)';
const HASH = 'Hash functions only (SHA-256)';

const SIGNERS: Record<PostQuantumAlgorithmId, { signer: NobleSigner; info: Omit<AlgorithmInfo, 'id' | 'family' | 'quantumSafe'> }> = {
  'ML-DSA-44': {
    signer: ml_dsa44,
    info: { standard: 'NIST FIPS 204, level 2', hardProblem: LATTICE, note: 'Smallest ML-DSA set. Fast, compact for a PQ scheme.' },
  },
  'ML-DSA-65': {
    signer: ml_dsa65,
    info: { standard: 'NIST FIPS 204, level 3', hardProblem: LATTICE, note: 'Recommended general-purpose PQ signature.' },
  },
  'ML-DSA-87': {
    signer: ml_dsa87,
    info: { standard: 'NIST FIPS 204, level 5', hardProblem: LATTICE, note: 'Highest ML-DSA security level, largest keys.' },
  },
  'SLH-DSA-SHA2-128f': {
    signer: slh_dsa_sha2_128f,
    info: {
      standard: 'NIST FIPS 205, level 1',
      hardProblem: HASH,
      note: 'Stateless hash-based: the most conservative assumption, but big and slow signatures.',
    },
  },
};

export function createPostQuantumAlgorithm(id: PostQuantumAlgorithmId): SealAlgorithm {
  const { signer, info } = SIGNERS[id];
  return {
    info: { id, family: 'post-quantum', quantumSafe: true, ...info },
    generateKey() {
      const { publicKey, secretKey } = signer.keygen();
      const pub = toBase64url(publicKey);
      return {
        algorithm: id,
        publicJwk: { kty: 'AKP', kid: shortKid(id.toLowerCase(), pub), alg: id, use: 'sig', pub },
        sign: (data) => signer.sign(data, secretKey),
      };
    },
    verify(publicJwk, data, signature) {
      if (publicJwk.kty !== 'AKP' || publicJwk.alg !== id) return false;
      try {
        return signer.verify(signature, data, fromBase64url(publicJwk.pub));
      } catch {
        return false;
      }
    },
  };
}
