import { useEffect, useState } from 'react';
import { BadgeCheck, BriefcaseBusiness, Check, CircleUserRound, LoaderCircle, Mail, Phone, Shield } from 'lucide-react';
import { employeeApi } from '../services/employees.js';

const fieldClass = 'mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-forest-500 focus:ring-4 focus:ring-forest-500/10 dark:border-white/10 dark:bg-[#090a0a] dark:text-white dark:focus:border-forest-300 dark:focus:ring-forest-300/10';
const cardClass = 'rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_10px_rgba(15,23,42,0.025)] dark:border-white/10 dark:bg-[#0b0d0c] sm:p-6';

function roleLabel(role) {
  return role === 'PROPRIETOR' ? 'Proprietor' : role === 'SENIOR_STAFF' ? 'Senior staff' : 'Employee';
}

export default function ProfilePanel({ user, onUpdated }) {
  const [employee, setEmployee] = useState(user);
  const [draft, setDraft] = useState({ firstName: user.firstName ?? '', lastName: user.lastName ?? '', phone: user.phone ?? '', jobTitle: user.jobTitle ?? '', gender: user.gender ?? '', dateOfBirth: user.dateOfBirth ?? '' });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let mounted = true;
    employeeApi.getSelf().then(({ employee: latest }) => {
      if (!mounted) return;
      setEmployee(latest);
      setDraft({ firstName: latest.firstName ?? '', lastName: latest.lastName ?? '', phone: latest.phone ?? '', jobTitle: latest.jobTitle ?? '', gender: latest.gender ?? '', dateOfBirth: latest.dateOfBirth ?? '' });
      onUpdated(latest);
    }).catch((loadError) => { if (mounted) setError(loadError.message); }).finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, [onUpdated]);

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const { employee: updated } = await employeeApi.updateSelf(draft);
      setEmployee(updated);
      setDraft({ firstName: updated.firstName ?? '', lastName: updated.lastName ?? '', phone: updated.phone ?? '', jobTitle: updated.jobTitle ?? '', gender: updated.gender ?? '', dateOfBirth: updated.dateOfBirth ?? '' });
      onUpdated(updated);
      setNotice('Your profile has been updated.');
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setSaving(false);
    }
  }

  const changed = ['firstName', 'lastName', 'phone', 'jobTitle', 'gender', 'dateOfBirth'].some((field) => draft[field] !== (field === 'dateOfBirth' ? employee[field] ?? '' : employee[field] ?? ''));
  const initials = `${employee.firstName?.[0] ?? ''}${employee.lastName?.[0] ?? ''}`.toUpperCase();

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <section className="relative overflow-hidden rounded-[22px] border border-forest-200/90 bg-gradient-to-r from-[#e8f1e5] via-[#faf8f1] to-[#f4e8dc] px-5 py-5 dark:border-white/10 dark:from-[#07100c] dark:via-[#080a09] dark:to-[#100a07] sm:px-7 sm:py-6"><div className="pointer-events-none absolute -right-10 -top-24 size-64 rounded-full border-[34px] border-white/40 dark:border-white/[0.025]" /><div className="relative flex items-center gap-4"><span className="grid size-14 place-items-center rounded-2xl bg-forest-900 text-lg font-bold text-white shadow-md dark:bg-forest-300 dark:text-[#10221f]">{initials}</span><div><p className="text-[10px] font-bold uppercase tracking-[0.15em] text-forest-900 dark:text-forest-300">Your profile</p><h2 className="mt-1 text-2xl font-semibold tracking-[-0.045em] text-slate-950 dark:text-white">{employee.firstName} {employee.lastName}</h2><p className="mt-1 text-xs text-slate-600 dark:text-slate-300">Your personal details and account information.</p></div></div></section>

      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-300/15 dark:bg-rose-300/[0.06] dark:text-rose-200">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-300/15 dark:bg-emerald-300/[0.06] dark:text-emerald-200">{notice}</p>}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(260px,0.8fr)]">
        <section className={cardClass}>
          <div className="mb-5 flex items-center gap-2 text-slate-900 dark:text-white"><CircleUserRound size={17} className="text-forest-800 dark:text-forest-300" /><div><h3 className="text-sm font-semibold">Personal details</h3><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Update your contact and personal details. Your retirement date recalculates if you change your date of birth.</p></div></div>
          {loading ? <div className="flex items-center gap-2 py-8 text-sm text-slate-500"><LoaderCircle size={16} className="animate-spin" /> Loading profile…</div> : <form onSubmit={submit} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2"><label className="text-xs font-semibold text-slate-700 dark:text-slate-200">First name<input className={fieldClass} value={draft.firstName} onChange={(event) => setDraft((current) => ({ ...current, firstName: event.target.value }))} maxLength={80} required /></label><label className="text-xs font-semibold text-slate-700 dark:text-slate-200">Last name<input className={fieldClass} value={draft.lastName} onChange={(event) => setDraft((current) => ({ ...current, lastName: event.target.value }))} maxLength={80} required /></label></div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">Phone<input className={fieldClass} type="tel" autoComplete="tel" value={draft.phone} onChange={(event) => setDraft((current) => ({ ...current, phone: event.target.value }))} maxLength={32} placeholder="Add a phone number" /></label>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">Job title<input className={fieldClass} value={draft.jobTitle} onChange={(event) => setDraft((current) => ({ ...current, jobTitle: event.target.value }))} maxLength={100} placeholder="Add your job title" /></label>
            <div className="grid gap-3 sm:grid-cols-2"><label className="text-xs font-semibold text-slate-700 dark:text-slate-200">Gender<select className={fieldClass} value={draft.gender} onChange={(event) => setDraft((current) => ({ ...current, gender: event.target.value }))} required><option value="">Select gender</option><option value="WOMAN">Woman</option><option value="MAN">Man</option><option value="NON_BINARY">Non-binary</option><option value="SELF_DESCRIBED">Self-described</option><option value="PREFER_NOT_TO_SAY">Prefer not to say</option></select></label><label className="text-xs font-semibold text-slate-700 dark:text-slate-200">Date of birth<input className={fieldClass} type="date" max={new Date().toISOString().slice(0, 10)} value={draft.dateOfBirth} onChange={(event) => setDraft((current) => ({ ...current, dateOfBirth: event.target.value }))} required /></label></div>
            <div className="flex justify-end border-t border-slate-100 pt-4 dark:border-white/[0.08]"><button type="submit" disabled={!changed || saving || loading} className="inline-flex h-10 items-center gap-2 rounded-xl bg-forest-900 px-4 text-xs font-semibold text-white transition hover:bg-forest-950 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-forest-300 dark:text-[#10221f] dark:hover:bg-forest-200">{saving ? <LoaderCircle size={14} className="animate-spin" /> : <Check size={14} />} Save changes</button></div>
          </form>}
        </section>

        <section className={cardClass}>
          <div className="mb-5 flex items-center gap-2 text-slate-900 dark:text-white"><Shield size={17} className="text-copper-600 dark:text-copper-300" /><div><h3 className="text-sm font-semibold">Workspace details</h3><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Some information is maintained by your office.</p></div></div>
          <dl className="space-y-4">
            <div className="flex gap-3"><Mail size={15} className="mt-0.5 shrink-0 text-slate-400" /><div><dt className="text-[10px] text-slate-400">Work email</dt><dd className="mt-1 break-all text-xs font-medium text-slate-800 dark:text-slate-200">{employee.email}</dd><p className="mt-1 text-[10px] text-slate-400">Email changes require office support.</p></div></div>
            <div className="flex gap-3"><BriefcaseBusiness size={15} className="mt-0.5 shrink-0 text-slate-400" /><div><dt className="text-[10px] text-slate-400">Branch</dt><dd className="mt-1 text-xs font-medium text-slate-800 dark:text-slate-200">{employee.branch?.name ?? 'SCTC Bandel Branch'}</dd></div></div>
            <div className="flex gap-3"><BriefcaseBusiness size={15} className="mt-0.5 shrink-0 text-slate-400" /><div><dt className="text-[10px] text-slate-400">Job title</dt><dd className="mt-1 text-xs font-medium text-slate-800 dark:text-slate-200">{employee.jobTitle || 'Not set'}</dd></div></div>
            <div className="flex gap-3"><BadgeCheck size={15} className="mt-0.5 shrink-0 text-slate-400" /><div><dt className="text-[10px] text-slate-400">Employee code</dt><dd className="mt-1 text-xs font-medium text-slate-800 dark:text-slate-200">{employee.employeeCode || 'Not assigned'}</dd></div></div>
            <div className="flex gap-3"><Phone size={15} className="mt-0.5 shrink-0 text-slate-400" /><div><dt className="text-[10px] text-slate-400">Workspace role</dt><dd className="mt-1 text-xs font-medium text-slate-800 dark:text-slate-200">{roleLabel(employee.role)}</dd></div></div>
          </dl>
        </section>
      </div>
    </div>
  );
}
