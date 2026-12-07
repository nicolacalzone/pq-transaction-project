import { formatDateTime, formatMoney } from '../format';
import type { PaymentRequest } from '../types';
import { LockIcon } from './icons';

interface Props {
  requests: PaymentRequest[];
  payeeName: (req: PaymentRequest) => string;
  onConfirm: (req: PaymentRequest) => void;
}

/** Transaction requests waiting for an OTP (status INITIATED with a challenge). */
export function PendingPayments({ requests, payeeName, onConfirm }: Props) {
  if (requests.length === 0) return null;
  return (
    <section className="panel pending" aria-label="Payments awaiting confirmation">
      <header className="panel-head">
        <h2 className="panel-title">
          <LockIcon size={16} /> Awaiting your confirmation
        </h2>
        <span className="count">{requests.length}</span>
      </header>
      <ul className="pending-list">
        {requests.map((r) => (
          <li key={r.id} className="pending-row">
            <span className="tx-main">
              <span className="tx-name">
                {formatMoney(r.value)} to {payeeName(r)}
              </span>
              <span className="tx-desc">
                {r.description || 'Payment'} · {formatDateTime(r.createdAt)}
              </span>
            </span>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => onConfirm(r)}>
              Confirm
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
