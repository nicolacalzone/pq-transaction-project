import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError } from './api';
import { AccountList } from './components/account-list';
import { BalanceCard } from './components/balance-card';
import { AlertIcon, BankIcon, KeyIcon, Logo } from './components/icons';
import { PaymentDrawer } from './components/payment-drawer';
import { PendingPayments } from './components/pending-payments';
import { TokenDock } from './components/token-dock';
import { TransactionList } from './components/transaction-list';
import { accountKey, refKey } from './format';
import type {
  Account,
  AccountRef,
  Authorization,
  BackendStatus,
  CryptoPolicy,
  Jwks,
  Payee,
  PaymentRequest,
  SigningAlg,
  Transaction,
} from './types';

const message = (err: unknown) => (err instanceof ApiError || err instanceof Error ? err.message : 'Something went wrong');
const parseKey = (key: string): AccountRef => {
  const [bankId, accountId] = key.split('/');
  return { bankId, accountId };
};
const DOCK_KEY = 'dystopia.token-dock-open';

/** True when a key press is meant for a text field, not a global shortcut. */
const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

export function App() {
  const [status, setStatus] = useState<BackendStatus | null>(null);
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [transactions, setTransactions] = useState<Transaction[] | null>(null);
  const [requests, setRequests] = useState<PaymentRequest[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [drawer, setDrawer] = useState<{ pending?: PaymentRequest } | null>(null);

  // Token panel: payment authorizations (signed JWTs), the signing policy and the JWKS.
  const [dockOpen, setDockOpen] = useState(() => localStorage.getItem(DOCK_KEY) === '1');
  const [authorizations, setAuthorizations] = useState<Authorization[] | null>(null);
  const [selectedAuthId, setSelectedAuthId] = useState<string | null>(null);
  const [policy, setPolicy] = useState<CryptoPolicy | null>(null);
  const [jwks, setJwks] = useState<Jwks | null>(null);
  const dockRef = useRef<HTMLElement>(null);
  const dockToggleRef = useRef<HTMLButtonElement>(null);
  const focusDock = useRef(false);
  const newestAuthId = useRef<string | null>(null);
  const wantedRequestId = useRef<string | null>(null);

  // Ignore responses for an account the user has already navigated away from.
  const selectedRef = useRef<string | null>(null);
  selectedRef.current = selectedKey;

  const loadAccounts = useCallback(async () => {
    try {
      const list = await api.accounts();
      setAccounts(list);
      setSelectedKey((k) => (k && list.some((a) => accountKey(a) === k) ? k : list[0] ? accountKey(list[0]) : null));
      setError(null);
    } catch (err) {
      setError(message(err));
      setAccounts((prev) => prev ?? []);
    }
  }, []);

  const loadActivity = useCallback(async (key: string) => {
    const ref = parseKey(key);
    const [txs, reqs] = await Promise.allSettled([api.transactions(ref), api.payments(ref)]);
    if (selectedRef.current !== key) return;
    if (txs.status === 'fulfilled') setTransactions(txs.value);
    else {
      setTransactions([]);
      setError(message(txs.reason));
    }
    // Some sandbox views can't list transaction requests: treat that as "none pending".
    setRequests(reqs.status === 'fulfilled' ? reqs.value : []);
  }, []);

  const loadTokens = useCallback(async () => {
    const [list, pol, keys] = await Promise.allSettled([api.authorizations(), api.cryptoPolicy(), api.jwks()]);
    if (pol.status === 'fulfilled') setPolicy(pol.value);
    if (keys.status === 'fulfilled') setJwks(keys.value);
    if (list.status !== 'fulfilled') {
      setAuthorizations((prev) => prev ?? []);
      return;
    }
    const tokens = list.value;
    setAuthorizations(tokens);
    // Select the token the user asked for, else jump to a token that just arrived.
    const wanted = wantedRequestId.current && tokens.find((a) => a.requestId === wantedRequestId.current);
    if (wanted) {
      setSelectedAuthId(wanted.id);
      wantedRequestId.current = null;
    } else if (tokens[0] && tokens[0].id !== newestAuthId.current) {
      setSelectedAuthId(tokens[0].id);
    }
    newestAuthId.current = tokens[0]?.id ?? null;
  }, []);

  const refreshAll = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([loadAccounts(), selectedRef.current ? loadActivity(selectedRef.current) : null, loadTokens()]);
    setRefreshing(false);
  }, [loadAccounts, loadActivity, loadTokens]);

  useEffect(() => {
    api.status().then(setStatus, (err) => setError(message(err)));
    void loadAccounts();
    void loadTokens();
  }, [loadAccounts, loadTokens]);

  const changePolicy = useCallback(async (alg: SigningAlg) => {
    setPolicy(await api.setCryptoPolicy(alg));
  }, []);

  const toggleDock = useCallback((open?: boolean) => {
    setDockOpen((was) => {
      const next = open ?? !was;
      focusDock.current = next && !was;
      if (!next && was) requestAnimationFrame(() => dockToggleRef.current?.focus());
      return next;
    });
  }, []);

  const openToken = useCallback(
    (by: { authId?: string; requestId?: string }) => {
      if (by.authId) setSelectedAuthId(by.authId);
      if (by.requestId) {
        const found = authorizations?.find((a) => a.requestId === by.requestId);
        if (found) setSelectedAuthId(found.id);
        else wantedRequestId.current = by.requestId; // not loaded yet: picked up by loadTokens
      }
      toggleDock(true);
    },
    [authorizations, toggleDock],
  );

  useEffect(() => {
    localStorage.setItem(DOCK_KEY, dockOpen ? '1' : '0');
    if (dockOpen && focusDock.current) {
      focusDock.current = false;
      dockRef.current?.focus({ preventScroll: true });
    }
  }, [dockOpen]);

  // ` toggles the token panel; Esc closes it (the payment drawer handles Esc first when open).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
      if (e.key === '`') {
        e.preventDefault();
        toggleDock();
      } else if (e.key === 'Escape' && dockOpen && !drawer) {
        toggleDock(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dockOpen, drawer, toggleDock]);

  const tokenByTransaction = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of authorizations ?? []) if (a.transactionId) map.set(a.transactionId, a.id);
    return map;
  }, [authorizations]);

  useEffect(() => {
    setTransactions(null);
    setRequests([]);
    if (selectedKey) void loadActivity(selectedKey);
  }, [selectedKey, loadActivity]);

  const selected = accounts?.find((a) => accountKey(a) === selectedKey) ?? null;

  const recentPayees = useMemo<Payee[]>(() => {
    const seen = new Map<string, Payee>();
    for (const t of transactions ?? []) {
      const { bankId, accountId, name } = t.counterparty;
      if (!bankId || !accountId) continue;
      const key = refKey({ bankId, accountId });
      if (!seen.has(key)) seen.set(key, { key, name, bankId, accountId, kind: 'recent' });
    }
    return [...seen.values()];
  }, [transactions]);

  const payeeName = useCallback(
    (ref: AccountRef | null) => {
      if (!ref) return 'payee';
      const key = refKey(ref);
      const own = accounts?.find((a) => accountKey(a) === key);
      return own?.label ?? recentPayees.find((p) => p.key === key)?.name ?? ref.accountId;
    },
    [accounts, recentPayees],
  );

  const pending = requests.filter((r) => r.challenge);

  return (
    <div className={`app${dockOpen ? ' dock-open' : ''}`}>
      <header className="topbar">
        <div className="brand">
          <Logo />
          <span className="brand-name">Dystopia Bank</span>
        </div>
        <div className="topbar-tools">
          <button
            ref={dockToggleRef}
            type="button"
            className={`token-toggle${dockOpen ? ' on' : ''}`}
            onClick={() => toggleDock()}
            aria-expanded={dockOpen}
            aria-controls="token-dock"
            aria-label="Token panel"
            title="Show or hide the authorization token panel"
          >
            <KeyIcon size={15} />
            <span>Token</span>
            <kbd aria-hidden="true">`</kbd>
          </button>
          <BackendPill status={status} />
        </div>
      </header>

      <div className="layout">
        <aside className="sidebar">
          <AccountList accounts={accounts} selectedKey={selectedKey} onSelect={setSelectedKey} />
          <p className="sidebar-note">Sandbox environment · test data only</p>
        </aside>

        <main className="main">
          {error && (
            <div className="banner" role="alert">
              <AlertIcon size={18} />
              <span>{error}</span>
              <button type="button" className="banner-btn" onClick={refreshAll}>
                Retry
              </button>
            </div>
          )}

          {selected ? (
            <>
              <BalanceCard
                account={selected}
                transactions={transactions}
                refreshing={refreshing}
                onSend={() => setDrawer({})}
                onRefresh={refreshAll}
              />
              <PendingPayments
                requests={pending}
                payeeName={(r) => payeeName(r.to)}
                onConfirm={(r) => setDrawer({ pending: r })}
              />
              <TransactionList
                transactions={transactions}
                tokenFor={(txId) => tokenByTransaction.get(txId) ?? null}
                onViewToken={(authId) => openToken({ authId })}
              />
            </>
          ) : accounts === null ? (
            <div className="balance-card skeleton-card" aria-busy="true" />
          ) : (
            <div className="panel empty big">
              <BankIcon size={32} />
              <p className="empty-title">No accounts to show</p>
              <p className="muted small">
                The {status?.backend === 'mock' ? 'mock bank' : 'OBP sandbox user'} has no accounts yet. Create one (OBP guide, section 4b)
                or start the backend with <code>PAYMENTS_BACKEND=mock</code>.
              </p>
            </div>
          )}
        </main>
      </div>

      {drawer && selected && accounts && (
        <PaymentDrawer
          accounts={accounts}
          initialFromKey={accountKey(selected)}
          recentPayees={recentPayees}
          backend={status?.backend}
          pending={drawer.pending}
          payeeName={payeeName}
          onClose={() => setDrawer(null)}
          onChanged={refreshAll}
          onViewToken={(requestId) => {
            setDrawer(null);
            openToken({ requestId });
          }}
        />
      )}

      {dockOpen && (
        <TokenDock
          ref={dockRef}
          authorizations={authorizations}
          selectedId={selectedAuthId}
          onSelect={setSelectedAuthId}
          policy={policy}
          onPolicyChange={changePolicy}
          jwks={jwks}
          payeeName={payeeName}
          onClose={() => toggleDock(false)}
        />
      )}
    </div>
  );
}

function BackendPill({ status }: { status: BackendStatus | null }) {
  if (!status) return <span className="pill">Connecting…</span>;
  if (status.backend === 'mock') {
    return (
      <span className="pill pill-mock" title="Mock bank, state kept in SQLite (PAYMENTS_BACKEND=mock)">
        <span className="dot" /> Mock bank
      </span>
    );
  }
  return (
    <span className="pill pill-live" title={`${status.host ?? ''} · ${status.apiVersion ?? ''}`}>
      <span className="dot" /> OBP sandbox <span className="pill-sub">{status.apiVersion}</span>
    </span>
  );
}
