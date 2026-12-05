// Seed data for the local OBP-compatible sandbox.
// Mirrors the shape of the real OBP sandbox so the same client code runs
// against both.

const SEED_BANK = {
  bank_id: 'etri-bank',
  short_name: 'ETRI Bank',
  full_name: 'ETRI Bank',
  logo: null,
  website: null,
};

function buildSeedData({ password }) {
  const users = [
    {
      user_id: 'user-alice',
      username: 'alice.etri',
      password,
      email: 'alice@etri-bank.test',
      first_name: 'Alice',
      last_name: 'Rossi',
      kind: 'human',
    },
    {
      user_id: 'user-bob',
      username: 'bob.etri',
      password,
      email: 'bob@etri-bank.test',
      first_name: 'Bob',
      last_name: 'Bianchi',
      kind: 'human',
    },
    {
      user_id: 'user-merchant',
      username: 'merchant.etri',
      password,
      email: 'merchant@etri-bank.test',
      first_name: 'Acme',
      last_name: 'Store',
      kind: 'business',
    },
  ];

  const accounts = [
    {
      bank_id: SEED_BANK.bank_id,
      account_id: 'alice-current',
      label: 'Alice Current',
      number: '1001',
      type: 'current',
      iban: 'IT60X0542811101000000123456',
      balance: { currency: 'EUR', amount: '2000.00' },
      owners: ['alice.etri'],
      views: ['owner', 'accountant', 'auditor', 'public'],
    },
    {
      bank_id: SEED_BANK.bank_id,
      account_id: 'alice-savings',
      label: 'Alice Savings',
      number: '1002',
      type: 'savings',
      iban: 'IT60X0542811101000000123457',
      balance: { currency: 'EUR', amount: '10000.00' },
      owners: ['alice.etri'],
      views: ['owner', 'accountant', 'auditor'],
    },
    {
      bank_id: SEED_BANK.bank_id,
      account_id: 'bob-current',
      label: 'Bob Current',
      number: '1003',
      type: 'current',
      iban: 'IT60X0542811101000000654321',
      balance: { currency: 'EUR', amount: '1800.00' },
      owners: ['bob.etri'],
      views: ['owner', 'accountant', 'auditor'],
    },
    {
      bank_id: SEED_BANK.bank_id,
      account_id: 'merchant-current',
      label: 'Acme Store Current',
      number: '1004',
      type: 'current',
      iban: 'IT60X0542811101000000999999',
      balance: { currency: 'EUR', amount: '20000.00' },
      owners: ['merchant.etri'],
      views: ['owner', 'accountant', 'auditor', 'public'],
    },
  ];

  const transactions = [
    {
      bank_id: SEED_BANK.bank_id,
      account_id: 'alice-current',
      transaction_id: 'txn-seed-1',
      details: {
        type: 'SEPA',
        description: 'Salary — November',
        posted: '2026-11-03T09:12:00Z',
        completed: '2026-11-03T09:12:00Z',
        value: '3200.00',
        new_balance: '3700.00',
      },
      counterparty: { name: 'Bending Spoons' },
    },
    {
      bank_id: SEED_BANK.bank_id,
      account_id: 'alice-current',
      transaction_id: 'txn-seed-2',
      details: {
        type: 'SEPA',
        description: 'Trip to Lisbon — split',
        posted: '2026-11-14T18:40:00Z',
        completed: '2026-11-14T18:40:00Z',
        value: '-212.40',
        new_balance: '3487.60',
      },
      counterparty: { name: 'Bob Bianchi' },
    },
    {
      bank_id: SEED_BANK.bank_id,
      account_id: 'alice-current',
      transaction_id: 'txn-seed-3',
      details: {
        type: 'SEPA',
        description: 'Rent share — November',
        posted: '2026-11-27T07:00:00Z',
        completed: '2026-11-27T07:00:00Z',
        value: '-1487.60',
        new_balance: '2000.00',
      },
      counterparty: { name: 'Landlord SRL' },
    },
  ];

  return {
    created_at: new Date().toISOString(),
    banks: [SEED_BANK],
    users,
    accounts,
    transactions,
    consents: [],
    consent_usage: {},
    transaction_requests: [],
    audit: [],
  };
}

export { SEED_BANK, buildSeedData };
