import { useRef, useState } from 'react';
import toast from 'react-hot-toast';
import api from '../../api';

const DASH = '—';
const isNum = (n) => typeof n === 'number' && Number.isFinite(n);
const peso = (n) => (isNum(n)
  ? `₱${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  : DASH);
const int = (n) => (isNum(n) ? n.toLocaleString('en-US', { maximumFractionDigits: 0 }) : DASH);

function monthLabel(ym) {
  const match = /^(\d{4})-(\d{2})$/.exec(String(ym || ''));
  if (!match) return DASH;
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1))
    .toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
}

const SUMMARY_COLUMNS = [
  { key: 'codes', label: 'Codes', fmt: int },
  { key: 'mix', label: 'PD / FS / CD', fmt: (v) => v },
  { key: 'dr', label: 'Direct Ref.', fmt: peso },
  { key: 'smb', label: 'SMB', fmt: peso },
  { key: 'leadership', label: 'Leadership', fmt: peso },
  { key: 'total', label: 'Total', fmt: peso, strong: true },
  { key: 'avgTotal', label: 'Avg / code', fmt: peso },
  { key: 'buckets', label: 'Codes by SMB matches (0 · 1–2 · 3–4 · 5+)', fmt: (v) => v, wide: true },
];

function shapeSummary(g) {
  const b = g.smbBuckets || {};
  return {
    ...g,
    mix: `${int(g.PD)} / ${int(g.FS)} / ${int(g.CD)}`,
    buckets: `${int(b['0'])} · ${int(b['1-2'])} · ${int(b['3-4'])} · ${int(b['5+'])}`,
  };
}

function errorMessage(err, fallback) {
  if (err?.response?.status === 429) return 'This report is already being built. Try again in a few seconds.';
  return err?.response?.data?.error || fallback;
}

/**
 * Income per activation code (Sir Dino item 8). Computed on request by the server from the live
 * engine rules, so it is loaded on demand, never on page open.
 */
export default function IncomePerCodePanel({ from, to, rangeInvalid }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [code, setCode] = useState('');
  const [exporting, setExporting] = useState(false);
  const busyRef = useRef(false);
  const exportingRef = useRef(false);

  const codeValid = code.trim() === '' || /^[A-Za-z0-9]{4,20}$/.test(code.trim());

  async function load() {
    if (busyRef.current || rangeInvalid || !codeValid) return;
    busyRef.current = true;
    setLoading(true);
    setError('');
    try {
      const params = { from, to };
      if (code.trim()) params.code = code.trim();
      const res = await api.get('/admin/reports/income-per-code', { params });
      setData(res.data?.data || null);
    } catch (err) {
      setData(null);
      setError(errorMessage(err, 'Failed to load income per code.'));
    } finally {
      busyRef.current = false;
      setLoading(false);
    }
  }

  async function downloadExcel() {
    if (exportingRef.current || rangeInvalid) return;
    exportingRef.current = true;
    setExporting(true);
    try {
      const res = await api.get('/admin/reports/income-per-code', {
        params: { from, to, format: 'xlsx' },
        responseType: 'blob',
      });
      const url = URL.createObjectURL(res.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = `income-per-code_${from}_to_${to}.xlsx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(errorMessage(err, 'Failed to download the Excel report.'));
    } finally {
      exportingRef.current = false;
      setExporting(false);
    }
  }

  const summary = Array.isArray(data?.summary) ? data.summary.map(shapeSummary) : [];
  const codeRows = Array.isArray(data?.codeRows) ? data.codeRows : [];
  const searched = data && code.trim();

  return (
    <section className="space-y-3" aria-labelledby="ipc-title">
      <div>
        <h2 id="ipc-title" className="text-lg font-semibold portal-card-title">Income per code</h2>
        <p className="text-xs portal-card-muted mt-0.5">
          What each code encoded in {monthLabel(from)} to {monthLabel(to)} triggered: direct referral, SMB and leadership,
          worked out with the same rules the wallet uses. Hi-Five and unilevel are shown by month above.
        </p>
      </div>

      <div className="glass-card rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[180px] flex-1 sm:flex-none">
            <label className="label" htmlFor="ipc-code">Look up one code (optional)</label>
            <input
              id="ipc-code"
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              onKeyDown={(e) => { if (e.key === 'Enter') load(); }}
              placeholder="e.g. PDGO1234ABCD"
              autoComplete="off"
              aria-invalid={!codeValid}
              aria-describedby={!codeValid ? 'ipc-code-error' : undefined}
              className="glass-input rounded-xl px-4 py-2.5 text-sm mt-1.5 w-full font-mono"
            />
          </div>
          <button
            type="button"
            onClick={load}
            disabled={loading || rangeInvalid || !codeValid}
            className="gold-btn rounded-xl py-2.5 px-5 text-sm min-h-[44px] disabled:opacity-50"
          >
            {loading ? 'Working it out…' : 'Show income per code'}
          </button>
          <button
            type="button"
            onClick={downloadExcel}
            disabled={exporting || rangeInvalid}
            className="portal-neutral-button rounded-xl py-2.5 px-5 text-sm font-medium min-h-[44px] disabled:opacity-50"
          >
            {exporting ? 'Preparing…' : 'Download per-code Excel'}
          </button>
        </div>
        {!codeValid && (
          <p id="ipc-code-error" className="text-xs portal-danger-text mt-2" role="alert">A code is 4 to 20 letters or digits.</p>
        )}
      </div>

      {error && (
        <div className="glass-card rounded-2xl p-5 text-center" role="alert">
          <p className="portal-danger-text text-sm font-medium">{error}</p>
        </div>
      )}

      {data && (
        <div className={`space-y-4 ${loading ? 'opacity-60' : ''}`} aria-busy={loading}>
          {searched && (
            codeRows.length === 0 ? (
              <div className="glass-card rounded-2xl p-5 text-center">
                <p className="text-sm portal-card-muted">No code {code.trim()} was encoded in this range.</p>
              </div>
            ) : codeRows.map((row) => (
              <div key={`${row.kind}-${row.code}-${row.encodedAt}`} className="glass-card rounded-2xl p-4 sm:p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="font-semibold portal-card-title font-mono break-all">{row.code}</h3>
                  <p className="font-bold portal-card-title tabular-nums">{peso(row.total)}</p>
                </div>
                <p className="text-xs portal-card-muted mt-1">
                  {row.kind} · {row.packageName} {row.entryType} · {row.username} · sponsor {row.sponsor || DASH} · {row.encodedAt}
                </p>
                <dl className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-2 mt-3 text-xs sm:text-sm">
                  <div><dt className="portal-card-muted">Direct referral</dt><dd className="portal-card-text tabular-nums">{peso(row.dr)}</dd></div>
                  <div><dt className="portal-card-muted">SMB</dt><dd className="portal-card-text tabular-nums">{peso(row.smb)}</dd></div>
                  <div><dt className="portal-card-muted">Leadership</dt><dd className="portal-card-text tabular-nums">{peso(row.leadership)}</dd></div>
                  <div><dt className="portal-card-muted">Account today</dt><dd className="portal-card-text">{row.stateToday}</dd></div>
                  <div><dt className="portal-card-muted">SMB matches paid</dt><dd className="portal-card-text tabular-nums">{int(row.smbPaidMatches)}</dd></div>
                  <div><dt className="portal-card-muted">Uplines paid SMB</dt><dd className="portal-card-text tabular-nums">{int(row.smbUplinesPaid)}</dd></div>
                  <div><dt className="portal-card-muted">Matches blocked</dt><dd className="portal-card-text tabular-nums">{int(row.smbBlockedMatches)}</dd></div>
                  <div><dt className="portal-card-muted">Capped points</dt><dd className="portal-card-text tabular-nums">{int(row.smbCappedPoints)}</dd></div>
                </dl>
              </div>
            ))
          )}

          {summary.length === 0 ? (
            <div className="glass-card rounded-2xl p-6 text-center">
              <p className="text-sm portal-card-muted">No codes were encoded in this range.</p>
            </div>
          ) : (
            <>
              <div className="hidden min-[1400px]:block glass-card rounded-2xl overflow-x-auto">
                <table className="w-full text-sm tabular-nums">
                  <thead>
                    <tr className="portal-row-divider border-b text-left">
                      <th scope="col" className="p-3 font-semibold portal-card-muted whitespace-nowrap">Month</th>
                      <th scope="col" className="px-2 py-3 font-semibold portal-card-muted whitespace-nowrap">Package</th>
                      {SUMMARY_COLUMNS.map((c) => (
                        <th key={c.key} scope="col" className="px-2 py-3 font-semibold portal-card-muted text-right whitespace-nowrap">{c.label}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {summary.map((g, i) => (
                      <tr key={`${g.month}-${g.kind}-${g.packageType}`} className={`portal-row-divider border-b last:border-b-0 ${i % 2 ? 'portal-zebra-row' : ''}`}>
                        <th scope="row" className="p-3 text-left font-medium portal-card-title whitespace-nowrap">{monthLabel(g.month)}</th>
                        <td className="px-2 py-3 portal-card-text whitespace-nowrap">{g.packageName}{g.kind === 'Upgrade' ? ' upgrade' : ''}</td>
                        {SUMMARY_COLUMNS.map((c) => (
                          <td key={c.key} className={`px-2 py-3 text-right whitespace-nowrap ${c.strong ? 'font-bold portal-card-title' : 'portal-card-text'}`}>{c.fmt(g[c.key])}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="min-[1400px]:hidden grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {summary.map((g) => (
                  <div key={`${g.month}-${g.kind}-${g.packageType}`} className="glass-card rounded-2xl p-4">
                    <div className="flex items-baseline justify-between gap-3 mb-3">
                      <h3 className="font-semibold portal-card-title">
                        {monthLabel(g.month)} · {g.packageName}{g.kind === 'Upgrade' ? ' upgrade' : ''}
                      </h3>
                      <p className="font-bold portal-card-title tabular-nums break-all text-right">{peso(g.total)}</p>
                    </div>
                    <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:text-sm">
                      {SUMMARY_COLUMNS.filter((c) => c.key !== 'total').map((c) => (
                        <div key={c.key} className={`min-w-0 ${c.wide ? 'col-span-2' : ''}`}>
                          <dt className="portal-card-muted">{c.label}</dt>
                          <dd className="portal-card-text tabular-nums break-words">{c.fmt(g[c.key])}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                ))}
              </div>
            </>
          )}

          <p className="portal-info-box rounded-xl px-4 py-3 text-xs sm:text-sm leading-relaxed">
            SMB from one match is split half and half between the two codes that formed it, so the codes add up to
            what the uplines earned (check: difference {peso(data.check?.difference)}). FS and unpaid CD codes give no
            direct referral or SMB. A match is blocked when the upline has not yet sponsored a qualified direct.
          </p>
        </div>
      )}
    </section>
  );
}
