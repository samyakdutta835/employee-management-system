import { useCallback, useEffect, useState } from 'react';
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  Check,
  ChevronDown,
  Clock3,
  FileClock,
  LayoutDashboard,
  LogOut,
  Menu,
  MoonStar,
  Settings2,
  ShieldCheck,
  Sun,
  UsersRound,
  UserRoundPlus,
  X,
} from 'lucide-react';
import { getApiHealth } from './services/health.js';
import { authApi } from './services/auth.js';
import AuthScreen from './components/AuthScreen.jsx';
import ApprovalsPanel from './components/ApprovalsPanel.jsx';
import AttendancePanel from './components/AttendancePanel.jsx';
import LeavePanel from './components/LeavePanel.jsx';
import OfficeOperationsPanel from './components/OfficeOperationsPanel.jsx';
import PeoplePanel from './components/PeoplePanel.jsx';
import ProfilePanel from './components/ProfilePanel.jsx';
import { useTheme } from './context/ThemeContext.jsx';

const sections = [
  {
    label: 'Workspace',
    items: [
      { id: 'overview', label: 'Overview', icon: LayoutDashboard },
      { id: 'people', label: 'People', icon: UsersRound },
      { id: 'attendance', label: 'Attendance', icon: Clock3 },
      { id: 'leave', label: 'Time off', icon: CalendarDays },
    ],
  },
  {
    label: 'Manage',
    items: [
      { id: 'approvals', label: 'Approvals', icon: FileClock },
      { id: 'settings', label: 'Settings', icon: Settings2 },
    ],
  },
];

const pages = {
  overview: { title: 'Overview', eyebrow: 'Your workspace' },
  people: { title: 'People', eyebrow: 'Workspace' },
  attendance: { title: 'Attendance', eyebrow: 'Workspace' },
  leave: { title: 'Time off', eyebrow: 'Workspace' },
  approvals: { title: 'Approvals', eyebrow: 'Manage' },
  settings: { title: 'Settings', eyebrow: 'Manage' },
  profile: { title: 'My profile', eyebrow: 'Account' },
};

const previewStats = [
  { label: 'Total people', value: '34', note: 'Across your workspace', icon: UsersRound, tint: 'forest', trend: '4 this month', direction: 'up' },
  { label: 'Present today', value: '29', note: '85% of your team', icon: Check, tint: 'green', trend: 'On track', direction: 'up' },
  { label: 'On time off', value: '2', note: 'Out of office today', icon: CalendarDays, tint: 'amber', trend: '2 out today', direction: 'down' },
  { label: 'Needs review', value: '3', note: 'Requests awaiting you', icon: FileClock, tint: 'rose', trend: '3 pending', direction: 'up' },
];

const team = [
  { name: 'Maya Chen', role: 'Product designer', initials: 'MC', color: 'bg-violet-100 text-violet-700 dark:bg-[#0b0d0c] dark:text-violet-300 dark:ring-1 dark:ring-white/10', status: 'In office', time: '9:02 AM' },
  { name: 'Arjun Patel', role: 'Software engineer', initials: 'AP', color: 'bg-sky-100 text-sky-700 dark:bg-[#0b0d0c] dark:text-sky-300 dark:ring-1 dark:ring-white/10', status: 'In office', time: '9:14 AM' },
  { name: 'Sofia Rivera', role: 'People operations', initials: 'SR', color: 'bg-rose-100 text-rose-700 dark:bg-[#0b0d0c] dark:text-rose-300 dark:ring-1 dark:ring-white/10', status: 'Remote', time: '8:48 AM' },
  { name: 'Noah Williams', role: 'Account manager', initials: 'NW', color: 'bg-amber-100 text-amber-700 dark:bg-[#0b0d0c] dark:text-amber-300 dark:ring-1 dark:ring-white/10', status: 'In office', time: '9:27 AM' },
];

const requests = [
  { name: 'Ethan Brooks', detail: 'Annual leave · 3 days', initials: 'EB', color: 'bg-emerald-100 text-emerald-700 dark:bg-[#0b0d0c] dark:text-emerald-300 dark:ring-1 dark:ring-white/10', when: 'Oct 28–30' },
  { name: 'Priya Shah', detail: 'Sick leave · 1 day', initials: 'PS', color: 'bg-pink-100 text-pink-700 dark:bg-[#0b0d0c] dark:text-pink-300 dark:ring-1 dark:ring-white/10', when: 'Oct 27' },
  { name: 'Leo Martin', detail: 'Annual leave · 2 days', initials: 'LM', color: 'bg-forest-100 text-forest-800 dark:bg-[#0b0d0c] dark:text-forest-300 dark:ring-1 dark:ring-white/10', when: 'Nov 3–4' },
];

function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

function getDateLabel() {
  return new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date());
}

function Brand() {
  return (
    <a href="#overview" className="flex items-center gap-3 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-forest-500">
      <span className="grid size-10 place-items-center rounded-[14px] bg-forest-800 text-white shadow-lg shadow-forest-800/20">
        <UsersRound size={20} strokeWidth={2.4} />
      </span>
      <span>
        <span className="block text-[17px] font-bold tracking-[-0.04em] text-slate-950 dark:text-white">worklance</span>
        <span className="-mt-0.5 block text-[10px] font-semibold uppercase tracking-[0.15em] text-slate-400">People, in sync</span>
      </span>
    </a>
  );
}

function Sidebar({ activePage, onNavigate, onOpenProfile, mobileOpen, onClose, user, onSignOut }) {
  const initials = `${user.firstName?.[0] ?? ''}${user.lastName?.[0] ?? ''}`.toUpperCase();
  const roleLabel = user.role === 'PROPRIETOR' ? 'Proprietor' : user.role === 'SENIOR_STAFF' ? 'Senior staff' : 'Employee';
  const canManageEmployees = user.role === 'PROPRIETOR' || user.permissions?.includes('MANAGE_EMPLOYEES');
  return (
    <>
      {mobileOpen && <button className="fixed inset-0 z-40 bg-slate-950/45 backdrop-blur-[2px] lg:hidden" aria-label="Close navigation" onClick={onClose} />}
      <aside className={`fixed inset-y-0 left-0 z-50 flex w-[268px] flex-col border-r border-slate-200/80 bg-white px-4 pb-4 pt-5 transition-transform dark:border-white/10 dark:bg-[#0b0d0c] lg:translate-x-0 ${mobileOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full'}`}>
        <div className="flex items-center justify-between px-2">
          <Brand />
          <button className="grid size-9 place-items-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-white/[0.06] lg:hidden" onClick={onClose} aria-label="Close navigation">
            <X size={19} />
          </button>
        </div>

        <div className="mt-8 flex w-full items-center gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/80 p-3 text-left dark:border-white/10 dark:bg-[#0b0d0c]">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-white text-forest-800 shadow-sm dark:bg-[#0b0d0c] dark:text-forest-300">
            <span className="size-2 rounded-full bg-emerald-500 ring-4 ring-emerald-500/10" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-xs font-semibold text-slate-800 dark:text-slate-100">Your workspace</span>
            <span className="mt-0.5 block truncate text-[11px] text-slate-500 dark:text-slate-400">Single office</span>
          </span>
          <ChevronDown size={15} className="text-slate-400" />
        </div>

        <nav aria-label="Main navigation" className="mt-8 flex-1 space-y-7 overflow-y-auto">
          {sections.map((section) => ({ ...section, items: section.items.filter((item) => {
            if (item.id === 'approvals') return user.role === 'PROPRIETOR';
            if (item.id === 'people') return canManageEmployees;
            return true;
          }) })).map((section) => (
            <div key={section.label}>
              <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.15em] text-slate-400">{section.label}</p>
              <div className="space-y-1">
                {section.items.map(({ id, label, icon: Icon, count, attention }) => {
                  const active = activePage === id;
                  return (
                    <a
                      key={id}
                      href={`#${id}`}
                      onClick={onNavigate}
                      aria-current={active ? 'page' : undefined}
                      className={`group flex h-10 items-center gap-3 rounded-xl px-3 text-[13px] font-medium transition ${active ? 'bg-forest-50 text-forest-950 dark:bg-forest-300/10 dark:text-forest-200 dark:ring-1 dark:ring-forest-300/20' : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-950 dark:text-slate-400 dark:hover:bg-white/[0.06] dark:hover:text-white'}`}
                    >
                      <Icon size={17} strokeWidth={active ? 2.1 : 1.8} />
                      <span className="flex-1">{label}</span>
                      {count && <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${attention ? 'bg-rose-50 text-rose-600 dark:bg-[#0b0d0c] dark:text-rose-300 dark:ring-1 dark:ring-white/10' : 'text-slate-400 group-hover:text-slate-500'}`}>{count}</span>}
                    </a>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="rounded-2xl border border-forest-200 bg-gradient-to-br from-forest-50 to-amber-50/70 p-3.5 dark:border-white/10 dark:from-[#0b0d0c] dark:to-[#0b0d0c]">
          <div className="flex items-center gap-2 text-forest-900 dark:text-forest-300">
            <ShieldCheck size={15} />
            <span className="text-[11px] font-semibold">Built for your team</span>
          </div>
          <p className="mt-1.5 text-[11px] leading-5 text-slate-600 dark:text-slate-400">One clear place for your people and everyday work.</p>
        </div>

        <div className="mt-4 flex items-center gap-2 border-t border-slate-100 px-2 pt-4 dark:border-white/10">
          <button type="button" onClick={onOpenProfile} className="flex min-w-0 flex-1 items-center gap-3 rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-forest-500">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-forest-100 text-xs font-bold text-forest-900 dark:bg-forest-300/15 dark:text-forest-200">{initials}</span>
            <span className="min-w-0 flex-1">
            <span className="block truncate text-xs font-semibold text-slate-800 dark:text-slate-100">{user.firstName} {user.lastName}</span>
            <span className="mt-0.5 block text-[10px] text-slate-500 dark:text-slate-400">{roleLabel}</span>
            </span>
          </button>
          <button type="button" onClick={onSignOut} className="grid size-8 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/[0.06] dark:hover:text-white" aria-label="Sign out" title="Sign out"><LogOut size={16} /></button>
        </div>
      </aside>
    </>
  );
}

function ApiStatus({ refreshKey, onRetry }) {
  const [status, setStatus] = useState('checking');
  useEffect(() => {
    const controller = new AbortController();
    setStatus('checking');
    getApiHealth(controller.signal)
      .then(() => setStatus('online'))
      .catch((error) => {
        if (error.name !== 'AbortError') setStatus('offline');
      });
    return () => controller.abort();
  }, [refreshKey]);

  const statusInfo = {
    checking: { label: 'Connecting to API', color: 'bg-amber-500' },
    online: { label: 'API connected', color: 'bg-emerald-500' },
    offline: { label: 'API unavailable', color: 'bg-rose-500' },
  }[status];

  return (
    <button type="button" onClick={onRetry} title="Retry API connection" className="inline-flex h-8 items-center gap-2 rounded-full border border-slate-200 bg-white px-3 text-[11px] font-medium text-slate-600 transition hover:border-slate-300 dark:border-white/10 dark:bg-[#0b0d0c] dark:text-slate-300 dark:hover:border-white/20">
      <span className={`size-1.5 rounded-full ${statusInfo.color} ${status === 'checking' ? 'animate-pulse' : ''}`} />
      <span className="hidden sm:inline">{statusInfo.label}</span>
      <span className="sm:hidden">API</span>
    </button>
  );
}

function Header({ page, onOpenMenu, onOpenProfile, theme, onToggleTheme, refreshKey, onRetryApi, user }) {
  const initials = `${user.firstName?.[0] ?? ''}${user.lastName?.[0] ?? ''}`.toUpperCase();
  return (
    <header className="sticky top-0 z-30 flex h-[70px] items-center justify-between border-b border-slate-200/80 bg-[#f6f4ed]/90 px-4 backdrop-blur-xl dark:border-white/10 dark:bg-[#000000]/90 sm:px-7 lg:px-9">
      <div className="flex min-w-0 items-center gap-3">
        <button onClick={onOpenMenu} className="grid size-9 shrink-0 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 dark:border-white/10 dark:bg-[#0b0d0c] dark:text-slate-300 lg:hidden" aria-label="Open navigation">
          <Menu size={18} />
        </button>
        <div className="hidden items-center gap-2 text-xs text-slate-400 sm:flex">
          <span>{page.eyebrow}</span><span className="text-slate-300 dark:text-slate-600">/</span>
        </div>
        <h1 className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">{page.title}</h1>
      </div>

      <div className="flex items-center gap-2 sm:gap-3">
        <ApiStatus refreshKey={refreshKey} onRetry={onRetryApi} />
        <span className="hidden h-6 w-px bg-slate-200 dark:bg-white/10 sm:block" />
        <button type="button" onClick={onToggleTheme} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`} title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`} className="grid size-9 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 dark:border-white/10 dark:bg-[#0b0d0c] dark:text-slate-300 dark:hover:bg-white/[0.08]">
          {theme === 'dark' ? <Sun size={17} /> : <MoonStar size={17} />}
        </button>
        <button type="button" onClick={onOpenProfile} aria-label={`Open profile for ${user.firstName} ${user.lastName}`} title={`${user.firstName} ${user.lastName}`} className="ml-1 grid size-8 place-items-center rounded-full bg-forest-100 text-[11px] font-bold text-forest-900 ring-2 ring-white dark:bg-forest-300/15 dark:text-forest-200 dark:ring-[#000000]">{initials}</button>
      </div>
    </header>
  );
}

function PreviewBanner() {
  return (
    <div className="mb-5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-forest-200 bg-forest-50/80 px-3.5 py-2.5 text-[11px] leading-5 text-forest-950 dark:border-white/10 dark:bg-[#0b0d0c] dark:text-forest-200">
      <span className="rounded-md bg-forest-100 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-forest-900 dark:bg-[#0b0d0c] dark:text-forest-200 dark:ring-1 dark:ring-white/10">Preview</span>
      <span>Dashboard metrics and charts are illustrative. Live records are available in each workspace section.</span>
    </div>
  );
}

function StatCard({ stat }) {
  const Icon = stat.icon;
  const tints = {
    forest: 'bg-forest-50 text-forest-800 dark:bg-[#0b0d0c] dark:text-forest-300 dark:ring-1 dark:ring-white/10',
    green: 'bg-emerald-50 text-emerald-600 dark:bg-[#0b0d0c] dark:text-emerald-300 dark:ring-1 dark:ring-white/10',
    amber: 'bg-amber-50 text-amber-600 dark:bg-[#0b0d0c] dark:text-amber-300 dark:ring-1 dark:ring-white/10',
    rose: 'bg-rose-50 text-rose-600 dark:bg-[#0b0d0c] dark:text-rose-300 dark:ring-1 dark:ring-white/10',
  };
  const Trend = stat.direction === 'down' ? ArrowDownRight : ArrowUpRight;
  return (
    <article className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_2px_10px_rgba(15,23,42,0.025)] dark:border-white/10 dark:bg-[#0b0d0c] sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{stat.label}</p>
          <p className="mt-2.5 text-[27px] font-semibold leading-none tracking-[-0.05em] text-slate-900 dark:text-white">{stat.value}</p>
        </div>
        <span className={`grid size-9 place-items-center rounded-xl ${tints[stat.tint]}`}><Icon size={17} /></span>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <span className="text-[10px] text-slate-400">{stat.note}</span>
        <span className={`inline-flex items-center gap-0.5 text-[10px] font-medium ${stat.direction === 'down' ? 'text-amber-600 dark:text-amber-300' : 'text-emerald-600 dark:text-emerald-300'}`}><Trend size={12} />{stat.trend}</span>
      </div>
    </article>
  );
}

function AttendanceChart() {
  return (
    <div className="relative mt-5 h-[186px] w-full">
      <div className="absolute inset-0 flex flex-col justify-between pb-6 pt-2" aria-hidden="true">
        {[0, 1, 2, 3].map((line) => <span key={line} className="border-t border-dashed border-slate-100 dark:border-white/[0.08]" />)}
      </div>
      <svg viewBox="0 0 560 180" preserveAspectRatio="none" className="relative h-[155px] w-full overflow-visible" role="img" aria-label="Sample weekly attendance trend, generally increasing through Friday">
        <defs>
          <linearGradient id="attendance-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#35745a" stopOpacity="0.2" />
            <stop offset="100%" stopColor="#35745a" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d="M0 112 C35 108 48 90 80 94 S135 112 160 87 S215 76 240 82 S295 94 320 66 S375 58 400 65 S455 70 480 43 S535 50 560 27 L560 180 L0 180 Z" fill="url(#attendance-fill)" />
        <path d="M0 112 C35 108 48 90 80 94 S135 112 160 87 S215 76 240 82 S295 94 320 66 S375 58 400 65 S455 70 480 43 S535 50 560 27" fill="none" stroke="#35745a" strokeWidth="3" strokeLinecap="round" />
        <circle cx="560" cy="27" r="5" fill="#35745a" stroke="white" strokeWidth="3" />
      </svg>
      <div className="absolute inset-x-0 bottom-0 flex justify-between text-[10px] font-medium text-slate-400"><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span><span>Sun</span></div>
    </div>
  );
}

function Dashboard({ onNavigate, canManageEmployees }) {
  return (
    <div className="mx-auto max-w-[1480px]">
      <PreviewBanner />
      <section className="relative mb-6 overflow-hidden rounded-[22px] border border-forest-200/90 bg-gradient-to-r from-[#e8f1e5] via-[#faf8f1] to-[#f4e8dc] px-5 py-5 dark:border-white/10 dark:from-[#07100c] dark:via-[#080a09] dark:to-[#100a07] sm:px-7 sm:py-6">
        <div className="pointer-events-none absolute -right-10 -top-24 size-64 rounded-full border-[34px] border-white/40 dark:border-white/[0.025]" />
        <div className="pointer-events-none absolute right-[17%] top-[-5.5rem] size-52 rounded-full border border-copper-400/30 dark:border-copper-300/10" />
        <div className="relative flex flex-wrap items-center justify-between gap-5">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-forest-900 dark:text-forest-300">{getDateLabel()}</p>
            <h2 className="mt-2 text-[25px] font-semibold tracking-[-0.045em] text-slate-900 dark:text-white sm:text-[29px]">{getGreeting()}, team <span className="text-copper-600 dark:text-copper-300" aria-hidden="true">✦</span></h2>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">Here’s what’s happening across your workspace today.</p>
          </div>
          {canManageEmployees && <a href="#people" onClick={onNavigate} className="inline-flex h-10 items-center gap-2 rounded-xl bg-forest-900 px-4 text-xs font-semibold text-white shadow-md shadow-forest-900/15 transition hover:bg-forest-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-600 focus-visible:ring-offset-2 dark:bg-forest-300 dark:text-[#10221f] dark:hover:bg-forest-200 dark:focus-visible:ring-offset-[#000000]">
            <UserRoundPlus size={15} /> Add a teammate <ArrowRight size={14} />
          </a>}
        </div>
      </section>

      <section aria-label="Workspace summary" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {previewStats.map((stat) => <StatCard key={stat.label} stat={stat} />)}
      </section>

      <section className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1.45fr)_minmax(300px,0.85fr)]">
        <article className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_10px_rgba(15,23,42,0.025)] dark:border-white/10 dark:bg-[#0b0d0c] sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Attendance overview</h3>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">People checked in this week</p>
            </div>
            <span className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-[10px] font-medium text-slate-600 dark:border-white/10 dark:text-slate-300">This week <ChevronDown size={13} /></span>
          </div>
          <div className="mt-4 flex items-end gap-2"><span className="text-[25px] font-semibold tracking-[-0.05em] text-slate-900 dark:text-white">86%</span><span className="mb-1 inline-flex items-center gap-0.5 text-[10px] font-medium text-emerald-600 dark:text-emerald-300"><ArrowUpRight size={12} /> 4.2%</span><span className="mb-1 text-[10px] text-slate-400">vs. last week</span></div>
          <AttendanceChart />
        </article>

        <article className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_10px_rgba(15,23,42,0.025)] dark:border-white/10 dark:bg-[#0b0d0c] sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div><h3 className="text-sm font-semibold text-slate-900 dark:text-white">Upcoming time off</h3><p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">Planned absences this month</p></div>
            <a href="#leave" onClick={onNavigate} className="grid size-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/[0.06] dark:hover:text-white" aria-label="View time off"><ArrowRight size={16} /></a>
          </div>
          <div className="mt-5 space-y-4">
            {requests.map((request, index) => (
              <div key={request.name} className={`flex items-center gap-3 ${index !== 0 ? 'border-t border-slate-100 pt-4 dark:border-white/[0.08]' : ''}`}>
                <span className={`grid size-9 shrink-0 place-items-center rounded-full text-[10px] font-semibold ${request.color}`}>{request.initials}</span>
                <span className="min-w-0 flex-1"><span className="block truncate text-xs font-semibold text-slate-800 dark:text-slate-100">{request.name}</span><span className="mt-1 block truncate text-[10px] text-slate-500 dark:text-slate-400">{request.detail}</span></span>
                <span className="shrink-0 text-[10px] font-medium text-slate-500 dark:text-slate-400">{request.when}</span>
              </div>
            ))}
          </div>
          <a href="#leave" onClick={onNavigate} className="mt-5 inline-flex items-center gap-1.5 text-[11px] font-semibold text-forest-900 hover:text-forest-950 dark:text-forest-300 dark:hover:text-forest-200">View time off calendar <ArrowRight size={13} /></a>
        </article>
      </section>

      <section className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1.45fr)_minmax(300px,0.85fr)]">
        <article className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_2px_10px_rgba(15,23,42,0.025)] dark:border-white/10 dark:bg-[#0b0d0c]">
          <div className="flex items-center justify-between gap-3 px-5 pb-3 pt-5 sm:px-6">
            <div><h3 className="text-sm font-semibold text-slate-900 dark:text-white">Your team</h3><p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">A quick look at today</p></div>
            {canManageEmployees && <a href="#people" onClick={onNavigate} className="inline-flex items-center gap-1 text-[11px] font-semibold text-forest-900 hover:text-forest-950 dark:text-forest-300 dark:hover:text-forest-200">View directory <ArrowRight size={13} /></a>}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] text-left">
              <thead><tr className="border-y border-slate-100 text-[9px] font-semibold uppercase tracking-[0.12em] text-slate-400 dark:border-white/10"><th className="px-5 py-2.5 font-semibold sm:px-6">Name</th><th className="px-3 py-2.5 font-semibold">Status</th><th className="px-3 py-2.5 font-semibold">Check in</th></tr></thead>
              <tbody>{team.map((person) => (
                <tr key={person.name} className="border-b border-slate-50 last:border-0 dark:border-white/[0.06]">
                  <td className="px-5 py-3 sm:px-6"><div className="flex items-center gap-2.5"><span className={`grid size-8 shrink-0 place-items-center rounded-full text-[9px] font-semibold ${person.color}`}>{person.initials}</span><span><span className="block text-[11px] font-semibold text-slate-800 dark:text-slate-100">{person.name}</span><span className="mt-0.5 block text-[9px] text-slate-500 dark:text-slate-400">{person.role}</span></span></div></td>
                  <td className="px-3 py-3"><span className="inline-flex items-center gap-1.5 text-[10px] text-slate-600 dark:text-slate-300"><span className={`size-1.5 rounded-full ${person.status === 'Remote' ? 'bg-blue-500' : 'bg-emerald-500'}`} />{person.status}</span></td>
                  <td className="px-3 py-3 text-[10px] text-slate-500 dark:text-slate-400">{person.time}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </article>

        <article className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_10px_rgba(15,23,42,0.025)] dark:border-white/10 dark:bg-[#0b0d0c] sm:p-6">
          <div className="flex items-start justify-between gap-3"><div><h3 className="text-sm font-semibold text-slate-900 dark:text-white">Needs your review</h3><p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">A few things to take a look at</p></div><span className="grid size-7 place-items-center rounded-lg bg-rose-50 text-[10px] font-bold text-rose-600 dark:bg-[#0b0d0c] dark:text-rose-300 dark:ring-1 dark:ring-white/10">3</span></div>
          <div className="mt-4 space-y-2.5">
            {[
            { title: 'Time off request', sub: 'Ethan Brooks · 3 days', icon: CalendarDays, tint: 'text-amber-600 bg-amber-50 dark:text-amber-300 dark:bg-[#0b0d0c] dark:ring-1 dark:ring-white/10' },
              { title: 'Profile update', sub: 'Sofia Rivera · Contact details', icon: UsersRound, tint: 'text-forest-900 bg-forest-50 dark:text-forest-300 dark:bg-[#0b0d0c] dark:ring-1 dark:ring-white/10' },
              { title: 'Time off request', sub: 'Priya Shah · 1 day', icon: CalendarDays, tint: 'text-rose-600 bg-rose-50 dark:text-rose-300 dark:bg-[#0b0d0c] dark:ring-1 dark:ring-white/10' },
            ].map(({ title, sub, icon: Icon, tint }) => <a key={`${title}-${sub}`} href="#approvals" onClick={onNavigate} className="flex items-center gap-3 rounded-xl border border-slate-100 p-2.5 transition hover:border-slate-200 hover:bg-slate-50/70 dark:border-white/10 dark:hover:border-white/20 dark:hover:bg-white/[0.04]"><span className={`grid size-8 shrink-0 place-items-center rounded-lg ${tint}`}><Icon size={15} /></span><span className="min-w-0 flex-1"><span className="block text-[10px] font-semibold text-slate-800 dark:text-slate-100">{title}</span><span className="mt-0.5 block truncate text-[9px] text-slate-500 dark:text-slate-400">{sub}</span></span><ArrowRight size={13} className="text-slate-400" /></a>)}
          </div>
          <a href="#approvals" onClick={onNavigate} className="mt-4 inline-flex items-center gap-1.5 text-[11px] font-semibold text-forest-900 hover:text-forest-950 dark:text-forest-300 dark:hover:text-forest-200">Go to approvals <ArrowRight size={13} /></a>
        </article>
      </section>
    </div>
  );
}

const moduleInfo = {
  people: { icon: UsersRound, phase: 'Phase 4', title: 'A thoughtful home for your people', description: 'The employee directory will bring profiles, contact details, role access, and team search together in one place.' },
  attendance: { icon: Clock3, phase: 'Phase 5', title: 'A clear view of the workday', description: 'Check-ins, attendance history, office hours, and authorized corrections will live here.' },
  leave: { icon: CalendarDays, phase: 'Phase 6', title: 'Time off, without the back and forth', description: 'Employees request leave here, while reviewers track decisions and upcoming absences.' },
  approvals: { icon: FileClock, phase: 'Phases 3–6', title: 'The right requests, in one queue', description: 'Pending registrations and office requests will be routed here according to each person’s permissions.' },
  settings: { icon: Settings2, phase: 'Phase 7', title: 'Make Worklance fit your office', description: 'Manage office rules, holidays, shared announcements, and workplace policies.' },
};

function ModulePlaceholder({ page, onBack }) {
  const info = moduleInfo[page];
  const Icon = info.icon;
  return (
    <div className="mx-auto flex min-h-[calc(100vh-150px)] max-w-3xl items-center justify-center py-10">
      <section className="w-full rounded-[24px] border border-slate-200/80 bg-white px-7 py-10 text-center shadow-[0_4px_20px_rgba(15,23,42,0.035)] dark:border-white/10 dark:bg-[#0b0d0c] sm:px-12 sm:py-14">
        <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-forest-50 text-forest-900 dark:bg-[#0b0d0c] dark:text-forest-300 dark:ring-1 dark:ring-white/10"><Icon size={24} /></span>
        <p className="mt-6 text-[10px] font-bold uppercase tracking-[0.16em] text-forest-900 dark:text-forest-300">{['leave', 'settings'].includes(page) ? `${info.phase} · Available now` : `Coming in ${info.phase}`}</p>
        <h2 className="mx-auto mt-2 max-w-lg text-2xl font-semibold tracking-[-0.04em] text-slate-900 dark:text-white">{info.title}</h2>
        <p className="mx-auto mt-3 max-w-lg text-sm leading-6 text-slate-500 dark:text-slate-400">{info.description}</p>
        <button type="button" onClick={onBack} className="mt-7 inline-flex h-10 items-center gap-2 rounded-xl bg-forest-900 px-4 text-xs font-semibold text-white transition hover:bg-forest-950 dark:bg-forest-300 dark:text-[#10221f] dark:hover:bg-forest-200"><LayoutDashboard size={15} /> Back to overview</button>
      </section>
    </div>
  );
}

function AccessNotice({ onBack, title = 'You do not have access to this page' }) {
  return <div className="mx-auto flex min-h-[calc(100vh-150px)] max-w-3xl items-center justify-center py-10"><section className="w-full rounded-[24px] border border-slate-200/80 bg-white px-7 py-10 text-center dark:border-white/10 dark:bg-[#0b0d0c] sm:px-12 sm:py-14"><span className="mx-auto grid size-14 place-items-center rounded-2xl bg-amber-50 text-amber-700 dark:bg-amber-300/10 dark:text-amber-200"><ShieldCheck size={23} /></span><h2 className="mt-5 text-xl font-semibold tracking-tight text-slate-950 dark:text-white">{title}</h2><p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500 dark:text-slate-400">Your account does not have permission to view this area. Contact your proprietor if you need access.</p><button type="button" onClick={onBack} className="mt-6 inline-flex h-10 items-center gap-2 rounded-xl bg-forest-900 px-4 text-xs font-semibold text-white dark:bg-forest-300 dark:text-[#10221f]"><LayoutDashboard size={15} /> Back to overview</button></section></div>;
}

export default function App() {
  const { theme, toggleTheme } = useTheme();
  const [activePage, setActivePage] = useState(() => window.location.hash.slice(1) || 'overview');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [apiRefreshKey, setApiRefreshKey] = useState(0);
  const [auth, setAuth] = useState({ loading: true, user: null, setupAvailable: false, officeName: 'Worklance Main Office' });

  useEffect(() => {
    let mounted = true;
    Promise.allSettled([authApi.setupStatus(), authApi.me()]).then(([setupResult, meResult]) => {
      if (!mounted) return;
      setAuth({
        loading: false,
        user: meResult.status === 'fulfilled' ? meResult.value.user : null,
        setupAvailable: setupResult.status === 'fulfilled' ? setupResult.value.setupAvailable : false,
        officeName: setupResult.status === 'fulfilled' ? setupResult.value.officeName : 'Worklance Main Office',
      });
    });
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    const updatePage = () => setActivePage(window.location.hash.slice(1) || 'overview');
    window.addEventListener('hashchange', updatePage);
    return () => window.removeEventListener('hashchange', updatePage);
  }, []);

  const closeMobileNav = useCallback(() => setMobileOpen(false), []);
  const navigateToOverview = useCallback(() => { window.location.hash = 'overview'; }, []);
  const navigateToProfile = useCallback(() => { window.location.hash = 'profile'; setMobileOpen(false); }, []);
  const updateAuthenticatedUser = useCallback((updatedUser) => {
    setAuth((current) => ({ ...current, user: { ...current.user, ...updatedUser } }));
  }, []);
  const canManageEmployees = auth.user?.role === 'PROPRIETOR' || auth.user?.permissions?.includes('MANAGE_EMPLOYEES');
  const page = pages[activePage] ?? pages.overview;

  const handleSignOut = useCallback(async () => {
    try { await authApi.logout(); } catch { /* Sign out locally even when the API is unavailable. */ }
    setAuth((current) => ({ ...current, user: null }));
    setActivePage('overview');
    window.location.hash = 'overview';
  }, []);

  if (auth.loading) {
    return <main className="app-shell grid min-h-screen place-items-center text-slate-500 dark:text-slate-400"><span className="inline-flex items-center gap-2 text-sm"><span className="size-2 animate-pulse rounded-full bg-forest-600" /> Connecting securely to Worklance…</span></main>;
  }
  if (!auth.user) {
    return <AuthScreen setupAvailable={auth.setupAvailable} officeName={auth.officeName} onAuthenticated={(user) => setAuth((current) => ({ ...current, user, setupAvailable: false }))} />;
  }

  return (
    <div className="app-shell min-h-screen text-slate-900 antialiased transition-colors dark:text-slate-100">
      <Sidebar activePage={activePage} onNavigate={closeMobileNav} onOpenProfile={navigateToProfile} mobileOpen={mobileOpen} onClose={closeMobileNav} user={auth.user} onSignOut={handleSignOut} />
      <div className="min-h-screen lg:pl-[268px]">
        <Header page={page} onOpenMenu={() => setMobileOpen(true)} onOpenProfile={navigateToProfile} theme={theme} onToggleTheme={toggleTheme} refreshKey={apiRefreshKey} onRetryApi={() => setApiRefreshKey((key) => key + 1)} user={auth.user} />
        <main className="px-4 pb-10 pt-5 sm:px-7 sm:pt-7 lg:px-9 lg:pt-8">
          {activePage === 'overview' || !pages[activePage]
            ? <Dashboard onNavigate={closeMobileNav} canManageEmployees={canManageEmployees} />
            : activePage === 'profile'
              ? <ProfilePanel user={auth.user} onUpdated={updateAuthenticatedUser} />
              : activePage === 'attendance'
                ? <AttendancePanel user={auth.user} />
                : activePage === 'leave'
                  ? <LeavePanel user={auth.user} />
                  : activePage === 'settings'
                    ? <OfficeOperationsPanel user={auth.user} />
              : activePage === 'people' && canManageEmployees
                ? <PeoplePanel user={auth.user} onCurrentUserUpdated={updateAuthenticatedUser} />
                : activePage === 'people'
                  ? <AccessNotice onBack={navigateToOverview} title="Directory access is restricted" />
            : activePage === 'approvals' && auth.user.role === 'PROPRIETOR'
              ? <ApprovalsPanel />
              : activePage === 'approvals'
                ? <AccessNotice onBack={navigateToOverview} title="Approval access is restricted" />
                : <ModulePlaceholder page={activePage} onBack={navigateToOverview} />}
        </main>
      </div>
    </div>
  );
}
