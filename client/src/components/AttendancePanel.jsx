import { useEffect, useState } from 'react';
import { CalendarClock, Check, ChevronLeft, ChevronRight, Clock3, LoaderCircle, RefreshCw, ShieldCheck, UserRound, UsersRound } from 'lucide-react';
import { attendanceApi } from '../services/attendance.js';
import { branchApi } from '../services/branches.js';
import DevelopmentLocationSettings from './DevelopmentLocationSettings.jsx';

const cardClass = 'rounded-2xl border border-slate-200/80 bg-white shadow-[0_2px_10px_rgba(15,23,42,0.025)] dark:border-white/10 dark:bg-[#0b0d0c]';
const fieldClass = 'h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-forest-500 focus:ring-4 focus:ring-forest-500/10 dark:border-white/10 dark:bg-[#090a0a] dark:text-white dark:focus:border-forest-300 dark:focus:ring-forest-300/10';
const dayLabels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function formatWorkDate(value) {
  if (!value) return '—';
  return new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${value.slice(0, 10)}T00:00:00Z`));
}

function formatTime(value, timeZone) {
  if (!value) return '—';
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', timeZone }).format(new Date(value));
}

function officeLocalInput(value, timeZone) {
  if (!value) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(value));
  const fields = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${fields.year}-${fields.month}-${fields.day}T${fields.hour}:${fields.minute}`;
}

function officeInputToIso(value, timeZone) {
  if (!value) return null;
  const [dateText, timeText] = value.split('T');
  if (!dateText || !timeText) throw new Error('Choose a valid date and time.');
  const [year, month, day] = dateText.split('-').map(Number);
  const [hour, minute] = timeText.split(':').map(Number);
  const target = new Date(Date.UTC(year, month - 1, day, hour, minute));
  if (Number.isNaN(target.getTime())) throw new Error('Choose a valid date and time.');

  let candidate = new Date(target);
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(candidate);
    const fields = Object.fromEntries(parts.map((part) => [part.type, Number(part.value)]));
    const represented = Date.UTC(fields.year, fields.month - 1, fields.day, fields.hour, fields.minute, fields.second);
    const difference = target.getTime() - represented;
    if (difference === 0) break;
    candidate = new Date(candidate.getTime() + difference);
  }
  if (officeLocalInput(candidate.toISOString(), timeZone) !== value) throw new Error('That time does not exist in the office timezone. Choose another time.');
  return candidate.toISOString();
}

function WorkRules({ rules }) {
  if (!rules) return null;
  const days = rules.workingDays.map((day) => dayLabels[day - 1]).join(', ');
  return <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-[11px] text-slate-500 dark:text-slate-400"><span className="inline-flex items-center gap-1.5"><CalendarClock size={13} />{days || 'No scheduled work days'}</span><span className="inline-flex items-center gap-1.5"><Clock3 size={13} />{rules.workDayStart}–{rules.workDayEnd}</span><span>{rules.timeZone}</span></div>;
}

function AttendanceCorrection({ record, timeZone, onClose, onSaved }) {
  const [checkInAt, setCheckInAt] = useState(officeLocalInput(record.checkInAt, timeZone));
  const [checkOutAt, setCheckOutAt] = useState(officeLocalInput(record.checkOutAt, timeZone));
  const [breakStartedAt, setBreakStartedAt] = useState(officeLocalInput(record.breakStartedAt, timeZone));
  const [breakEndedAt, setBreakEndedAt] = useState(officeLocalInput(record.breakEndedAt, timeZone));
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await attendanceApi.correct(record.id, {
        checkInAt: officeInputToIso(checkInAt, timeZone),
        checkOutAt: officeInputToIso(checkOutAt, timeZone),
        breakStartedAt: officeInputToIso(breakStartedAt, timeZone),
        breakEndedAt: officeInputToIso(breakEndedAt, timeZone),
        reason,
      });
      onSaved();
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[70] grid place-items-center overflow-y-auto bg-slate-950/55 p-3 backdrop-blur-sm sm:p-6">
      <section role="dialog" aria-modal="true" aria-labelledby="attendance-correction-title" className="my-auto w-full max-w-lg rounded-[24px] border border-slate-200 bg-white p-5 shadow-2xl dark:border-white/10 dark:bg-[#0b0d0c] sm:p-7">
        <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-forest-800 dark:text-forest-300">Review attendance</p>
        <h2 id="attendance-correction-title" className="mt-1 text-xl font-semibold tracking-tight text-slate-950 dark:text-white">Correct a record</h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{record.employee?.firstName} {record.employee?.lastName} · {formatWorkDate(record.workDate)} · times use {timeZone}</p>
        <form onSubmit={submit} className="mt-5 space-y-4">
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">Check in<input className={`${fieldClass} mt-1.5 w-full`} type="datetime-local" value={checkInAt} onChange={(event) => setCheckInAt(event.target.value)} required /></label>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">Check out<input className={`${fieldClass} mt-1.5 w-full`} type="datetime-local" value={checkOutAt} onChange={(event) => setCheckOutAt(event.target.value)} /></label>
          <div className="grid gap-3 sm:grid-cols-2"><label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">Break start (optional)<input className={`${fieldClass} mt-1.5 w-full`} type="datetime-local" value={breakStartedAt} onChange={(event) => setBreakStartedAt(event.target.value)} /></label><label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">Break end (optional)<input className={`${fieldClass} mt-1.5 w-full`} type="datetime-local" value={breakEndedAt} onChange={(event) => setBreakEndedAt(event.target.value)} /></label></div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">Reason for correction<textarea className="mt-1.5 min-h-24 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-forest-500 focus:ring-4 focus:ring-forest-500/10 dark:border-white/10 dark:bg-[#090a0a] dark:text-white dark:focus:border-forest-300" value={reason} onChange={(event) => setReason(event.target.value)} minLength={5} maxLength={500} required placeholder="Add a short explanation for the audit record" /></label>
          {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:border-rose-300/15 dark:bg-rose-300/[0.06] dark:text-rose-200">{error}</p>}
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-white/[0.08]"><button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-600 dark:border-white/10 dark:text-slate-300">Cancel</button><button type="submit" disabled={busy} className="inline-flex h-9 items-center gap-2 rounded-lg bg-forest-900 px-3.5 text-xs font-semibold text-white disabled:opacity-50 dark:bg-forest-300 dark:text-[#10221f]">{busy ? <LoaderCircle size={14} className="animate-spin" /> : <Check size={14} />} Save correction</button></div>
        </form>
      </section>
    </div>
  );
}

export default function AttendancePanel({ user }) {
  const canReview = user.role === 'PROPRIETOR' || user.permissions?.includes('REVIEW_ATTENDANCE');
  const [view, setView] = useState('mine');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState('');
  const [branchId, setBranchId] = useState('');
  const [branches, setBranches] = useState([]);
  const [result, setResult] = useState(null);
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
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
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError('');
      const options = { from, to, page, pageSize: view === 'team' ? 25 : 15, branchId: view === 'team' ? branchId : '', signal: controller.signal };
      const request = view === 'team' ? attendanceApi.team({ ...options, q: query }) : attendanceApi.mine(options);
      request.then((data) => { if (!controller.signal.aborted) setResult(data); })
        .catch((requestError) => { if (!controller.signal.aborted && requestError.name !== 'AbortError') setError(requestError.message); })
        .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, query && view === 'team' ? 250 : 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [view, from, to, page, query, branchId, refreshKey]);

  async function recordAction(action) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (action === 'check-in') await attendanceApi.checkIn();
      else if (action === 'check-out') await attendanceApi.checkOut();
      else if (action === 'break-start') await attendanceApi.startBreak();
      else await attendanceApi.endBreak();
      setNotice(({ 'check-in': 'You are checked in.', 'check-out': 'Your attendance record is checked out.', 'break-start': 'Your break has started. Duty time is paused.', 'break-end': 'Your break has ended. Duty time is running again.' })[action]);
      setRefreshKey((current) => current + 1);
    } catch (actionError) {
      setError(actionError.message);
    } finally {
      setBusy(false);
    }
  }

  const workRules = result?.workRules;
  const today = result?.today;
  const openAttendance = result?.openAttendance;
  const hasScheduledBreak = Boolean(result?.dutySchedule?.dutyBreakStart);
  const breakInProgress = Boolean(openAttendance?.breakStartedAt && !openAttendance?.breakEndedAt);
  const breakRecorded = Boolean(openAttendance?.breakEndedAt);
  const breakDue = hasScheduledBreak && new Intl.DateTimeFormat('en-GB', { timeZone: workRules?.timeZone || 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date()) >= result.dutySchedule.dutyBreakStart;
  const history = view === 'team' ? result?.attendance ?? [] : result?.history ?? [];
  const pagination = result?.pagination ?? { page: 1, pageSize: view === 'team' ? 25 : 15, total: 0, pageCount: 0 };
  const canCheckIn = today?.isWorkingDay && (!today.attendance || (today.attendance.locationCheckOut && today.attendance.locationReviewRequired)) && !openAttendance;
  const actionLabel = openAttendance ? 'Check out' : today?.isHoliday ? 'Office closed' : today?.attendance?.locationCheckOut && today.attendance.locationReviewRequired ? 'Resume check-in' : today?.attendance ? 'Work day recorded' : 'Check in';

  return (
    <div className="mx-auto max-w-[1280px] space-y-5">
      {view === 'mine' && <DevelopmentLocationSettings />}
      <section className="relative overflow-hidden rounded-[22px] border border-forest-200/90 bg-gradient-to-r from-[#e8f1e5] via-[#faf8f1] to-[#f4e8dc] px-5 py-5 dark:border-white/10 dark:from-[#07100c] dark:via-[#080a09] dark:to-[#100a07] sm:px-7 sm:py-6">
        <div className="pointer-events-none absolute -right-10 -top-24 size-64 rounded-full border-[34px] border-white/40 dark:border-white/[0.025]" />
        <div className="relative flex flex-wrap items-end justify-between gap-4"><div><p className="text-[10px] font-bold uppercase tracking-[0.15em] text-forest-900 dark:text-forest-300">Attendance</p><h2 className="mt-2 text-2xl font-semibold tracking-[-0.045em] text-slate-950 dark:text-white">A clear view of the workday</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600 dark:text-slate-300">Attendance starts automatically after staff sign in at their assigned branch. Leaving the branch area records an automatic check-out.</p><WorkRules rules={workRules} /></div><div className="rounded-xl border border-white/70 bg-white/70 px-4 py-2.5 dark:border-white/10 dark:bg-black/20"><p className="text-[10px] font-medium text-slate-500 dark:text-slate-400">{view === 'team' ? 'Matching records' : 'Current office date'}</p><p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-white">{view === 'team' ? (loading ? '—' : pagination.total) : (today ? formatWorkDate(today.workDate) : '—')}</p></div></div>
      </section>

      {canReview && <div className="flex gap-2" role="tablist" aria-label="Attendance view"><button type="button" role="tab" aria-selected={view === 'mine'} onClick={() => { setView('mine'); setPage(1); }} className={`inline-flex h-9 items-center gap-2 rounded-xl px-3 text-xs font-semibold ${view === 'mine' ? 'bg-forest-900 text-white dark:bg-forest-300 dark:text-[#10221f]' : 'border border-slate-200 bg-white text-slate-600 dark:border-white/10 dark:bg-[#0b0d0c] dark:text-slate-300'}`}><UserRound size={14} />My attendance</button><button type="button" role="tab" aria-selected={view === 'team'} onClick={() => { setView('team'); setPage(1); }} className={`inline-flex h-9 items-center gap-2 rounded-xl px-3 text-xs font-semibold ${view === 'team' ? 'bg-forest-900 text-white dark:bg-forest-300 dark:text-[#10221f]' : 'border border-slate-200 bg-white text-slate-600 dark:border-white/10 dark:bg-[#0b0d0c] dark:text-slate-300'}`}><UsersRound size={14} />Team review</button></div>}

      {view === 'mine' && <section className={`${cardClass} flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6`}><div className="flex items-start gap-3"><span className="grid size-10 place-items-center rounded-xl bg-forest-50 text-forest-800 dark:bg-forest-300/10 dark:text-forest-200"><Clock3 size={18} /></span><div><h3 className="text-sm font-semibold text-slate-900 dark:text-white">{breakInProgress ? 'You are on your scheduled break' : openAttendance ? 'You are currently checked in' : today?.attendance ? 'Today’s attendance is recorded' : today?.isHoliday ? 'The office is closed today' : today?.isWorkingDay ? 'Ready to start your work day?' : 'Today is not a scheduled work day'}</h3><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{openAttendance ? `Checked in at ${formatTime(openAttendance.checkInAt, workRules?.timeZone)} · ${hasScheduledBreak ? `10-hour duty with a scheduled break at ${result.dutySchedule.dutyBreakStart}` : 'continuous 10-hour duty'}${openAttendance.breakStartedAt ? ` · break ${formatTime(openAttendance.breakStartedAt, workRules?.timeZone)}–${openAttendance.breakEndedAt ? formatTime(openAttendance.breakEndedAt, workRules?.timeZone) : 'in progress'}` : ''} · ${Math.floor(openAttendance.workedMinutes / 60)}h ${openAttendance.workedMinutes % 60}m duty recorded` : today?.attendance ? `Checked in at ${formatTime(today.attendance.checkInAt, workRules?.timeZone)} · ${today.attendance.checkOutAt ? `checked out at ${formatTime(today.attendance.checkOutAt, workRules?.timeZone)}` : 'check-out is still open'}` : today?.isHoliday ? `${today.holidayName} · Check-in is unavailable for this date.` : today?.isWorkingDay ? 'Attendance is recorded automatically after verified sign-in at your branch.' : 'You can still check out an open record from a previous work day.'}</p></div></div><div className="flex flex-wrap gap-2">{openAttendance && hasScheduledBreak && !openAttendance.breakStartedAt && <button type="button" disabled={busy || loading || !breakDue} title={!breakDue ? `Break starts at ${result.dutySchedule.dutyBreakStart}` : undefined} onClick={() => recordAction('break-start')} className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 px-4 text-xs font-semibold text-slate-700 disabled:opacity-45 dark:border-white/10 dark:text-slate-200"><Clock3 size={15} />Start break</button>}{openAttendance && breakInProgress && <button type="button" disabled={busy || loading} onClick={() => recordAction('break-end')} className="inline-flex h-10 items-center gap-2 rounded-xl bg-forest-900 px-4 text-xs font-semibold text-white disabled:opacity-45 dark:bg-forest-300 dark:text-[#10221f]"><Check size={15} />End break / check in</button>}<button type="button" disabled={busy || loading || (!openAttendance && !canCheckIn) || (openAttendance && hasScheduledBreak && !breakRecorded)} onClick={() => recordAction(openAttendance ? 'check-out' : 'check-in')} className="inline-flex h-10 items-center gap-2 rounded-xl bg-forest-900 px-4 text-xs font-semibold text-white shadow-sm transition hover:bg-forest-950 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-forest-300 dark:text-[#10221f] dark:hover:bg-forest-200">{busy ? <LoaderCircle size={15} className="animate-spin" /> : openAttendance ? <Check size={15} /> : <Clock3 size={15} />}{actionLabel}</button></div></section>}

      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-300/15 dark:bg-rose-300/[0.06] dark:text-rose-200">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-300/15 dark:bg-emerald-300/[0.06] dark:text-emerald-200">{notice}</p>}

      <section className={`${cardClass} overflow-hidden`}>
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-white/[0.08] sm:px-6"><div><h3 className="text-sm font-semibold text-slate-900 dark:text-white">{view === 'team' ? 'Team attendance' : 'Attendance history'}</h3><p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{view === 'team' ? 'Review and correct records for your branch.' : 'Your recent check-in and check-out records.'}</p></div><div className="flex flex-wrap items-center gap-2"><label><span className="sr-only">From date</span><input aria-label="From date" type="date" className={fieldClass} value={from} onChange={(event) => { setFrom(event.target.value); setPage(1); }} /></label><span className="text-xs text-slate-400">to</span><label><span className="sr-only">To date</span><input aria-label="To date" type="date" className={fieldClass} value={to} onChange={(event) => { setTo(event.target.value); setPage(1); }} /></label>{view === 'team' && <>{user.role === 'PROPRIETOR' && <label><span className="sr-only">Filter by branch</span><select aria-label="Filter by branch" className={fieldClass} value={branchId} onChange={(event) => { setBranchId(event.target.value); setPage(1); }}><option value="">All branches</option>{branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></label>}<label><span className="sr-only">Search employees</span><input aria-label="Search employees" className={`${fieldClass} w-48`} value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} placeholder="Search team" /></label></>}<button type="button" aria-label="Refresh attendance" onClick={() => setRefreshKey((current) => current + 1)} className="grid size-10 place-items-center rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/[0.06]"><RefreshCw size={15} /></button></div></header>
        {loading ? <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500 dark:text-slate-400"><LoaderCircle size={17} className="animate-spin" />Loading attendance…</div> : history.length === 0 ? <div className="flex flex-col items-center py-16 text-center"><span className="grid size-12 place-items-center rounded-2xl bg-forest-50 text-forest-800 dark:bg-forest-300/10 dark:text-forest-200"><Clock3 size={21} /></span><h3 className="mt-4 text-sm font-semibold text-slate-900 dark:text-white">No attendance records</h3><p className="mt-1 max-w-sm text-xs leading-5 text-slate-500 dark:text-slate-400">Choose another date range or check in on a scheduled work day.</p></div> : <>
          <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left"><thead><tr className="border-b border-slate-100 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400 dark:border-white/[0.08]"><th className="px-5 py-3 font-semibold">{view === 'team' ? 'Employee' : 'Work date'}</th>{view === 'team' && <th className="px-3 py-3 font-semibold">Work date</th>}<th className="px-3 py-3 font-semibold">Check in</th><th className="px-3 py-3 font-semibold">Break</th><th className="px-3 py-3 font-semibold">Check out</th><th className="px-3 py-3 font-semibold">Duty time</th><th className="px-5 py-3 text-right font-semibold">Record</th></tr></thead><tbody>{history.map((record) => <tr key={record.id} className="border-b border-slate-50 last:border-0 dark:border-white/[0.06]"><td className="px-5 py-3.5">{view === 'team' ? <div className="flex items-center gap-2.5"><span className="grid size-8 place-items-center rounded-full bg-forest-50 text-[10px] font-bold text-forest-900 dark:bg-forest-300/10 dark:text-forest-200">{record.employee?.firstName?.[0]}{record.employee?.lastName?.[0]}</span><span><span className="block text-xs font-semibold text-slate-900 dark:text-slate-100">{record.employee?.firstName} {record.employee?.lastName}</span><span className="mt-0.5 block text-[10px] text-slate-500 dark:text-slate-400">{record.employee?.jobTitle || record.employee?.email}</span></span></div> : <span className="text-xs font-medium text-slate-700 dark:text-slate-300">{formatWorkDate(record.workDate)}</span>}</td>{view === 'team' && <td className="px-3 py-3.5 text-xs text-slate-600 dark:text-slate-300">{formatWorkDate(record.workDate)}</td>}<td className="px-3 py-3.5 text-xs text-slate-600 dark:text-slate-300">{formatTime(record.checkInAt, workRules?.timeZone)}</td><td className="px-3 py-3.5 text-xs text-slate-600 dark:text-slate-300">{record.breakStartedAt ? `${formatTime(record.breakStartedAt, workRules?.timeZone)}–${record.breakEndedAt ? formatTime(record.breakEndedAt, workRules?.timeZone) : 'In progress'}` : '—'}</td><td className="px-3 py-3.5 text-xs text-slate-600 dark:text-slate-300">{formatTime(record.checkOutAt, workRules?.timeZone)}{record.locationReviewRequired && <span className="mt-1 block font-semibold text-amber-700 dark:text-amber-300">Location review required</span>}</td><td className="px-3 py-3.5 text-xs text-slate-600 dark:text-slate-300">{Math.floor(record.workedMinutes / 60)}h {record.workedMinutes % 60}m</td><td className="px-5 py-3.5 text-right">{view === 'team' ? <button type="button" onClick={() => setSelected(record)} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-[10px] font-semibold text-slate-600 hover:border-forest-300 hover:text-forest-900 dark:border-white/10 dark:text-slate-300 dark:hover:border-forest-300/30 dark:hover:text-forest-200"><ShieldCheck size={12} />Correct</button> : <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${record.checkOutAt ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-300/10 dark:text-emerald-200' : 'bg-amber-50 text-amber-700 dark:bg-amber-300/10 dark:text-amber-200'}`}>{record.checkOutAt ? 'Complete' : 'Open'}</span>}</td></tr>)}</tbody></table></div>
          <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-5 py-3 dark:border-white/[0.08]"><p className="text-[10px] text-slate-500 dark:text-slate-400">Showing {(page - 1) * pagination.pageSize + 1}–{Math.min(page * pagination.pageSize, pagination.total)} of {pagination.total}</p><div className="flex items-center gap-2"><button type="button" disabled={page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))} aria-label="Previous page" className="grid size-8 place-items-center rounded-lg border border-slate-200 text-slate-500 disabled:opacity-40 dark:border-white/10 dark:text-slate-300"><ChevronLeft size={15} /></button><span className="min-w-16 text-center text-[10px] font-medium text-slate-500 dark:text-slate-400">Page {page} of {Math.max(1, pagination.pageCount)}</span><button type="button" disabled={page >= pagination.pageCount} onClick={() => setPage((current) => Math.min(pagination.pageCount, current + 1))} aria-label="Next page" className="grid size-8 place-items-center rounded-lg border border-slate-200 text-slate-500 disabled:opacity-40 dark:border-white/10 dark:text-slate-300"><ChevronRight size={15} /></button></div></footer>
        </>}
      </section>
      {selected && <AttendanceCorrection record={selected} timeZone={workRules?.timeZone ?? 'Asia/Kolkata'} onClose={() => setSelected(null)} onSaved={() => { setSelected(null); setNotice('Attendance correction saved with an audit note.'); setRefreshKey((current) => current + 1); }} />}
    </div>
  );
}
