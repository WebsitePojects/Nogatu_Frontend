import { useState } from 'react';
import { Link } from 'react-router-dom';
import { HiOutlineCalendar, HiOutlineX } from 'react-icons/hi';

// Shown when an admin extends a member's voucher (Sir Dino, 2026-11-23). The backend only
// sends extensions made in the last 30 days that still set the voucher's expiry, and never
// the admin's reason. "Dismiss" is remembered in this browser only; a later extension of the
// same voucher has a new date, so it shows again.
const DISMISSED_KEY = 'nogatu-voucher-extension-dismissed';
const PACKAGE_LABELS = { 10: 'Bronze', 20: 'Silver', 30: 'Gold', 40: 'Platinum', 50: 'Garnet', 60: 'Diamond' };

export const noticeKey = (n) => `${n.voucherId}:${n.newExpiry}`;
export const voucherCode = (id) => `VCH-${String(Number(id) || 0).padStart(6, '0')}`;

// 'YYYY-MM-DD' -> 'January 5, 2027', built from the parts so no timezone can shift the day.
export function formatNoticeDate(ymd) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || ''));
  if (!m) return String(ymd || '');
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
    .toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
}

function readDismissed() {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(DISMISSED_KEY) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeDismissed(keys) {
  try {
    window.localStorage.setItem(DISMISSED_KEY, JSON.stringify(keys.slice(-50)));
  } catch {
    // Storage blocked (private window): the notice simply shows again next visit.
  }
}

/**
 * notices: [{ voucherId, newExpiry, packageType?, voucherAmount? }]
 * showLink: render a "View vouchers" link (dashboard).
 */
export default function VoucherExtensionNotice({ notices = [], showLink = false }) {
  const [dismissed, setDismissed] = useState(readDismissed);
  const visible = notices.filter((n) => n && n.voucherId && n.newExpiry && !dismissed.includes(noticeKey(n)));
  if (visible.length === 0) return null;

  const dismissAll = () => {
    const next = [...new Set([...dismissed, ...visible.map(noticeKey)])];
    writeDismissed(next);
    setDismissed(next);
  };

  return (
    <div role="status" className="portal-info-box rounded-2xl p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <div
          className="size-10 rounded-xl flex items-center justify-center flex-shrink-0"
          style={{ background: 'rgba(212,175,55,0.14)', border: '1px solid rgba(212,175,55,0.28)' }}
          aria-hidden="true"
        >
          <HiOutlineCalendar className="size-5 portal-gold-text" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="portal-card-title font-semibold text-sm sm:text-base">
            {visible.length === 1 ? 'Your voucher validity was extended' : 'Your vouchers’ validity was extended'}
          </p>
          <ul className="mt-1 space-y-1">
            {visible.map((n) => {
              const pkg = PACKAGE_LABELS[n.packageType];
              return (
                <li key={noticeKey(n)} className="portal-card-text text-sm leading-6">
                  {pkg ? `${pkg} voucher ` : 'Voucher '}
                  <span className="font-mono text-xs">{voucherCode(n.voucherId)}</span>
                  {' '}is now valid until{' '}
                  <span className="portal-gold-text font-semibold">{formatNoticeDate(n.newExpiry)}</span>.
                </li>
              );
            })}
          </ul>
          {showLink && (
            <Link to="/vouchers" className="inline-flex items-center mt-2 min-h-[44px] text-sm font-semibold portal-gold-text underline-offset-4 hover:underline">
              View vouchers
            </Link>
          )}
        </div>
        <button
          type="button"
          onClick={dismissAll}
          aria-label="Dismiss voucher extension notice"
          className="portal-close-button size-11 rounded-xl flex items-center justify-center flex-shrink-0 cursor-pointer"
        >
          <HiOutlineX className="size-5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
