// Mock of the OBP sandbox, persisted in a local SQLite file (MOCK_DB_PATH, default
// data/mock-bank.sqlite). Same normalized shapes and the same SANDBOX_TAN behaviour
// (challenge above a threshold, answer "123", 3 attempts), so the demo survives a
// sandbox outage. Fake data only. Balances, transactions and payment requests survive
// restarts; delete the file (npm run db:reset) to start again from the seed.

import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { MockConfig } from '../config.js';
import {
  PaymentsError,
  type Account,
  type AccountRef,
  type Bank,
  type PaymentRequest,
  type PaymentsClient,
  type Transaction,
} from './types.js';

const SANDBOX_OTP = '123';
const CURRENCY = 'EUR';
const ALLOWED_ATTEMPTS = 3;
const SCHEMA_VERSION = 1;

const SCHEMA = `
CREATE TABLE banks (
  id   TEXT PRIMARY KEY,
  name TEXT NOT NULL
);

CREATE TABLE accounts (
  bank_id       TEXT    NOT NULL REFERENCES banks(id),
  id            TEXT    NOT NULL,
  label         TEXT    NOT NULL,
  number        TEXT    NOT NULL,
  type          TEXT    NOT NULL,
  holder        TEXT    NOT NULL,
  owned         INTEGER NOT NULL,           -- 1 = belongs to the logged-in demo user
  balance_cents INTEGER NOT NULL,
  PRIMARY KEY (bank_id, id)
);

-- One row per booked leg: a payment writes a debit on the payer and a credit on the payee.
CREATE TABLE transactions (
  seq                     INTEGER PRIMARY KEY AUTOINCREMENT,
  id                      TEXT    NOT NULL UNIQUE,
  bank_id                 TEXT    NOT NULL,
  account_id              TEXT    NOT NULL,
  counterparty_name       TEXT    NOT NULL,
  counterparty_bank_id    TEXT,
  counterparty_account_id TEXT,
  currency                TEXT    NOT NULL,
  amount_cents            INTEGER NOT NULL,  -- signed: negative = money out
  balance_after_cents     INTEGER NOT NULL,
  description             TEXT    NOT NULL,
  type                    TEXT    NOT NULL,
  posted_at               TEXT    NOT NULL,
  completed_at            TEXT,
  FOREIGN KEY (bank_id, account_id) REFERENCES accounts(bank_id, id)
);
CREATE INDEX transactions_by_account ON transactions(bank_id, account_id, seq);

CREATE TABLE payment_requests (
  seq             INTEGER PRIMARY KEY AUTOINCREMENT,
  id              TEXT    NOT NULL UNIQUE,
  type            TEXT    NOT NULL,
  status          TEXT    NOT NULL,
  from_bank_id    TEXT    NOT NULL,
  from_account_id TEXT    NOT NULL,
  to_bank_id      TEXT    NOT NULL,
  to_account_id   TEXT    NOT NULL,
  currency        TEXT    NOT NULL,
  amount_cents    INTEGER NOT NULL,
  description     TEXT    NOT NULL,
  created_at      TEXT    NOT NULL,
  completed_at    TEXT,
  transaction_ids TEXT    NOT NULL DEFAULT '[]',  -- JSON array
  challenge_id    TEXT,                           -- set only while waiting for the OTP
  attempts_left   INTEGER NOT NULL
);
CREATE INDEX payment_requests_by_account ON payment_requests(from_bank_id, from_account_id, seq);
`;

interface AccountRow {
  bank_id: string;
  id: string;
  label: string;
  number: string;
  type: string;
  holder: string;
  owned: number;
  balance_cents: number;
}

interface TransactionRow {
  id: string;
  bank_id: string;
  account_id: string;
  counterparty_name: string;
  counterparty_bank_id: string | null;
  counterparty_account_id: string | null;
  currency: string;
  amount_cents: number;
  balance_after_cents: number;
  description: string;
  type: string;
  posted_at: string;
  completed_at: string | null;
}

interface RequestRow {
  id: string;
  type: string;
  status: string;
  from_bank_id: string;
  from_account_id: string;
  to_bank_id: string;
  to_account_id: string;
  currency: string;
  amount_cents: number;
  description: string;
  created_at: string;
  completed_at: string | null;
  transaction_ids: string;
  challenge_id: string | null;
  attempts_left: number;
}

const toCents = (amount: string) => Math.round(Number(amount) * 100);
const fromCents = (cents: number) => (cents / 100).toFixed(2);
const key = (ref: AccountRef) => `${ref.bankId}/${ref.accountId}`;
const daysAgo = (days: number, hour = 10) => {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
};

function openDatabase(file: string): DatabaseSync {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;');
  const { user_version: version } = db.prepare('PRAGMA user_version').get() as { user_version: number };
  if (version === 0) {
    db.exec(`BEGIN; ${SCHEMA} PRAGMA user_version = ${SCHEMA_VERSION}; COMMIT;`);
  } else if (version !== SCHEMA_VERSION) {
    db.close();
    throw new Error(`Mock bank database ${file} has schema v${version}, expected v${SCHEMA_VERSION}. Run "npm run db:reset".`);
  }
  return db;
}

export function createMockClient(cfg: MockConfig): PaymentsClient {
  const db = openDatabase(cfg.dbPath);
  process.once('exit', () => db.close());

  const sql = {
    banks: db.prepare('SELECT id, name FROM banks ORDER BY rowid'),
    insertBank: db.prepare('INSERT INTO banks (id, name) VALUES (?, ?)'),
    insertAccount: db.prepare(
      'INSERT INTO accounts (bank_id, id, label, number, type, holder, owned, balance_cents) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    ),
    ensureAccount: db.prepare(
      'INSERT OR IGNORE INTO accounts (bank_id, id, label, number, type, holder, owned, balance_cents) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    ),
    account: db.prepare('SELECT * FROM accounts WHERE bank_id = ? AND id = ?'),
    ownedAccounts: db.prepare('SELECT * FROM accounts WHERE owned = 1 ORDER BY rowid'),
    addToBalance: db.prepare('UPDATE accounts SET balance_cents = balance_cents + ? WHERE bank_id = ? AND id = ? RETURNING balance_cents'),
    insertTransaction: db.prepare(
      `INSERT INTO transactions (id, bank_id, account_id, counterparty_name, counterparty_bank_id, counterparty_account_id,
         currency, amount_cents, balance_after_cents, description, type, posted_at, completed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ),
    transactions: db.prepare('SELECT * FROM transactions WHERE bank_id = ? AND account_id = ? ORDER BY seq DESC'),
    insertRequest: db.prepare(
      `INSERT INTO payment_requests (id, type, status, from_bank_id, from_account_id, to_bank_id, to_account_id,
         currency, amount_cents, description, created_at, completed_at, transaction_ids, challenge_id, attempts_left)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ),
    request: db.prepare('SELECT * FROM payment_requests WHERE from_bank_id = ? AND from_account_id = ? AND id = ?'),
    requests: db.prepare('SELECT * FROM payment_requests WHERE from_bank_id = ? AND from_account_id = ? ORDER BY seq DESC'),
    updateRequest: db.prepare(
      'UPDATE payment_requests SET status = ?, completed_at = ?, transaction_ids = ?, challenge_id = ?, attempts_left = ? WHERE id = ?',
    ),
  };

  /** Runs fn in one SQLite transaction, so a payment is written completely or not at all. */
  function atomically<T>(fn: () => T): T {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      db.exec('COMMIT');
      return result;
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  function findAccount(ref: AccountRef): AccountRow | undefined {
    return sql.account.get(ref.bankId, ref.accountId) as AccountRow | undefined;
  }

  function getAccount(ref: AccountRef): AccountRow {
    const account = findAccount(ref);
    if (!account) throw new PaymentsError(404, 'OBP-30018', `OBP-30018: Bank Account not found. (${ref.bankId}/${ref.accountId})`);
    return account;
  }

  function getOwnedAccount(ref: AccountRef): AccountRow {
    const account = getAccount(ref);
    if (!account.owned) throw new PaymentsError(403, 'OBP-20017', 'OBP-20017: Current user does not have access to the view owner.');
    return account;
  }

  /** Books both legs of a transfer and returns the payer-side transaction id (as OBP does). Call inside atomically(). */
  function book(from: AccountRow, to: AccountRow, cents: number, description: string, at: string): string[] {
    const post = (acc: AccountRow, other: AccountRow, signed: number) => {
      const { balance_cents: balanceAfter } = sql.addToBalance.get(signed, acc.bank_id, acc.id) as { balance_cents: number };
      const id = randomUUID();
      sql.insertTransaction.run(
        id, acc.bank_id, acc.id, other.holder, other.bank_id, other.id,
        CURRENCY, signed, balanceAfter, description, 'SANDBOX_TAN', at, at,
      );
      return id;
    };
    const payerTxId = post(from, to, -cents);
    post(to, from, cents);
    return [payerTxId];
  }

  function seedIfEmpty() {
    if (sql.banks.all().length > 0) return;
    atomically(() => {
      sql.insertBank.run('dystopia-bank', 'Dystopia Bank');
      sql.insertBank.run('merchant-bank', 'Merchant Demo Bank');

      const add = (bankId: string, id: string, label: string, number: string, type: string, holder: string, owned: boolean, opening: string) => {
        sql.insertAccount.run(bankId, id, label, number, type, holder, owned ? 1 : 0, toCents(opening));
        return getAccount({ bankId, accountId: id });
      };
      // Demo user ("Giulia" in the concept doc: placeholder persona, fake data). Opening balances
      // are chosen so that after the seeded history the visible balances are 2450.00 and 8200.00.
      const current = add('dystopia-bank', 'giulia-current', 'Everyday account', 'IT60 X054 2811 1010 0000 0123 456', 'CURRENT', 'Giulia Demo', true, '2552.30');
      const savings = add('dystopia-bank', 'giulia-savings', 'Savings', 'IT60 X054 2811 1010 0000 0654 321', 'SAVINGS', 'Giulia Demo', true, '8500.00');
      // Merchants (not owned): payable, but not listed as the user's accounts.
      const shopx = add('merchant-bank', 'shopx-groceries', 'ShopX Groceries', 'IT02 L123 4512 3451 2345 6789 012', 'MERCHANT', 'ShopX Groceries', false, '0');
      const casa = add('merchant-bank', 'casa-household', 'Casa & Co', 'IT02 L123 4512 3451 2345 6789 034', 'MERCHANT', 'Casa & Co Household', false, '0');
      const coffee = add('merchant-bank', 'torrefazione-milano', 'Torrefazione Milano', 'IT02 L123 4512 3451 2345 6789 056', 'MERCHANT', 'Torrefazione Milano', false, '0');

      // Oldest -> newest so "balance after" reads correctly on every row.
      const history: [AccountRow, AccountRow, string, string, number][] = [
        [savings, current, '300.00', 'Monthly top-up', 18],
        [current, shopx, '64.20', 'Weekly groceries', 14],
        [current, coffee, '18.90', 'Coffee beans 1kg', 11],
        [current, casa, '42.50', 'Detergent and kitchen rolls', 9],
        [current, shopx, '57.80', 'Weekly groceries', 7],
        [current, coffee, '18.90', 'Coffee beans 1kg', 4],
        [current, shopx, '61.40', 'Weekly groceries', 2],
        [current, casa, '138.60', 'Vacuum cleaner bags and filters', 1],
      ];
      for (const [from, to, amount, description, days] of history) {
        book(from, to, toCents(amount), description, daysAgo(days, 9 + (days % 8)));
      }
    });
    console.log(`Mock bank: seeded a new database at ${cfg.dbPath}`);
  }

  seedIfEmpty();
  sql.ensureAccount.run('merchant-bank', 'brainrot-bazaar', 'brainrot.store', 'IT02 L123 4512 3451 2345 6789 078', 'MERCHANT', 'brainrot.store S.r.l.', 0, 0);

  const toAccount = (a: AccountRow): Account => ({
    bankId: a.bank_id,
    id: a.id,
    label: a.label,
    number: a.number,
    type: a.type,
    balance: { currency: CURRENCY, amount: fromCents(a.balance_cents) },
    routings: [{ scheme: 'IBAN', address: a.number }],
  });

  const toTransaction = (t: TransactionRow): Transaction => ({
    id: t.id,
    bankId: t.bank_id,
    accountId: t.account_id,
    counterparty: {
      name: t.counterparty_name,
      bankId: t.counterparty_bank_id ?? undefined,
      accountId: t.counterparty_account_id ?? undefined,
    },
    value: { currency: t.currency, amount: fromCents(t.amount_cents) },
    balanceAfter: { currency: t.currency, amount: fromCents(t.balance_after_cents) },
    description: t.description,
    type: t.type,
    postedAt: t.posted_at,
    completedAt: t.completed_at ?? undefined,
  });

  const toRequest = (r: RequestRow): PaymentRequest => ({
    id: r.id,
    type: r.type,
    status: r.status,
    from: { bankId: r.from_bank_id, accountId: r.from_account_id },
    to: { bankId: r.to_bank_id, accountId: r.to_account_id },
    value: { currency: r.currency, amount: fromCents(r.amount_cents) },
    description: r.description,
    createdAt: r.created_at,
    completedAt: r.completed_at ?? undefined,
    transactionIds: JSON.parse(r.transaction_ids) as string[],
    challenge: r.challenge_id ? { id: r.challenge_id, allowedAttempts: r.attempts_left, type: 'SANDBOX_TAN' } : null,
  });

  const getRequest = (ref: AccountRef, requestId: string) =>
    sql.request.get(ref.bankId, ref.accountId, requestId) as RequestRow | undefined;

  const delay = () => new Promise((resolve) => setTimeout(resolve, cfg.latencyMs));

  return {
    name: 'mock',

    async listBanks(): Promise<Bank[]> {
      await delay();
      return (sql.banks.all() as unknown as Bank[]).map((b) => ({ id: b.id, name: b.name }));
    },

    async listAccounts() {
      await delay();
      return (sql.ownedAccounts.all() as unknown as AccountRow[]).map(toAccount);
    },

    async listTransactions(ref) {
      await delay();
      getOwnedAccount(ref);
      return (sql.transactions.all(ref.bankId, ref.accountId) as unknown as TransactionRow[]).map(toTransaction);
    },

    async listPaymentRequests(ref) {
      await delay();
      getOwnedAccount(ref);
      return (sql.requests.all(ref.bankId, ref.accountId) as unknown as RequestRow[]).map(toRequest);
    },

    async createPayment(input) {
      await delay();
      const from = getOwnedAccount(input.from);
      const to = getAccount(input.to);
      const cents = toCents(input.value.amount);
      if (!(cents > 0)) throw new PaymentsError(400, 'OBP-40008', 'OBP-40008: Can not send a transaction request with a value of zero or less.');
      if (input.value.currency !== CURRENCY) {
        throw new PaymentsError(400, 'OBP-40003', `OBP-40003: Transaction Request currency must be the same as the account currency (${CURRENCY}).`);
      }
      if (key(input.from) === key(input.to)) throw new PaymentsError(400, 'OBP-40010', 'OBP-40010: Cannot send a payment to the same account.');
      if (cents > from.balance_cents) throw new PaymentsError(400, 'OBP-40001', 'OBP-40001: Insufficient funds for this transaction request.');

      const id = randomUUID();
      const now = new Date().toISOString();
      const needsChallenge = cents >= toCents(String(cfg.challengeThreshold));
      atomically(() => {
        const transactionIds = needsChallenge ? [] : book(from, to, cents, input.description, now);
        sql.insertRequest.run(
          id, 'SANDBOX_TAN', needsChallenge ? 'INITIATED' : 'COMPLETED',
          from.bank_id, from.id, to.bank_id, to.id,
          CURRENCY, cents, input.description, now, needsChallenge ? null : now,
          JSON.stringify(transactionIds), needsChallenge ? randomUUID() : null, ALLOWED_ATTEMPTS,
        );
      });
      return toRequest(getRequest(input.from, id)!);
    },

    async answerChallenge(input) {
      await delay();
      getOwnedAccount(input);
      const request = getRequest(input, input.requestId);
      if (!request) throw new PaymentsError(404, 'OBP-40001', 'OBP-40001: Transaction Request not found.');
      if (request.status !== 'INITIATED' || !request.challenge_id) {
        throw new PaymentsError(400, 'OBP-40014', `OBP-40014: Transaction Request is ${request.status}, no challenge to answer.`);
      }
      if (request.challenge_id !== input.challengeId) throw new PaymentsError(400, 'OBP-40016', 'OBP-40016: Challenge id does not match.');

      // Wrong code: save the used attempt first, then report it.
      if (input.answer.trim() !== SANDBOX_OTP) {
        const attemptsLeft = request.attempts_left - 1;
        if (attemptsLeft <= 0) {
          sql.updateRequest.run('FAILED', null, request.transaction_ids, null, 0, request.id);
          throw new PaymentsError(400, 'OBP-40034', 'OBP-40034: Invalid challenge answer. No attempts left, the payment was cancelled.');
        }
        sql.updateRequest.run(request.status, null, request.transaction_ids, request.challenge_id, attemptsLeft, request.id);
        const s = attemptsLeft === 1 ? '' : 's';
        throw new PaymentsError(400, 'OBP-40034', `OBP-40034: Invalid challenge answer. ${attemptsLeft} attempt${s} left.`);
      }

      const from = getAccount({ bankId: request.from_bank_id, accountId: request.from_account_id });
      const to = getAccount({ bankId: request.to_bank_id, accountId: request.to_account_id });
      if (request.amount_cents > from.balance_cents) {
        sql.updateRequest.run('FAILED', null, request.transaction_ids, null, request.attempts_left, request.id);
        throw new PaymentsError(400, 'OBP-40001', 'OBP-40001: Insufficient funds for this transaction request.');
      }
      const now = new Date().toISOString();
      atomically(() => {
        const transactionIds = book(from, to, request.amount_cents, request.description, now);
        sql.updateRequest.run('COMPLETED', now, JSON.stringify(transactionIds), null, request.attempts_left, request.id);
      });
      return toRequest(getRequest(input, request.id)!);
    },
  };
}
