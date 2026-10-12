import { Link } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';

export default function LoginPage() {
  return (
    <main className="grid min-h-screen place-items-center bg-slate-50 p-5">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="mb-6 grid h-12 w-12 place-items-center rounded-2xl bg-indigo-600 text-white"><ShieldCheck /></div>
        <h1 className="text-2xl font-bold">Sign in to YCTC</h1>
        <p className="mt-2 text-sm text-slate-500">The login form will be connected during Phase 2.</p>
        <div className="mt-6 rounded-xl bg-amber-50 p-4 text-sm text-amber-800">Authentication is not enabled in this scaffold. Do not use this page as a production login.</div>
        <Link className="mt-6 inline-block text-sm font-semibold text-indigo-700 hover:underline" to="/">Return to dashboard</Link>
      </section>
    </main>
  );
}
