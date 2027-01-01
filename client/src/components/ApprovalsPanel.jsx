import { useEffect, useState } from 'react';
import { Check, Clock3, LoaderCircle, Shield, UserRound, X } from 'lucide-react';
import { authApi } from '../services/auth.js';

const permissionLabels = {
  MANAGE_EMPLOYEES: 'Manage employee records',
  REVIEW_ATTENDANCE: 'Review attendance',
  REVIEW_LEAVE: 'Review time off',
  MANAGE_OFFICE_SETTINGS: 'Manage office settings',
  VIEW_REPORTS: 'View reports',
  MANAGE_PAYROLL: 'Manage payroll and payslips',
};

const cardClass = 'rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_10px_rgba(15,23,42,0.025)] dark:border-white/10 dark:bg-[#0b0d0c] sm:p-6';

export default function ApprovalsPanel() {
  const [pending, setPending] = useState([]);
  const [staff, setStaff] = useState([]);
  const [permissions, setPermissions] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [approving, setApproving] = useState(null);
  const [approvalForm, setApprovalForm] = useState({ monthlySalary: '', dutyStart: '09:00', dutyBreakStart: '' });

  async function load() {
    setLoading(true);
    setError('');
    try {
      const [pendingResult, staffResult] = await Promise.all([authApi.pendingAccounts(), authApi.staffAccess()]);
      setPending(pendingResult.users);
      setStaff(staffResult.users);
      setPermissions(staffResult.permissions);
      setDrafts(Object.fromEntries(staffResult.users.map((person) => [person.id, {
        role: person.role,
        permissions: person.permissionGrants.map((grant) => grant.permission),
      }])));
    } catch (loadError) {
      setError(loadError.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  async function decide(id, decision, details = {}) {
    setBusy(id);
    setError('');
    setNotice('');
    try {
      const { user: reviewedAccount } = await authApi.decideAccount(id, decision, details);
      setPending((current) => current.filter((account) => account.id !== id));
      setApproving(null);
      if (decision === 'approve') {
        const staffAccount = { ...reviewedAccount, role: 'EMPLOYEE', permissionGrants: [] };
        setStaff((current) => [...current.filter((person) => person.id !== id), staffAccount]);
        setDrafts((current) => ({ ...current, [id]: { role: 'EMPLOYEE', permissions: [] } }));
      }
      setNotice(decision === 'approve' ? `Account approved. The 10-hour duty schedule, monthly salary, and retirement date have been saved.` : 'Account request rejected.');
    } catch (actionError) {
      setError(actionError.message);
    } finally {
      setBusy('');
    }
  }

  function addTenHours(value) {
    const [hours, minutes] = value.split(':').map(Number);
    const end = (hours * 60 + minutes + 600) % 1440;
    return `${String(Math.floor(end / 60)).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}`;
  }

  function updateDraft(id, updater) {
    setDrafts((current) => ({ ...current, [id]: updater(current[id]) }));
  }

  async function saveAccess(person) {
    const draft = drafts[person.id];
    setBusy(person.id);
    setError('');
    setNotice('');
    try {
      await authApi.updateStaffAccess(person.id, draft);
      setNotice(`Access updated for ${person.firstName} ${person.lastName}.`);
      await load();
    } catch (actionError) {
      setError(actionError.message);
    } finally {
      setBusy('');
    }
  }

  return (
    <div className="mx-auto max-w-[1120px] space-y-5">
      <section className="relative overflow-hidden rounded-[22px] border border-forest-200/90 bg-gradient-to-r from-[#e8f1e5] via-[#faf8f1] to-[#f4e8dc] px-5 py-5 dark:border-white/10 dark:from-[#07100c] dark:via-[#080a09] dark:to-[#100a07] sm:px-7 sm:py-6">
        <p className="text-[10px] font-bold uppercase tracking-[0.15em] text-forest-900 dark:text-forest-300">Proprietor controls</p>
        <h2 className="mt-2 text-2xl font-semibold tracking-[-0.045em] text-slate-950 dark:text-white">Approvals & access</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600 dark:text-slate-300">Review employee account requests and grant specific operating permissions to senior staff.</p>
      </section>

      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-300/15 dark:bg-rose-300/[0.06] dark:text-rose-200">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-300/15 dark:bg-emerald-300/[0.06] dark:text-emerald-200">{notice}</p>}

      <section className={cardClass}>
        <div className="mb-4 flex items-start justify-between gap-3">
          <div><div className="flex items-center gap-2 text-slate-900 dark:text-white"><Clock3 size={17} className="text-copper-600 dark:text-copper-300" /><h3 className="text-sm font-semibold">Pending employee accounts</h3></div><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">New sign-ups cannot access the workspace until approved.</p></div>
          <span className="rounded-lg bg-slate-100 px-2 py-1 text-[10px] font-bold text-slate-600 dark:bg-white/[0.06] dark:text-slate-300">{pending.length}</span>
        </div>
        {loading ? <div className="flex items-center gap-2 py-8 text-sm text-slate-500"><LoaderCircle size={16} className="animate-spin" /> Loading account requests…</div> : pending.length === 0 ? <p className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-sm text-slate-500 dark:border-white/10 dark:text-slate-400">No accounts are waiting for approval.</p> :
          <div className="divide-y divide-slate-100 dark:divide-white/[0.07]">
            {pending.map((account) => <article key={account.id} className="flex flex-wrap items-center gap-3 py-4 first:pt-1 last:pb-1">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-forest-50 text-xs font-bold text-forest-900 dark:bg-forest-300/10 dark:text-forest-200">{account.firstName[0]}{account.lastName[0]}</span>
              <span className="min-w-0 flex-1 sm:min-w-[180px]"><span className="block text-sm font-semibold text-slate-900 dark:text-white">{account.firstName} {account.lastName}</span><span className="mt-0.5 block break-all text-xs text-slate-500 dark:text-slate-400">{account.email}{account.jobTitle ? ` · ${account.jobTitle}` : ''}</span><span className="mt-1 block text-[10px] text-slate-400">{account.gender?.replaceAll('_', ' ').toLowerCase()} · DOB {account.dateOfBirth?.slice(0, 10)}</span></span>
              <span className="mr-2 text-[10px] text-slate-400">{new Date(account.createdAt).toLocaleDateString()}</span>
              <div className="flex gap-2"><button type="button" disabled={busy === account.id} onClick={() => decide(account.id, 'reject')} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/[0.05]"><X size={14} /> Reject</button><button type="button" disabled={busy === account.id} onClick={() => { setApproving(account); setApprovalForm({ monthlySalary: '', dutyStart: '09:00', dutyBreakStart: '' }); }} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-forest-900 px-3 text-xs font-semibold text-white transition hover:bg-forest-950 disabled:opacity-50 dark:bg-forest-300 dark:text-[#10221f] dark:hover:bg-forest-200"><Check size={14} /> Approve</button></div>
              {approving?.id === account.id && <form onSubmit={(event) => { event.preventDefault(); decide(account.id, 'approve', approvalForm); }} className="w-full rounded-xl border border-forest-200 p-4 dark:border-forest-300/20"><p className="text-xs font-semibold">Set monthly salary and a 10-hour duty schedule before approval</p><div className="mt-3 grid gap-3 sm:grid-cols-2"><label className="text-[11px] font-semibold">Monthly salary (INR)<input className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-transparent px-3 text-sm dark:border-white/10" type="number" min="0.01" step="0.01" required value={approvalForm.monthlySalary} onChange={(e) => setApprovalForm((f) => ({ ...f, monthlySalary: e.target.value }))} /></label><label className="text-[11px] font-semibold">Duty start time<input className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-transparent px-3 text-sm dark:border-white/10" type="time" required value={approvalForm.dutyStart} onChange={(e) => setApprovalForm((f) => ({ ...f, dutyStart: e.target.value }))} /><span className="mt-1 block text-[10px] font-normal text-slate-500">Continuous shift ends at {addTenHours(approvalForm.dutyStart)}. Set a break start below for a 12-hour span with a two-hour break.</span></label><label className="text-[11px] font-semibold">Two-hour break start (optional)<input className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-transparent px-3 text-sm dark:border-white/10" type="time" value={approvalForm.dutyBreakStart} onChange={(e) => setApprovalForm((f) => ({ ...f, dutyBreakStart: e.target.value }))} /><span className="mt-1 block text-[10px] font-normal text-slate-500">Thursday remains the weekly office holiday.</span></label></div><div className="mt-3 flex justify-end gap-2"><button type="button" onClick={() => setApproving(null)} className="rounded-lg border px-3 py-2 text-xs">Cancel</button><button disabled={busy === account.id} className="rounded-lg bg-forest-900 px-3 py-2 text-xs font-semibold text-white dark:bg-forest-300 dark:text-[#10221f]">Confirm approval</button></div></form>}
            </article>)}
          </div>}
      </section>

      <section className={cardClass}>
        <div className="mb-4 flex items-center gap-2 text-slate-900 dark:text-white"><Shield size={17} className="text-forest-800 dark:text-forest-300" /><div><h3 className="text-sm font-semibold">Staff access</h3><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Senior staff receive only the permissions selected here.</p></div></div>
        {loading ? <div className="flex items-center gap-2 py-8 text-sm text-slate-500"><LoaderCircle size={16} className="animate-spin" /> Loading staff access…</div> : staff.length === 0 ? <p className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-sm text-slate-500 dark:border-white/10 dark:text-slate-400">Approve an employee account before assigning staff access.</p> : <div className="space-y-3">
          {staff.map((person) => {
            const draft = drafts[person.id] ?? { role: person.role, permissions: [] };
            const changed = draft.role !== person.role || draft.permissions.slice().sort().join(',') !== person.permissionGrants.map((grant) => grant.permission).slice().sort().join(',');
            return <article key={person.id} className="rounded-xl border border-slate-100 p-4 dark:border-white/[0.08]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5"><span className="grid size-8 place-items-center rounded-full bg-slate-100 text-slate-500 dark:bg-white/[0.06] dark:text-slate-300"><UserRound size={15} /></span><span><span className="block text-xs font-semibold text-slate-900 dark:text-white">{person.firstName} {person.lastName}</span><span className="text-[10px] text-slate-500 dark:text-slate-400">{person.email}</span></span></div>
                <label className="flex items-center gap-2 text-[10px] font-semibold text-slate-500 dark:text-slate-400">ROLE<select className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium text-slate-800 outline-none focus:border-forest-500 dark:border-white/10 dark:bg-[#090a0a] dark:text-white" value={draft.role} onChange={(event) => updateDraft(person.id, (current) => ({ ...current, role: event.target.value, permissions: event.target.value === 'EMPLOYEE' ? [] : current.permissions }))}><option value="EMPLOYEE">Employee</option><option value="SENIOR_STAFF">Senior staff</option></select></label>
              </div>
              {draft.role === 'SENIOR_STAFF' && <div className="mt-4 grid gap-2 border-t border-slate-100 pt-3 sm:grid-cols-2 dark:border-white/[0.07]">{permissions.map((permission) => <label key={permission} className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300"><input type="checkbox" className="size-3.5 accent-[#2f6b50]" checked={draft.permissions.includes(permission)} onChange={(event) => updateDraft(person.id, (current) => ({ ...current, permissions: event.target.checked ? [...current.permissions, permission] : current.permissions.filter((item) => item !== permission) }))} />{permissionLabels[permission] ?? permission}</label>)}</div>}
              <div className="mt-3 flex justify-end"><button type="button" disabled={!changed || busy === person.id} onClick={() => saveAccess(person)} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/[0.05]">{busy === person.id ? <LoaderCircle size={13} className="animate-spin" /> : <Check size={13} />} Save access</button></div>
            </article>;
          })}
        </div>}
      </section>
    </div>
  );
}
