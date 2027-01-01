import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Building2,
  CalendarDays,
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
  WalletCards,
  X,
} from 'lucide-react';
import { getApiHealth } from './services/health.js';
import { authApi } from './services/auth.js';
import AuthScreen from './components/AuthScreen.jsx';
import NotificationBell from './components/NotificationBell.jsx';
import LocationMonitor from './components/LocationMonitor.jsx';
import { useTheme } from './context/ThemeContext.jsx';

const ApprovalsPanel = lazy(() => import('./components/ApprovalsPanel.jsx'));
const AttendancePanel = lazy(() => import('./components/AttendancePanel.jsx'));
const DashboardPanel = lazy(() => import('./components/DashboardPanel.jsx'));
const LeavePanel = lazy(() => import('./components/LeavePanel.jsx'));
const OfficeOperationsPanel = lazy(() => import('./components/OfficeOperationsPanel.jsx'));
const PeoplePanel = lazy(() => import('./components/PeoplePanel.jsx'));
const ProfilePanel = lazy(() => import('./components/ProfilePanel.jsx'));
const ReportsPanel = lazy(() => import('./components/ReportsPanel.jsx'));
const BranchesPanel = lazy(() => import('./components/BranchesPanel.jsx'));
const PayrollPanel = lazy(() => import('./components/PayrollPanel.jsx'));
const AuditPanel = lazy(() => import('./components/AuditPanel.jsx'));

const sections = [
  {
    label: 'Workspace',
    items: [
      { id: 'overview', label: 'Overview', icon: LayoutDashboard },
      { id: 'people', label: 'People', icon: UsersRound },
      { id: 'attendance', label: 'Attendance', icon: Clock3 },
      { id: 'leave', label: 'Time off', icon: CalendarDays },
      { id: 'payroll', label: 'Payroll', icon: WalletCards },
    ],
  },
  {
    label: 'Manage',
    items: [
      { id: 'approvals', label: 'Approvals', icon: FileClock },
      { id: 'reports', label: 'Reports', icon: BarChart3 },
      { id: 'settings', label: 'Settings', icon: Settings2 },
      { id: 'branches', label: 'Branches', icon: Building2 },
      { id: 'audit', label: 'Audit history', icon: ShieldCheck },
    ],
  },
];

const pages = {
  overview: { title: 'Overview', eyebrow: 'Your workspace' },
  people: { title: 'People', eyebrow: 'Workspace' },
  attendance: { title: 'Attendance', eyebrow: 'Workspace' },
  leave: { title: 'Time off', eyebrow: 'Workspace' },
  approvals: { title: 'Approvals', eyebrow: 'Manage' },
  reports: { title: 'Reports', eyebrow: 'Insights' },
  settings: { title: 'Settings', eyebrow: 'Manage' },
  branches: { title: 'Branches', eyebrow: 'Manage' },
  profile: { title: 'My profile', eyebrow: 'Account' },
  payroll: { title: 'Payroll', eyebrow: 'People operations' },
  audit: { title: 'Audit history', eyebrow: 'Manage' },
};

function Brand() {
  return (
    <a href="#overview" className="flex items-center gap-3 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-forest-500">
      <span className="grid size-10 place-items-center rounded-[14px] bg-forest-800 text-white shadow-lg shadow-forest-800/20">
        <UsersRound size={20} strokeWidth={2.4} />
      </span>
      <span>
        <span className="block text-[17px] font-bold tracking-[-0.04em] text-slate-950 dark:text-white">SCTC</span>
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
      <aside className={`fixed inset-y-0 left-0 z-50 flex w-[min(268px,calc(100vw-1.5rem))] flex-col border-r border-slate-200/80 bg-white px-4 pb-4 pt-5 transition-transform dark:border-white/10 dark:bg-[#0b0d0c] lg:translate-x-0 ${mobileOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full'}`}>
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
            <span className="mt-0.5 block truncate text-[11px] text-slate-500 dark:text-slate-400">{user.branch?.name ?? user.office?.name ?? 'SCTC Bandel Branch'}</span>
          </span>
          <ChevronDown size={15} className="text-slate-400" />
        </div>

        <nav aria-label="Main navigation" className="mt-8 flex-1 space-y-7 overflow-y-auto">
          {sections.map((section) => ({ ...section, items: section.items.filter((item) => {
            if (item.id === 'approvals') return user.role === 'PROPRIETOR';
            if (item.id === 'branches') return user.role === 'PROPRIETOR';
            if (item.id === 'audit') return user.role === 'PROPRIETOR';
            if (item.id === 'people') return canManageEmployees;
            if (item.id === 'reports') return user.role === 'PROPRIETOR' || user.permissions?.includes('VIEW_REPORTS');
            if (item.id === 'payroll') return ['PROPRIETOR', 'SENIOR_STAFF', 'EMPLOYEE'].includes(user.role);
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
    <header className="sticky top-0 z-30 flex h-[70px] items-center justify-between gap-2 border-b border-slate-200/80 bg-[#f6f4ed]/90 px-3 backdrop-blur-xl dark:border-white/10 dark:bg-[#000000]/90 sm:px-7 lg:px-9">
      <div className="flex min-w-0 items-center gap-2 sm:gap-3">
        <button onClick={onOpenMenu} className="grid size-9 shrink-0 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 dark:border-white/10 dark:bg-[#0b0d0c] dark:text-slate-300 lg:hidden" aria-label="Open navigation">
          <Menu size={18} />
        </button>
        <div className="hidden items-center gap-2 text-xs text-slate-400 sm:flex">
          <span>{page.eyebrow}</span><span className="text-slate-300 dark:text-slate-600">/</span>
        </div>
        <h1 className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">{page.title}</h1>
      </div>

      <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
        <ApiStatus refreshKey={refreshKey} onRetry={onRetryApi} />
        <NotificationBell />
        <span className="hidden h-6 w-px bg-slate-200 dark:bg-white/10 sm:block" />
        <button type="button" onClick={onToggleTheme} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`} title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`} className="grid size-9 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 dark:border-white/10 dark:bg-[#0b0d0c] dark:text-slate-300 dark:hover:bg-white/[0.08]">
          {theme === 'dark' ? <Sun size={17} /> : <MoonStar size={17} />}
        </button>
        <button type="button" onClick={onOpenProfile} aria-label={`Open profile for ${user.firstName} ${user.lastName}`} title={`${user.firstName} ${user.lastName}`} className="ml-1 grid size-8 place-items-center rounded-full bg-forest-100 text-[11px] font-bold text-forest-900 ring-2 ring-white dark:bg-forest-300/15 dark:text-forest-200 dark:ring-[#000000]">{initials}</button>
      </div>
    </header>
  );
}

const moduleInfo = {
  people: { icon: UsersRound, phase: 'Phase 4', title: 'A thoughtful home for your people', description: 'The employee directory will bring profiles, contact details, role access, and team search together in one place.' },
  attendance: { icon: Clock3, phase: 'Phase 5', title: 'A clear view of the workday', description: 'Check-ins, attendance history, office hours, and authorized corrections will live here.' },
  leave: { icon: CalendarDays, phase: 'Phase 6', title: 'Time off, without the back and forth', description: 'Employees request leave here, while reviewers track decisions and upcoming absences.' },
  approvals: { icon: FileClock, phase: 'Phases 3–6', title: 'The right requests, in one queue', description: 'Pending registrations and office requests will be routed here according to each person’s permissions.' },
  settings: { icon: Settings2, phase: 'Phase 7', title: 'Make SCTC fit your office', description: 'Manage office rules, holidays, shared announcements, and workplace policies.' },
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
  const [auth, setAuth] = useState({ loading: true, user: null, setupAvailable: false, officeName: 'SCTC' });
  const [locationNotice, setLocationNotice] = useState('');
  const onLocationEnded = useCallback((message) => {
    setLocationNotice(message);
    setAuth((current) => ({ ...current, user: null }));
    setMobileOpen(false);
    window.location.hash = 'overview';
  }, []);

  useEffect(() => {
    let mounted = true;
    Promise.allSettled([authApi.setupStatus(), authApi.me()]).then(([setupResult, meResult]) => {
      if (!mounted) return;
      setAuth({
        loading: false,
        user: meResult.status === 'fulfilled' ? meResult.value.user : null,
        setupAvailable: setupResult.status === 'fulfilled' ? setupResult.value.setupAvailable : false,
        officeName: setupResult.status === 'fulfilled' ? setupResult.value.officeName : 'SCTC',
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
  const canViewReports = auth.user?.role === 'PROPRIETOR' || auth.user?.permissions?.includes('VIEW_REPORTS');
  const page = pages[activePage] ?? pages.overview;

  const handleSignOut = useCallback(async () => {
    try { await authApi.logout(); } catch { /* Sign out locally even when the API is unavailable. */ }
    setAuth((current) => ({ ...current, user: null }));
    setActivePage('overview');
    window.location.hash = 'overview';
  }, []);

  if (auth.loading) {
    return <main className="app-shell grid min-h-screen place-items-center text-slate-500 dark:text-slate-400"><span className="inline-flex items-center gap-2 text-sm"><span className="size-2 animate-pulse rounded-full bg-forest-600" /> Connecting securely to SCTC…</span></main>;
  }
  if (!auth.user) {
    return <AuthScreen setupAvailable={auth.setupAvailable} officeName={auth.officeName} locationNotice={locationNotice} onAuthenticated={(user) => { setLocationNotice(''); setAuth((current) => ({ ...current, user, setupAvailable: false })); }} />;
  }

  return (
    <div className="app-shell min-h-screen text-slate-900 antialiased transition-colors dark:text-slate-100">
      {auth.user.role !== 'PROPRIETOR' && <LocationMonitor onEnded={onLocationEnded} />}
      <Sidebar activePage={activePage} onNavigate={closeMobileNav} onOpenProfile={navigateToProfile} mobileOpen={mobileOpen} onClose={closeMobileNav} user={auth.user} onSignOut={handleSignOut} />
      <div className="min-h-screen min-w-0 lg:pl-[268px]">
        <Header page={page} onOpenMenu={() => setMobileOpen(true)} onOpenProfile={navigateToProfile} theme={theme} onToggleTheme={toggleTheme} refreshKey={apiRefreshKey} onRetryApi={() => setApiRefreshKey((key) => key + 1)} user={auth.user} />
        <main className="min-w-0 px-4 pb-10 pt-5 sm:px-7 sm:pt-7 lg:px-9 lg:pt-8">
          <Suspense fallback={<div className="grid min-h-56 place-items-center text-sm text-slate-500 dark:text-slate-400" role="status">Loading workspace…</div>}>
          {activePage === 'overview' || !pages[activePage]
            ? <DashboardPanel user={auth.user} onNavigate={closeMobileNav} />
            : activePage === 'profile'
              ? <ProfilePanel user={auth.user} onUpdated={updateAuthenticatedUser} />
              : activePage === 'payroll'
                ? <PayrollPanel user={auth.user} />
                : activePage === 'audit'
                  ? auth.user.role === 'PROPRIETOR' ? <AuditPanel /> : <AccessNotice onBack={navigateToOverview} />
              : activePage === 'attendance'
                ? <AttendancePanel user={auth.user} />
                : activePage === 'leave'
                  ? <LeavePanel user={auth.user} />
                  : activePage === 'settings'
                    ? <OfficeOperationsPanel user={auth.user} />
                    : activePage === 'branches' && auth.user.role === 'PROPRIETOR'
                      ? <BranchesPanel />
                    : activePage === 'branches'
                      ? <AccessNotice onBack={navigateToOverview} title="Branch management is restricted" />
                    : activePage === 'reports' && canViewReports
                      ? <ReportsPanel user={auth.user} />
                      : activePage === 'reports'
                        ? <AccessNotice onBack={navigateToOverview} title="Report access is restricted" />
              : activePage === 'people' && canManageEmployees
                ? <PeoplePanel user={auth.user} onCurrentUserUpdated={updateAuthenticatedUser} />
                : activePage === 'people'
                  ? <AccessNotice onBack={navigateToOverview} title="Directory access is restricted" />
            : activePage === 'approvals' && auth.user.role === 'PROPRIETOR'
              ? <ApprovalsPanel />
              : activePage === 'approvals'
                ? <AccessNotice onBack={navigateToOverview} title="Approval access is restricted" />
                : <ModulePlaceholder page={activePage} onBack={navigateToOverview} />}
          </Suspense>
        </main>
      </div>
    </div>
  );
}
