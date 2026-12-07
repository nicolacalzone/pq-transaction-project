import { useMemo, useState, type CSSProperties } from 'react';
import { dayLabel, formatDateTime, formatMoney, formatTime, hueFor, initials } from '../format';
import type { Transaction } from '../types';
import { SearchIcon } from './icons';

type Filter = 'all' | 'in' | 'out';

interface Props {
  transactions: Transaction[] | null;
  /** Authorization token id for a transaction, if the backend signed one. */
  tokenFor?: (transactionId: string) => string | null;
  onViewToken?: (authId: string) => void;
}

export function TransactionList({ transactions, tokenFor, onViewToken }: Props) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [openId, setOpenId] = useState<string | null>(null);

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const sorted = [...(transactions ?? [])]
      .filter((t) => {
        const v = Number(t.value.amount);
        if (filter === 'in' && v <= 0) return false;
        if (filter === 'out' && v >= 0) return false;
        if (!q) return true;
        return `${t.counterparty.name} ${t.description} ${t.value.amount}`.toLowerCase().includes(q);
      })
      .sort((a, b) => (b.postedAt ?? '').localeCompare(a.postedAt ?? ''));
    const byDay = new Map<string, Transaction[]>();
    for (const t of sorted) {
      const label = dayLabel(t.postedAt);
      byDay.set(label, [...(byDay.get(label) ?? []), t]);
    }
    return [...byDay.entries()];
  }, [transactions, query, filter]);

  return (
    <section className="panel" aria-label="Transactions">
      <header className="panel-head">
        <h2 className="panel-title">Transactions</h2>
        <div className="panel-tools">
          <label className="search">
            <SearchIcon size={15} />
            <input
              type="search"
              placeholder="Search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search transactions"
            />
          </label>
          <div className="segmented" role="group" aria-label="Filter">
            {(['all', 'in', 'out'] as const).map((f) => (
              <button key={f} type="button" className={filter === f ? 'on' : ''} onClick={() => setFilter(f)}>
                {f === 'all' ? 'All' : f === 'in' ? 'In' : 'Out'}
              </button>
            ))}
          </div>
        </div>
      </header>

      {transactions === null && (
        <ul className="tx-list">
          {[0, 1, 2, 3].map((i) => (
            <li key={i} className="tx-row">
              <span className="avatar skeleton" />
              <span className="tx-main">
                <span className="skeleton" style={{ width: '45%' }} />
                <span className="skeleton" style={{ width: '30%' }} />
              </span>
            </li>
          ))}
        </ul>
      )}

      {transactions !== null && groups.length === 0 && (
        <div className="empty">
          <p className="empty-title">{transactions.length === 0 ? 'No transactions yet' : 'Nothing matches'}</p>
          <p className="muted small">
            {transactions.length === 0 ? 'Payments you send from this account will show up here.' : 'Try another search or filter.'}
          </p>
        </div>
      )}

      {groups.map(([day, items]) => (
        <div key={day} className="tx-group">
          <h3 className="tx-day">{day}</h3>
          <ul className="tx-list">
            {items.map((t) => {
              const incoming = Number(t.value.amount) > 0;
              const open = openId === t.id;
              return (
                <li key={t.id} className={`tx-item${open ? ' open' : ''}`}>
                  <button
                    type="button"
                    className="tx-row"
                    aria-expanded={open}
                    onClick={() => setOpenId(open ? null : t.id)}
                  >
                    <span className="avatar" style={{ '--h': hueFor(t.counterparty.name) } as CSSProperties}>
                      {initials(t.counterparty.name)}
                    </span>
                    <span className="tx-main">
                      <span className="tx-name">{t.counterparty.name}</span>
                      <span className="tx-desc">
                        {t.description || t.type || 'Transfer'}
                        {t.postedAt && <> · {formatTime(t.postedAt)}</>}
                      </span>
                    </span>
                    <span className="tx-amounts">
                      <span className={`tx-amount${incoming ? ' in' : ''}`}>{formatMoney(t.value, { signed: true })}</span>
                      {t.balanceAfter && <span className="tx-after">{formatMoney(t.balanceAfter)}</span>}
                    </span>
                  </button>
                  {open && (
                    <dl className="tx-details">
                      <div>
                        <dt>Transaction ID</dt>
                        <dd className="mono">{t.id}</dd>
                      </div>
                      <div>
                        <dt>Counterparty account</dt>
                        <dd className="mono">
                          {t.counterparty.accountId ? `${t.counterparty.bankId ?? '?'} / ${t.counterparty.accountId}` : '—'}
                        </dd>
                      </div>
                      <div>
                        <dt>Posted</dt>
                        <dd>{formatDateTime(t.postedAt)}</dd>
                      </div>
                      <div>
                        <dt>Completed</dt>
                        <dd>{formatDateTime(t.completedAt)}</dd>
                      </div>
                      <div>
                        <dt>Type</dt>
                        <dd>{t.type ?? '—'}</dd>
                      </div>
                      <div>
                        <dt>Balance after</dt>
                        <dd>{formatMoney(t.balanceAfter)}</dd>
                      </div>
                      {tokenFor?.(t.id) && onViewToken && (
                        <div>
                          <dt>Authorization</dt>
                          <dd>
                            <button type="button" className="link-btn" onClick={() => onViewToken(tokenFor(t.id)!)}>
                              View signed token
                            </button>
                          </dd>
                        </div>
                      )}
                    </dl>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}
