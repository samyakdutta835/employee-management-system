import { useEffect, useState } from 'react';
import { BadgeCheck, BriefcaseBusiness, Check, CircleUserRound, Copy, Download, KeyRound, LoaderCircle, LogOut, Mail, Phone, Shield } from 'lucide-react';
import { employeeApi } from '../services/employees.js';
import { authApi } from '../services/auth.js';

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
  const [mfa, setMfa] = useState(null);
  const [sessions, setSessions] = useState([]);
  const [mfaSetup, setMfaSetup] = useState(null);
  const [mfaCode, setMfaCode] = useState('');
  const [mfaPassword, setMfaPassword] = useState('');
  const [mfaSetupPassword, setMfaSetupPassword] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState([]);
  const [securityBusy, setSecurityBusy] = useState(false);
  const [exporting, setExporting] = useState(false);

  async function exportPersonalData() {
    setExporting(true); setError(''); setNotice('');
    try {
      const data = await employeeApi.exportSelf();
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url; link.download = 'sctc-personal-data.json'; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice('Your personal data export is ready. Keep the downloaded file secure.');
    } catch (exportError) { setError(exportError.message); }
    finally { setExporting(false); }
  }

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

  useEffect(() => {
    if (user.role !== 'PROPRIETOR') return;
    Promise.all([authApi.mfaStatus(), authApi.sessions()]).then(([status, result]) => { setMfa(status); setSessions(result.sessions); }).catch(() => {});
  }, [user.role]);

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

  async function refreshSecurity() {
    const [status, result] = await Promise.all([authApi.mfaStatus(), authApi.sessions()]);
    setMfa(status); setSessions(result.sessions);
  }

  async function startMfa() {
    setSecurityBusy(true); setError('');
    try { setMfaSetup(await authApi.startMfaSetup(mfaSetupPassword)); setMfaSetupPassword(''); }
    catch (securityError) { setError(securityError.message); }
    finally { setSecurityBusy(false); }
  }

  async function enableMfa(event) {
    event.preventDefault(); setSecurityBusy(true); setError('');
    try { const result = await authApi.enableMfa(mfaCode); setRecoveryCodes(result.recoveryCodes); setMfaSetup(null); setMfaCode(''); setNotice(result.message); await refreshSecurity(); }
    catch (securityError) { setError(securityError.message); }
    finally { setSecurityBusy(false); }
  }

  async function disableMfa(event) {
    event.preventDefault(); setSecurityBusy(true); setError('');
    try { const result = await authApi.disableMfa(mfaPassword, mfaCode); setMfaPassword(''); setMfaCode(''); setNotice(result.message); await refreshSecurity(); }
    catch (securityError) { setError(securityError.message); }
    finally { setSecurityBusy(false); }
  }

  async function revokeSession(id) {
    setSecurityBusy(true); setError('');
    try { await authApi.revokeSession(id); await refreshSecurity(); setNotice('The selected session was signed out.'); }
    catch (securityError) { setError(securityError.message); }
    finally { setSecurityBusy(false); }
  }

  async function revokeOtherSessions() {
    setSecurityBusy(true); setError('');
    try { const result = await authApi.revokeOtherSessions(); await refreshSecurity(); setNotice(`${result.revoked} other session${result.revoked === 1 ? '' : 's'} signed out.`); }
    catch (securityError) { setError(securityError.message); }
    finally { setSecurityBusy(false); }
  }

  const changed = ['firstName', 'lastName', 'phone', 'jobTitle', 'gender', 'dateOfBirth'].some((field) => draft[field] !== (field === 'dateOfBirth' ? employee[field] ?? '' : employee[field] ?? ''));
  const initials = `${employee.firstName?.[0] ?? ''}${employee.lastName?.[0] ?? ''}`.toUpperCase();

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <section className="relative overflow-hidden rounded-[22px] border border-forest-200/90 bg-gradient-to-r from-[#e8f1e5] via-[#faf8f1] to-[#f4e8dc] px-5 py-5 dark:border-white/10 dark:from-[#07100c] dark:via-[#080a09] dark:to-[#100a07] sm:px-7 sm:py-6"><div className="pointer-events-none absolute -right-10 -top-24 size-64 rounded-full border-[34px] border-white/40 dark:border-white/[0.025]" /><div className="relative flex items-center gap-4"><span className="grid size-14 place-items-center rounded-2xl bg-forest-900 text-lg font-bold text-white shadow-md dark:bg-forest-300 dark:text-[#10221f]">{initials}</span><div><p className="text-[10px] font-bold uppercase tracking-[0.15em] text-forest-900 dark:text-forest-300">Your profile</p><h2 className="mt-1 text-2xl font-semibold tracking-[-0.045em] text-slate-950 dark:text-white">{employee.firstName} {employee.lastName}</h2><p className="mt-1 text-xs text-slate-600 dark:text-slate-300">Your personal details and account information.</p></div></div></section>

      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-300/15 dark:bg-rose-300/[0.06] dark:text-rose-200">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-300/15 dark:bg-emerald-300/[0.06] dark:text-emerald-200">{notice}</p>}

      <section className={cardClass}>
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Your data</h3>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Download your profile, attendance, leave, published payslips and notifications. Contact your office for correction or deletion requests.</p>
        <button type="button" disabled={exporting} onClick={exportPersonalData} className="mt-3 inline-flex items-center gap-2 rounded-xl border border-slate-300 px-4 py-2 text-sm disabled:opacity-50 dark:border-white/15"><Download size={15} />{exporting ? 'Preparing…' : 'Download my data'}</button>
      </section>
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
      {user.role === 'PROPRIETOR' && <section className={cardClass}>
        <div className="flex flex-wrap items-start justify-between gap-3"><div className="flex items-center gap-2"><KeyRound size={17} className="text-forest-800 dark:text-forest-300" /><div><h3 className="text-sm font-semibold text-slate-900 dark:text-white">Account security</h3><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Protect the proprietor account and manage active sign-ins.</p></div></div><span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-300/10 dark:text-emerald-200">{mfa?.enabled ? 'MFA enabled' : 'MFA not enabled'}</span></div>
        {!mfa?.enabled && <div className="mt-4">{!mfaSetup ? <><label className="block max-w-sm text-xs font-semibold text-slate-700 dark:text-slate-200">Confirm current password<input className={fieldClass} type="password" autoComplete="current-password" value={mfaSetupPassword} onChange={(event) => setMfaSetupPassword(event.target.value)} required /></label><button type="button" onClick={startMfa} disabled={securityBusy || !mfaSetupPassword} className="inline-flex h-10 items-center gap-2 rounded-xl bg-forest-900 px-4 text-xs font-semibold text-white disabled:opacity-50 dark:bg-forest-300 dark:text-[#10221f]">{securityBusy ? <LoaderCircle size={14} className="animate-spin" /> : <KeyRound size={14} />}Set up authenticator</button></> : <form onSubmit={enableMfa} className="space-y-3 rounded-xl border border-slate-100 p-4 dark:border-white/[0.08]"><p className="text-xs text-slate-600 dark:text-slate-300">Add SCTC to your authenticator app using this setup key.</p><code className="block break-all rounded-lg bg-slate-50 p-3 text-sm font-semibold tracking-wider text-slate-900 dark:bg-white/[0.05] dark:text-white">{mfaSetup.secret}</code><a className="text-xs font-semibold text-forest-800 underline dark:text-forest-300" href={mfaSetup.uri}>Open in authenticator app</a><label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">Current six-digit code<input className={fieldClass} inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={mfaCode} onChange={(event) => setMfaCode(event.target.value)} required /></label><button type="submit" disabled={securityBusy} className="inline-flex h-10 items-center gap-2 rounded-xl bg-forest-900 px-4 text-xs font-semibold text-white disabled:opacity-50 dark:bg-forest-300 dark:text-[#10221f]">{securityBusy ? <LoaderCircle size={14} className="animate-spin" /> : <Check size={14} />}Verify and enable</button></form>}</div>}
        {mfa?.enabled && <form onSubmit={disableMfa} className="mt-4 grid gap-3 rounded-xl border border-slate-100 p-4 sm:grid-cols-[1fr_1fr_auto] dark:border-white/[0.08]"><label className="text-xs font-semibold text-slate-700 dark:text-slate-200">Current password<input className={fieldClass} type="password" autoComplete="current-password" value={mfaPassword} onChange={(event) => setMfaPassword(event.target.value)} required /></label><label className="text-xs font-semibold text-slate-700 dark:text-slate-200">Authenticator / recovery code<input className={fieldClass} value={mfaCode} onChange={(event) => setMfaCode(event.target.value)} required /></label><button type="submit" disabled={securityBusy} className="self-end rounded-xl border border-rose-200 px-4 py-2.5 text-xs font-semibold text-rose-700 disabled:opacity-50 dark:border-rose-300/20 dark:text-rose-200">Disable MFA</button></form>}
        {recoveryCodes.length > 0 && <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-300/15 dark:bg-amber-300/[0.05]"><p className="text-xs font-semibold text-amber-900 dark:text-amber-100">Save these recovery codes now. Each code can be used once.</p><div className="mt-2 grid gap-1 font-mono text-xs sm:grid-cols-2">{recoveryCodes.map((code) => <code key={code}>{code}</code>)}</div><button type="button" onClick={() => navigator.clipboard?.writeText(recoveryCodes.join('\n'))} className="mt-3 inline-flex items-center gap-2 text-xs font-semibold text-amber-900 underline dark:text-amber-100"><Copy size={13} />Copy codes</button></div>}
        <div className="mt-6 border-t border-slate-100 pt-4 dark:border-white/[0.08]"><div className="flex flex-wrap items-center justify-between gap-3"><div><h4 className="text-xs font-semibold text-slate-900 dark:text-white">Active sessions</h4><p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">Session records contain dates only; the service does not store device fingerprints or raw IPs.</p></div><button type="button" onClick={revokeOtherSessions} disabled={securityBusy || sessions.length < 2} className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 px-3 text-[10px] font-semibold text-slate-600 disabled:opacity-40 dark:border-white/10 dark:text-slate-300"><LogOut size={13} />Sign out other sessions</button></div><div className="mt-3 divide-y divide-slate-100 dark:divide-white/[0.08]">{sessions.map((session) => <div key={session.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><span className="text-[10px] text-slate-600 dark:text-slate-300">{session.current ? 'This session' : 'Other session'} · Started {new Date(session.createdAt).toLocaleString('en-IN')} · Expires {new Date(session.expiresAt).toLocaleDateString('en-IN')}</span>{!session.current && <button type="button" onClick={() => revokeSession(session.id)} disabled={securityBusy} className="text-[10px] font-semibold text-rose-600 disabled:opacity-40 dark:text-rose-200">Revoke</button>}</div>)}</div></div>
      </section>}
    </div>
  );
}
