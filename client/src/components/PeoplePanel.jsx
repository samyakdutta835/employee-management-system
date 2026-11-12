import { useEffect, useState } from 'react';
import { BadgeCheck, BriefcaseBusiness, Check, ChevronLeft, ChevronRight, CircleUserRound, LoaderCircle, Mail, Pencil, Phone, Search, Shield, UserRound, X } from 'lucide-react';
import { employeeApi } from '../services/employees.js';
import { branchApi } from '../services/branches.js';

const cardClass = 'rounded-2xl border border-slate-200/80 bg-white shadow-[0_2px_10px_rgba(15,23,42,0.025)] dark:border-white/10 dark:bg-[#0b0d0c]';
const fieldClass = 'mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-forest-500 focus:ring-4 focus:ring-forest-500/10 dark:border-white/10 dark:bg-[#090a0a] dark:text-white dark:focus:border-forest-300 dark:focus:ring-forest-300/10';

const statusStyles = {
  ACTIVE: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-300/10 dark:text-emerald-200',
  PENDING: 'bg-amber-50 text-amber-700 dark:bg-amber-300/10 dark:text-amber-200',
  REJECTED: 'bg-rose-50 text-rose-700 dark:bg-rose-300/10 dark:text-rose-200',
  SUSPENDED: 'bg-slate-100 text-slate-600 dark:bg-white/[0.08] dark:text-slate-300',
};

function roleLabel(role) {
  return role === 'PROPRIETOR' ? 'Proprietor' : role === 'SENIOR_STAFF' ? 'Senior staff' : 'Employee';
}

function EmployeeEditor({ employee, branches, canChangeStatus, currentUserId, onClose, onSaved, onStatusChanged }) {
  const [draft, setDraft] = useState({
    firstName: employee.firstName ?? '',
    lastName: employee.lastName ?? '',
    phone: employee.phone ?? '',
    jobTitle: employee.jobTitle ?? '',
    employeeCode: employee.employeeCode ?? '',
    dutyStart: employee.dutyStart ?? '09:00',
    dutyBreakStart: employee.dutyBreakStart ?? '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [branchId, setBranchId] = useState(employee.branch?.id ?? '');
  const canSuspend = canChangeStatus
    && employee.role !== 'PROPRIETOR'
    && employee.id !== currentUserId
    && ['ACTIVE', 'SUSPENDED'].includes(employee.accountStatus);

  function change(event) {
    setDraft((current) => ({ ...current, [event.target.name]: event.target.value }));
  }

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const profile = { ...draft };
      if (!canChangeStatus || employee.role === 'PROPRIETOR' || employee.accountStatus !== 'ACTIVE') {
        delete profile.dutyStart;
        delete profile.dutyBreakStart;
      }
      const { employee: updated } = await employeeApi.update(employee.id, profile);
      let saved = updated;
      if (canChangeStatus && branchId && branchId !== employee.branch?.id) {
        const result = await branchApi.assignEmployee(employee.id, branchId);
        saved = { ...updated, branch: result.branch };
      }
      onSaved(saved);
      setNotice('Employee profile saved.');
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setBusy(false);
    }
  }

  async function toggleStatus() {
    const accountStatus = employee.accountStatus === 'SUSPENDED' ? 'ACTIVE' : 'SUSPENDED';
    if (accountStatus === 'SUSPENDED' && !window.confirm(`Suspend ${employee.firstName} ${employee.lastName}'s account? They will be signed out and unable to sign in.`)) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const { employee: updated } = await employeeApi.setStatus(employee.id, accountStatus);
      onStatusChanged(updated);
      setNotice(accountStatus === 'SUSPENDED' ? 'Account suspended. Existing sessions will be blocked.' : 'Account reactivated.');
    } catch (statusError) {
      setError(statusError.message);
    } finally {
      setBusy(false);
    }
  }

  const initials = `${employee.firstName?.[0] ?? ''}${employee.lastName?.[0] ?? ''}`.toUpperCase();
  return (
    <div className="fixed inset-0 z-[70] grid place-items-center overflow-y-auto bg-slate-950/55 p-3 backdrop-blur-sm sm:p-6" role="presentation">
      <section role="dialog" aria-modal="true" aria-labelledby="employee-editor-title" className="my-auto w-full max-w-2xl rounded-[24px] border border-slate-200 bg-white p-5 shadow-2xl dark:border-white/10 dark:bg-[#0b0d0c] sm:p-7">
        <header className="flex items-start gap-3 border-b border-slate-100 pb-5 dark:border-white/[0.08]">
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-forest-50 text-sm font-bold text-forest-900 dark:bg-forest-300/10 dark:text-forest-200">{initials}</span>
          <div className="min-w-0 flex-1"><p className="text-[10px] font-bold uppercase tracking-[0.14em] text-forest-800 dark:text-forest-300">Employee profile</p><h2 id="employee-editor-title" className="mt-1 truncate text-xl font-semibold tracking-tight text-slate-950 dark:text-white">{employee.firstName} {employee.lastName}</h2><p className="mt-1 truncate text-xs text-slate-500 dark:text-slate-400">{employee.email}</p></div>
          <button type="button" onClick={onClose} aria-label="Close employee profile" className="grid size-9 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/[0.06] dark:hover:text-white"><X size={17} /></button>
        </header>

        <div className="my-5 grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-100 p-3 dark:border-white/[0.08]"><p className="text-[10px] text-slate-400">Role</p><p className="mt-1 text-xs font-semibold text-slate-800 dark:text-slate-200">{roleLabel(employee.role)}</p></div>
          <div className="rounded-xl border border-slate-100 p-3 dark:border-white/[0.08]"><p className="text-[10px] text-slate-400">Account status</p><span className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${statusStyles[employee.accountStatus] ?? statusStyles.ACTIVE}`}>{employee.accountStatus}</span></div>
          <div className="rounded-xl border border-slate-100 p-3 dark:border-white/[0.08]"><p className="text-[10px] text-slate-400">Joined</p><p className="mt-1 text-xs font-semibold text-slate-800 dark:text-slate-200">{new Date(employee.createdAt).toLocaleDateString()}</p></div>
        </div>

        <form onSubmit={save} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">First name<input className={fieldClass} name="firstName" value={draft.firstName} onChange={change} maxLength={80} required /></label>
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">Last name<input className={fieldClass} name="lastName" value={draft.lastName} onChange={change} maxLength={80} required /></label>
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">Phone<input className={fieldClass} name="phone" type="tel" value={draft.phone} onChange={change} maxLength={32} /></label>
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">Job title<input className={fieldClass} name="jobTitle" value={draft.jobTitle} onChange={change} maxLength={100} /></label>
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200 sm:col-span-2">Employee code<input className={fieldClass} name="employeeCode" value={draft.employeeCode} onChange={change} maxLength={32} placeholder="Optional" /></label>
            {canChangeStatus && employee.role !== 'PROPRIETOR' && employee.accountStatus === 'ACTIVE' && <div className="rounded-xl border border-forest-200 p-4 dark:border-forest-300/20 sm:col-span-2"><p className="text-xs font-semibold text-slate-900 dark:text-white">Employee duty schedule</p><p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">Exactly 10 duty hours per scheduled workday. Add a two-hour break if this employee has a split shift.</p><div className="mt-3 grid gap-3 sm:grid-cols-2"><label className="text-xs font-semibold text-slate-700 dark:text-slate-200">Duty start<input className={fieldClass} name="dutyStart" type="time" value={draft.dutyStart} onChange={change} required /></label><label className="text-xs font-semibold text-slate-700 dark:text-slate-200">Break starts (optional)<input className={fieldClass} name="dutyBreakStart" type="time" value={draft.dutyBreakStart} onChange={change} /><span className="mt-1 block text-[10px] font-normal text-slate-500">Leave blank for a continuous shift. A set break lasts two hours.</span></label></div></div>}
            {canChangeStatus && <label className="text-xs font-semibold text-slate-700 dark:text-slate-200 sm:col-span-2">Assigned branch<select className={fieldClass} value={branchId} onChange={(event) => setBranchId(event.target.value)}>{branches.filter((branch) => branch.isActive).map((branch) => <option key={branch.id} value={branch.id}>{branch.name} · {branch.code}</option>)}</select></label>}
          </div>
          {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:border-rose-300/15 dark:bg-rose-300/[0.06] dark:text-rose-200">{error}</p>}
          {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800 dark:border-emerald-300/15 dark:bg-emerald-300/[0.06] dark:text-emerald-200">{notice}</p>}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-white/[0.08]">
            {canSuspend ? <button type="button" disabled={busy} onClick={toggleStatus} className="inline-flex h-9 items-center gap-2 rounded-lg border border-rose-200 px-3 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 disabled:opacity-50 dark:border-rose-300/20 dark:text-rose-200 dark:hover:bg-rose-300/[0.07]">{employee.accountStatus === 'SUSPENDED' ? 'Reactivate account' : 'Suspend account'}</button> : <span />}
            <div className="flex gap-2"><button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-600 dark:border-white/10 dark:text-slate-300">Close</button><button type="submit" disabled={busy} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-forest-900 px-3.5 text-xs font-semibold text-white transition hover:bg-forest-950 disabled:opacity-50 dark:bg-forest-300 dark:text-[#10221f] dark:hover:bg-forest-200">{busy ? <LoaderCircle size={14} className="animate-spin" /> : <Check size={14} />} Save profile</button></div>
          </div>
        </form>
      </section>
    </div>
  );
}

export default function PeoplePanel({ user, onCurrentUserUpdated }) {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [role, setRole] = useState('');
  const [branchId, setBranchId] = useState('');
  const [branches, setBranches] = useState([]);
  const [page, setPage] = useState(1);
  const [result, setResult] = useState({ employees: [], pagination: { page: 1, pageSize: 10, total: 0, pageCount: 0 } });
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const canChangeStatus = user.role === 'PROPRIETOR';

  useEffect(() => {
    const controller = new AbortController();
    branchApi.list(controller.signal).then(({ branches: items }) => setBranches(items)).catch(() => {});
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError('');
      employeeApi.list({ q: query, status, role, branchId, page, pageSize: 10, signal: controller.signal })
        .then(setResult)
        .catch((requestError) => { if (requestError.name !== 'AbortError') setError(requestError.message); })
        .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, query ? 250 : 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [query, status, role, branchId, page, refreshKey]);

  function updateEmployee(employee) {
    setResult((current) => ({ ...current, employees: current.employees.map((person) => person.id === employee.id ? employee : person) }));
    setSelected(employee);
    if (employee.id === user.id) onCurrentUserUpdated(employee);
    setRefreshKey((current) => current + 1);
  }

  const { pagination } = result;
  return (
    <div className="mx-auto max-w-[1280px] space-y-5">
      <section className="relative overflow-hidden rounded-[22px] border border-forest-200/90 bg-gradient-to-r from-[#e8f1e5] via-[#faf8f1] to-[#f4e8dc] px-5 py-5 dark:border-white/10 dark:from-[#07100c] dark:via-[#080a09] dark:to-[#100a07] sm:px-7 sm:py-6">
        <div className="pointer-events-none absolute -right-10 -top-24 size-64 rounded-full border-[34px] border-white/40 dark:border-white/[0.025]" />
        <div className="relative flex flex-wrap items-end justify-between gap-4"><div><p className="text-[10px] font-bold uppercase tracking-[0.15em] text-forest-900 dark:text-forest-300">People directory</p><h2 className="mt-2 text-2xl font-semibold tracking-[-0.045em] text-slate-950 dark:text-white">Your team, at a glance</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600 dark:text-slate-300">Find an employee, review their profile, and keep contact details current.</p></div><div className="rounded-xl border border-white/70 bg-white/70 px-4 py-2.5 dark:border-white/10 dark:bg-black/20"><p className="text-[10px] font-medium text-slate-500 dark:text-slate-400">Matching employees</p><p className="mt-0.5 text-lg font-semibold text-slate-900 dark:text-white">{loading ? '—' : pagination.total}</p></div></div>
      </section>

      <section className={`${cardClass} p-4 sm:p-5`}>
        <div className={`grid gap-3 ${canChangeStatus ? 'lg:grid-cols-[minmax(220px,1fr)_170px_170px_190px]' : 'lg:grid-cols-[minmax(240px,1fr)_200px_200px]'}`}>
          <label className="relative block"><span className="sr-only">Search employees</span><Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" /><input className={`${fieldClass} mt-0 pl-10`} value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} placeholder="Search name, email, title, or code" /></label>
          <label className="sr-only" htmlFor="people-status-filter">Filter by account status</label><select id="people-status-filter" className={`${fieldClass} mt-0`} value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}><option value="">All account statuses</option><option value="ACTIVE">Active</option><option value="PENDING">Pending</option><option value="SUSPENDED">Suspended</option><option value="REJECTED">Rejected</option></select>
          <label className="sr-only" htmlFor="people-role-filter">Filter by role</label><select id="people-role-filter" className={`${fieldClass} mt-0`} value={role} onChange={(event) => { setRole(event.target.value); setPage(1); }}><option value="">All roles</option><option value="EMPLOYEE">Employee</option><option value="SENIOR_STAFF">Senior staff</option><option value="PROPRIETOR">Proprietor</option></select>
          {canChangeStatus && <><label className="sr-only" htmlFor="people-branch-filter">Filter by branch</label><select id="people-branch-filter" className={`${fieldClass} mt-0`} value={branchId} onChange={(event) => { setBranchId(event.target.value); setPage(1); }}><option value="">All branches</option>{branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></>}
        </div>
      </section>

      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-300/15 dark:bg-rose-300/[0.06] dark:text-rose-200">{error}</p>}
      <section className={`${cardClass} overflow-hidden`}>
        {loading ? <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500 dark:text-slate-400"><LoaderCircle size={17} className="animate-spin" /> Loading employees…</div> : result.employees.length === 0 ? <div className="flex flex-col items-center py-16 text-center"><span className="grid size-12 place-items-center rounded-2xl bg-forest-50 text-forest-800 dark:bg-forest-300/10 dark:text-forest-200"><UserRound size={21} /></span><h3 className="mt-4 text-sm font-semibold text-slate-900 dark:text-white">No employees found</h3><p className="mt-1 max-w-sm text-xs leading-5 text-slate-500 dark:text-slate-400">Try another search or adjust the filters. Approved employee records will appear here.</p></div> : <>
          <div className="overflow-x-auto"><table className="w-full min-w-[820px] text-left"><thead><tr className="border-b border-slate-100 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400 dark:border-white/[0.08]"><th className="px-5 py-3 font-semibold">Employee</th><th className="px-3 py-3 font-semibold">Branch</th><th className="px-3 py-3 font-semibold">Role</th><th className="px-3 py-3 font-semibold">Employee code</th><th className="px-3 py-3 font-semibold">Account status</th><th className="px-5 py-3 text-right font-semibold">Profile</th></tr></thead><tbody>{result.employees.map((employee) => {const initials=`${employee.firstName?.[0]??''}${employee.lastName?.[0]??''}`.toUpperCase();return <tr key={employee.id} className="border-b border-slate-50 last:border-0 dark:border-white/[0.06]"><td className="px-5 py-3.5"><div className="flex items-center gap-3"><span className="grid size-9 shrink-0 place-items-center rounded-full bg-forest-50 text-[10px] font-bold text-forest-900 dark:bg-forest-300/10 dark:text-forest-200">{initials}</span><span className="min-w-0"><span className="block truncate text-xs font-semibold text-slate-900 dark:text-slate-100">{employee.firstName} {employee.lastName}</span><span className="mt-0.5 block truncate text-[10px] text-slate-500 dark:text-slate-400">{employee.email}{employee.jobTitle?` · ${employee.jobTitle}`:''}</span></span></div></td><td className="px-3 py-3.5 text-xs text-slate-600 dark:text-slate-300">{employee.branch?.name || '—'}</td><td className="px-3 py-3.5 text-xs text-slate-600 dark:text-slate-300">{roleLabel(employee.role)}</td><td className="px-3 py-3.5 text-xs text-slate-500 dark:text-slate-400">{employee.employeeCode || '—'}</td><td className="px-3 py-3.5"><span className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-semibold ${statusStyles[employee.accountStatus]??statusStyles.ACTIVE}`}>{employee.accountStatus}</span></td><td className="px-5 py-3.5 text-right"><button type="button" onClick={() => setSelected(employee)} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-[10px] font-semibold text-slate-600 transition hover:border-forest-300 hover:text-forest-900 dark:border-white/10 dark:text-slate-300 dark:hover:border-forest-300/30 dark:hover:text-forest-200"><Pencil size={12} /> View / edit</button></td></tr>;})}</tbody></table></div>
          <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-5 py-3 dark:border-white/[0.08]"><p className="text-[10px] text-slate-500 dark:text-slate-400">Showing {(page-1)*pagination.pageSize+1}–{Math.min(page*pagination.pageSize,pagination.total)} of {pagination.total}</p><div className="flex items-center gap-2"><button type="button" disabled={page<=1} onClick={() => setPage((current) => Math.max(1,current-1))} aria-label="Previous page" className="grid size-8 place-items-center rounded-lg border border-slate-200 text-slate-500 disabled:opacity-40 dark:border-white/10 dark:text-slate-300"><ChevronLeft size={15} /></button><span className="min-w-16 text-center text-[10px] font-medium text-slate-500 dark:text-slate-400">Page {page} of {Math.max(1,pagination.pageCount)}</span><button type="button" disabled={page>=pagination.pageCount} onClick={() => setPage((current) => Math.min(pagination.pageCount,current+1))} aria-label="Next page" className="grid size-8 place-items-center rounded-lg border border-slate-200 text-slate-500 disabled:opacity-40 dark:border-white/10 dark:text-slate-300"><ChevronRight size={15} /></button></div></footer>
        </>}
      </section>

      {selected && <EmployeeEditor employee={selected} branches={branches} canChangeStatus={canChangeStatus} currentUserId={user.id} onClose={() => setSelected(null)} onSaved={updateEmployee} onStatusChanged={updateEmployee} />}
    </div>
  );
}
