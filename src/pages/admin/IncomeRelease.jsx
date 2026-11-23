import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import api from '../../api';
import IncomePerCodePanel from '../../components/admin/IncomePerCodePanel';

const DASH = '—';
const PACKAGE_NAMES = { 10: 'Bronze', 20: 'Silver', 30: 'Gold', 40: 'Platinum', 50: 'Garnet', 60: 'Diamond' };
const PACKAGE_CODES = Object.keys(PACKAGE_NAMES);
const DEFAULT_RANGE_MONTHS = 6;

const isNum = (n) => typeof n === 'number' && Number.isFinite(n);
const peso = (n) => (isNum(n)
  ? `₱${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  : DASH);
const int = (n) => (isNum(n) ? n.toLocaleString('en-US', { maximumFractionDigits: 0 }) : DASH);
// payoutRatio is assumed to be a fraction (0.35 = 35%).
const pct = (n) => (isNum(n) ? `${(n * 100).toLocaleString('en-US', { maximumFractionDigits: 1 })}%` : DASH);

function manilaMonth(offset = 0) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit' })
    .formatToParts(new Date());
  const y = Number(parts.find((p) => p.type === 'year').value);
  const m = Number(parts.find((p) => p.type === 'month').value) - 1 + offset;
  const d = new Date(Date.UTC(y, m, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function monthLabel(ym) {
  const match = /^(\d{4})-(\d{2})$/.exec(String(ym || ''));
  if (!match) return DASH;
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1))
    .toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
}

// Flattens one month (or the totals block) into display fields; every read is defensive.
function summarize(row) {
  const byType = row?.income?.byType || {};
  const amt = (key) => byType[key]?.amount;
  return {
    registrations: row?.codes?.registrations?.total,
    upgrades: row?.codes?.upgrades?.total,
    repurchases: row?.codes?.repurchases?.total,
    dr: amt('directReferral'),
    smb: amt('smb'),
    leadership: amt('leadership'),
    unilevel: amt('unilevel'),
    hiFive: amt('hiFive'),
    ranking: amt('ranking'),
    total: row?.income?.total,
    perRegistration: row?.averages?.incomePerRegistration,
    perEarner: row?.averages?.incomePerEarner,
    payoutRatio: row?.averages?.payoutRatio,
  };
}

const COLUMNS = [
  { key: 'registrations', label: 'Registrations', fmt: int },
  { key: 'upgrades', label: 'Upgrades', fmt: int },
  { key: 'repurchases', label: 'Repurchases', fmt: int },
  { key: 'dr', label: 'Direct Ref.', fmt: peso },
  { key: 'smb', label: 'SMB', fmt: peso },
  { key: 'leadership', label: 'Leadership', fmt: peso },
  { key: 'unilevel', label: 'Unilevel', fmt: peso },
  { key: 'hiFive', label: 'Hi-Five', fmt: peso },
  { key: 'ranking', label: 'Ranking', fmt: peso },
  { key: 'total', label: 'Total', fmt: peso, strong: true },
  { key: 'perRegistration', label: 'Income / Reg.', fmt: peso },
];

function Kpi({ label, value, hint }) {
  return (
    <div className="glass-card rounded-2xl p-5">
      <p className="text-[13px] font-medium portal-card-muted">{label}</p>
      <p className="text-2xl sm:text-[1.65rem] font-bold portal-card-title mt-1 tabular-nums break-words">{value}</p>
      {hint && <p className="text-xs portal-card-muted mt-1">{hint}</p>}
    </div>
  );
}

export default function IncomeRelease() {
  const [from, setFrom] = useState(() => manilaMonth(-(DEFAULT_RANGE_MONTHS - 1)));
  const [to, setTo] = useState(() => manilaMonth(0));
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState('');
  const exportingRef = useRef(false);
  const requestSeq = useRef(0);

  const rangeInvalid = !from || !to || from > to;

  const load = useCallback(async (f, t) => {
    const seq = ++requestSeq.current;
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/admin/reports/income-release', { params: { from: f, to: t } });
      if (seq !== requestSeq.current) return;
      const payload = res.data?.data || null;
      setData(payload);
      const months = Array.isArray(payload?.months) ? payload.months : [];
      setSelectedMonth((current) => (months.some((m) => m.month === current) ? current : (months[months.length - 1]?.month || '')));
    } catch (err) {
      if (seq !== requestSeq.current) return;
      setData(null);
      setError(err.response?.data?.error || 'Failed to load the income release report.');
    } finally {
      if (seq === requestSeq.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(manilaMonth(-(DEFAULT_RANGE_MONTHS - 1)), manilaMonth(0));
  }, [load]);

  async function downloadExcel() {
    if (exportingRef.current || rangeInvalid) return;
    exportingRef.current = true;
    setExporting(true);
    try {
      const res = await api.get('/admin/reports/income-release', {
        params: { from, to, format: 'xlsx' },
        responseType: 'blob',
      });
      const url = URL.createObjectURL(res.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = `income-release_${from}_to_${to}.xlsx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch {
      toast.error('Failed to download the Excel report.');
    } finally {
      exportingRef.current = false;
      setExporting(false);
    }
  }

  const months = useMemo(() => (Array.isArray(data?.months) ? data.months : []), [data]);
  const totals = useMemo(() => summarize(data?.totals), [data]);
  const monthRows = useMemo(() => months.map((m) => ({ month: m.month, ...summarize(m) })), [months]);
  const selected = months.find((m) => m.month === selectedMonth);
  const distribution = selected?.smbDistribution?.byPackage || {};
  const hasDistribution = PACKAGE_CODES.some((code) => distribution[code]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl md:text-3xl font-bold portal-page-title">Income Release</h1>
        <p className="text-sm portal-card-muted mt-1">
          Income the system released month by month, and the codes that triggered it.
        </p>
      </div>

      <div className="glass-card rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[150px] flex-1 sm:flex-none">
            <label className="label" htmlFor="ir-from">From month</label>
            <input
              id="ir-from"
              type="month"
              value={from}
              max={to || undefined}
              onChange={(e) => setFrom(e.target.value)}
              className="glass-input rounded-xl px-4 py-2.5 text-sm mt-1.5 w-full"
            />
          </div>
          <div className="min-w-[150px] flex-1 sm:flex-none">
            <label className="label" htmlFor="ir-to">To month</label>
            <input
              id="ir-to"
              type="month"
              value={to}
              min={from || undefined}
              onChange={(e) => setTo(e.target.value)}
              className="glass-input rounded-xl px-4 py-2.5 text-sm mt-1.5 w-full"
            />
          </div>
          <button
            type="button"
            onClick={() => load(from, to)}
            disabled={loading || rangeInvalid}
            className="gold-btn rounded-xl py-2.5 px-5 text-sm min-h-[44px] disabled:opacity-50"
          >
            {loading ? 'Loading…' : 'Load'}
          </button>
          <button
            type="button"
            onClick={downloadExcel}
            disabled={exporting || rangeInvalid}
            className="portal-neutral-button rounded-xl py-2.5 px-5 text-sm font-medium min-h-[44px] disabled:opacity-50"
          >
            {exporting ? 'Preparing…' : 'Download Excel'}
          </button>
        </div>
        {rangeInvalid && (
          <p className="text-xs portal-danger-text mt-2" role="alert">Pick a valid range: the From month must not be after the To month.</p>
        )}
      </div>

      <p className="portal-info-box rounded-xl px-4 py-3 text-xs sm:text-sm leading-relaxed">
        Income = credits written to member wallets (payout history). Ranking cash is handed over physically and is usually 0 here. CD codes are credit, not cash.
      </p>

      {loading && !data && (
        <div className="flex justify-center py-16">
          <div
            className="size-10 border-4 rounded-full animate-spin"
            style={{ borderColor: 'rgba(100,116,139,0.25)', borderTopColor: 'rgba(59,130,246,0.75)' }}
          />
        </div>
      )}

      {error && !loading && (
        <div className="glass-card rounded-2xl p-6 text-center space-y-3" role="alert">
          <p className="portal-danger-text text-sm font-medium">{error}</p>
          <button type="button" onClick={() => load(from, to)} className="portal-neutral-button rounded-xl py-2 px-5 text-sm min-h-[44px]">
            Try again
          </button>
        </div>
      )}

      {!error && data && months.length === 0 && !loading && (
        <div className="glass-card rounded-2xl p-8 text-center">
          <p className="text-sm portal-card-muted">No data for {monthLabel(from)} to {monthLabel(to)}.</p>
        </div>
      )}

      {!error && data && months.length > 0 && (
        <div className={`space-y-6 ${loading ? 'opacity-60' : ''}`} aria-busy={loading}>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <Kpi label="Total income released" value={peso(totals.total)} hint={`${monthLabel(from)} to ${monthLabel(to)}`} />
            <Kpi label="Registrations" value={int(totals.registrations)} hint={`Upgrades ${int(totals.upgrades)} · Repurchases ${int(totals.repurchases)}`} />
            <Kpi label="Payout ratio" value={pct(totals.payoutRatio)} hint="Income vs. package value registered" />
            <Kpi label="Income per registration" value={peso(totals.perRegistration)} hint={`Per earner ${peso(totals.perEarner)}`} />
          </div>

          {/* Month-by-month: 13 columns only fit from 1600px (measured); laptops and phones get cards */}
          <section className="space-y-3">
            <h2 className="text-lg font-semibold portal-card-title">Month by month</h2>

            <div className="hidden min-[1600px]:block glass-card rounded-2xl overflow-x-auto">
              <table className="w-full text-sm tabular-nums">
                <thead>
                  <tr className="portal-row-divider border-b text-left">
                    <th scope="col" className="p-3 font-semibold portal-card-muted whitespace-nowrap">Month</th>
                    {COLUMNS.map((c) => (
                      <th key={c.key} scope="col" className="px-2 py-3 font-semibold portal-card-muted text-right whitespace-nowrap">{c.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {monthRows.map((row, i) => (
                    <tr key={row.month} className={`portal-row-divider border-b ${i % 2 ? 'portal-zebra-row' : ''}`}>
                      <th scope="row" className="p-3 text-left font-medium portal-card-title whitespace-nowrap">{monthLabel(row.month)}</th>
                      {COLUMNS.map((c) => (
                        <td key={c.key} className={`px-2 py-3 text-right whitespace-nowrap ${c.strong ? 'font-bold portal-card-title' : 'portal-card-text'}`}>
                          {c.fmt(row[c.key])}
                        </td>
                      ))}
                    </tr>
                  ))}
                  <tr>
                    <th scope="row" className="p-3 text-left font-bold portal-gold-text">Total</th>
                    {COLUMNS.map((c) => (
                      <td key={c.key} className="px-2 py-3 text-right font-bold portal-card-title whitespace-nowrap">{c.fmt(totals[c.key])}</td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="min-[1600px]:hidden grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {[...monthRows, { month: null, ...totals }].map((row) => (
                <div key={row.month || 'total'} className="glass-card rounded-2xl p-4">
                  <div className="flex items-baseline justify-between gap-3 mb-3">
                    <h3 className={`font-semibold ${row.month ? 'portal-card-title' : 'portal-gold-text'}`}>{row.month ? monthLabel(row.month) : 'Range total'}</h3>
                    <p className="font-bold portal-card-title tabular-nums break-all text-right">{peso(row.total)}</p>
                  </div>
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:text-sm">
                    {COLUMNS.filter((c) => c.key !== 'total').map((c) => (
                      <div key={c.key} className="min-w-0">
                        <dt className="portal-card-muted">{c.label}</dt>
                        <dd className="portal-card-text tabular-nums break-words">{c.fmt(row[c.key])}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ))}
            </div>
          </section>

          {/* SMB distribution for the selected month */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold portal-card-title">SMB credits per member, by package</h2>
                <p className="text-xs portal-card-muted mt-0.5">How many Sales Match Bonus credits members of each package received in the month.</p>
              </div>
              <div className="min-w-[150px]">
                <label className="label" htmlFor="ir-month">Month</label>
                <select
                  id="ir-month"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="glass-input rounded-xl px-4 py-2.5 text-sm mt-1.5 w-full"
                >
                  {months.map((m) => (
                    <option key={m.month} value={m.month}>{monthLabel(m.month)}</option>
                  ))}
                </select>
              </div>
            </div>

            {hasDistribution ? (
              <div className="glass-card rounded-2xl overflow-x-auto">
                <table className="w-full text-xs sm:text-sm tabular-nums">
                  <thead>
                    <tr className="portal-row-divider border-b text-left">
                      <th scope="col" className="p-3 sm:px-4 font-semibold portal-card-muted">Package</th>
                      <th scope="col" className="px-2 sm:p-3 font-semibold portal-card-muted text-right">Members</th>
                      <th scope="col" className="px-2 sm:p-3 font-semibold portal-card-muted text-right">0</th>
                      <th scope="col" className="px-2 sm:p-3 font-semibold portal-card-muted text-right">1–2</th>
                      <th scope="col" className="px-2 sm:p-3 font-semibold portal-card-muted text-right">3–4</th>
                      <th scope="col" className="px-2 sm:p-3 font-semibold portal-card-muted text-right">5+</th>
                    </tr>
                  </thead>
                  <tbody>
                    {PACKAGE_CODES.map((code, i) => {
                      const d = distribution[code];
                      return (
                        <tr key={code} className={`portal-row-divider border-b last:border-b-0 ${i % 2 ? 'portal-zebra-row' : ''}`}>
                          <th scope="row" className="p-3 sm:px-4 text-left font-medium portal-card-title whitespace-nowrap">{PACKAGE_NAMES[code]}</th>
                          <td className="px-2 sm:p-3 text-right portal-card-title font-semibold">{int(d?.members)}</td>
                          <td className="px-2 sm:p-3 text-right portal-card-text">{int(d?.zero)}</td>
                          <td className="px-2 sm:p-3 text-right portal-card-text">{int(d?.oneToTwo)}</td>
                          <td className="px-2 sm:p-3 text-right portal-card-text">{int(d?.threeToFour)}</td>
                          <td className="px-2 sm:p-3 text-right portal-card-text">{int(d?.fivePlus)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="glass-card rounded-2xl p-6 text-center">
                <p className="text-sm portal-card-muted">No SMB distribution data for {monthLabel(selectedMonth)}.</p>
              </div>
            )}
          </section>
        </div>
      )}

      <IncomePerCodePanel from={from} to={to} rangeInvalid={rangeInvalid} />
    </div>
  );
}
