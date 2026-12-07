// In-memory state with JSON persistence for the local OBP-compatible sandbox.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { buildSeedData } from './seed.js';

class SandboxStore {
  constructor({ dataFile, password }) {
    this.dataFile = resolve(dataFile);
    this.password = password;
    this.state = this.#load();
  }

  #load() {
    if (existsSync(this.dataFile)) {
      return JSON.parse(readFileSync(this.dataFile, 'utf8'));
    }
    const state = buildSeedData({ password: this.password });
    this.#persist(state);
    return state;
  }

  #persist(state = this.state) {
    mkdirSync(dirname(this.dataFile), { recursive: true });
    writeFileSync(this.dataFile, JSON.stringify(state, null, 2));
  }

  save() {
    this.#persist();
  }

  // --- lookups -------------------------------------------------------------
  findUser(username) {
    return this.state.users.find((user) => user.username === username);
  }

  findBank(bankId) {
    return this.state.banks.find((bank) => bank.bank_id === bankId);
  }

  findAccount(bankId, accountId) {
    return this.state.accounts.find(
      (account) => account.bank_id === bankId && account.account_id === accountId,
    );
  }

  accountsForUser(username) {
    return this.state.accounts.filter((account) => account.owners.includes(username));
  }

  transactionsFor(bankId, accountId) {
    return this.state.transactions
      .filter((transaction) => transaction.bank_id === bankId && transaction.account_id === accountId)
      .sort((left, right) => right.details.posted.localeCompare(left.details.posted));
  }

  findConsent(consentId) {
    return this.state.consents.find((consent) => consent.consent_id === consentId);
  }

  findTransactionRequest(requestId) {
    return this.state.transaction_requests.find((request) => request.id === requestId);
  }

  // --- mutations -----------------------------------------------------------
  appendTransaction({ bankId, accountId, value, description, type = 'SEPA', counterparty }) {
    const account = this.findAccount(bankId, accountId);
    const newBalance = (Number(account.balance.amount) + Number(value)).toFixed(2);
    account.balance.amount = newBalance;
    const now = new Date().toISOString();
    const transaction = {
      bank_id: bankId,
      account_id: accountId,
      transaction_id: `txn-${crypto.randomUUID()}`,
      details: {
        type,
        description,
        posted: now,
        completed: now,
        value: Number(value).toFixed(2),
        new_balance: newBalance,
      },
      counterparty: counterparty ?? null,
    };
    this.state.transactions.push(transaction);
    return transaction;
  }

  appendAudit(entry) {
    const record = {
      id: `audit-${crypto.randomUUID()}`,
      at: new Date().toISOString(),
      ...entry,
    };
    this.state.audit.push(record);
    return record;
  }

  reset() {
    this.state = buildSeedData({ password: this.password });
    this.#persist();
  }
}

export { SandboxStore };
