// Seal Lab — the bank side.
//
// Wraps the OBP-compatible sandbox: reads the two balances and moves real
// (sandbox) money from Alice to the merchant. The same ObpClient that the rest
// of the hackathon workspace uses, so the wire calls stay honest.

import { ObpClient } from '../../src/obp/client.js';

const BANK_ID = 'etri-bank';
const ALICE_ACCOUNT = 'alice-current';
const MERCHANT_ACCOUNT = 'merchant-current';

function accountSummary(accounts, accountId) {
  const account = accounts.find((entry) => entry.id === accountId);
  if (!account) throw new Error(`sandbox account ${accountId} not found`);
  return {
    accountId: account.id,
    label: account.label,
    balance: Number(account.balance.amount),
    currency: account.balance.currency,
  };
}

class Bank {
  constructor(environment = process.env) {
    this.baseUrl = environment.SANDBOX_BASE_URL ?? 'http://localhost:4010';
    this.consumerKey = environment.OBP_CONSUMER_KEY ?? 'seal-lab';
    this.password = environment.SANDBOX_PASSWORD ?? 'etri-sandbox-123';
    this.otp = environment.SANDBOX_OTP ?? '123456';
  }

  clientFor(username) {
    return new ObpClient({
      baseUrl: this.baseUrl,
      username,
      password: this.password,
      consumerKey: this.consumerKey,
    });
  }

  async balances() {
    const alice = this.clientFor('alice.etri');
    const merchant = this.clientFor('merchant.etri');
    await alice.login();
    await merchant.login();
    const aliceAccounts = (await alice.myAccounts(BANK_ID)).accounts;
    const merchantAccounts = (await merchant.myAccounts(BANK_ID)).accounts;
    return {
      alice: accountSummary(aliceAccounts, ALICE_ACCOUNT),
      merchant: accountSummary(merchantAccounts, MERCHANT_ACCOUNT),
    };
  }

  async resetSandbox() {
    const response = await fetch(`${this.baseUrl}/local/reset`, { method: 'POST' });
    if (!response.ok) {
      throw new Error(`sandbox reset failed (HTTP ${response.status})`);
    }
    return response.json();
  }

  async pay({ amount, description }) {
    const alice = this.clientFor('alice.etri');
    await alice.login();
    let request = await alice.createTransactionRequest(BANK_ID, ALICE_ACCOUNT, 'owner', 'ACCOUNT', {
      to: { bank_id: BANK_ID, account_id: MERCHANT_ACCOUNT },
      value: { currency: 'EUR', amount: Number(amount).toFixed(2) },
      description,
    });
    let challengeAnswered = false;
    if (request.challenge) {
      request = await alice.answerTransactionChallenge(
        BANK_ID,
        ALICE_ACCOUNT,
        'owner',
        'ACCOUNT',
        request.id,
        this.otp,
      );
      challengeAnswered = true;
    }
    if (request.status !== 'COMPLETED') {
      throw new Error(`payment did not complete (status ${request.status})`);
    }
    return { transactionRequestId: request.id, status: request.status, challengeAnswered };
  }
}

export { Bank, BANK_ID };
