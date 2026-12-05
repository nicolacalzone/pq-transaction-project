import { useMemo } from 'react';
import { formatMoney } from '../format';
import type { Account, Transaction } from '../types';
import { ReceiveIcon, RefreshIcon, SendIcon } from './icons';

interface Props {
  account: Account;
  transactions: Transaction[] | null;
  refreshing: boolean;
  onSend: () => void;
  onRefresh: () => void;
}

const THIRTY_DAYS = 30 * 86_400_000;

export function BalanceCard({ account, transactions, refreshing, onSend, onRefresh }: Props) {
  const currency = account.balance?.currency ?? transactions?.[0]?.value.currency ?? 'EUR';

  const totals = useMemo(() => {
    const since = Date.now() - THIRTY_DAYS;
    let inflow = 0;
    let outflow = 0;
    for (const t of transactions ?? []) {
      const at = t.postedAt ? new Date(t.postedAt).getTime() : NaN;
      if (Number.isFinite(at) && at < since) continue;
      const v = Number(t.value.amount);
      if (v > 0) inflow += v;
      else outflow += -v;
    }
    return { inflow, outflow };
  }, [transactions]);

  const iban = account.routings.find((r) => r.scheme.toUpperCase() === 'IBAN')?.address ?? account.number;

  return (
    <section className="balance-card" aria-label="Selected account">
      <div className="balance-card-head">
        <div>
          <p className="balance-card-label">{account.label}</p>
          <p className="balance-card-sub">{iban ?? account.id}</p>
        </div>
        <span className="chip-glass">{account.bankId}</span>
      </div>

      <p className="balance-caption">Available balance</p>
      <p className="balance-amount">{formatMoney(account.balance)}</p>

      <div className="balance-card-foot">
        <div className="balance-stats">
          <span className="stat">
            <span className="stat-icon in">
              <ReceiveIcon size={14} />
            </span>
            <span>
              <span className="stat-label">In · 30 days</span>
              <span className="stat-value">{formatMoney({ currency, amount: String(totals.inflow) })}</span>
            </span>
          </span>
          <span className="stat">
            <span className="stat-icon out">
              <SendIcon size={14} />
            </span>
            <span>
              <span className="stat-label">Out · 30 days</span>
              <span className="stat-value">{formatMoney({ currency, amount: String(totals.outflow) })}</span>
            </span>
          </span>
        </div>
        <div className="balance-actions">
          <button type="button" className="btn btn-glass" onClick={onRefresh} disabled={refreshing} aria-label="Refresh">
            <RefreshIcon size={16} className={refreshing ? 'spin' : undefined} />
          </button>
          <button type="button" className="btn btn-white" onClick={onSend}>
            <SendIcon size={16} /> Send money
          </button>
        </div>
      </div>
    </section>
  );
}
