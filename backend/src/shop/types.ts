import type { BankService, PayResult } from '../bank/index.js';
import type { Delivery, MerchantService, Order } from '../merchant/index.js';
import type { Money, PaymentRequest } from '../payments/index.js';

export interface Product {
  id: string;
  name: string;
  kind: string;
  description: string;
  price: Money;
  image: string;
  badge: string | null;
}

export interface CartLine {
  productId: string;
  quantity: number;
}

export type CheckoutResult =
  | { kind: 'paid'; order: Order; payment: PaymentRequest; receiptToken: string; delivery: Delivery }
  | { kind: 'otp-required'; order: Order; payment: PaymentRequest; allowedAttempts: number };

export type ShopBank = Pick<BankService, 'payOrder' | 'confirmPayment'>;
export type ShopMerchant = Pick<MerchantService, 'createOrder' | 'receiveReceipt' | 'order'>;

export interface ShopDeps {
  catalog: readonly Product[];
  bank: ShopBank;
  merchant: ShopMerchant;
  maxQuantity: number;
}

export type { PayResult };
