import crypto from 'node:crypto';

export const toBase64url = (data: Uint8Array | string): string => Buffer.from(data).toString('base64url');

export const fromBase64url = (text: string): Uint8Array => new Uint8Array(Buffer.from(text, 'base64url'));

export const utf8 = (text: string): Uint8Array => new TextEncoder().encode(text);

export function shortKid(prefix: string, publicMaterial: Uint8Array | string): string {
  const digest = crypto.createHash('sha256').update(publicMaterial).digest('base64url');
  return `${prefix}-${digest.slice(0, 10)}`;
}

export const fromBase64urlLength = (text: string): number => Buffer.from(text, 'base64url').length;
