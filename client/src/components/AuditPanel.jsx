import { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';

const baseUrl = (import.meta.env.VITE_API_BASE_URL?.trim().replace(/\/+$/, '') ?? '');
const categories = [['', 'All activity'], ['accounts', 'Accounts and security'], ['payroll', 'Payroll'], ['attendance', 'Attendance'], ['leave', 'Leave'], ['office', 'Office and branches']];

export default function AuditPanel() {
  const [category, setCategory] = useState('');
  const [entries, setEntries] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setEntries([]);
    setCursor(null);
    setLoading(true);
    setError('');
    loadPage(category, null, controller.signal).then((data) => {
      if (!controller.signal.aborted) { setEntries(data.entries); setCursor(data.nextCursor); }
    }).catch((err) => { if (!controller.signal.aborted) setError(err.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [category, revision]);

  async function more() {
    if (!cursor || loading) return;
    setLoading(true);
    setError('');
    try {
      const data = await loadPage(category, cursor);
      setEntries((current) => [...current, ...data.entries]);
      setCursor(data.nextCursor);
    } catch (err) { setError(err.message); }
    finally { setLoading(false); }
  }

  return <section className="mx-auto max-w-5xl space-y-5">
    <header className="rounded-3xl border border-slate-200 bg-white p-6 dark:border-white/10 dark:bg-[#0b0d0c]">
      <div className="flex items-center gap-3 text-forest-800 dark:text-forest-300"><ShieldCheck size={22} /><span className="text-sm font-semibold">Proprietor tools</span></div>
      <h1 className="mt-3 text-2xl font-semibold text-slate-950 dark:text-white">Audit history</h1>
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Review recorded changes across your office. Sensitive record details are excluded from this list.</p>
    </header>
    <div className="flex flex-wrap items-end gap-3">
      <label className="grid gap-1 text-sm font-medium text-slate-700 dark:text-slate-300">Category
        <select disabled={loading} value={category} onChange={(event) => setCategory(event.target.value)} className="rounded-xl border border-slate-300 bg-white px-3 py-2 dark:border-white/15 dark:bg-[#151817]">
          {categories.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <button disabled={loading} onClick={() => setRevision((value) => value + 1)} className="rounded-xl border border-slate-300 px-4 py-2 text-sm disabled:opacity-50 dark:border-white/15">Refresh</button>
    </div>
    {error && <p role="alert" className="text-sm text-red-600 dark:text-red-300">{error}</p>}
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-white/10 dark:bg-[#0b0d0c]">
      {entries.map((entry) => <article key={entry.id} className="flex flex-wrap justify-between gap-2 border-b border-slate-200 p-4 text-sm dark:border-white/10">
        <div><p className="font-semibold text-slate-900 dark:text-white">{entry.action.replaceAll('_', ' ').toLowerCase()}</p><p className="mt-1 text-slate-500 dark:text-slate-400">{entry.targetType} · {entry.actor}</p></div>
        <time className="text-slate-500 dark:text-slate-400" dateTime={entry.createdAt}>{new Date(entry.createdAt).toLocaleString()}</time>
      </article>)}
      {!entries.length && <p className="p-5 text-sm text-slate-500">{loading ? 'Loading audit history…' : 'No audit entries found.'}</p>}
    </div>
    {cursor && <button disabled={loading} onClick={more} className="rounded-xl border border-slate-300 px-4 py-2 text-sm disabled:opacity-50 dark:border-white/15">{loading ? 'Loading…' : 'Load more'}</button>}
  </section>;
}

async function loadPage(category, cursor, signal) {
  const params = new URLSearchParams();
  if (category) params.set('category', category);
  if (cursor) params.set('cursor', cursor);
  const response = await fetch(`${baseUrl}/api/audit${params.size ? `?${params}` : ''}`, { credentials: 'include', signal });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Could not load audit history.');
  return data;
}
