import type {
  AlgorithmId,
  AlgorithmProfile,
  BankSnapshot,
  CheckoutResult,
  CryptoPolicy,
  Delivery,
  Jwks,
  MerchantSnapshot,
  MigrationMode,
  Order,
  PostQuantumAlgorithmId,
  Product,
} from './types';

export class StoreApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly body: unknown,
  ) {
    super(message);
  }
}

async function call<T>(path: string, init?: RequestInit & { acceptStatus?: number[] }): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { ...init, headers: { 'Content-Type': 'application/json', ...init?.headers } });
  } catch {
    throw new StoreApiError('Cannot reach the backend. Run "npm run dev:mock" from the repo root.', 0, null);
  }
  const text = await res.text();
  const body: unknown = text ? JSON.parse(text) : null;
  if (!res.ok && !init?.acceptStatus?.includes(res.status)) {
    const message = (body as { error?: { message?: string } } | null)?.error?.message ?? `Request failed (${res.status})`;
    throw new StoreApiError(message, res.status, body);
  }
  return body as T;
}

const post = <T>(path: string, body: unknown, acceptStatus?: number[]) =>
  call<T>(path, { method: 'POST', body: JSON.stringify(body), acceptStatus });

export type CartItem = { productId: string; quantity: number };

export const storeApi = {
  products: () => call<Product[]>('/api/shop/products'),
  checkout: (items: CartItem[]) => post<CheckoutResult>('/api/shop/checkout', { items }),
  confirmOtp: (orderId: string, answer: string) => post<CheckoutResult>(`/api/shop/orders/${encodeURIComponent(orderId)}/otp`, { answer }),
  placeOrder: (items: CartItem[]) => post<Order>('/api/shop/orders', { items }),

  merchantState: () => call<MerchantSnapshot>('/api/merchant/state'),
  setMerchantPolicy: (change: { mode?: MigrationMode; pqAlgorithm?: PostQuantumAlgorithmId }) =>
    call<CryptoPolicy>('/api/merchant/policy', { method: 'PUT', body: JSON.stringify(change) }),
  sendReceipt: (token: string) => post<Delivery>('/api/merchant/webhooks/payment-receipt', { token }, [422]),
  reconcile: () => post<Delivery[]>('/api/merchant/reconcile', {}),
  recheck: () => post<Delivery[]>('/api/merchant/recheck', {}),

  bankState: () => call<BankSnapshot>('/api/bank/state'),
  jwks: () => call<Jwks>('/.well-known/jwks.json'),
  algorithms: () => call<AlgorithmProfile[]>('/api/bank/algorithms'),
  benchmark: () => post<AlgorithmProfile[]>('/api/bank/benchmark', {}),
  setPolicy: (change: { mode?: MigrationMode; pqAlgorithm?: PostQuantumAlgorithmId }) =>
    call<CryptoPolicy>('/api/bank/policy', { method: 'PUT', body: JSON.stringify(change) }),
  rotateKey: (algorithm: AlgorithmId) => post<CryptoPolicy>(`/api/bank/keys/${encodeURIComponent(algorithm)}/rotate`, {}),

  resetDemo: () => post<{ policy: CryptoPolicy }>('/api/demo/reset', {}),
};
