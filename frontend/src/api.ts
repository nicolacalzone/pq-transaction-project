import type {
  Account,
  AccountRef,
  Authorization,
  BackendStatus,
  Bank,
  CryptoPolicy,
  Jwks,
  PaymentRequest,
  SigningAlg,
  Transaction,
} from './types';

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly status: number,
  ) {
    super(message);
  }
}

const BACKEND_DOWN = 'Cannot reach the backend. Start both servers from the repo root with "npm run dev" (or "npm run dev:mock").';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...init?.headers },
    });
  } catch {
    throw new ApiError(BACKEND_DOWN, 'NETWORK', 0);
  }
  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    /* non-JSON body, handled below */
  }
  if (!res.ok) {
    const err = (body as { error?: { code?: string; message?: string } } | null)?.error;
    // The Vite dev proxy answers with a bare 5xx when the backend isn't running.
    if (!err && res.status >= 500) throw new ApiError(BACKEND_DOWN, 'BACKEND_DOWN', res.status);
    throw new ApiError(err?.message ?? `Request failed (${res.status})`, err?.code ?? `HTTP_${res.status}`, res.status);
  }
  return body as T;
}

const accountPath = (ref: AccountRef) => `/accounts/${encodeURIComponent(ref.bankId)}/${encodeURIComponent(ref.accountId)}`;

export const api = {
  status: () => request<BackendStatus>('/status'),
  banks: () => request<Bank[]>('/banks'),
  accounts: () => request<Account[]>('/accounts'),
  transactions: (ref: AccountRef) => request<Transaction[]>(`${accountPath(ref)}/transactions`),
  payments: (ref: AccountRef) => request<PaymentRequest[]>(`${accountPath(ref)}/payments`),
  createPayment: (from: AccountRef, input: { toBankId: string; toAccountId: string; amount: string; currency: string; description: string }) =>
    request<PaymentRequest>(`${accountPath(from)}/payments`, { method: 'POST', body: JSON.stringify(input) }),
  answerChallenge: (from: AccountRef, requestId: string, challengeId: string, answer: string) =>
    request<PaymentRequest>(`${accountPath(from)}/payments/${encodeURIComponent(requestId)}/challenge`, {
      method: 'POST',
      body: JSON.stringify({ challengeId, answer }),
    }),
  authorizations: () => request<Authorization[]>('/authorizations'),
  jwks: () => request<Jwks>('/jwks'),
  cryptoPolicy: () => request<CryptoPolicy>('/crypto-policy'),
  setCryptoPolicy: (active: SigningAlg) => request<CryptoPolicy>('/crypto-policy', { method: 'PUT', body: JSON.stringify({ active }) }),
};
