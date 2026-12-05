// The bank side — the Open Bank Project sandbox.
//
// The card is charged by Stripe; the money settles here. Alice (the customer)
// pays the merchant, and the bank records the debit and the credit so the demo
// can show the accepted payment on the bank ledger, not just in the store.

import { ObpClient } from '../../src/obp/client.js';

const BANK_ID = 'etri-bank';
const CUSTOMER_USERNAME = 'alice.etri';
const CUSTOMER_ACCOUNT = 'alice-current';
const MERCHANT_USERNAME = 'merchant.etri';
const MERCHANT_ACCOUNT = 'merchant-current';
const RECENT_TRANSACTION_COUNT = 6;

function findAccount(accounts, accountId) {
  const account = accounts.find((entry) => entry.id === accountId);
  if (!account) throw new Error(`sandbox account ${accountId} not found`);
  return account;
}

function summarizeTransaction(transaction) {
  return {
    id: transaction.id,
    posted: transaction.details.posted,
    description: transaction.details.description,
    counterparty: transaction.counterparty?.name ?? '—',
    value: Number(transaction.details.value),
  };
}

function recentTransactions(transactions) {
  return [...transactions]
    .sort((left, right) => String(right.details.posted).localeCompare(String(left.details.posted)))
    .slice(0, RECENT_TRANSACTION_COUNT)
    .map(summarizeTransaction);
}

class Bank {
  constructor(environment = process.env) {
    this.baseUrl = environment.SANDBOX_BASE_URL ?? 'http://localhost:4010';
    this.consumerKey = environment.OBP_CONSUMER_KEY ?? 'storefront';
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

  async snapshot() {
    const customer = this.clientFor(CUSTOMER_USERNAME);
    const merchant = this.clientFor(MERCHANT_USERNAME);
    await customer.login();
    await merchant.login();

    const customerAccount = findAccount(
      (await customer.myAccounts(BANK_ID)).accounts,
      CUSTOMER_ACCOUNT,
    );
    const merchantAccount = findAccount(
      (await merchant.myAccounts(BANK_ID)).accounts,
      MERCHANT_ACCOUNT,
    );
    const customerTransactions = (await customer.transactions(BANK_ID, CUSTOMER_ACCOUNT)).transactions;
    const merchantTransactions = (await merchant.transactions(BANK_ID, MERCHANT_ACCOUNT)).transactions;

    return {
      customer: {
        username: CUSTOMER_USERNAME,
        label: customerAccount.label,
        accountId: customerAccount.id,
        currency: customerAccount.balance.currency,
        balance: Number(customerAccount.balance.amount),
        transactions: recentTransactions(customerTransactions),
      },
      merchant: {
        username: MERCHANT_USERNAME,
        label: merchantAccount.label,
        accountId: merchantAccount.id,
        currency: merchantAccount.balance.currency,
        balance: Number(merchantAccount.balance.amount),
        transactions: recentTransactions(merchantTransactions),
      },
    };
  }

  async customerBalance() {
    const customer = this.clientFor(CUSTOMER_USERNAME);
    await customer.login();
    const accounts = (await customer.myAccounts(BANK_ID)).accounts;
    return Number(findAccount(accounts, CUSTOMER_ACCOUNT).balance.amount);
  }

  async settle({ amountEur, description }) {
    const customer = this.clientFor(CUSTOMER_USERNAME);
    await customer.login();
    let request = await customer.createTransactionRequest(BANK_ID, CUSTOMER_ACCOUNT, 'owner', 'ACCOUNT', {
      to: { bank_id: BANK_ID, account_id: MERCHANT_ACCOUNT },
      value: { currency: 'EUR', amount: Number(amountEur).toFixed(2) },
      description,
    });
    let challengeAnswered = false;
    if (request.challenge) {
      request = await customer.answerTransactionChallenge(
        BANK_ID,
        CUSTOMER_ACCOUNT,
        'owner',
        'ACCOUNT',
        request.id,
        this.otp,
      );
      challengeAnswered = true;
    }
    if (request.status !== 'COMPLETED') {
      throw new Error(`settlement did not complete (status ${request.status})`);
    }
    return { transactionRequestId: request.id, challengeAnswered };
  }

  async resetSandbox() {
    const response = await fetch(`${this.baseUrl}/local/reset`, { method: 'POST' });
    if (!response.ok) throw new Error(`sandbox reset failed (HTTP ${response.status})`);
    return response.json();
  }
}

export { Bank, BANK_ID };
