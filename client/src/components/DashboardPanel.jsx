import { useEffect, useState } from 'react';
import { ArrowRight, Bell, CalendarDays, Check, Clock3, FileClock, RefreshCw, UsersRound } from 'lucide-react';
import { getDashboard } from '../services/dashboard.js';

const cardClass = 'rounded-2xl border border-slate-200/80 bg-white shadow-[0_2px_10px_rgba(15,23,42,0.025)] dark:border-white/10 dark:bg-[#0b0d0c]';
const tintClass = {
  forest: 'bg-forest-50 text-forest-800 dark:bg-forest-300/10 dark:text-forest-200',
  green: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-300/10 dark:text-emerald-200',
  amber: 'bg-amber-50 text-amber-700 dark:bg-amber-300/10 dark:text-amber-200',
  rose: 'bg-rose-50 text-rose-700 dark:bg-rose-300/10 dark:text-rose-200',
};

function formatDate(value, _timeZone = 'UTC', options = { month: 'short', day: 'numeric' }) {
  if (!value) return '—';
  return new Intl.DateTimeFormat(undefined, { ...options, timeZone: 'UTC' }).format(new Date(`${value.slice(0, 10)}T00:00:00Z`));
}

function StatCard({ label, value, note, icon: Icon, tint = 'forest' }) {
  return <article className={`${cardClass} p-4 sm:p-5`}><div className="flex items-start justify-between gap-3"><div><p className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</p><p className="mt-2.5 text-[27px] font-semibold leading-none tracking-[-0.05em] text-slate-900 dark:text-white">{value}</p></div><span className={`grid size-9 place-items-center rounded-xl ${tintClass[tint]}`}><Icon size={17} /></span></div><p className="mt-4 text-[10px] text-slate-400">{note}</p></article>;
}

function LoadingPanel() {
  return <div className={`${cardClass} flex items-center justify-center py-20 text-sm text-slate-500 dark:text-slate-400`}><span className="mr-2 size-2 animate-pulse rounded-full bg-forest-600" />Loading your live workspace…</div>;
}

export default function DashboardPanel({ user, onNavigate }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError('');
    getDashboard(controller.signal)
      .then(setData)
      .catch((loadError) => { if (loadError.name !== 'AbortError') setError(loadError.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [refreshKey]);

  const timeZone = data?.office?.timeZone ?? user.office?.timeZone ?? 'UTC';
  const localHour = Number(new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone }).format(new Date()));
  const greeting = localHour < 12 ? 'Good morning' : localHour < 18 ? 'Good afternoon' : 'Good evening';
  const todayAttendance = data?.today?.attendance;
  const openAttendance = data?.personal?.openAttendance;
  const attendanceLabel = openAttendance ? 'Checked in' : todayAttendance?.checkOutAt ? 'Day completed' : todayAttendance ? 'Checked in' : data?.today?.isHoliday ? 'Office closed' : data?.today?.isWorkingDay ? 'Ready to check in' : 'Nonworking day';

  if (loading && !data) return <LoadingPanel />;
  if (error && !data) return <section className={`${cardClass} p-8 text-center`}><p role="alert" className="text-sm text-rose-700 dark:text-rose-200">{error}</p><button type="button" onClick={() => setRefreshKey((key) => key + 1)} className="mt-4 inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 dark:border-white/10 dark:text-slate-300"><RefreshCw size={13} />Try again</button></section>;

  const team = data?.team;
  const personal = data?.personal;
  const cards = team ? [
    { label: 'Active people', value: team.activePeople, note: 'Employees and senior staff', icon: UsersRound },
    { label: 'Checked in today', value: team.presentToday, note: `${team.onLeaveToday} approved leave today`, icon: Check, tint: 'green' },
    { label: 'Pending leave', value: team.pendingLeave, note: 'Waiting for a reviewer', icon: CalendarDays, tint: 'amber' },
    ...(user.role === 'PROPRIETOR' ? [{ label: 'Pending accounts', value: team.pendingAccounts ?? 0, note: 'Waiting for approval', icon: FileClock, tint: 'rose' }] : []),
  ] : [
    { label: 'Annual leave left', value: personal?.leaveBalances?.find((balance) => balance.type === 'ANNUAL')?.remaining ?? '—', note: 'Days available this year', icon: CalendarDays },
    { label: 'Sick leave left', value: personal?.leaveBalances?.find((balance) => balance.type === 'SICK')?.remaining ?? '—', note: 'Days available this year', icon: Clock3, tint: 'green' },
    { label: 'Requests in review', value: personal?.pendingLeaveCount ?? 0, note: 'Your pending requests', icon: FileClock, tint: 'amber' },
    { label: 'Unread updates', value: personal?.unreadNotificationCount ?? 0, note: 'Approval and request notices', icon: Bell, tint: 'rose' },
  ];

  const upcoming = team?.upcomingLeave ?? personal?.upcomingLeave ?? [];
  const maxTrend = Math.max(1, ...(team?.attendanceTrend ?? []).map((day) => day.count));
  const showReviewQueue = Boolean(data.reviewQueue && (data.canReviewLeave || data.canReviewAccounts));

  return <div className="mx-auto max-w-[1480px] space-y-5">
    <section className="relative overflow-hidden rounded-[22px] border border-forest-200/90 bg-gradient-to-r from-[#e8f1e5] via-[#faf8f1] to-[#f4e8dc] px-5 py-5 dark:border-white/10 dark:from-[#07100c] dark:via-[#080a09] dark:to-[#100a07] sm:px-7 sm:py-6">
      <div className="pointer-events-none absolute -right-10 -top-24 size-64 rounded-full border-[34px] border-white/40 dark:border-white/[0.025]" />
      <div className="relative flex flex-wrap items-end justify-between gap-4"><div><p className="text-[10px] font-bold uppercase tracking-[0.15em] text-forest-900 dark:text-forest-300">{formatDate(data.date, timeZone, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })} · {data.office.name}</p><h2 className="mt-2 text-2xl font-semibold tracking-[-0.045em] text-slate-950 dark:text-white">{greeting}, {user.firstName}</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600 dark:text-slate-300">{team ? 'Here is the live picture of attendance, requests, and your team.' : 'Your personal workday, time off, and office updates in one place.'}</p></div><div className="flex items-center gap-2"><span className="rounded-xl border border-white/70 bg-white/70 px-3.5 py-2 text-[11px] font-semibold text-slate-700 dark:border-white/10 dark:bg-black/20 dark:text-slate-200">{attendanceLabel}{data.today.isHoliday ? ` · ${data.today.holidayName}` : ''}</span><button type="button" aria-label="Refresh dashboard" onClick={() => setRefreshKey((key) => key + 1)} className="grid size-9 place-items-center rounded-xl border border-white/70 bg-white/70 text-slate-600 dark:border-white/10 dark:bg-black/20 dark:text-slate-200"><RefreshCw size={14} /></button></div></div>
    </section>

    {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700 dark:border-rose-300/15 dark:bg-rose-300/[0.06] dark:text-rose-200">Some dashboard details could not refresh: {error}</p>}
    <section aria-label="Workspace summary" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{cards.map((card) => <StatCard key={card.label} {...card} />)}</section>

    <div className="grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(300px,0.85fr)]">
      {team ? <section className={`${cardClass} p-5 sm:p-6`}><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-sm font-semibold text-slate-900 dark:text-white">Attendance this week</h3><p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">Daily check-ins · office time</p></div><span className="rounded-lg bg-forest-50 px-2.5 py-1.5 text-[10px] font-semibold text-forest-900 dark:bg-forest-300/10 dark:text-forest-200">{team.activePeople} active people</span></div><div className="mt-7 flex h-40 items-end justify-between gap-2 border-b border-slate-100 pb-1 dark:border-white/[0.08]">{team.attendanceTrend.map((day) => <div key={day.date} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2"><span className="text-[9px] font-semibold text-slate-500 dark:text-slate-400">{day.count || ''}</span><div className={`w-full max-w-10 rounded-t-md ${day.scheduled ? 'bg-forest-700 dark:bg-forest-300' : 'bg-slate-200 dark:bg-white/10'}`} style={{ height: `${Math.max(day.count ? 12 : 3, (day.count / maxTrend) * 88)}%` }} title={`${day.count} check-ins on ${formatDate(day.date, timeZone)}`} /><span className="text-[9px] text-slate-400">{new Intl.DateTimeFormat(undefined, { weekday: 'short', timeZone: 'UTC' }).format(new Date(`${day.date}T12:00:00Z`))}</span></div>)}</div><a href="#attendance" onClick={onNavigate} className="mt-4 inline-flex items-center gap-1.5 text-[11px] font-semibold text-forest-900 dark:text-forest-300">Review attendance <ArrowRight size={13} /></a></section>
        : <section className={`${cardClass} p-5 sm:p-6`}><div className="flex items-start justify-between gap-3"><div><h3 className="text-sm font-semibold text-slate-900 dark:text-white">Your next steps</h3><p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">Personal workspace snapshot</p></div><Clock3 size={16} className="text-forest-700 dark:text-forest-300" /></div><div className="mt-5 space-y-3"><div className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-3 dark:bg-white/[0.035]"><span className="text-xs text-slate-600 dark:text-slate-300">Today’s attendance</span><span className="text-[11px] font-semibold text-slate-900 dark:text-white">{attendanceLabel}</span></div><div className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-3 dark:bg-white/[0.035]"><span className="text-xs text-slate-600 dark:text-slate-300">Work hours</span><span className="text-[11px] font-semibold text-slate-900 dark:text-white">{data.office.workDayStart}–{data.office.workDayEnd}</span></div><a href="#leave" onClick={onNavigate} className="flex items-center justify-between rounded-xl border border-slate-200 px-3.5 py-3 text-xs font-semibold text-forest-900 dark:border-white/10 dark:text-forest-300"><span>Open my time off</span><ArrowRight size={14} /></a></div></section>}

      <section className={`${cardClass} overflow-hidden`}><header className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-white/[0.08]"><div><h3 className="text-sm font-semibold text-slate-900 dark:text-white">Upcoming time off</h3><p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">{team ? 'Approved absences in the next 30 days' : 'Your pending and approved requests'}</p></div><CalendarDays size={16} className="text-forest-700 dark:text-forest-300" /></header>{upcoming.length ? <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">{upcoming.map((item) => <article key={item.id} className="flex items-center gap-3 px-5 py-3.5"><span className="grid size-8 place-items-center rounded-lg bg-amber-50 text-amber-700 dark:bg-amber-300/10 dark:text-amber-200"><CalendarDays size={14} /></span><span className="min-w-0 flex-1"><span className="block truncate text-xs font-semibold text-slate-800 dark:text-slate-100">{item.employee ? `${item.employee.firstName} ${item.employee.lastName}` : `${item.type.toLowerCase()} leave`}</span><span className="mt-1 block text-[10px] text-slate-500 dark:text-slate-400">{formatDate(item.startDate, timeZone)}{item.startDate !== item.endDate ? ` – ${formatDate(item.endDate, timeZone)}` : ''} · {item.days} {item.days === 1 ? 'day' : 'days'}{item.status === 'PENDING' ? ' · Pending' : ''}</span></span></article>)}</div> : <p className="px-5 py-8 text-center text-xs text-slate-500 dark:text-slate-400">No upcoming leave requests.</p>}<a href="#leave" onClick={onNavigate} className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-[11px] font-semibold text-forest-900 dark:border-white/[0.08] dark:text-forest-300"><span>View time off</span><ArrowRight size={13} /></a></section>
    </div>

    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(320px,0.9fr)]">
      {showReviewQueue ? <section className={`${cardClass} overflow-hidden`}><header className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-white/[0.08]"><div><h3 className="text-sm font-semibold text-slate-900 dark:text-white">Review queue</h3><p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">Requests that need an authorized reviewer</p></div><FileClock size={16} className="text-amber-700 dark:text-amber-200" /></header><div className="grid grid-cols-2 gap-3 p-4">{data.canReviewLeave && <div className="rounded-xl bg-amber-50/70 p-3 dark:bg-amber-300/[0.06]"><p className="text-[10px] text-slate-500 dark:text-slate-400">Leave requests</p><p className="mt-1 text-xl font-semibold text-slate-900 dark:text-white">{data.reviewQueue.pendingLeave}</p></div>}{user.role === 'PROPRIETOR' && <div className="rounded-xl bg-rose-50/70 p-3 dark:bg-rose-300/[0.06]"><p className="text-[10px] text-slate-500 dark:text-slate-400">Employee approvals</p><p className="mt-1 text-xl font-semibold text-slate-900 dark:text-white">{data.reviewQueue.pendingAccounts}</p></div>}</div><a href={user.role === 'PROPRIETOR' ? '#approvals' : '#leave'} onClick={onNavigate} className="mx-4 mb-4 flex items-center justify-between rounded-xl border border-slate-200 px-3.5 py-3 text-[11px] font-semibold text-forest-900 dark:border-white/10 dark:text-forest-300"><span>Open review queue</span><ArrowRight size={13} /></a></section>
        : <section className={`${cardClass} overflow-hidden`}><header className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-white/[0.08]"><div><h3 className="text-sm font-semibold text-slate-900 dark:text-white">Office updates</h3><p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">Published for your team</p></div><Bell size={16} className="text-forest-700 dark:text-forest-300" /></header>{data.announcements.length ? <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">{data.announcements.map((item) => <article key={item.id} className="px-5 py-3.5"><h4 className="text-xs font-semibold text-slate-900 dark:text-white">{item.title}</h4><p className="mt-1 line-clamp-2 text-[11px] leading-5 text-slate-600 dark:text-slate-300">{item.body}</p></article>)}</div> : <p className="px-5 py-8 text-center text-xs text-slate-500 dark:text-slate-400">No published office updates yet.</p>}<a href="#settings" onClick={onNavigate} className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-[11px] font-semibold text-forest-900 dark:border-white/[0.08] dark:text-forest-300"><span>View office information</span><ArrowRight size={13} /></a></section>}
      {showReviewQueue && <section className={`${cardClass} overflow-hidden`}><header className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-white/[0.08]"><div><h3 className="text-sm font-semibold text-slate-900 dark:text-white">Office updates</h3><p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">Published for your team</p></div><Bell size={16} className="text-forest-700 dark:text-forest-300" /></header>{data.announcements.length ? <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">{data.announcements.map((item) => <article key={item.id} className="px-5 py-3.5"><h4 className="text-xs font-semibold text-slate-900 dark:text-white">{item.title}</h4><p className="mt-1 line-clamp-2 text-[11px] leading-5 text-slate-600 dark:text-slate-300">{item.body}</p></article>)}</div> : <p className="px-5 py-8 text-center text-xs text-slate-500 dark:text-slate-400">No published office updates yet.</p>}<a href="#settings" onClick={onNavigate} className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-[11px] font-semibold text-forest-900 dark:border-white/[0.08] dark:text-forest-300"><span>View office information</span><ArrowRight size={13} /></a></section>}
    </div>
  </div>;
}
