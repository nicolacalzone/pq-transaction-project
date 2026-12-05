// Normalized shapes shared by every payments backend (OBP sandbox and in-memory mock).
// The frontend only ever sees these, so switching PAYMENTS_BACKEND changes nothing upstream.

export interface Money {
  currency: string;
  /** Decimal string, e.g. "12.50". Negative for debits in transactions. */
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
  /** null when the backend could not read the balance (e.g. view without balance access). */
  balance: Money | null;
  routings: { scheme: string; address: string }[];
}

export interface Transaction {
  id: string;
  bankId: string;
  accountId: string;
  counterparty: { name: string; bankId?: string; accountId?: string };
  /** Signed: negative = money out. */
  value: Money;
  balanceAfter?: Money;
  description: string;
  type?: string;
  postedAt?: string;
  completedAt?: string;
}

export type PaymentStatus = 'INITIATED' | 'NEXT_CHALLENGE_PENDING' | 'COMPLETED' | 'FAILED' | (string & {});

export interface Challenge {
  id: string;
  allowedAttempts: number;
  type: string;
}

export interface PaymentRequest {
  id: string;
  type: string;
  status: PaymentStatus;
  from: AccountRef;
  to: AccountRef | null;
  value: Money;
  description: string;
  createdAt?: string;
  completedAt?: string;
  transactionIds: string[];
  /** Present only while the request is waiting for an OTP answer. */
  challenge: Challenge | null;
}

export interface CreatePaymentInput {
  from: AccountRef;
  to: AccountRef;
  value: Money;
  description: string;
}

export interface AnswerChallengeInput extends AccountRef {
  requestId: string;
  challengeId: string;
  answer: string;
}

export interface PaymentsClient {
  readonly name: 'obp' | 'mock';
  listBanks(): Promise<Bank[]>;
  listAccounts(): Promise<Account[]>;
  listTransactions(ref: AccountRef): Promise<Transaction[]>;
  listPaymentRequests(ref: AccountRef): Promise<PaymentRequest[]>;
  createPayment(input: CreatePaymentInput): Promise<PaymentRequest>;
  answerChallenge(input: AnswerChallengeInput): Promise<PaymentRequest>;
}

export class PaymentsError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'PaymentsError';
  }
}
