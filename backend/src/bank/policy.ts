import type { AlgorithmId, PostQuantumAlgorithmId } from '../seal/index.js';
import type { MigrationMode } from './types.js';

const CLASSICAL_ALGORITHM: AlgorithmId = 'RS256';

export function signingAlgorithm(mode: MigrationMode, pq: PostQuantumAlgorithmId): AlgorithmId {
  return mode === 'classical' ? CLASSICAL_ALGORITHM : pq;
}

export function publishedAlgorithms(mode: MigrationMode, pq: PostQuantumAlgorithmId): AlgorithmId[] {
  if (mode === 'classical') return [CLASSICAL_ALGORITHM];
  if (mode === 'hybrid') return [CLASSICAL_ALGORITHM, pq];
  return [pq];
}
