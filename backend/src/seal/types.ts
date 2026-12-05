export const CLASSICAL_ALGORITHMS = ['RS256'] as const;
export const POST_QUANTUM_ALGORITHMS = ['ML-DSA-44', 'ML-DSA-65', 'ML-DSA-87', 'SLH-DSA-SHA2-128f'] as const;
export const ALGORITHM_IDS = [...CLASSICAL_ALGORITHMS, ...POST_QUANTUM_ALGORITHMS] as const;

export type ClassicalAlgorithmId = (typeof CLASSICAL_ALGORITHMS)[number];
export type PostQuantumAlgorithmId = (typeof POST_QUANTUM_ALGORITHMS)[number];
export type AlgorithmId = (typeof ALGORITHM_IDS)[number];

export type AlgorithmFamily = 'classical' | 'post-quantum';

export interface RsaPublicJwk {
  kty: 'RSA';
  kid: string;
  alg: 'RS256';
  use: 'sig';
  n: string;
  e: string;
  modulus_bits: number;
}

export interface AkpPublicJwk {
  kty: 'AKP';
  kid: string;
  alg: PostQuantumAlgorithmId;
  use: 'sig';
  pub: string;
}

export type PublicJwk = RsaPublicJwk | AkpPublicJwk;

export interface Jwks {
  keys: PublicJwk[];
}

export interface AlgorithmInfo {
  id: AlgorithmId;
  family: AlgorithmFamily;
  standard: string;
  hardProblem: string;
  quantumSafe: boolean;
  note: string;
}

export interface SealKey {
  algorithm: AlgorithmId;
  publicJwk: PublicJwk;
  sign(data: Uint8Array): Uint8Array;
}

export interface SealAlgorithm {
  info: AlgorithmInfo;
  generateKey(): SealKey;
  verify(publicJwk: PublicJwk, data: Uint8Array, signature: Uint8Array): boolean;
}

export const isAlgorithmId = (value: unknown): value is AlgorithmId =>
  typeof value === 'string' && (ALGORITHM_IDS as readonly string[]).includes(value);

export const isPostQuantumAlgorithmId = (value: unknown): value is PostQuantumAlgorithmId =>
  typeof value === 'string' && (POST_QUANTUM_ALGORITHMS as readonly string[]).includes(value);
