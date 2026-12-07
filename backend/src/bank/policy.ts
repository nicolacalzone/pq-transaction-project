import { invalid, optional, parseOneOf } from '../http/validation.js';
import { POST_QUANTUM_ALGORITHMS, type AlgorithmId, type PostQuantumAlgorithmId } from '../seal/index.js';
import { MIGRATION_MODES, type MigrationMode, type PolicyChange } from './types.js';

const CLASSICAL_ALGORITHM: AlgorithmId = 'RS256';

export function signingAlgorithm(mode: MigrationMode, pq: PostQuantumAlgorithmId): AlgorithmId {
  return mode === 'classical' ? CLASSICAL_ALGORITHM : pq;
}

export function publishedAlgorithms(mode: MigrationMode, pq: PostQuantumAlgorithmId): AlgorithmId[] {
  if (mode === 'classical') return [CLASSICAL_ALGORITHM];
  if (mode === 'hybrid') return [CLASSICAL_ALGORITHM, pq];
  return [pq];
}

/** Validates a policy change request body. Shared by the bank and merchant routers. */
export function parsePolicyChange(body: unknown): PolicyChange {
  const value = (body ?? {}) as { mode?: unknown; pqAlgorithm?: unknown };
  const mode = optional(value.mode, (v) => parseOneOf(v, MIGRATION_MODES, 'mode'));
  const pqAlgorithm = optional(value.pqAlgorithm, (v) => parseOneOf(v, POST_QUANTUM_ALGORITHMS, 'pqAlgorithm'));
  if (!mode && !pqAlgorithm) invalid('send mode and/or pqAlgorithm');
  return { mode, pqAlgorithm };
}
