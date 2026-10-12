import { Link } from 'react-router-dom';
export default function NotFoundPage() {
  return <section className="rounded-2xl border border-slate-200 bg-white p-8"><h1 className="text-2xl font-bold">Page not found</h1><p className="mt-2 text-slate-500">This module will be added in a later phase.</p><Link className="mt-4 inline-block text-indigo-700 hover:underline" to="/">Back to dashboard</Link></section>;
}
