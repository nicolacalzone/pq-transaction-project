// Mirror of backend/src/payments/types.ts (the normalized API shapes). Keep in sync.

export interface Money {
  currency: string;
  amount: string;
}

export interface AccountRef {
  bankId: string;
  accountId: string;
}

export interface Bank {
  id: string;
  name: string;
  logo?: string;
}

export interface Account {
  bankId: string;
  id: string;
  label: string;
  number?: string;
  type?: string;
  balance: Money | null;
  routings: { scheme: string; address: string }[];
}

export interface Transaction {
  id: string;
  bankId: string;
  accountId: string;
  counterparty: { name: string; bankId?: string; accountId?: string };
  value: Money;
  balanceAfter?: Money;
  description: string;
  type?: string;
  postedAt?: string;
  completedAt?: string;
}

export interface Challenge {
  id: string;
  allowedAttempts: number;
  type: string;
}

export interface PaymentRequest {
  id: string;
  type: string;
  status: string;
  from: AccountRef;
  to: AccountRef | null;
  value: Money;
  description: string;
  createdAt?: string;
  completedAt?: string;
  transactionIds: string[];
  challenge: Challenge | null;
}

export interface BackendStatus {
  backend: 'obp' | 'mock';
  host: string | null;
  apiVersion: string | null;
}

/** Someone the user can pay: one of their own accounts or a past counterparty. */
export interface Payee {
  key: string;
  name: string;
  bankId: string;
  accountId: string;
  kind: 'own' | 'recent';
}
