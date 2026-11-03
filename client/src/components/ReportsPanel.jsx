import { useEffect, useState } from 'react';
import { BarChart3, CalendarDays, Download, FileClock, LoaderCircle, RefreshCw, UsersRound } from 'lucide-react';
import { reportsApi } from '../services/reports.js';
import { branchApi } from '../services/branches.js';

const cardClass = 'rounded-2xl border border-slate-200/80 bg-white shadow-[0_2px_10px_rgba(15,23,42,0.025)] dark:border-white/10 dark:bg-[#0b0d0c]';
const fieldClass = 'h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 outline-none focus:border-forest-500 focus:ring-4 focus:ring-forest-500/10 dark:border-white/10 dark:bg-[#090a0a] dark:text-white dark:focus:border-forest-300';

function officeToday(timeZone) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function dateBefore(value, days) {
  const date = new Date(`${value}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

function Metric({ label, value, icon: Icon }) {
  return <article className={`${cardClass} p-4 sm:p-5`}><div className="flex items-center justify-between"><p className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</p><Icon size={16} className="text-forest-700 dark:text-forest-300" /></div><p className="mt-3 text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">{value}</p></article>;
}

export default function ReportsPanel({ user }) {
  const today = officeToday(user.office?.timeZone ?? 'UTC');
  const [from, setFrom] = useState(dateBefore(today, 29));
  const [to, setTo] = useState(today);
  const [branchId, setBranchId] = useState('');
  const [branches, setBranches] = useState([]);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    if (user.role !== 'PROPRIETOR') return undefined;
    const controller = new AbortController();
    branchApi.list(controller.signal).then(({ branches: items }) => setBranches(items)).catch(() => {});
    return () => controller.abort();
  }, [user.role]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError('');
    reportsApi.summary(from, to, branchId, controller.signal)
      .then(setResult)
      .catch((loadError) => { if (loadError.name !== 'AbortError') setError(loadError.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [from, to, branchId, refreshKey]);

  async function download(type) {
    setExporting(type); setError('');
    try {
      const file = await reportsApi.exportCsv(type, from, to, branchId);
      const url = URL.createObjectURL(file.blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = file.filename || `worklance-${type}.csv`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (downloadError) { setError(downloadError.message); }
    finally { setExporting(''); }
  }

  const report = result?.report;
  const maxCount = Math.max(1, ...(report?.attendance.byDate ?? []).map((item) => item.count));

  return <div className="mx-auto max-w-[1280px] space-y-5">
    <section className="relative overflow-hidden rounded-[22px] border border-forest-200/90 bg-gradient-to-r from-[#e8f1e5] via-[#faf8f1] to-[#f4e8dc] px-5 py-5 dark:border-white/10 dark:from-[#07100c] dark:via-[#080a09] dark:to-[#100a07] sm:px-7 sm:py-6"><div className="pointer-events-none absolute -right-10 -top-24 size-64 rounded-full border-[34px] border-white/40 dark:border-white/[0.025]" /><div className="relative flex flex-wrap items-end justify-between gap-4"><div><p className="text-[10px] font-bold uppercase tracking-[0.15em] text-forest-900 dark:text-forest-300">Phase 8 · Operational reporting</p><h2 className="mt-2 text-2xl font-semibold tracking-[-0.045em] text-slate-950 dark:text-white">A clear view of office operations</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600 dark:text-slate-300">Review attendance and leave activity for your office, then export a spreadsheet-ready CSV.</p></div><span className="rounded-xl border border-white/70 bg-white/70 px-3.5 py-2 text-[11px] font-semibold text-slate-700 dark:border-white/10 dark:bg-black/20 dark:text-slate-200">{result?.timeZone ?? user.office?.timeZone ?? 'Office time'}</span></div></section>
    {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700 dark:border-rose-300/15 dark:bg-rose-300/[0.06] dark:text-rose-200">{error}</p>}
    <section className={`${cardClass} flex flex-wrap items-end justify-between gap-4 p-4 sm:p-5`}><div className="flex flex-wrap gap-3"><label className="grid gap-1.5 text-[9px] font-bold tracking-wide text-slate-500 dark:text-slate-400">FROM<input className={fieldClass} type="date" value={from} max={to} onChange={(event) => setFrom(event.target.value)} /></label><label className="grid gap-1.5 text-[9px] font-bold tracking-wide text-slate-500 dark:text-slate-400">TO<input className={fieldClass} type="date" value={to} min={from} max={today} onChange={(event) => setTo(event.target.value)} /></label>{user.role === 'PROPRIETOR' && <label className="grid gap-1.5 text-[9px] font-bold tracking-wide text-slate-500 dark:text-slate-400">BRANCH<select className={fieldClass} value={branchId} onChange={(event) => setBranchId(event.target.value)}><option value="">All branches</option>{branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></label>}</div><div className="flex flex-wrap gap-2"><button type="button" disabled={loading} onClick={() => setRefreshKey((key) => key + 1)} className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-600 dark:border-white/10 dark:text-slate-300"><RefreshCw size={14} />Refresh</button><button type="button" disabled={Boolean(exporting)} onClick={() => download('attendance')} className="inline-flex h-10 items-center gap-2 rounded-xl bg-forest-900 px-3.5 text-xs font-semibold text-white disabled:opacity-50 dark:bg-forest-300 dark:text-[#10221f]">{exporting === 'attendance' ? <LoaderCircle size={14} className="animate-spin" /> : <Download size={14} />}Attendance CSV</button><button type="button" disabled={Boolean(exporting)} onClick={() => download('leave')} className="inline-flex h-10 items-center gap-2 rounded-xl border border-forest-200 px-3.5 text-xs font-semibold text-forest-900 disabled:opacity-50 dark:border-forest-300/20 dark:text-forest-200">{exporting === 'leave' ? <LoaderCircle size={14} className="animate-spin" /> : <Download size={14} />}Leave CSV</button></div></section>
    {loading && !result ? <section className={`${cardClass} flex items-center justify-center gap-2 py-16 text-sm text-slate-500 dark:text-slate-400`}><LoaderCircle size={16} className="animate-spin" />Loading office reports…</section> : report && <>
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><Metric label="Active people" value={report.employees.byStatus?.ACTIVE ?? 0} icon={UsersRound} /><Metric label="Attendance records" value={report.attendance.records} icon={BarChart3} /><Metric label="Leave requests" value={report.leave.requests} icon={FileClock} /><Metric label="Leave days requested" value={report.leave.days} icon={CalendarDays} /></section>
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.25fr)_minmax(290px,0.75fr)]"><section className={`${cardClass} p-5 sm:p-6`}><div className="flex items-start justify-between gap-3"><div><h3 className="text-sm font-semibold text-slate-900 dark:text-white">Attendance by office date</h3><p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">{result.range.from} through {result.range.to}</p></div><BarChart3 size={16} className="text-forest-700 dark:text-forest-300" /></div>{report.attendance.byDate.length ? <div className="mt-6 flex max-h-64 min-h-36 items-end gap-1.5 overflow-x-auto border-b border-slate-100 pb-2 dark:border-white/[0.08]">{report.attendance.byDate.map((item) => <div key={item.date} className="flex h-full min-w-5 flex-1 flex-col items-center justify-end gap-1.5"><span className="text-[8px] font-semibold text-slate-500 dark:text-slate-400">{item.count}</span><div className="w-full max-w-8 rounded-t bg-forest-700 dark:bg-forest-300" style={{ height: `${Math.max(5, (item.count / maxCount) * 82)}%` }} title={`${item.count} records · ${item.date}`} /><span className="text-[8px] text-slate-400">{item.date.slice(5)}</span></div>)}</div> : <p className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">No attendance records in this period.</p>}</section>
        <section className={`${cardClass} p-5 sm:p-6`}><div className="flex items-center justify-between"><div><h3 className="text-sm font-semibold text-slate-900 dark:text-white">Leave request status</h3><p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">Requests overlapping this period</p></div><FileClock size={16} className="text-forest-700 dark:text-forest-300" /></div><div className="mt-5 space-y-3">{Object.entries(report.leave.byStatus).map(([status, count]) => <div key={status} className="flex items-center gap-3"><span className="w-20 text-[10px] font-medium capitalize text-slate-500 dark:text-slate-400">{status.toLowerCase()}</span><div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-white/[0.06]"><div className={`h-full rounded-full ${status === 'PENDING' ? 'bg-amber-500' : status === 'APPROVED' ? 'bg-emerald-600 dark:bg-emerald-300' : status === 'DECLINED' ? 'bg-rose-500' : 'bg-slate-400'}`} style={{ width: `${report.leave.requests ? (count / report.leave.requests) * 100 : 0}%` }} /></div><span className="w-7 text-right text-[10px] font-semibold text-slate-800 dark:text-slate-200">{count}</span></div>)}</div><p className="mt-5 border-t border-slate-100 pt-4 text-[10px] text-slate-500 dark:border-white/[0.08] dark:text-slate-400">{report.attendance.uniquePeople} people have attendance records in this period.</p></section></div>
    </>}
  </div>;
}
