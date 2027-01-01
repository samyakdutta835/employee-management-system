import { useEffect, useState } from 'react';
import { Building2, Check, LoaderCircle, MapPin, Plus, Star } from 'lucide-react';
import { branchApi } from '../services/branches.js';
import BranchLocationSettings from './BranchLocationSettings.jsx';

const cardClass = 'rounded-2xl border border-slate-200/80 bg-white shadow-[0_2px_10px_rgba(15,23,42,0.025)] dark:border-white/10 dark:bg-[#0b0d0c]';
const fieldClass = 'mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-forest-500 focus:ring-4 focus:ring-forest-500/10 dark:border-white/10 dark:bg-[#090a0a] dark:text-white dark:focus:border-forest-300';

const blankDraft = { code: '', name: '', address: '', isActive: true, isDefault: false };

export default function BranchesPanel() {
  const [branches, setBranches] = useState([]);
  const [draft, setDraft] = useState(blankDraft);
  const [editingId, setEditingId] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      const result = await branchApi.list();
      setBranches(result.branches);
    } catch (loadError) {
      setError(loadError.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  function startCreate() {
    setEditingId('');
    setDraft(blankDraft);
    setShowForm(true);
    setError('');
    setNotice('');
  }

  function startEdit(branch) {
    setEditingId(branch.id);
    setDraft({ code: branch.code, name: branch.name, address: branch.address ?? '', isActive: branch.isActive, isDefault: branch.isDefault });
    setShowForm(true);
    setError('');
    setNotice('');
  }

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const payload = { ...draft, code: draft.code.trim().toUpperCase(), name: draft.name.trim(), address: draft.address.trim() || null };
      if (editingId) await branchApi.update(editingId, payload);
      else await branchApi.create(payload);
      setNotice(editingId ? 'Branch details updated.' : 'Branch created.');
      setShowForm(false);
      setEditingId('');
      setDraft(blankDraft);
      await load();
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setBusy(false);
    }
  }

  async function setDefault(branch) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await branchApi.update(branch.id, { isDefault: true });
      setNotice(`${branch.name} is now the default branch for new accounts.`);
      await load();
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(branch) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await branchApi.update(branch.id, { isActive: !branch.isActive });
      setNotice(branch.isActive ? 'Branch deactivated.' : 'Branch reactivated.');
      await load();
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setBusy(false);
    }
  }

  return <div className="mx-auto max-w-[1120px] space-y-5">
    <section className="relative overflow-hidden rounded-[22px] border border-forest-200/90 bg-gradient-to-r from-[#e8f1e5] via-[#faf8f1] to-[#f4e8dc] px-5 py-5 dark:border-white/10 dark:from-[#07100c] dark:via-[#080a09] dark:to-[#100a07] sm:px-7 sm:py-6">
      <div className="pointer-events-none absolute -right-10 -top-24 size-64 rounded-full border-[34px] border-white/40 dark:border-white/[0.025]" />
      <div className="relative flex flex-wrap items-end justify-between gap-4"><div><p className="text-[10px] font-bold uppercase tracking-[0.15em] text-forest-900 dark:text-forest-300">Branches</p><h2 className="mt-2 text-2xl font-semibold tracking-[-0.045em] text-slate-950 dark:text-white">Manage office locations</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600 dark:text-slate-300">Create branches, set the default location for new accounts, and manage active status. Existing office data stays with SCTC Bandel Branch.</p></div><button type="button" onClick={startCreate} className="inline-flex h-10 items-center gap-2 rounded-xl bg-forest-900 px-3.5 text-xs font-semibold text-white dark:bg-forest-300 dark:text-[#10221f]"><Plus size={15} /> Add branch</button></div>
    </section>

    {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-300/15 dark:bg-rose-300/[0.06] dark:text-rose-200">{error}</p>}
    {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-300/15 dark:bg-emerald-300/[0.06] dark:text-emerald-200">{notice}</p>}

    {showForm && <section className={`${cardClass} p-5 sm:p-6`}><div className="mb-4"><p className="text-[10px] font-bold uppercase tracking-[0.14em] text-forest-800 dark:text-forest-300">{editingId ? 'Update location' : 'New location'}</p><h3 className="mt-1 text-lg font-semibold text-slate-950 dark:text-white">{editingId ? 'Edit branch' : 'Create a branch'}</h3></div><form onSubmit={submit} className="grid gap-3 sm:grid-cols-2"><label className="text-xs font-semibold text-slate-700 dark:text-slate-200">Branch code<input className={fieldClass} value={draft.code} onChange={(event) => setDraft((current) => ({ ...current, code: event.target.value }))} maxLength={24} required placeholder="e.g. MAGRA" /></label><label className="text-xs font-semibold text-slate-700 dark:text-slate-200">Branch name<input className={fieldClass} value={draft.name} onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))} maxLength={100} required placeholder="e.g. Magra Branch" /></label><label className="text-xs font-semibold text-slate-700 dark:text-slate-200 sm:col-span-2">Address<input className={fieldClass} value={draft.address} onChange={(event) => setDraft((current) => ({ ...current, address: event.target.value }))} maxLength={255} placeholder="Optional" /></label><div className="flex flex-wrap gap-5 sm:col-span-2"><label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300"><input type="checkbox" className="accent-[#2f6b50]" checked={draft.isActive} onChange={(event) => setDraft((current) => ({ ...current, isActive: event.target.checked, isDefault: event.target.checked ? current.isDefault : false }))} />Active branch</label><label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300"><input type="checkbox" className="accent-[#2f6b50]" checked={draft.isDefault} disabled={!draft.isActive || (editingId && branches.find((branch) => branch.id === editingId)?.isDefault)} onChange={(event) => setDraft((current) => ({ ...current, isDefault: event.target.checked }))} />Default for new accounts</label></div>{error && <p role="alert" className="sm:col-span-2 text-xs text-rose-600 dark:text-rose-300">{error}</p>}<div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-white/[0.08] sm:col-span-2"><button type="button" onClick={() => { setShowForm(false); setError(''); }} className="h-9 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-600 dark:border-white/10 dark:text-slate-300">Cancel</button><button type="submit" disabled={busy} className="inline-flex h-9 items-center gap-2 rounded-lg bg-forest-900 px-3.5 text-xs font-semibold text-white disabled:opacity-50 dark:bg-forest-300 dark:text-[#10221f]">{busy && <LoaderCircle size={14} className="animate-spin" />}{editingId ? 'Save branch' : 'Create branch'}</button></div></form></section>}

    <BranchLocationSettings branches={branches} onSaved={load} />
    <section className={`${cardClass} overflow-hidden`}>
      {loading ? <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500 dark:text-slate-400"><LoaderCircle size={17} className="animate-spin" />Loading branches…</div> : <div className="divide-y divide-slate-100 dark:divide-white/[0.07]">{branches.map((branch) => <article key={branch.id} className="flex flex-wrap items-center gap-4 px-5 py-4 sm:px-6"><span className="grid size-10 shrink-0 place-items-center rounded-xl bg-forest-50 text-forest-900 dark:bg-forest-300/10 dark:text-forest-200"><Building2 size={18} /></span><div className="min-w-[180px] flex-1"><div className="flex flex-wrap items-center gap-2"><h3 className="text-sm font-semibold text-slate-900 dark:text-white">{branch.name}</h3><span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold tracking-wide text-slate-500 dark:bg-white/[0.06] dark:text-slate-300">{branch.code}</span>{branch.isDefault && <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[9px] font-semibold text-amber-700 dark:bg-amber-300/10 dark:text-amber-200"><Star size={10} /> Default</span>}{!branch.isActive && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[9px] font-semibold text-slate-500 dark:bg-white/[0.06] dark:text-slate-400">Inactive</span>}</div><p className="mt-1 flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400"><MapPin size={11} />{branch.address || 'No address added'} · {branch._count.employees} assigned accounts</p></div><div className="flex flex-wrap gap-2"><button type="button" disabled={busy} onClick={() => startEdit(branch)} className="h-8 rounded-lg border border-slate-200 px-2.5 text-[10px] font-semibold text-slate-600 dark:border-white/10 dark:text-slate-300">Edit</button>{!branch.isDefault && branch.isActive && <button type="button" disabled={busy} onClick={() => setDefault(branch)} className="inline-flex h-8 items-center gap-1 rounded-lg border border-amber-200 px-2.5 text-[10px] font-semibold text-amber-700 dark:border-amber-300/20 dark:text-amber-200"><Star size={11} />Set default</button>}{branch.isActive && !branch.isDefault ? <button type="button" disabled={busy} onClick={() => toggleActive(branch)} className="h-8 rounded-lg border border-rose-200 px-2.5 text-[10px] font-semibold text-rose-700 dark:border-rose-300/20 dark:text-rose-200">Deactivate</button> : !branch.isActive ? <button type="button" disabled={busy} onClick={() => toggleActive(branch)} className="inline-flex h-8 items-center gap-1 rounded-lg border border-emerald-200 px-2.5 text-[10px] font-semibold text-emerald-700 dark:border-emerald-300/20 dark:text-emerald-200"><Check size={11} />Reactivate</button> : null}</div></article>)}{!branches.length && <p className="py-14 text-center text-sm text-slate-500 dark:text-slate-400">No branches found.</p>}</div>}
    </section>
  </div>;
}
