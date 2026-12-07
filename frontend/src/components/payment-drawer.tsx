import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { api, ApiError } from '../api';
import { accountKey, formatMoney, refKey, toRef } from '../format';
import type { Account, AccountRef, BackendStatus, Bank, Payee, PaymentRequest } from '../types';
import { AlertIcon, CheckIcon, CloseIcon, ShieldIcon } from './icons';

type Step = 'form' | 'review' | 'otp' | 'done' | 'failed';

interface Props {
  accounts: Account[];
  initialFromKey: string;
  recentPayees: Payee[];
  backend: BackendStatus['backend'] | undefined;
  /** When set, the drawer opens straight on the OTP step for this pending request. */
  pending?: PaymentRequest;
  payeeName: (ref: AccountRef | null) => string;
  onClose: () => void;
  onChanged: () => void;
  /** Opens the token panel on this payment's signed authorization. */
  onViewToken?: (requestId: string) => void;
}

const AMOUNT_RE = /^\d{1,9}(\.\d{1,2})?$/;
/** Same rule as the backend's ID check (OBP bank and account IDs). */
const ID_RE = /^[A-Za-z0-9._:@-]{1,128}$/;

export function PaymentDrawer({
  accounts,
  initialFromKey,
  recentPayees,
  backend,
  pending,
  payeeName,
  onClose,
  onChanged,
  onViewToken,
}: Props) {
  const [step, setStep] = useState<Step>(pending ? 'otp' : 'form');
  const [fromKey, setFromKey] = useState(pending ? refKey(pending.from) : initialFromKey);
  const [mode, setMode] = useState<'saved' | 'new'>('saved');
  const [payeeKey, setPayeeKey] = useState('');
  const [newBankId, setNewBankId] = useState('');
  const [newAccountId, setNewAccountId] = useState('');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [touched, setTouched] = useState(false);

  const [request, setRequest] = useState<PaymentRequest | null>(pending ?? null);
  const [otp, setOtp] = useState('');
  const [attemptsLeft, setAttemptsLeft] = useState(pending?.challenge?.allowedAttempts ?? 3);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [banks, setBanks] = useState<Bank[] | null>(null);

  const firstFieldRef = useRef<HTMLSelectElement | HTMLInputElement | null>(null);
  const from = accounts.find((a) => accountKey(a) === fromKey) ?? accounts[0];
  const currency = from?.balance?.currency ?? 'EUR';

  const payees = useMemo<Payee[]>(() => {
    const own: Payee[] = accounts
      .filter((a) => accountKey(a) !== fromKey)
      .map((a) => ({ key: accountKey(a), name: a.label, bankId: a.bankId, accountId: a.id, kind: 'own' }));
    return [...own, ...recentPayees.filter((p) => p.key !== fromKey && !own.some((o) => o.key === p.key))];
  }, [accounts, recentPayees, fromKey]);

  useEffect(() => {
    if (mode === 'saved' && payees.length === 0) setMode('new');
  }, [mode, payees.length]);

  useEffect(() => {
    if (mode !== 'new' || banks !== null) return;
    api.banks().then(setBanks, () => setBanks([]));
  }, [mode, banks]);

  useEffect(() => {
    firstFieldRef.current?.focus();
  }, [step]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  // ---- form validation -----------------------------------------------------

  const normalizedAmount = amount.trim().replace(',', '.');
  const to: (AccountRef & { name: string }) | null =
    mode === 'saved'
      ? (() => {
          const p = payees.find((x) => x.key === payeeKey);
          return p ? { bankId: p.bankId, accountId: p.accountId, name: p.name } : null;
        })()
      : newBankId.trim() && newAccountId.trim()
        ? { bankId: newBankId.trim(), accountId: newAccountId.trim(), name: newAccountId.trim() }
        : null;

  const errors: Partial<Record<'to' | 'amount', string>> = {};
  if (!to) errors.to = mode === 'saved' ? 'Choose who to pay' : 'Choose a bank and enter the account ID';
  else if (!ID_RE.test(to.bankId)) errors.to = 'Bank must be a bank ID (e.g. test-bank), not a name';
  else if (!ID_RE.test(to.accountId)) errors.to = 'Account ID can only contain letters, digits and . _ - : @ (no spaces)';
  else if (from && refKey(to) === accountKey(from)) errors.to = 'You cannot pay the same account';
  if (!AMOUNT_RE.test(normalizedAmount) || Number(normalizedAmount) <= 0) errors.amount = 'Enter an amount greater than 0';
  else if (from?.balance && Number(normalizedAmount) > Number(from.balance.amount)) errors.amount = 'Amount exceeds the available balance';
  const valid = Object.keys(errors).length === 0;

  function goToReview(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (valid) {
      setError(null);
      setStep('review');
    }
  }

  // ---- actions -------------------------------------------------------------

  function applyResult(result: PaymentRequest) {
    setRequest(result);
    setOtp('');
    if (result.status === 'COMPLETED') setStep('done');
    else if (result.challenge) {
      setAttemptsLeft(result.challenge.allowedAttempts);
      setStep('otp');
    } else if (result.status === 'FAILED') {
      setError('The bank rejected this payment.');
      setStep('failed');
    } else setStep('done');
  }

  async function send() {
    if (!from || !to) return;
    setBusy(true);
    setError(null);
    try {
      const result = await api.createPayment(toRef(from), {
        toBankId: to.bankId,
        toAccountId: to.accountId,
        amount: normalizedAmount,
        currency,
        description: description.trim(),
      });
      applyResult(result);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Payment failed');
    } finally {
      setBusy(false);
      onChanged();
    }
  }

  async function confirmOtp(e: FormEvent) {
    e.preventDefault();
    if (!request?.challenge || !otp.trim()) return;
    setBusy(true);
    setError(null);
    try {
      applyResult(await api.answerChallenge(request.from, request.id, request.challenge.id, otp.trim()));
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Could not verify the code';
      const left = attemptsLeft - 1;
      setAttemptsLeft(left);
      setOtp('');
      setError(message);
      if (left <= 0 || /no attempts|FAILED/i.test(message)) setStep('failed');
    } finally {
      setBusy(false);
      onChanged();
    }
  }

  // ---- render --------------------------------------------------------------

  const toName = request ? payeeName(request.to) : to?.name ?? '';
  const shownAmount = request ? request.value : { currency, amount: normalizedAmount || '0' };
  const titles: Record<Step, string> = {
    form: 'Send money',
    review: 'Review payment',
    otp: 'Confirm payment',
    done: 'Payment sent',
    failed: 'Payment not sent',
  };

  return (
    <div className="drawer-root" role="presentation">
      <div className="drawer-backdrop" onClick={() => !busy && onClose()} />
      <aside className="drawer" role="dialog" aria-modal="true" aria-labelledby="drawer-title">
        <header className="drawer-head">
          <h2 id="drawer-title">{titles[step]}</h2>
          <button type="button" className="icon-btn" onClick={onClose} disabled={busy} aria-label="Close">
            <CloseIcon />
          </button>
        </header>

        {(step === 'form' || step === 'review') && (
          <ol className="steps" aria-label="Progress">
            <li className={step === 'form' ? 'on' : 'done'}>Details</li>
            <li className={step === 'review' ? 'on' : ''}>Review</li>
            <li>Confirm</li>
          </ol>
        )}

        {step === 'form' && from && (
          <form className="drawer-body" onSubmit={goToReview} noValidate>
            <label className="field">
              <span className="field-label">From</span>
              <select
                ref={(el) => {
                  firstFieldRef.current = el;
                }}
                value={fromKey}
                onChange={(e) => {
                  setFromKey(e.target.value);
                  setPayeeKey('');
                }}
              >
                {accounts.map((a) => (
                  <option key={accountKey(a)} value={accountKey(a)}>
                    {a.label} · {formatMoney(a.balance)}
                  </option>
                ))}
              </select>
            </label>

            <fieldset className="field">
              <legend className="field-label">To</legend>
              <div className="segmented full" role="group">
                <button type="button" className={mode === 'saved' ? 'on' : ''} onClick={() => setMode('saved')} disabled={payees.length === 0}>
                  Saved payees
                </button>
                <button type="button" className={mode === 'new' ? 'on' : ''} onClick={() => setMode('new')}>
                  New payee
                </button>
              </div>

              {mode === 'saved' ? (
                <div className="payee-grid" role="radiogroup" aria-label="Payees">
                  {payees.map((p) => (
                    <button
                      key={p.key}
                      type="button"
                      role="radio"
                      aria-checked={payeeKey === p.key}
                      className={`payee${payeeKey === p.key ? ' on' : ''}`}
                      onClick={() => setPayeeKey(p.key)}
                    >
                      <span className="payee-name">{p.name}</span>
                      <span className="payee-meta">{p.kind === 'own' ? 'Your account' : p.bankId}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="new-payee">
                  <label className="field compact">
                    <span className="field-hint">Bank</span>
                    {banks && banks.length > 0 ? (
                      <select value={newBankId} onChange={(e) => setNewBankId(e.target.value)}>
                        <option value="">Choose a bank</option>
                        {[...banks]
                          .sort((a, b) => a.name.localeCompare(b.name))
                          .map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.name === b.id ? b.id : `${b.name} (${b.id})`}
                            </option>
                          ))}
                      </select>
                    ) : (
                      // Bank list unavailable: fall back to typing the bank ID.
                      <input
                        value={newBankId}
                        onChange={(e) => setNewBankId(e.target.value)}
                        placeholder={banks === null ? 'Loading banks…' : 'Bank ID, e.g. test-bank'}
                        disabled={banks === null}
                        autoComplete="off"
                      />
                    )}
                  </label>
                  <label className="field compact">
                    <span className="field-hint">Account ID</span>
                    <input
                      value={newAccountId}
                      onChange={(e) => setNewAccountId(e.target.value)}
                      placeholder="e.g. giulia-savings"
                      autoComplete="off"
                      spellCheck={false}
                    />
                  </label>
                </div>
              )}
              {touched && errors.to && <span className="field-error">{errors.to}</span>}
            </fieldset>

            <label className="field">
              <span className="field-label">Amount</span>
              <span className="amount-input">
                <input
                  inputMode="decimal"
                  placeholder="0.00"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  aria-invalid={touched && !!errors.amount}
                />
                <span className="amount-currency">{currency}</span>
              </span>
              <span className="field-hint">Available: {formatMoney(from.balance)}</span>
              {touched && errors.amount && <span className="field-error">{errors.amount}</span>}
            </label>

            <label className="field">
              <span className="field-label">
                Description <span className="muted">(optional)</span>
              </span>
              <input value={description} onChange={(e) => setDescription(e.target.value)} maxLength={140} placeholder="What's it for?" />
            </label>

            <div className="drawer-actions">
              <button type="button" className="btn btn-ghost" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                Continue
              </button>
            </div>
          </form>
        )}

        {step === 'review' && from && to && (
          <div className="drawer-body">
            <div className="review-hero">
              <span className="review-amount">{formatMoney(shownAmount)}</span>
              <span className="muted">to {to.name}</span>
            </div>
            <dl className="review-list">
              <div>
                <dt>From</dt>
                <dd>
                  {from.label}
                  <span className="mono muted">{from.bankId} / {from.id}</span>
                </dd>
              </div>
              <div>
                <dt>To</dt>
                <dd>
                  {to.name}
                  <span className="mono muted">{to.bankId} / {to.accountId}</span>
                </dd>
              </div>
              <div>
                <dt>Description</dt>
                <dd>{description.trim() || 'Payment'}</dd>
              </div>
              <div>
                <dt>Method</dt>
                <dd>SANDBOX_TAN transfer · {backend === 'mock' ? 'mock bank' : 'Open Bank Project sandbox'}</dd>
              </div>
            </dl>
            <p className="notice">
              <ShieldIcon size={16} /> Larger payments may ask for a one-time code before they go through.
            </p>
            {error && <ErrorNote message={error} />}
            <div className="drawer-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setStep('form')} disabled={busy}>
                Back
              </button>
              <button type="button" className="btn btn-primary" onClick={send} disabled={busy}>
                {busy ? <span className="loader" /> : null}
                {busy ? 'Sending…' : `Send ${formatMoney(shownAmount)}`}
              </button>
            </div>
          </div>
        )}

        {step === 'otp' && request && (
          <form className="drawer-body" onSubmit={confirmOtp}>
            <div className="otp-hero">
              <span className="otp-icon">
                <ShieldIcon size={26} />
              </span>
              <p>
                Your bank needs a one-time code to send <strong>{formatMoney(request.value)}</strong> to <strong>{toName}</strong>.
              </p>
            </div>
            <label className="field">
              <span className="field-label">One-time code</span>
              <input
                ref={(el) => {
                  firstFieldRef.current = el;
                }}
                className="otp-input"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={8}
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                placeholder="•••"
              />
              <span className="field-hint">
                Sandbox code: <code>123</code> · {attemptsLeft} attempt{attemptsLeft === 1 ? '' : 's'} left
              </span>
            </label>
            {error && <ErrorNote message={error} />}
            <div className="drawer-actions">
              <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
                Later
              </button>
              <button type="submit" className="btn btn-primary" disabled={busy || !otp.trim()}>
                {busy ? <span className="loader" /> : null}
                {busy ? 'Verifying…' : 'Confirm payment'}
              </button>
            </div>
          </form>
        )}

        {step === 'done' && request && (
          <div className="drawer-body result">
            <span className={`result-icon ${request.status === 'COMPLETED' ? 'ok' : 'wait'}`}>
              <CheckIcon size={30} />
            </span>
            <p className="result-amount">{formatMoney(request.value)}</p>
            <p className="muted">
              {request.status === 'COMPLETED' ? 'sent to' : `${request.status.toLowerCase()} for`} {toName}
            </p>
            <dl className="review-list">
              <div>
                <dt>Status</dt>
                <dd>
                  <span className={`status status-${request.status.toLowerCase()}`}>{request.status}</span>
                </dd>
              </div>
              <div>
                <dt>Request ID</dt>
                <dd className="mono">{request.id}</dd>
              </div>
              {request.transactionIds.length > 0 && (
                <div>
                  <dt>Transaction ID</dt>
                  <dd className="mono">{request.transactionIds.join(', ')}</dd>
                </div>
              )}
            </dl>
            <div className="drawer-actions">
              {onViewToken && request.status === 'COMPLETED' && (
                <button type="button" className="btn btn-ghost" onClick={() => onViewToken(request.id)}>
                  View signed token
                </button>
              )}
              <button type="button" className="btn btn-primary wide" onClick={onClose}>
                Done
              </button>
            </div>
          </div>
        )}

        {step === 'failed' && (
          <div className="drawer-body result">
            <span className="result-icon bad">
              <CloseIcon size={30} />
            </span>
            <p className="result-amount">{formatMoney(shownAmount)}</p>
            <p className="muted">was not sent{toName ? ` to ${toName}` : ''}</p>
            {error && <ErrorNote message={error} />}
            <div className="drawer-actions">
              <button type="button" className="btn btn-primary wide" onClick={onClose}>
                Close
              </button>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}

function ErrorNote({ message }: { message: string }) {
  return (
    <p className="error-note" role="alert">
      <AlertIcon size={16} /> <span>{message}</span>
    </p>
  );
}
