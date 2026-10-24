import { Users, CalendarCheck, ClipboardList, ShieldCheck, MoonStar } from 'lucide-react';

const features = [
  { icon: Users, title: 'Employee directory', description: 'Manage employee profiles and access.' },
  { icon: CalendarCheck, title: 'Attendance', description: 'Record check-in, check-out, and history.' },
  { icon: ClipboardList, title: 'Leave management', description: 'Submit and review leave requests.' },
  { icon: ShieldCheck, title: 'Role-based access', description: 'Separate permissions for each role.' },
];

export default function App() {
  return (
    <main className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <div className="mx-auto max-w-6xl px-5 py-12 sm:px-8">
        <header className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="grid size-11 place-items-center rounded-2xl bg-indigo-600 text-white">
              <Users size={22} />
            </div>
            <div>
              <p className="font-semibold tracking-tight">OfficeHub</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Employee Management System</p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Theme toggle placeholder"
            className="rounded-xl border border-slate-200 p-2.5 text-slate-600 hover:bg-white dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-900"
            title="Theme toggle will be implemented in a later step"
          >
            <MoonStar size={19} />
          </button>
        </header>

        <section className="mt-16 max-w-3xl">
          <p className="inline-flex rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-sm font-medium text-indigo-700 dark:border-indigo-900 dark:bg-indigo-950 dark:text-indigo-300">
            Project scaffold ready to build
          </p>
          <h1 className="mt-5 text-4xl font-bold tracking-tight sm:text-5xl">
            Your office, <span className="text-indigo-600 dark:text-indigo-400">organized.</span>
          </h1>
          <p className="mt-4 max-w-2xl text-lg leading-8 text-slate-600 dark:text-slate-300">
            A secure workspace for employee records, attendance, and leave management.
            We’ll implement each feature step by step.
          </p>
        </section>

        <section className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {features.map(({ icon: Icon, title, description }) => (
            <article key={title} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="grid size-10 place-items-center rounded-xl bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                <Icon size={20} />
              </div>
              <h2 className="mt-4 font-semibold">{title}</h2>
              <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-400">{description}</p>
            </article>
          ))}
        </section>

        <section className="mt-8 rounded-2xl border border-dashed border-slate-300 p-6 dark:border-slate-700">
          <h2 className="font-semibold">Next step</h2>
          <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-400">
            We’ll connect the Express API to Neon PostgreSQL, learn Prisma models and migrations,
            then implement registration approval and secure authentication.
          </p>
        </section>
      </div>
    </main>
  );
}
