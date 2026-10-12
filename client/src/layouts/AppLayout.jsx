import { NavLink, Outlet } from 'react-router-dom';
import { Activity, Bell, CalendarDays, CircleDollarSign, LayoutDashboard, Users } from 'lucide-react';

const navItems = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/employees', label: 'Employees', icon: Users },
  { to: '/attendance', label: 'Attendance', icon: CalendarDays },
  { to: '/payroll', label: 'Payroll', icon: CircleDollarSign },
  { to: '/announcements', label: 'Announcements', icon: Bell },
];

export default function AppLayout() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 md:flex">
      <aside className="w-full border-b border-slate-200 bg-white p-4 md:min-h-screen md:w-64 md:border-b-0 md:border-r">
        <div className="mb-6 flex items-center gap-3 px-2">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-600 font-bold text-white">Y</div>
          <div><p className="font-bold">YCTC</p><p className="text-xs text-slate-500">Employee Management</p></div>
        </div>
        <nav className="flex gap-2 overflow-x-auto md:flex-col">
          {navItems.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) =>
              `flex shrink-0 items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium ${isActive ? 'bg-indigo-50 text-indigo-700' : 'text-slate-600 hover:bg-slate-100'}`
            }>
              <Icon size={18} />{label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-8 hidden rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-500 md:block">
          Single-organization workspace. Branch management is not included.
        </div>
      </aside>
      <main className="min-w-0 flex-1">
        <header className="flex items-center justify-between border-b border-slate-200 bg-white px-5 py-4 md:px-8">
          <div><p className="text-sm text-slate-500">Workspace</p><p className="font-semibold">Office Overview</p></div>
          <div className="flex items-center gap-3"><span className="hidden text-sm text-slate-500 sm:inline">Setup mode</span><div className="grid h-9 w-9 place-items-center rounded-full bg-indigo-100 text-sm font-semibold text-indigo-700">Y</div></div>
        </header>
        <div className="p-5 md:p-8"><Outlet /></div>
      </main>
    </div>
  );
}
