import { useEffect, useState } from 'react';
import { CalendarDays, Check, Clock3, FileClock, LoaderCircle, RefreshCw, Send, ShieldCheck, UserRound, UsersRound, X } from 'lucide-react';
import { leaveApi } from '../services/leave.js';
import { branchApi } from '../services/branches.js';

const cardClass = 'rounded-2xl border border-slate-200/80 bg-white shadow-[0_2px_10px_rgba(15,23,42,0.025)] dark:border-white/10 dark:bg-[#0b0d0c]';
const fieldClass = 'h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-forest-500 focus:ring-4 focus:ring-forest-500/10 dark:border-white/10 dark:bg-[#090a0a] dark:text-white dark:focus:border-forest-300 dark:focus:ring-forest-300/10';
const typeLabels = { ANNUAL: 'Annual leave', SICK: 'Sick leave', UNPAID: 'Unpaid leave', OTHER: 'Other' };
const statusStyles = {
  PENDING: 'bg-amber-50 text-amber-700 dark:bg-amber-300/10 dark:text-amber-200',
  APPROVED: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-300/10 dark:text-emerald-200',
  DECLINED: 'bg-rose-50 text-rose-700 dark:bg-rose-300/10 dark:text-rose-200',
  CANCELLED: 'bg-slate-100 text-slate-600 dark:bg-white/[0.07] dark:text-slate-300',
};

function formatDate(value) {
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${value.slice(0, 10)}T00:00:00Z`));
}

function StatusBadge({ status }) {
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-semibold ${statusStyles[status] ?? statusStyles.CANCELLED}`}>{status[0] + status.slice(1).toLowerCase()}</span>;
}

function BalanceCard({ balance }) {
  const title = typeLabels[balance.type];
  const percent = balance.allowance ? Math.min(100, Math.round((balance.used / balance.allowance) * 100)) : 0;
  return <article className={`${cardClass} p-5 sm:p-6`}>
    <div className="flex items-start justify-between gap-3"><div><p className="text-xs font-medium text-slate-500 dark:text-slate-400">{title} balance · {balance.year}</p><p className="mt-2 text-2xl font-semibold tracking-tight text-slate-950 dark:text-white">{balance.remaining}<span className="ml-1.5 text-xs font-medium text-slate-400">days left</span></p></div><span className="grid size-10 place-items-center rounded-xl bg-forest-50 text-forest-800 dark:bg-forest-300/10 dark:text-forest-200"><CalendarDays size={18} /></span></div>
    <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-white/[0.07]"><div className="h-full rounded-full bg-forest-700 dark:bg-forest-300" style={{ width: `${percent}%` }} /></div>
    <div className="mt-2.5 flex justify-between text-[10px] text-slate-500 dark:text-slate-400"><span>{balance.used} used · {balance.pending} pending</span><span>{balance.allowance} annual</span></div>
  </article>;
}

function RequestCard({ request, onCancel, busy }) {
  return <article className="grid gap-3 border-b border-slate-100 px-5 py-4 last:border-0 dark:border-white/[0.07] sm:grid-cols-[minmax(0,1.25fr)_minmax(120px,0.8fr)_auto] sm:items-center sm:px-6">
    <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><span className="text-xs font-semibold text-slate-900 dark:text-white">{typeLabels[request.type]}</span><StatusBadge status={request.status} /></div><p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{formatDate(request.startDate)} – {formatDate(request.endDate)} · {request.days} working {request.days === 1 ? 'day' : 'days'}</p>{request.reason && <p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-slate-600 dark:text-slate-300">{request.reason}</p>}{request.reviewNotes && <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-600 dark:bg-white/[0.04] dark:text-slate-300">Reviewer note: {request.reviewNotes}</p>}</div>
    <p className="text-[10px] text-slate-400">Requested {formatDate(request.createdAt.slice(0, 10))}</p>
    {request.status === 'PENDING' ? <button type="button" disabled={busy} onClick={() => onCancel(request.id)} className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-[10px] font-semibold text-slate-600 transition hover:border-rose-200 hover:text-rose-700 disabled:opacity-50 dark:border-white/10 dark:text-slate-300 dark:hover:border-rose-300/30 dark:hover:text-rose-200"><X size={13} />Cancel request</button> : <span />}
  </article>;
}

function ReviewCard({ request, notes, onNotesChange, onDecision, busy }) {
  return <article className="rounded-xl border border-slate-200/80 p-4 dark:border-white/[0.08]">
    <div className="flex flex-wrap items-start gap-3"><span className="grid size-9 shrink-0 place-items-center rounded-full bg-forest-50 text-[10px] font-bold text-forest-900 dark:bg-forest-300/10 dark:text-forest-200">{request.employee?.firstName?.[0]}{request.employee?.lastName?.[0]}</span><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><p className="text-xs font-semibold text-slate-900 dark:text-white">{request.employee?.firstName} {request.employee?.lastName}</p><StatusBadge status={request.status} /></div><p className="mt-0.5 truncate text-[10px] text-slate-500 dark:text-slate-400">{request.employee?.jobTitle || request.employee?.email}</p><p className="mt-2 text-xs font-medium text-slate-700 dark:text-slate-200">{typeLabels[request.type]} · {request.days} working {request.days === 1 ? 'day' : 'days'}</p><p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{formatDate(request.startDate)} – {formatDate(request.endDate)}</p>{request.reason && <p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-slate-600 dark:text-slate-300">{request.reason}</p>}{request.reviewNotes && <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">Review note: {request.reviewNotes}</p>}</div></div>
    {request.status === 'PENDING' && <div className="mt-4 border-t border-slate-100 pt-3 dark:border-white/[0.07]"><label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300">Reviewer note <span className="font-normal text-slate-400">(required to decline)</span><textarea value={notes} onChange={(event) => onNotesChange(event.target.value)} maxLength={1000} className="mt-1.5 min-h-16 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-forest-500 focus:ring-4 focus:ring-forest-500/10 dark:border-white/10 dark:bg-[#090a0a] dark:text-white dark:focus:border-forest-300" placeholder="Add context for your decision" /></label><div className="mt-3 flex justify-end gap-2"><button type="button" disabled={busy} onClick={() => onDecision(request.id, 'decline')} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-[10px] font-semibold text-slate-600 disabled:opacity-50 dark:border-white/10 dark:text-slate-300"><X size={13} />Decline</button><button type="button" disabled={busy} onClick={() => onDecision(request.id, 'approve')} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-forest-900 px-3 text-[10px] font-semibold text-white disabled:opacity-50 dark:bg-forest-300 dark:text-[#10221f]"><Check size={13} />Approve</button></div></div>}
  </article>;
}

export default function LeavePanel({ user }) {
  const canReview = user.role === 'PROPRIETOR' || user.permissions?.includes('REVIEW_LEAVE');
  const [view, setView] = useState('mine');
  const [statusFilter, setStatusFilter] = useState('PENDING');
  const [branchId, setBranchId] = useState('');
  const [branches, setBranches] = useState([]);
  const [result, setResult] = useState(null);
  const [teamRequests, setTeamRequests] = useState([]);
  const [draft, setDraft] = useState({ type: 'ANNUAL', startDate: '', endDate: '', reason: '' });
  const [reviewNotes, setReviewNotes] = useState({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    if (user.role !== 'PROPRIETOR') return undefined;
    const controller = new AbortController();
    branchApi.list(controller.signal).then(({ branches: items }) => setBranches(items)).catch(() => {});
    return () => controller.abort();
  }, [user.role]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    const tasks = [leaveApi.mine(controller.signal)];
    if (canReview && view === 'team') tasks.push(leaveApi.team(statusFilter, branchId, controller.signal));
    Promise.all(tasks)
      .then(([mine, team]) => {
        if (controller.signal.aborted) return;
        setResult(mine);
        setDraft((current) => ({ ...current, startDate: current.startDate || mine.policy.today, endDate: current.endDate || mine.policy.today }));
        if (team) setTeamRequests(team.requests);
      })
      .catch((loadError) => { if (!controller.signal.aborted) setError(loadError.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [canReview, view, statusFilter, branchId, refreshKey]);

  async function createRequest(event) {
    event.preventDefault();
    setBusy('create'); setError(''); setNotice('');
    try {
      const { request } = await leaveApi.create(draft);
      setNotice(`Your ${typeLabels[request.type].toLowerCase()} request was sent for review.`);
      setDraft((current) => ({ ...current, reason: '' }));
      setRefreshKey((current) => current + 1);
    } catch (actionError) { setError(actionError.message); }
    finally { setBusy(''); }
  }

  async function cancelRequest(id) {
    setBusy(id); setError(''); setNotice('');
    try {
      await leaveApi.cancel(id);
      setNotice('Your pending leave request was cancelled.');
      setRefreshKey((current) => current + 1);
    } catch (actionError) { setError(actionError.message); }
    finally { setBusy(''); }
  }

  async function decideRequest(id, decision) {
    setBusy(id); setError(''); setNotice('');
    try {
      await leaveApi.decide(id, { decision, reviewNotes: reviewNotes[id] ?? '' });
      setNotice(`Leave request ${decision === 'approve' ? 'approved' : 'declined'}.`);
      setReviewNotes((current) => ({ ...current, [id]: '' }));
      setRefreshKey((current) => current + 1);
    } catch (actionError) { setError(actionError.message); }
    finally { setBusy(''); }
  }

  const balances = result?.balances ?? [];
  const requests = result?.requests ?? [];
  const workDays = result?.policy?.workingDays?.length ?? 5;

  return <div className="mx-auto max-w-[1180px] space-y-5">
    <section className="relative overflow-hidden rounded-[22px] border border-forest-200/90 bg-gradient-to-r from-[#e8f1e5] via-[#faf8f1] to-[#f4e8dc] px-5 py-5 dark:border-white/10 dark:from-[#07100c] dark:via-[#080a09] dark:to-[#100a07] sm:px-7 sm:py-6"><div className="pointer-events-none absolute -right-10 -top-24 size-64 rounded-full border-[34px] border-white/40 dark:border-white/[0.025]" /><div className="relative flex flex-wrap items-end justify-between gap-4"><div><p className="text-[10px] font-bold uppercase tracking-[0.15em] text-forest-900 dark:text-forest-300">Time off · {result?.year ?? '—'}</p><h2 className="mt-2 text-2xl font-semibold tracking-[-0.045em] text-slate-950 dark:text-white">Plan time away with clarity</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600 dark:text-slate-300">Request leave, see your yearly balance, and follow each decision in one place.</p></div><div className="rounded-xl border border-white/70 bg-white/70 px-4 py-2.5 dark:border-white/10 dark:bg-black/20"><p className="text-[10px] font-medium text-slate-500 dark:text-slate-400">Scheduled office days</p><p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-white">{workDays} days per week</p></div></div></section>

    {canReview && <div className="flex gap-2" role="tablist" aria-label="Time off view"><button type="button" role="tab" aria-selected={view === 'mine'} onClick={() => setView('mine')} className={`inline-flex h-9 items-center gap-2 rounded-xl px-3 text-xs font-semibold ${view === 'mine' ? 'bg-forest-900 text-white dark:bg-forest-300 dark:text-[#10221f]' : 'border border-slate-200 bg-white text-slate-600 dark:border-white/10 dark:bg-[#0b0d0c] dark:text-slate-300'}`}><UserRound size={14} />My time off</button><button type="button" role="tab" aria-selected={view === 'team'} onClick={() => setView('team')} className={`inline-flex h-9 items-center gap-2 rounded-xl px-3 text-xs font-semibold ${view === 'team' ? 'bg-forest-900 text-white dark:bg-forest-300 dark:text-[#10221f]' : 'border border-slate-200 bg-white text-slate-600 dark:border-white/10 dark:bg-[#0b0d0c] dark:text-slate-300'}`}><UsersRound size={14} />Team review</button></div>}

    {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-300/15 dark:bg-rose-300/[0.06] dark:text-rose-200">{error}</p>}
    {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-300/15 dark:bg-emerald-300/[0.06] dark:text-emerald-200">{notice}</p>}

    {view === 'mine' && <>
      <section className="grid gap-3 sm:grid-cols-2">{loading ? <div className={`${cardClass} col-span-full flex items-center justify-center gap-2 py-9 text-sm text-slate-500 dark:text-slate-400`}><LoaderCircle size={16} className="animate-spin" />Loading balances…</div> : balances.map((balance) => <BalanceCard key={balance.type} balance={balance} />)}</section>
      <section className={`${cardClass} p-5 sm:p-6`}><div className="flex items-start gap-3"><span className="grid size-9 place-items-center rounded-xl bg-forest-50 text-forest-800 dark:bg-forest-300/10 dark:text-forest-200"><Send size={16} /></span><div><h3 className="text-sm font-semibold text-slate-900 dark:text-white">Request time off</h3><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Leave uses scheduled work days, excluding office holidays. Pending paid requests reserve balance days.</p></div></div>
        <form onSubmit={createRequest} className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300">LEAVE TYPE<select className={`${fieldClass} mt-1.5 w-full`} value={draft.type} onChange={(event) => setDraft((current) => ({ ...current, type: event.target.value }))}><option value="ANNUAL">Annual leave</option><option value="SICK">Sick leave</option><option value="UNPAID">Unpaid leave</option><option value="OTHER">Other</option></select></label><label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300">START DATE<input className={`${fieldClass} mt-1.5 w-full`} type="date" required value={draft.startDate} onChange={(event) => setDraft((current) => ({ ...current, startDate: event.target.value }))} /></label><label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300">END DATE<input className={`${fieldClass} mt-1.5 w-full`} type="date" required value={draft.endDate} onChange={(event) => setDraft((current) => ({ ...current, endDate: event.target.value }))} /></label><label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300 sm:col-span-2 xl:col-span-1">REASON<textarea className="mt-1.5 min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-forest-500 focus:ring-4 focus:ring-forest-500/10 dark:border-white/10 dark:bg-[#090a0a] dark:text-white dark:focus:border-forest-300" maxLength={2000} value={draft.reason} onChange={(event) => setDraft((current) => ({ ...current, reason: event.target.value }))} placeholder="Optional" /></label><div className="flex items-end sm:col-span-2 xl:col-span-4"><button type="submit" disabled={busy === 'create' || loading} className="inline-flex h-10 items-center gap-2 rounded-xl bg-forest-900 px-4 text-xs font-semibold text-white transition hover:bg-forest-950 disabled:opacity-50 dark:bg-forest-300 dark:text-[#10221f]">{busy === 'create' ? <LoaderCircle size={14} className="animate-spin" /> : <Send size={14} />}Send request</button></div></form>
      </section>
      <section className={`${cardClass} overflow-hidden`}><header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-white/[0.08] sm:px-6"><div><h3 className="text-sm font-semibold text-slate-900 dark:text-white">Your requests</h3><p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">Recent status and reviewer updates.</p></div><button type="button" aria-label="Refresh leave requests" onClick={() => setRefreshKey((current) => current + 1)} className="grid size-9 place-items-center rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/[0.06]"><RefreshCw size={14} /></button></header>{loading ? <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500 dark:text-slate-400"><LoaderCircle size={16} className="animate-spin" />Loading requests…</div> : requests.length ? requests.map((request) => <RequestCard key={request.id} request={request} onCancel={cancelRequest} busy={busy === request.id} />) : <div className="flex flex-col items-center py-12 text-center"><span className="grid size-11 place-items-center rounded-xl bg-forest-50 text-forest-800 dark:bg-forest-300/10 dark:text-forest-200"><FileClock size={18} /></span><p className="mt-3 text-xs font-semibold text-slate-800 dark:text-slate-100">No leave requests yet</p><p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">Send a request above to get started.</p></div>}</section>
    </>}

    {view === 'team' && canReview && <section className={`${cardClass} overflow-hidden`}><header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-white/[0.08] sm:px-6"><div><div className="flex items-center gap-2"><ShieldCheck size={16} className="text-forest-800 dark:text-forest-300" /><h3 className="text-sm font-semibold text-slate-900 dark:text-white">Branch leave requests</h3></div><p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">Decisions are recorded in the audit log.</p></div><div className="flex flex-wrap items-center gap-2">{user.role === 'PROPRIETOR' && <label><span className="sr-only">Filter by branch</span><select aria-label="Filter by branch" className={`${fieldClass} h-9 text-xs`} value={branchId} onChange={(event) => setBranchId(event.target.value)}><option value="">All branches</option>{branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></label>}<label className="sr-only" htmlFor="leave-status-filter">Filter requests by status</label><select id="leave-status-filter" className={`${fieldClass} h-9 text-xs`} value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="PENDING">Pending</option><option value="ALL">All statuses</option><option value="APPROVED">Approved</option><option value="DECLINED">Declined</option><option value="CANCELLED">Cancelled</option></select><button type="button" aria-label="Refresh team requests" onClick={() => setRefreshKey((current) => current + 1)} className="grid size-9 place-items-center rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/[0.06]"><RefreshCw size={14} /></button></div></header><div className="p-4 sm:p-5">{loading ? <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500 dark:text-slate-400"><LoaderCircle size={16} className="animate-spin" />Loading team requests…</div> : teamRequests.length ? <div className="space-y-3">{teamRequests.map((request) => <ReviewCard key={request.id} request={request} notes={reviewNotes[request.id] ?? ''} onNotesChange={(value) => setReviewNotes((current) => ({ ...current, [request.id]: value }))} onDecision={decideRequest} busy={busy === request.id} />)}</div> : <div className="flex flex-col items-center py-12 text-center"><span className="grid size-11 place-items-center rounded-xl bg-forest-50 text-forest-800 dark:bg-forest-300/10 dark:text-forest-200"><Clock3 size={18} /></span><p className="mt-3 text-xs font-semibold text-slate-800 dark:text-slate-100">No requests in this view</p><p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">New branch requests will appear here.</p></div>}</div></section>}

    <p className="text-[10px] leading-5 text-slate-400">Office managers can update annual and sick allowances in Settings. Pending paid leave requests reserve balance days, and office holidays are excluded from working-day totals.</p>
  </div>;
}
