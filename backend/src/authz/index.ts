// Payment authorizations: every completed payment gets a signed JWT saying who authorised
// it, for how much, to whom, and how it was approved. The signing algorithm is a runtime
// policy (RS256 or ML-DSA-65) that can be switched live; both public keys are always in
// the JWKS, so tokens signed before a switch keep verifying.
//
// State (keys, policy, issued tokens) lives in SQLite: AUTHZ_DB_PATH, default
// data/authz.sqlite (git-ignored, demo keys only). Works the same with OBP and the mock.

import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from '../config.js';
import type { PaymentRequest } from '../payments/types.js';
import {
  SIGNING_ALGS,
  generateMlDsa65,
  generateRs256,
  isSigningAlg,
  loadMlDsa65,
  loadRs256,
  signJwt,
  verifyJwt,
  type PublicJwk,
  type SigningAlg,
  type SigningKey,
} from './jose.js';

export { isSigningAlg, SIGNING_ALGS, type SigningAlg } from './jose.js';

export interface Authorization {
  id: string;
  requestId: string;
  transactionId: string | null;
  alg: SigningAlg;
  kid: string;
  token: string;
  issuedAt: string;
}

export interface CryptoPolicy {
  active: SigningAlg;
  available: SigningAlg[];
}

export type ApprovedBy = 'auto' | 'otp';

const SCHEMA_VERSION = 1;
const SCHEMA = `
CREATE TABLE signing_keys (
  alg        TEXT PRIMARY KEY,   -- one key per algorithm
  kid        TEXT NOT NULL,
  secret     TEXT NOT NULL,      -- RS256: PKCS#8 PEM; ML-DSA-65: base64url 32-byte seed
  created_at TEXT NOT NULL
);

CREATE TABLE policy (
  id         INTEGER PRIMARY KEY CHECK (id = 1),
  active_alg TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE authorizations (
  seq            INTEGER PRIMARY KEY AUTOINCREMENT,
  id             TEXT NOT NULL UNIQUE,
  request_id     TEXT NOT NULL,
  transaction_id TEXT,
  alg            TEXT NOT NULL,
  kid            TEXT NOT NULL,
  token          TEXT NOT NULL,
  issued_at      TEXT NOT NULL
);
`;

interface AuthorizationRow {
  id: string;
  request_id: string;
  transaction_id: string | null;
  alg: SigningAlg;
  kid: string;
  token: string;
  issued_at: string;
}

function openDatabase(file: string): DatabaseSync {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA busy_timeout = 3000;');
  const { user_version: version } = db.prepare('PRAGMA user_version').get() as { user_version: number };
  if (version === 0) {
    db.exec(`BEGIN; ${SCHEMA} PRAGMA user_version = ${SCHEMA_VERSION}; COMMIT;`);
  } else if (version !== SCHEMA_VERSION) {
    db.close();
    throw new Error(`Authorization database ${file} has schema v${version}, expected v${SCHEMA_VERSION}. Run "npm run db:reset".`);
  }
  return db;
}

function createAuthz(cfg: typeof config.authz) {
  const db = openDatabase(cfg.dbPath);
  process.once('exit', () => db.close());

  // Load or create one signing key per algorithm.
  const keys = new Map<SigningAlg, SigningKey>();
  const keyRow = db.prepare('SELECT secret FROM signing_keys WHERE alg = ?');
  const insertKey = db.prepare('INSERT INTO signing_keys (alg, kid, secret, created_at) VALUES (?, ?, ?, ?)');
  for (const alg of SIGNING_ALGS) {
    const row = keyRow.get(alg) as { secret: string } | undefined;
    if (row) {
      keys.set(alg, alg === 'RS256' ? loadRs256(row.secret) : loadMlDsa65(row.secret));
    } else {
      const { key, secret } = alg === 'RS256' ? generateRs256() : generateMlDsa65();
      insertKey.run(alg, key.jwk.kid, secret, new Date().toISOString());
      keys.set(alg, key);
      console.log(`Authz: generated ${alg} signing key ${key.jwk.kid.slice(0, 12)}…`);
    }
  }

  db.prepare('INSERT OR IGNORE INTO policy (id, active_alg, updated_at) VALUES (1, ?, ?)').run(cfg.defaultAlg, new Date().toISOString());

  const sql = {
    policy: db.prepare('SELECT active_alg FROM policy WHERE id = 1'),
    setPolicy: db.prepare('UPDATE policy SET active_alg = ?, updated_at = ? WHERE id = 1'),
    insert: db.prepare(
      'INSERT INTO authorizations (id, request_id, transaction_id, alg, kid, token, issued_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    ),
    list: db.prepare('SELECT * FROM authorizations ORDER BY seq DESC LIMIT ?'),
  };

  const activeAlg = (): SigningAlg => {
    const { active_alg: alg } = sql.policy.get() as { active_alg: string };
    return isSigningAlg(alg) ? alg : 'RS256';
  };

  const toAuthorization = (r: AuthorizationRow): Authorization => ({
    id: r.id,
    requestId: r.request_id,
    transactionId: r.transaction_id,
    alg: r.alg,
    kid: r.kid,
    token: r.token,
    issuedAt: r.issued_at,
  });

  return {
    getPolicy(): CryptoPolicy {
      return { active: activeAlg(), available: [...SIGNING_ALGS] };
    },

    setPolicy(alg: SigningAlg): CryptoPolicy {
      sql.setPolicy.run(alg, new Date().toISOString());
      console.log(`Authz: new payments are now signed with ${alg}`);
      return this.getPolicy();
    },

    jwks(): { keys: PublicJwk[] } {
      return { keys: SIGNING_ALGS.map((alg) => keys.get(alg)!.jwk) };
    },

    list(limit = 50): Authorization[] {
      return (sql.list.all(limit) as unknown as AuthorizationRow[]).map(toAuthorization);
    },

    /** Signs and stores the authorization for a completed payment, with the active algorithm. */
    issue(request: PaymentRequest, approvedBy: ApprovedBy, paymentsBackend: string): Authorization {
      const key = keys.get(activeAlg())!;
      const issuedAt = new Date();
      const transactionId = request.transactionIds[0] ?? null;
      const claims = {
        iss: 'dystopia-bank/rules-engine',
        sub: `${request.from.bankId}/${request.from.accountId}`,
        aud: 'obp/transaction-requests',
        iat: Math.floor(issuedAt.getTime() / 1000),
        jti: request.id,
        txn: {
          request_id: request.id,
          transaction_id: transactionId,
          from: `${request.from.bankId}/${request.from.accountId}`,
          to: request.to ? `${request.to.bankId}/${request.to.accountId}` : null,
          amount: request.value.amount,
          currency: request.value.currency,
          description: request.description,
        },
        approved_by: approvedBy,
        payments_backend: paymentsBackend,
      };
      const token = signJwt(key, claims);
      if (!verifyJwt(token, key.jwk)) throw new Error(`Authz: self-check failed for a fresh ${key.alg} token`);

      const row: AuthorizationRow = {
        id: randomUUID(),
        request_id: request.id,
        transaction_id: transactionId,
        alg: key.alg,
        kid: key.jwk.kid,
        token,
        issued_at: issuedAt.toISOString(),
      };
      sql.insert.run(row.id, row.request_id, row.transaction_id, row.alg, row.kid, row.token, row.issued_at);
      return toAuthorization(row);
    },
  };
}

export const authz = createAuthz(config.authz);
