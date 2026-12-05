import { createPostQuantumAlgorithm } from './post-quantum.js';
import { createToyRsaAlgorithm } from './rsa-toy.js';
import { ALGORITHM_IDS, POST_QUANTUM_ALGORITHMS, type AlgorithmId, type Jwks, type SealAlgorithm, type SealKey } from './types.js';

export interface KeyringOptions {
  rsaModulusBits: number;
}

export interface Keyring {
  algorithms: ReadonlyMap<AlgorithmId, SealAlgorithm>;
  key(id: AlgorithmId): SealKey;
  jwks(published: readonly AlgorithmId[]): Jwks;
  rotate(id: AlgorithmId): SealKey;
}

export function createAlgorithmRegistry(options: KeyringOptions): ReadonlyMap<AlgorithmId, SealAlgorithm> {
  const entries: [AlgorithmId, SealAlgorithm][] = [
    ['RS256', createToyRsaAlgorithm(options.rsaModulusBits)],
    ...POST_QUANTUM_ALGORITHMS.map((id): [AlgorithmId, SealAlgorithm] => [id, createPostQuantumAlgorithm(id)]),
  ];
  return new Map(entries);
}

export function createKeyring(options: KeyringOptions): Keyring {
  const algorithms = createAlgorithmRegistry(options);
  const keys = new Map<AlgorithmId, SealKey>();

  const algorithmFor = (id: AlgorithmId): SealAlgorithm => {
    const algorithm = algorithms.get(id);
    if (!algorithm) throw new Error(`No implementation registered for ${id}`);
    return algorithm;
  };

  const rotate = (id: AlgorithmId): SealKey => {
    const key = algorithmFor(id).generateKey();
    keys.set(id, key);
    return key;
  };

  for (const id of ALGORITHM_IDS) rotate(id);

  return {
    algorithms,
    rotate,
    key: (id) => keys.get(id) ?? rotate(id),
    jwks: (published) => ({ keys: published.map((id) => (keys.get(id) ?? rotate(id)).publicJwk) }),
  };
}
