import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError } from './api';
import { AccountList } from './components/account-list';
import { BalanceCard } from './components/balance-card';
import { AlertIcon, BankIcon, Logo } from './components/icons';
import { PaymentDrawer } from './components/payment-drawer';
import { PendingPayments } from './components/pending-payments';
import { TransactionList } from './components/transaction-list';
import { accountKey, refKey } from './format';
import type { Account, AccountRef, BackendStatus, Payee, PaymentRequest, Transaction } from './types';

const message = (err: unknown) => (err instanceof ApiError || err instanceof Error ? err.message : 'Something went wrong');
const parseKey = (key: string): AccountRef => {
  const [bankId, accountId] = key.split('/');
  return { bankId, accountId };
};

export function App() {
  const [status, setStatus] = useState<BackendStatus | null>(null);
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [transactions, setTransactions] = useState<Transaction[] | null>(null);
  const [requests, setRequests] = useState<PaymentRequest[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [drawer, setDrawer] = useState<{ pending?: PaymentRequest } | null>(null);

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

  const refreshAll = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([loadAccounts(), selectedRef.current ? loadActivity(selectedRef.current) : null]);
    setRefreshing(false);
  }, [loadAccounts, loadActivity]);

  useEffect(() => {
    api.status().then(setStatus, (err) => setError(message(err)));
    void loadAccounts();
  }, [loadAccounts]);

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
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <Logo />
          <span className="brand-name">Dystopia Bank</span>
        </div>
        <BackendPill status={status} />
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
              <TransactionList transactions={transactions} />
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
        />
      )}
    </div>
  );
}

function BackendPill({ status }: { status: BackendStatus | null }) {
  if (!status) return <span className="pill">Connecting…</span>;
  if (status.backend === 'mock') {
    return (
      <span className="pill pill-mock" title="In-memory mock bank (PAYMENTS_BACKEND=mock)">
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
