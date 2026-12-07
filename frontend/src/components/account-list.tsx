import { accountKey, formatMoney, maskNumber } from '../format';
import type { Account } from '../types';

interface Props {
  accounts: Account[] | null;
  selectedKey: string | null;
  onSelect: (key: string) => void;
}

export function AccountList({ accounts, selectedKey, onSelect }: Props) {
  return (
    <nav className="account-list" aria-label="Accounts">
      <h2 className="section-title">Accounts</h2>
      {accounts === null &&
        [0, 1].map((i) => (
          <div key={i} className="account-item skeleton-block">
            <span className="skeleton" style={{ width: '60%' }} />
            <span className="skeleton" style={{ width: '40%' }} />
          </div>
        ))}
      {accounts?.length === 0 && (
        <p className="muted small">No accounts for this user yet. See section 4b of the OBP sandbox guide.</p>
      )}
      {accounts?.map((a) => {
        const key = accountKey(a);
        const active = key === selectedKey;
        return (
          <button
            key={key}
            type="button"
            className={`account-item${active ? ' active' : ''}`}
            aria-current={active ? 'true' : undefined}
            onClick={() => onSelect(key)}
          >
            <span className="account-item-top">
              <span className="account-label">{a.label}</span>
              {a.type && <span className="tag">{a.type}</span>}
            </span>
            <span className="account-balance">{formatMoney(a.balance)}</span>
            <span className="account-meta">
              {maskNumber(a.number) || a.id} · {a.bankId}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
