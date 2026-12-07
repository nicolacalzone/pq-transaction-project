import type { Account, AccountRef, Money } from './types';

const LOCALE = 'en-IE';

export function formatMoney(money: Money | null | undefined, opts: { signed?: boolean } = {}): string {
  if (!money) return '—';
  const value = Number(money.amount);
  if (!Number.isFinite(value)) return `${money.amount} ${money.currency}`;
  try {
    return new Intl.NumberFormat(LOCALE, {
      style: 'currency',
      currency: money.currency || 'EUR',
      signDisplay: opts.signed ? 'exceptZero' : 'auto',
    }).format(value);
  } catch {
    // Unknown currency code from the sandbox: fall back to plain formatting.
    return `${opts.signed && value > 0 ? '+' : ''}${value.toFixed(2)} ${money.currency}`;
  }
}

export function formatTime(iso?: string): string {
  if (!iso) return '';
  return new Intl.DateTimeFormat(LOCALE, { hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
}

export function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  return new Intl.DateTimeFormat(LOCALE, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
}

export function dayLabel(iso?: string): string {
  if (!iso) return 'Undated';
  const date = new Date(iso);
  const today = new Date();
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((startOf(today) - startOf(date)) / 86_400_000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return new Intl.DateTimeFormat(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' }).format(date);
}

export function initials(name: string): string {
  const parts = name.replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

/** Stable hue per name, for avatar colours. */
export function hueFor(name: string): number {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

export function maskNumber(number?: string): string {
  if (!number) return '';
  const compact = number.replace(/\s+/g, '');
  return compact.length <= 4 ? compact : `•••• ${compact.slice(-4)}`;
}

export const refKey = (ref: AccountRef) => `${ref.bankId}/${ref.accountId}`;
export const accountKey = (a: Account) => `${a.bankId}/${a.id}`;
export const toRef = (a: Account): AccountRef => ({ bankId: a.bankId, accountId: a.id });
