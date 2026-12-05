// Open Bank Project sandbox implementation of PaymentsClient.
// Auth: Direct Login (username + password + consumer key -> token). Backend only:
// the password must never reach browser code.
// Docs: docs/guides/obp-sandbox-guide.md and the sandbox resource docs.

import type { ObpConfig } from '../config.js';
import {
  PaymentsError,
  type Account,
  type AccountRef,
  type Bank,
  type PaymentRequest,
  type PaymentsClient,
  type Transaction,
} from './types.js';

type Json = any;

const NEEDS_CHALLENGE = new Set(['INITIATED', 'NEXT_CHALLENGE_PENDING']);

export function createObpClient(cfg: ObpConfig): PaymentsClient {
  let token: string | null = cfg.token || null;
  let pendingLogin: Promise<string> | null = null;
  const v = `/obp/${cfg.apiVersion}`;
  const view = encodeURIComponent(cfg.viewId);
  const enc = encodeURIComponent;
  const hasCredentials = Boolean(cfg.username && cfg.password && cfg.consumerKey);

  async function send(method: string, path: string, headers: Record<string, string>, body?: unknown) {
    let res: Response;
    try {
      res = await fetch(`${cfg.host}${path}`, {
        method,
        headers: { 'Content-Type': 'application/json', ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(cfg.timeoutMs),
      });
    } catch (err) {
      const reason = err instanceof Error && err.name === 'TimeoutError' ? 'timed out' : 'is unreachable';
      throw new PaymentsError(502, 'OBP_UNREACHABLE', `OBP sandbox ${reason}. Set PAYMENTS_BACKEND=mock to keep going.`);
    }
    const text = await res.text();
    let json: Json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = { message: text.slice(0, 300) };
    }
    return { res, json };
  }

  function toError(status: number, json: Json, fallback: string): PaymentsError {
    const message: string = (typeof json?.message === 'string' && json.message) || fallback;
    const code = message.match(/OBP-\d+/)?.[0] ?? (json?.code ? `OBP_${json.code}` : `HTTP_${status}`);
    // Upstream 5xx becomes 502; 4xx keeps its status so the UI can show the OBP message.
    return new PaymentsError(status >= 500 ? 502 : status, code, message);
  }

  async function login(): Promise<string> {
    if (!hasCredentials) {
      // Names only, never values.
      const missing = [
        ['OBP_USERNAME', cfg.username],
        ['OBP_PASSWORD', cfg.password],
        ['OBP_CONSUMER_KEY', cfg.consumerKey],
      ]
        .filter(([, value]) => !value)
        .map(([name]) => name);
      throw new PaymentsError(
        500,
        'OBP_NOT_CONFIGURED',
        `OBP credentials incomplete in .env: ${missing.join(', ')} ${missing.length === 1 ? 'is' : 'are'} missing or empty (or set OBP_TOKEN instead). Or use PAYMENTS_BACKEND=mock.`,
      );
    }
    const q = (s: string) => s.replace(/"/g, '\\"');
    const { res, json } = await send('POST', '/my/logins/direct', {
      DirectLogin: `username="${q(cfg.username)}",password="${q(cfg.password)}",consumer_key="${q(cfg.consumerKey)}"`,
    });
    if (!res.ok || typeof json?.token !== 'string') throw toError(res.status, json, 'Direct Login failed');
    return json.token;
  }

  async function getToken(forceRefresh = false): Promise<string> {
    if (token && !forceRefresh) return token;
    pendingLogin ??= login().finally(() => {
      pendingLogin = null;
    });
    token = await pendingLogin;
    return token;
  }

  async function call(method: string, path: string, body?: unknown, opts: { auth?: boolean } = {}): Promise<Json> {
    const auth = opts.auth ?? true;
    const headers = async (refresh = false): Promise<Record<string, string>> =>
      auth ? { DirectLogin: `token=${await getToken(refresh)}` } : {};

    let { res, json } = await send(method, path, await headers(), body);
    // Expired or revoked token: log in again once, then retry.
    if (res.status === 401 && auth && hasCredentials) {
      ({ res, json } = await send(method, path, await headers(true), body));
    }
    if (!res.ok) throw toError(res.status, json, `OBP request failed (${res.status})`);
    return json;
  }

  const accountPath = (ref: AccountRef) => `${v}/banks/${enc(ref.bankId)}/accounts/${enc(ref.accountId)}/${view}`;

  return {
    name: 'obp',

    async listBanks(): Promise<Bank[]> {
      const json = await call('GET', `${v}/banks`, undefined, { auth: false });
      return (json?.banks ?? []).map((b: Json) => ({
        id: b.id,
        name: b.full_name || b.short_name || b.id,
        logo: b.logo || undefined,
      }));
    },

    async listAccounts(): Promise<Account[]> {
      const json = await call('GET', `${v}/my/accounts`);
      const basics: Json[] = json?.accounts ?? [];
      const details = await Promise.allSettled(
        basics.map((a) => call('GET', `${accountPath({ bankId: a.bank_id, accountId: a.id })}/account`)),
      );
      return basics.map((a, i) => {
        const result = details[i];
        const d: Json = result?.status === 'fulfilled' ? result.value : {};
        return {
          bankId: a.bank_id,
          id: a.id,
          label: d.label || a.label || 'Account',
          number: d.number || undefined,
          type: a.account_type || d.product_code || undefined,
          balance: d.balance?.amount != null ? { currency: d.balance.currency, amount: String(d.balance.amount) } : null,
          routings: d.account_routings ?? a.account_routings ?? [],
        };
      });
    },

    async listTransactions(ref: AccountRef): Promise<Transaction[]> {
      const json = await call('GET', `${accountPath(ref)}/transactions`);
      return (json?.transactions ?? []).map((t: Json): Transaction => {
        const other = t.other_account ?? {};
        const otherAccountId = (other.account_routings ?? []).find(
          (r: Json) => r.scheme === 'OBP' || r.scheme === 'AccountId' || r.scheme === 'ACCOUNT_ID',
        )?.address;
        const details = t.details ?? {};
        return {
          id: t.id,
          bankId: ref.bankId,
          accountId: ref.accountId,
          counterparty: {
            name: other.holder?.name || other.metadata?.public_alias || 'Unknown',
            bankId: other.bank_routing?.address || undefined,
            accountId: otherAccountId || undefined,
          },
          value: { currency: details.value?.currency ?? '', amount: String(details.value?.amount ?? '0') },
          balanceAfter: details.new_balance
            ? { currency: details.new_balance.currency, amount: String(details.new_balance.amount) }
            : undefined,
          description: details.description ?? '',
          type: details.type || undefined,
          postedAt: details.posted || undefined,
          completedAt: details.completed || undefined,
        };
      });
    },

    async listPaymentRequests(ref: AccountRef): Promise<PaymentRequest[]> {
      const json = await call('GET', `${accountPath(ref)}/transaction-requests`);
      const list: Json[] = json?.transaction_requests_with_charges ?? json?.transaction_requests ?? [];
      return list.map(mapTransactionRequest);
    },

    async createPayment(input): Promise<PaymentRequest> {
      const json = await call('POST', `${accountPath(input.from)}/transaction-request-types/SANDBOX_TAN/transaction-requests`, {
        to: { bank_id: input.to.bankId, account_id: input.to.accountId },
        value: input.value,
        description: input.description,
      });
      return mapTransactionRequest(json);
    },

    async answerChallenge(input): Promise<PaymentRequest> {
      const json = await call(
        'POST',
        `${accountPath(input)}/transaction-request-types/SANDBOX_TAN/transaction-requests/${enc(input.requestId)}/challenge`,
        { id: input.challengeId, answer: input.answer },
      );
      return mapTransactionRequest(json);
    },
  };
}

function mapTransactionRequest(r: Json): PaymentRequest {
  // v2.1+ uses `details`, older versions `body`; v4+ may return `challenges` (array) instead of `challenge`.
  const d = r?.details ?? r?.body ?? {};
  const to = d.to_sandbox_tan ?? d.to ?? null;
  const rawChallenge = r?.challenge ?? (Array.isArray(r?.challenges) ? r.challenges[0] : null);
  const status: string = r?.status ?? 'UNKNOWN';
  const ids = Array.isArray(r?.transaction_ids) ? r.transaction_ids : r?.transaction_ids ? [r.transaction_ids] : [];
  return {
    id: r?.id,
    type: r?.type ?? 'SANDBOX_TAN',
    status,
    from: { bankId: r?.from?.bank_id ?? '', accountId: r?.from?.account_id ?? '' },
    to: to?.bank_id && to?.account_id ? { bankId: to.bank_id, accountId: to.account_id } : null,
    value: { currency: d.value?.currency ?? '', amount: String(d.value?.amount ?? '0') },
    description: d.description ?? '',
    createdAt: r?.start_date || undefined,
    completedAt: r?.end_date || undefined,
    transactionIds: ids.filter((id: unknown) => typeof id === 'string' && id.length > 0),
    challenge:
      NEEDS_CHALLENGE.has(status) && rawChallenge?.id
        ? {
            id: rawChallenge.id,
            allowedAttempts: Number(rawChallenge.allowed_attempts ?? 3),
            type: rawChallenge.challenge_type ?? 'SANDBOX_TAN',
          }
        : null,
  };
}
