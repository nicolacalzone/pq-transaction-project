import { PaymentsError } from '../payments/index.js';

const ID_PATTERN = /^[A-Za-z0-9._:@-]{1,128}$/;
const MAX_TOKEN_LENGTH = 64_000;
const MAX_OTP_LENGTH = 32;

export function invalid(message: string): never {
  throw new PaymentsError(400, 'INVALID_INPUT', message);
}

export function parseId(value: unknown, field: string): string {
  if (typeof value !== 'string' || !ID_PATTERN.test(value)) invalid(`${field} must be an ID made of letters, digits and . _ - : @`);
  return value;
}

export function parseToken(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) invalid('token is required: send the compact JWT as a string');
  if (value.length > MAX_TOKEN_LENGTH) invalid(`token is longer than ${MAX_TOKEN_LENGTH} characters`);
  return value.trim();
}

export function parseOtp(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.length > MAX_OTP_LENGTH) invalid('answer is required: send the OTP as a string');
  return value.trim();
}

export function parseOneOf<T extends string>(value: unknown, allowed: readonly T[], field: string): T {
  if (typeof value !== 'string' || !(allowed as readonly string[]).includes(value)) invalid(`${field} must be one of: ${allowed.join(', ')}`);
  return value as T;
}

export function optional<T>(value: unknown, parse: (v: unknown) => T): T | undefined {
  return value === undefined ? undefined : parse(value);
}
