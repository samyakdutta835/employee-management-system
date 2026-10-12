import { Activity, ArrowUpRight, CalendarCheck, CircleDollarSign, Users } from 'lucide-react';

const stats = [
  { label: 'Total employees', value: '—', note: 'Connect employee module', icon: Users },
  { label: 'Present today', value: '—', note: 'Attendance data pending', icon: CalendarCheck },
  { label: 'Pending leave', value: '—', note: 'Leave module pending', icon: Activity },
  { label: 'Payroll status', value: 'Not set up', note: 'Payroll module pending', icon: CircleDollarSign },
];

export default function DashboardPage() {
  return (
    <div className="mx-auto max-w-7xl space-y-7">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div><p className="text-sm font-semibold uppercase tracking-wider text-indigo-600">YCTC workspace</p><h1 className="mt-2 text-3xl font-bold tracking-tight">Dashboard</h1><p className="mt-2 text-slate-500">Your employee operations, in one place.</p></div>
        <span className="inline-flex w-fit items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800"><span className="h-2 w-2 rounded-full bg-amber-500" />Initial setup</span>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map(({ label, value, note, icon: Icon }) => (
          <section key={label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between"><p className="text-sm font-medium text-slate-500">{label}</p><span className="rounded-xl bg-indigo-50 p-2 text-indigo-700"><Icon size={19} /></span></div>
            <p className="mt-5 text-2xl font-bold">{value}</p><p className="mt-2 text-xs text-slate-500">{note}</p>
          </section>
        ))}
      </div>
      <div className="grid gap-5 lg:grid-cols-3">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-2">
          <div className="flex items-center justify-between"><h2 className="font-semibold">Getting started</h2><ArrowUpRight size={18} className="text-slate-400" /></div>
          <ol className="mt-5 space-y-4">
            {['Install frontend and backend dependencies', 'Connect PostgreSQL and run the first migration', 'Create secure login and role permissions', 'Build employee records and attendance workflows'].map((item, index) => (
              <li key={item} className="flex items-start gap-3"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-slate-100 text-xs font-semibold">{index + 1}</span><span className="pt-1 text-sm text-slate-600">{item}</span></li>
            ))}
          </ol>
        </section>
        <section className="rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="font-semibold">System status</h2>
          <div className="mt-5 space-y-4 text-sm">
            <div className="flex items-center justify-between"><span className="text-slate-600">Frontend scaffold</span><span className="font-medium text-emerald-700">Ready</span></div>
            <div className="flex items-center justify-between"><span className="text-slate-600">API foundation</span><span className="font-medium text-amber-700">To start</span></div>
            <div className="flex items-center justify-between"><span className="text-slate-600">Database</span><span className="font-medium text-amber-700">To configure</span></div>
          </div>
        </section>
      </div>
    </div>
  );
}
