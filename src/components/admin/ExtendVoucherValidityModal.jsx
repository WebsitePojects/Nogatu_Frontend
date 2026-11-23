import { useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { HiOutlineX } from 'react-icons/hi';
import api from '../../api';

const MAX_MONTHS = 6;
const REASON_MIN = 5;
const REASON_MAX = 500;

// One key per user intent. The modal is mounted only while open, so a fresh
// mount = a fresh intent; retries after a failed attempt reuse the same key.
function newIdempotencyKey() {
  return typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}-${Math.random().toString(36).slice(2, 12)}`;
}

const pad = (n) => String(n).padStart(2, '0');
const toYmd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// Accepts 'YYYY-MM-DD...' strings or ISO/Date values; returns a local Date at midnight or null.
function parseDay(value) {
  if (!value) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value));
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

// Mirrors the server rule: the clock that governs is the unused expiry until first use,
// the after-first-use expiry after. The server stays the authority on every rule below.
function getGoverningClock(voucher) {
  const used = Boolean(voucher?.firstUsedAt);
  return {
    clock: used ? 'used' : 'unused',
    label: used ? 'After-first-use expiry' : 'Unused voucher expiry',
    current: used ? voucher?.useExpiresAt : voucher?.expiryAt,
  };
}

export default function ExtendVoucherValidityModal({ voucher, voucherCode, onClose, onExtended }) {
  const keyRef = useRef(newIdempotencyKey());
  const [newExpiry, setNewExpiry] = useState('');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const clock = getGoverningClock(voucher);

  const { minDate, maxDate } = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const current = parseDay(clock.current);
    const floor = current && current > today ? current : today;
    const min = new Date(floor);
    min.setDate(min.getDate() + 1);
    const max = new Date(today);
    max.setMonth(max.getMonth() + MAX_MONTHS);
    return { minDate: toYmd(min), maxDate: toYmd(max) };
  }, [clock.current]);

  const trimmedReason = reason.trim();
  const dateOk = Boolean(newExpiry) && newExpiry >= minDate && newExpiry <= maxDate;
  const reasonOk = trimmedReason.length >= REASON_MIN && trimmedReason.length <= REASON_MAX;
  const canSubmit = dateOk && reasonOk && !submitting;

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;
    if (!dateOk) return setError(`Pick a date from ${minDate} to ${maxDate}.`);
    if (!reasonOk) return setError(`Reason must be ${REASON_MIN}-${REASON_MAX} characters.`);

    setSubmitting(true);
    setError('');
    try {
      // Same contract as postIdempotent, but with the per-intent key held in keyRef
      // (postIdempotent mints a new key on every call, which would turn a retry into a new intent).
      const res = await api.post(
        `/admin/voucher-management/${voucher.id}/extend-validity`,
        { newExpiry, reason: trimmedReason },
        { headers: { 'Idempotency-Key': keyRef.current } },
      );
      toast.success('Voucher validity extended');
      await onExtended?.(res.data?.data);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to extend voucher validity');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="portal-overlay fixed inset-0 z-[70] flex items-center justify-center p-4 overflow-y-auto">
      <form
        onSubmit={handleSubmit}
        className="portal-modal-panel w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-3xl p-5 sm:p-6 shadow-[0_28px_64px_rgba(15,23,42,0.22)] dark:shadow-[0_30px_70px_rgba(0,0,0,0.45)]"
        aria-labelledby="extend-validity-title"
      >
        <div className="flex items-center justify-between">
          <h2 id="extend-validity-title" className="portal-modal-title font-display text-xl">Extend Validity</h2>
          <button
            onClick={() => { if (!submitting) onClose(); }}
            disabled={submitting}
            className="portal-modal-muted hover:opacity-80 p-2 -mr-2 disabled:opacity-40"
            aria-label="Close modal"
            type="button"
          >
            <HiOutlineX className="size-5" />
          </button>
        </div>

        <p className="portal-modal-text mt-3 text-sm">
          Voucher <span className="portal-modal-title font-mono">{voucherCode}</span> for{' '}
          <span className="portal-modal-title">{voucher.username}</span>
          {voucher.fullName ? <span className="portal-modal-muted"> ({voucher.fullName})</span> : null}.
        </p>

        <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
          <div>
            <p className="portal-modal-muted text-xs uppercase tracking-wide mb-1">Clock extended</p>
            <p className="portal-modal-title">{clock.label}</p>
          </div>
          <div>
            <p className="portal-modal-muted text-xs uppercase tracking-wide mb-1">Current expiry</p>
            <p className="portal-modal-title">{clock.current || '-'}</p>
          </div>
        </div>

        <div className="mt-4">
          <label htmlFor="extend-validity-date" className="portal-modal-muted block text-xs font-medium mb-1.5">
            New expiry date <span className="portal-danger-text">*</span>
          </label>
          <input
            id="extend-validity-date"
            type="date"
            value={newExpiry}
            min={minDate}
            max={maxDate}
            onChange={(event) => setNewExpiry(event.target.value)}
            disabled={submitting}
            required
            className="w-full px-3 py-2.5 rounded-2xl text-sm portal-modal-title outline-none bg-[var(--portal-soft-bg)] border border-[var(--portal-soft-border)]"
          />
          <p className="portal-modal-muted text-xs mt-1">Allowed: {minDate} to {maxDate} (up to {MAX_MONTHS} months from today).</p>
        </div>

        <div className="mt-4">
          <label htmlFor="extend-validity-reason" className="portal-modal-muted block text-xs font-medium mb-1.5">
            Reason <span className="portal-danger-text">*</span>
          </label>
          <textarea
            id="extend-validity-reason"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            disabled={submitting}
            rows={3}
            maxLength={REASON_MAX}
            placeholder="Why is this voucher being extended?"
            className="w-full px-3 py-2 rounded-2xl text-sm portal-modal-title outline-none resize-none bg-[var(--portal-soft-bg)] border border-[var(--portal-soft-border)] placeholder:text-[color:var(--portal-modal-muted)]"
          />
          <p className="portal-modal-muted text-xs mt-1">{trimmedReason.length}/{REASON_MAX} (min {REASON_MIN})</p>
        </div>

        <p className="portal-modal-muted text-xs mt-4 leading-relaxed">
          Balance is not changed. The voucher becomes active again if it had expired.
        </p>

        {error && (
          <p className="portal-danger-text text-sm mt-3" role="alert">{error}</p>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <button
            onClick={onClose}
            disabled={submitting}
            className="portal-button portal-neutral-button text-xs px-3.5 py-2.5 disabled:opacity-40"
            type="button"
          >
            Cancel
          </button>
          <button
            disabled={!canSubmit}
            className="portal-button portal-gold-button text-xs px-4 py-2.5 font-semibold disabled:opacity-40"
            type="submit"
          >
            {submitting ? 'Extending…' : 'Extend validity'}
          </button>
        </div>
      </form>
    </div>
  );
}
