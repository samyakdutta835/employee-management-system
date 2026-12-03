import { useCallback, useEffect, useMemo, useState } from 'react';
import { BadgeIndianRupee, Check, ChevronLeft, CircleHelp, Download, FileText, LoaderCircle, Pencil, Plus, Printer, RefreshCw, Save, Trash2, WalletCards } from 'lucide-react';
import { branchApi } from '../services/branches.js';
import { payrollApi } from '../services/payroll.js';

const cardClass = 'rounded-2xl border border-slate-200/80 bg-white shadow-[0_2px_10px_rgba(15,23,42,0.025)] dark:border-white/10 dark:bg-[#0b0d0c]';
const fieldClass = 'h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 outline-none focus:border-forest-500 focus:ring-4 focus:ring-forest-500/10 dark:border-white/10 dark:bg-[#090a0a] dark:text-white dark:focus:border-forest-300';
const buttonClass = 'inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-forest-900 px-3.5 text-xs font-semibold text-white transition hover:bg-forest-950 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-forest-300 dark:text-[#10221f] dark:hover:bg-forest-200';
const secondaryClass = 'inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/[0.06]';
const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 });

function money(value) { return currency.format(Number(value || 0)); }
function periodLabel(date) { return new Date(`${date}T00:00:00.000Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }); }
function currentPeriod() { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`; }
function escapeHtml(value) { return String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character])); }

function printSlip(slip, user) {
  const printWindow = window.open('', '_blank', 'width=800,height=900');
  if (!printWindow) return;
  printWindow.opener = null;
  const rows = slip.items.map((item) => `<tr><td>${escapeHtml(item.name)}</td><td>${escapeHtml(item.kind === 'EARNING' ? 'Earning' : 'Deduction')}</td><td class="amount">${escapeHtml(money(item.amount))}</td></tr>`).join('');
  printWindow.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Payslip · ${escapeHtml(periodLabel(slip.periodStart))}</title><style>body{font:14px Arial,sans-serif;color:#14201b;margin:48px auto;max-width:760px;padding:0 28px}header{border-bottom:2px solid #21543d;padding-bottom:20px;margin-bottom:26px}h1{font-size:26px;margin:0 0 7px}p{color:#58665e;margin:5px 0}.meta{display:grid;grid-template-columns:1fr 1fr;gap:8px 28px;margin:25px 0}table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:12px 9px;border-bottom:1px solid #dce4df}th{background:#f2f6f3;font-size:11px;text-transform:uppercase;letter-spacing:.07em}.amount{text-align:right;white-space:nowrap}.totals{margin:24px 0 0 auto;width:min(100%,340px)}.totals div{display:flex;justify-content:space-between;padding:7px 0}.net{font-weight:bold;font-size:17px;border-top:2px solid #21543d;margin-top:8px;padding-top:14px!important}.note{margin-top:34px;font-size:11px;color:#64736a}@media print{body{margin:0 auto;padding:0 10px}}</style></head><body><header><h1>SCTC · Payslip</h1><p>${escapeHtml(periodLabel(slip.periodStart))} · ${escapeHtml(slip.branch?.name || 'Office')}</p></header><section class="meta"><div><strong>Employee</strong><p>${escapeHtml(user.firstName)} ${escapeHtml(user.lastName)}</p></div><div><strong>Employee code</strong><p>${escapeHtml(user.employeeCode || '—')}</p></div><div><strong>Pay period</strong><p>${escapeHtml(slip.periodStart)} to ${escapeHtml(slip.periodEnd)}</p></div><div><strong>Status</strong><p>${escapeHtml(slip.status === 'PAID' ? 'Paid' : 'Finalized')}</p></div></section><table><thead><tr><th>Pay component</th><th>Type</th><th class="amount">Amount (INR)</th></tr></thead><tbody>${rows}</tbody></table><section class="totals"><div><span>Gross earnings</span><strong>${escapeHtml(money(slip.grossEarnings))}</strong></div><div><span>Total deductions</span><strong>${escapeHtml(money(slip.totalDeductions))}</strong></div><div class="net"><span>Net pay</span><span>${escapeHtml(money(slip.netPay))}</span></div></section><p class="note">This payslip is generated from the payroll records maintained in SCTC. Statutory calculations and tax withholding must be verified separately.</p><script>window.onload=()=>window.print()</script></body></html>`);
  printWindow.document.close();
}

function StatusPill({ status }) {
  const style = status === 'PAID' ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-300/10 dark:text-emerald-200' : ['FINALIZED', 'APPROVED'].includes(status) ? 'bg-blue-50 text-blue-700 dark:bg-blue-300/10 dark:text-blue-200' : 'bg-amber-50 text-amber-700 dark:bg-amber-300/10 dark:text-amber-200';
  const labels = { DRAFT: 'Draft', PENDING_APPROVAL: 'Awaiting approval', APPROVED: 'Approved', FINALIZED: 'Finalized', PAID: 'Paid' };
  return <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${style}`}>{labels[status] ?? status}</span>;
}

function PayslipView({ slip, user, onBack, onDownload, pdfBusy }) {
  return <section className={`${cardClass} mx-auto max-w-3xl p-5 sm:p-7`}>
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-5 dark:border-white/[0.08]"><div className="flex items-center gap-3"><button type="button" onClick={onBack} className={secondaryClass}><ChevronLeft size={15} />Payslips</button><div><p className="text-[10px] font-bold uppercase tracking-[0.14em] text-forest-800 dark:text-forest-300">{slip.branch?.name || 'SCTC Bandel Branch'}</p><h3 className="mt-1 text-lg font-semibold text-slate-950 dark:text-white">{periodLabel(slip.periodStart)}</h3></div></div><div className="flex flex-wrap gap-2"><button type="button" onClick={() => printSlip(slip, user)} className={secondaryClass}><Printer size={15} />Print</button><button type="button" onClick={onDownload} disabled={pdfBusy} className={buttonClass}>{pdfBusy ? <LoaderCircle size={15} className="animate-spin" /> : <Download size={15} />}Download PDF</button></div></div>
    <div className="grid gap-4 py-5 text-xs sm:grid-cols-2"><div><p className="text-slate-500 dark:text-slate-400">Employee</p><p className="mt-1 font-semibold text-slate-900 dark:text-white">{user.firstName} {user.lastName}</p></div><div><p className="text-slate-500 dark:text-slate-400">Employee code</p><p className="mt-1 font-semibold text-slate-900 dark:text-white">{user.employeeCode || '—'}</p></div><div><p className="text-slate-500 dark:text-slate-400">Period</p><p className="mt-1 font-semibold text-slate-900 dark:text-white">{slip.periodStart} to {slip.periodEnd}</p></div><div><p className="text-slate-500 dark:text-slate-400">Status</p><div className="mt-1"><StatusPill status={slip.status} /></div></div></div>
    <div className="overflow-x-auto"><table className="w-full min-w-[420px] text-left text-xs"><thead className="text-[9px] uppercase tracking-wide text-slate-400"><tr><th className="py-3">Pay component</th><th className="py-3">Type</th><th className="py-3 text-right">Amount</th></tr></thead><tbody>{slip.items.map((item) => <tr key={item.id} className="border-t border-slate-100 dark:border-white/[0.08]"><td className="py-3 font-medium text-slate-800 dark:text-slate-200">{item.name}</td><td className="py-3 text-slate-500 dark:text-slate-400">{item.kind === 'EARNING' ? 'Earning' : 'Deduction'}</td><td className="py-3 text-right font-medium text-slate-800 dark:text-slate-200">{money(item.amount)}</td></tr>)}</tbody></table></div>
    <div className="ml-auto mt-5 max-w-sm space-y-2 border-t border-slate-100 pt-4 text-xs dark:border-white/[0.08]"><div className="flex justify-between text-slate-500 dark:text-slate-400"><span>Gross earnings</span><span>{money(slip.grossEarnings)}</span></div><div className="flex justify-between text-slate-500 dark:text-slate-400"><span>Total deductions</span><span>{money(slip.totalDeductions)}</span></div><div className="flex justify-between border-t border-slate-100 pt-3 text-sm font-bold text-slate-950 dark:border-white/[0.08] dark:text-white"><span>Net pay</span><span>{money(slip.netPay)}</span></div></div>
    <p className="mt-6 rounded-xl bg-slate-50 p-3 text-[10px] leading-5 text-slate-500 dark:bg-white/[0.035] dark:text-slate-400">Payroll figures are based on the records entered for this period. Applicable tax and statutory calculations should be checked separately.</p>
  </section>;
}

export default function PayrollPanel({ user }) {
  const canManage = user.role === 'PROPRIETOR' || user.permissions?.includes('MANAGE_PAYROLL');
  const isProprietor = user.role === 'PROPRIETOR';
  const [tab, setTab] = useState(canManage ? 'runs' : 'slips');
  const [branches, setBranches] = useState([]);
  const [branchId, setBranchId] = useState(user.branch?.id ?? '');
  const [employees, setEmployees] = useState([]);
  const [runs, setRuns] = useState([]);
  const [slips, setSlips] = useState([]);
  const [ownerSlips, setOwnerSlips] = useState([]);
  const [ownerSlipsLoading, setOwnerSlipsLoading] = useState(false);
  const [selectedSlip, setSelectedSlip] = useState(null);
  const [selectedSlipOwner, setSelectedSlipOwner] = useState(false);
  const [slipPeriod, setSlipPeriod] = useState('');
  const [selectedRun, setSelectedRun] = useState(null);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState('');
  const [profile, setProfile] = useState({ monthlyBase: '', components: [] });
  const [profileHistory, setProfileHistory] = useState([]);
  const [period, setPeriod] = useState(currentPeriod);
  const [adjustmentEntryId, setAdjustmentEntryId] = useState('');
  const [adjustment, setAdjustment] = useState({ kind: 'EARNING', name: '', amount: '' });
  const [editingItem, setEditingItem] = useState(null);
  const [itemDraft, setItemDraft] = useState({ kind: 'EARNING', name: '', amount: '' });
  const [candidateEmployeeId, setCandidateEmployeeId] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [pdfBusy, setPdfBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  const loadManagerData = useCallback(async (signal) => {
    const [compensationResult, runResult] = await Promise.all([payrollApi.compensation(branchId, signal), payrollApi.runs(branchId, signal)]);
    setEmployees(compensationResult.employees);
    setRuns(runResult.runs);
  }, [branchId]);

  useEffect(() => {
    if (!canManage) return undefined;
    if (user.role !== 'PROPRIETOR') return undefined;
    const controller = new AbortController();
    branchApi.list(controller.signal).then(({ branches: items }) => {
      const active = items.filter((branch) => branch.isActive);
      setBranches(active);
      setBranchId((current) => current || active.find((branch) => branch.isDefault)?.id || active[0]?.id || '');
    }).catch((loadError) => { if (!controller.signal.aborted) setError(loadError.message); });
    return () => controller.abort();
  }, [canManage, user.role]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError('');
    const load = canManage
      ? loadManagerData(controller.signal)
      : payrollApi.slips(controller.signal).then(({ slips: items }) => setSlips(items));
    load.catch((loadError) => { if (loadError.name !== 'AbortError') setError(loadError.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [canManage, loadManagerData, refreshKey]);

  useEffect(() => {
    if (!isProprietor || tab !== 'employee-slips') return undefined;
    const controller = new AbortController();
    setOwnerSlipsLoading(true);
    payrollApi.ownerSlips(branchId, slipPeriod, controller.signal)
      .then(({ slips: items }) => setOwnerSlips(items))
      .catch((loadError) => { if (loadError.name !== 'AbortError') setError(loadError.message); })
      .finally(() => { if (!controller.signal.aborted) setOwnerSlipsLoading(false); });
    return () => controller.abort();
  }, [isProprietor, tab, branchId, slipPeriod, refreshKey]);

  const selectedEmployee = useMemo(() => employees.find((item) => item.id === selectedEmployeeId), [employees, selectedEmployeeId]);
  useEffect(() => {
    setProfile(selectedEmployee?.compensation ? {
      monthlyBase: selectedEmployee.compensation.monthlyBase,
      components: selectedEmployee.compensation.components.map((component) => ({ ...component, mode: component.percentage == null ? 'AMOUNT' : 'PERCENTAGE' })),
    } : { monthlyBase: '', components: [] });
  }, [selectedEmployee]);

  useEffect(() => {
    if (!selectedEmployeeId || tab !== 'compensation') return;
    payrollApi.compensationHistory(selectedEmployeeId).then(({ history }) => setProfileHistory(history)).catch(() => setProfileHistory([]));
  }, [selectedEmployeeId, tab]);

  async function saveProfile(event) {
    event.preventDefault(); setBusy('profile'); setError(''); setNotice('');
    try {
      await payrollApi.saveCompensation(selectedEmployeeId, {
        monthlyBase: profile.monthlyBase,
        components: profile.components.map((component) => ({
          kind: component.kind,
          name: component.name,
          amount: component.mode === 'PERCENTAGE'
            ? (Number(profile.monthlyBase || 0) * Number(component.percentage || 0) / 100).toFixed(2)
            : component.amount,
          percentage: component.mode === 'PERCENTAGE' ? component.percentage : null,
        })),
      });
      await loadManagerData();
      const { history } = await payrollApi.compensationHistory(selectedEmployeeId);
      setProfileHistory(history);
      setNotice(`Compensation saved for ${selectedEmployee.firstName} ${selectedEmployee.lastName}.`);
    } catch (saveError) { setError(saveError.message); }
    finally { setBusy(''); }
  }

  async function createRun(event) {
    event.preventDefault(); setBusy('create'); setError(''); setNotice('');
    try {
      const { run } = await payrollApi.createRun({ period, ...(branchId ? { branchId } : {}) });
      setSelectedRun(run); setTab('runs'); await loadManagerData(); setNotice('Draft payroll run created. Review the entries before finalizing.');
    } catch (createError) { setError(createError.message); }
    finally { setBusy(''); }
  }

  async function openRun(runId) {
    setBusy(`run:${runId}`); setError('');
    try { const { run } = await payrollApi.run(runId); setSelectedRun(run); }
    catch (loadError) { setError(loadError.message); }
    finally { setBusy(''); }
  }

  async function openOwnerSlip(entryId) {
    setBusy('owner-slip'); setError('');
    try {
      const { slip } = await payrollApi.ownerSlip(entryId);
      setSelectedSlip(slip); setSelectedSlipOwner(true);
    } catch (loadError) { setError(loadError.message); }
    finally { setBusy(''); }
  }

  async function downloadSelectedSlip() {
    if (!selectedSlip) return;
    setPdfBusy(true); setError('');
    try {
      const file = await payrollApi.downloadPdf(selectedSlip.id, selectedSlipOwner);
      const url = URL.createObjectURL(file.blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = file.filename || `sctc-payslip-${selectedSlip.periodStart.slice(0, 7)}.pdf`;
      document.body.append(link); link.click(); link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (downloadError) { setError(downloadError.message); }
    finally { setPdfBusy(false); }
  }

  async function addEmployeeToRun() {
    if (!selectedRun || !candidateEmployeeId) return;
    setBusy('add-employee'); setError(''); setNotice('');
    try {
      const { entry } = await payrollApi.addEmployee(selectedRun.id, candidateEmployeeId);
      setSelectedRun((current) => ({ ...current, entries: [...current.entries, entry].sort((a, b) => a.employee.name.localeCompare(b.employee.name)) }));
      setCandidateEmployeeId(''); await loadManagerData();
      setNotice('Employee added to the draft using their saved compensation.');
    } catch (addError) { setError(addError.message); }
    finally { setBusy(''); }
  }

  async function removeEmployeeFromRun(entry) {
    if (!selectedRun || !window.confirm(`Remove ${entry.employee.name} from this draft payroll run?`)) return;
    setBusy(`employee:${entry.id}`); setError(''); setNotice('');
    try {
      await payrollApi.removeEmployee(selectedRun.id, entry.id);
      setSelectedRun((current) => ({ ...current, entries: current.entries.filter((item) => item.id !== entry.id) }));
      await loadManagerData(); setNotice(`${entry.employee.name} was removed from the draft run.`);
    } catch (removeError) { setError(removeError.message); }
    finally { setBusy(''); }
  }

  async function deleteDraftRun() {
    if (!selectedRun || !window.confirm(`Delete the draft payroll run for ${periodLabel(selectedRun.periodStart)}? This permanently removes its draft entries.`)) return;
    setBusy('delete-run'); setError(''); setNotice('');
    try {
      await payrollApi.deleteDraftRun(selectedRun.id); setSelectedRun(null); await loadManagerData();
      setNotice('Draft payroll run deleted.');
    } catch (deleteError) { setError(deleteError.message); }
    finally { setBusy(''); }
  }

  async function addAdjustment(event, entryId) {
    event.preventDefault(); if (!selectedRun) return;
    setBusy(`adjust:${entryId}`); setError(''); setNotice('');
    try {
      const { entry } = await payrollApi.addAdjustment(selectedRun.id, entryId, adjustment);
      setSelectedRun((current) => ({ ...current, entries: current.entries.map((item) => item.id === entryId ? entry : item) }));
      setAdjustment({ kind: 'EARNING', name: '', amount: '' }); setAdjustmentEntryId('');
      setNotice('Payroll adjustment added to the draft.');
    } catch (saveError) { setError(saveError.message); }
    finally { setBusy(''); }
  }

  async function removeAdjustment(entryId, itemId) {
    if (!selectedRun) return;
    setBusy(`remove:${itemId}`); setError('');
    try {
      const { entry } = await payrollApi.removeAdjustment(selectedRun.id, entryId, itemId);
      setSelectedRun((current) => ({ ...current, entries: current.entries.map((item) => item.id === entryId ? entry : item) }));
    } catch (removeError) { setError(removeError.message); }
    finally { setBusy(''); }
  }

  function startItemEdit(entryId, item) {
    setEditingItem(`${entryId}:${item.id}`);
    setItemDraft({ kind: item.kind, name: item.name, amount: item.amount });
  }

  async function saveItemEdit(event, entryId, itemId) {
    event.preventDefault(); if (!selectedRun) return;
    setBusy(`item:${itemId}`); setError(''); setNotice('');
    try {
      const { entry } = await payrollApi.updateItem(selectedRun.id, entryId, itemId, itemDraft);
      setSelectedRun((current) => ({ ...current, entries: current.entries.map((item) => item.id === entryId ? entry : item) }));
      setEditingItem(null); setNotice('Payroll line item updated.');
    } catch (saveError) { setError(saveError.message); }
    finally { setBusy(''); }
  }

  async function reopenRun() {
    if (!selectedRun || !window.confirm('Reopen this payroll run for corrections? Employee payslips will be hidden until you finalize it again. The change will be recorded in the audit log.')) return;
    setBusy('reopen'); setError(''); setNotice('');
    try {
      const { run } = await payrollApi.reopen(selectedRun.id);
      setSelectedRun(run); await loadManagerData();
      setNotice('Payroll reopened for corrections. Edit its items, add or remove employees, then finalize it again.');
    } catch (reopenError) { setError(reopenError.message); }
    finally { setBusy(''); }
  }

  async function changeRunStatus(action) {
    if (!selectedRun) return;
    const label = action === 'submit' ? 'Submit this payroll run for review by a different payroll manager?' : action === 'approve' ? 'Approve this payroll run? The creator cannot approve their own run.' : action === 'finalize' ? 'Finalize this approved run and publish the employee payslips?' : 'Close this payroll run as paid after all employee payments have been reconciled?';
    if (!window.confirm(label)) return;
    setBusy(action); setError(''); setNotice('');
    try {
      const result = action === 'submit' ? await payrollApi.submit(selectedRun.id) : action === 'approve' ? await payrollApi.approve(selectedRun.id) : action === 'finalize' ? await payrollApi.finalize(selectedRun.id) : await payrollApi.markPaid(selectedRun.id);
      setSelectedRun(result.run); await loadManagerData();
      setNotice(action === 'submit' ? 'Payroll submitted. A different payroll manager must review it.' : action === 'approve' ? 'Payroll approved. It can now be finalized.' : action === 'finalize' ? 'Payroll finalized. Payslips are now available to employees.' : 'All reconciled payments were recorded.');
    } catch (statusError) { setError(statusError.message); }
    finally { setBusy(''); }
  }

  async function savePayment(event, entry) {
    event.preventDefault(); if (!selectedRun) return;
    const form = event.currentTarget;
    setBusy(`payment:${entry.id}`); setError(''); setNotice('');
    try {
      const { run } = await payrollApi.reconcile(selectedRun.id, entry.id, { status: form.elements.status.value, reference: form.elements.reference.value });
      setSelectedRun(run); await loadManagerData(); setNotice(`Payment reconciliation saved for ${entry.employee.name}.`);
    } catch (saveError) { setError(saveError.message); }
    finally { setBusy(''); }
  }

  async function downloadPaymentAdvice() {
    if (!selectedRun) return;
    setBusy('advice'); setError('');
    try {
      const file = await payrollApi.downloadPaymentAdvice(selectedRun.id);
      const url = URL.createObjectURL(file.blob); const link = document.createElement('a');
      link.href = url; link.download = file.filename || `sctc-payment-advice-${selectedRun.periodStart.slice(0, 7)}.csv`;
      document.body.append(link); link.click(); link.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (downloadError) { setError(downloadError.message); }
    finally { setBusy(''); }
  }

  function updateComponent(index, key, value) {
    setProfile((current) => ({ ...current, components: current.components.map((item, itemIndex) => itemIndex === index ? { ...item, [key]: value } : item) }));
  }

  function addComponent() { setProfile((current) => ({ ...current, components: [...current.components, { kind: 'EARNING', name: '', amount: '', percentage: '', mode: 'AMOUNT' }] })); }
  function removeComponent(index) { setProfile((current) => ({ ...current, components: current.components.filter((_, itemIndex) => itemIndex !== index) })); }

  const activeBranches = branches.filter((branch) => branch.isActive);
  const existingPeriodRun = runs.find((run) => run.branch.id === branchId && run.periodStart.slice(0, 7) === period);
  const tabItems = canManage
    ? [['runs', 'Payroll runs'], ['compensation', 'Compensation'], ...(isProprietor ? [['employee-slips', 'Employee payslips']] : [['slips', 'My payslips']])]
    : [['slips', 'My payslips']];

  return <div className="mx-auto max-w-[1280px] space-y-5">
      <section className="relative overflow-hidden rounded-[22px] border border-forest-200/90 bg-gradient-to-r from-[#e8f1e5] via-[#faf8f1] to-[#f4e8dc] px-5 py-5 dark:border-white/10 dark:from-[#07100c] dark:via-[#080a09] dark:to-[#100a07] sm:px-7 sm:py-6"><div className="pointer-events-none absolute -right-12 -top-20 size-64 rounded-full border-[34px] border-white/35 dark:border-white/[0.025]" /><div className="relative flex flex-wrap items-end justify-between gap-4"><div><p className="text-[10px] font-bold uppercase tracking-[0.15em] text-forest-900 dark:text-forest-300">Monthly payroll · INR</p><h2 className="mt-2 text-2xl font-semibold tracking-[-0.045em] text-slate-950 dark:text-white">Payroll, with a clear record</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600 dark:text-slate-300">Maintain monthly pay details, review a draft run, then publish individual payslips.</p></div><span className="inline-flex items-center gap-2 rounded-xl border border-white/70 bg-white/70 px-3.5 py-2 text-[11px] font-semibold text-slate-700 dark:border-white/10 dark:bg-black/20 dark:text-slate-200"><BadgeIndianRupee size={15} /> Indian rupees</span></div></section>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap gap-2">{tabItems.map(([key, label]) => <button key={key} type="button" onClick={() => { setTab(key); setSelectedRun(null); setSelectedEmployeeId(''); setSelectedSlip(null); setSelectedSlipOwner(false); }} className={`h-9 rounded-xl px-3 text-xs font-semibold ${tab === key ? 'bg-forest-900 text-white dark:bg-forest-300 dark:text-[#10221f]' : 'border border-slate-200 text-slate-600 dark:border-white/10 dark:text-slate-300'}`}>{label}</button>)}</div>
      <div className="flex items-center gap-2">{canManage && isProprietor && <select aria-label="Select branch" className={`${fieldClass} w-auto min-w-40`} value={branchId} onChange={(event) => { setBranchId(event.target.value); setSelectedRun(null); }}><option value="">All branches</option>{activeBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select>}<button type="button" onClick={() => setRefreshKey((key) => key + 1)} disabled={loading || ownerSlipsLoading} className={secondaryClass}><RefreshCw size={14} />Refresh</button></div>
    </div>
    {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700 dark:border-rose-300/15 dark:bg-rose-300/[0.06] dark:text-rose-200">{error}</p>}
    {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800 dark:border-emerald-300/15 dark:bg-emerald-300/[0.06] dark:text-emerald-200">{notice}</p>}
    <p className="flex items-start gap-2 rounded-xl border border-amber-200/80 bg-amber-50/75 px-4 py-3 text-[11px] leading-5 text-amber-900 dark:border-amber-300/15 dark:bg-amber-300/[0.045] dark:text-amber-100"><CircleHelp size={15} className="mt-0.5 shrink-0" />This records monthly pay in INR only. It does not calculate or validate income tax, provident fund, ESI, professional tax, or other statutory requirements; verify applicable rules and amounts separately. Marking a run paid does not transfer money.</p>
    {loading ? <section className={`${cardClass} flex items-center justify-center gap-2 py-16 text-sm text-slate-500 dark:text-slate-400`}><LoaderCircle size={16} className="animate-spin" />Loading payroll…</section> : null}

    {!loading && tab === 'employee-slips' && isProprietor && !selectedSlip && <section className={`${cardClass} overflow-hidden`}>
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-white/[0.08]"><div><h3 className="text-sm font-semibold text-slate-900 dark:text-white">Employee payslips</h3><p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">View or download finalized staff payslips across your office. Proprietors do not receive personal payslips.</p></div><label className="grid gap-1.5 text-[9px] font-bold tracking-wide text-slate-500 dark:text-slate-400">PAY PERIOD<input className={fieldClass} type="month" value={slipPeriod} onChange={(event) => setSlipPeriod(event.target.value)} /></label></div>
      {ownerSlipsLoading ? <div className="flex items-center justify-center gap-2 py-14 text-xs text-slate-500 dark:text-slate-400"><LoaderCircle size={15} className="animate-spin" />Loading employee payslips…</div> : ownerSlips.length ? <div className="divide-y divide-slate-100 dark:divide-white/[0.08]">{ownerSlips.map((slip) => <button key={slip.id} type="button" onClick={() => openOwnerSlip(slip.id)} className="flex w-full flex-wrap items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-slate-50 dark:hover:bg-white/[0.025]"><span className="flex min-w-0 items-center gap-3"><span className="grid size-9 shrink-0 place-items-center rounded-xl bg-forest-50 text-forest-900 dark:bg-forest-300/10 dark:text-forest-300"><FileText size={16} /></span><span className="min-w-0"><span className="block truncate text-xs font-semibold text-slate-900 dark:text-white">{slip.employee.name}</span><span className="mt-1 block truncate text-[10px] text-slate-500 dark:text-slate-400">{slip.employee.employeeCode || slip.employee.email} · {slip.branch.name} · {periodLabel(slip.periodStart)}</span></span></span><span className="flex items-center gap-3"><span className="text-xs font-semibold text-slate-900 dark:text-white">{money(slip.netPay)}</span><StatusPill status={slip.status} />{busy === 'owner-slip' && <LoaderCircle size={14} className="animate-spin" />}</span></button>)}</div> : <div className="py-16 text-center"><WalletCards size={24} className="mx-auto text-slate-300 dark:text-slate-600" /><p className="mt-3 text-xs font-medium text-slate-700 dark:text-slate-300">No finalized employee payslips found.</p><p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">Choose another period or branch, or finalize a payroll run first.</p></div>}
    </section>}
    {!loading && tab === 'slips' && !selectedSlip && <section className={`${cardClass} overflow-hidden`}><div className="border-b border-slate-100 px-5 py-4 dark:border-white/[0.08]"><h3 className="text-sm font-semibold text-slate-900 dark:text-white">My payslips</h3><p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">Finalized runs appear here. Drafts are private to payroll managers.</p></div>{slips.length ? <div className="divide-y divide-slate-100 dark:divide-white/[0.08]">{slips.map((slip) => <button key={slip.id} type="button" onClick={() => { setSelectedSlip(slip); setSelectedSlipOwner(false); }} className="flex w-full flex-wrap items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-slate-50 dark:hover:bg-white/[0.025]"><span className="flex items-center gap-3"><span className="grid size-9 place-items-center rounded-xl bg-forest-50 text-forest-900 dark:bg-forest-300/10 dark:text-forest-300"><FileText size={16} /></span><span><span className="block text-xs font-semibold text-slate-900 dark:text-white">{periodLabel(slip.periodStart)}</span><span className="mt-1 block text-[10px] text-slate-500 dark:text-slate-400">{slip.branch?.name ?? 'SCTC Bandel Branch'} · {slip.periodStart} – {slip.periodEnd}</span></span></span><span className="flex items-center gap-3"><span className="text-xs font-semibold text-slate-900 dark:text-white">{money(slip.netPay)}</span><StatusPill status={slip.status} /></span></button>)}</div> : <div className="py-16 text-center"><WalletCards size={24} className="mx-auto text-slate-300 dark:text-slate-600" /><p className="mt-3 text-xs font-medium text-slate-700 dark:text-slate-300">No payslips have been published yet.</p><p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">Your payroll manager can publish a finalized monthly run.</p></div>}</section>}
    {!loading && ['slips', 'employee-slips'].includes(tab) && selectedSlip && <PayslipView slip={selectedSlip} user={selectedSlipOwner ? selectedSlip.employee : user} onBack={() => { setSelectedSlip(null); setSelectedSlipOwner(false); }} onDownload={downloadSelectedSlip} pdfBusy={pdfBusy} />}

    {!loading && tab === 'compensation' && canManage && <div className="grid gap-5 xl:grid-cols-[minmax(300px,0.8fr)_minmax(0,1.2fr)]"><section className={`${cardClass} overflow-hidden`}><div className="border-b border-slate-100 px-5 py-4 dark:border-white/[0.08]"><h3 className="text-sm font-semibold text-slate-900 dark:text-white">Active employees</h3><p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">Compensation is visible only to authorized payroll managers.</p></div>{employees.length ? <div className="max-h-[620px] divide-y divide-slate-100 overflow-y-auto dark:divide-white/[0.08]">{employees.map((employee) => <button key={employee.id} type="button" onClick={() => setSelectedEmployeeId(employee.id)} className={`flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left hover:bg-slate-50 dark:hover:bg-white/[0.025] ${selectedEmployeeId === employee.id ? 'bg-forest-50/80 dark:bg-forest-300/[0.06]' : ''}`}><span><span className="block text-xs font-semibold text-slate-900 dark:text-white">{employee.firstName} {employee.lastName}</span><span className="mt-1 block text-[10px] text-slate-500 dark:text-slate-400">{employee.employeeCode || employee.email} · {employee.branch?.name ?? 'No branch'}</span></span><span className="text-right text-[10px] font-semibold text-slate-700 dark:text-slate-300">{employee.compensation ? money(employee.compensation.monthlyBase) : 'Not set'}</span></button>)}</div> : <p className="p-6 text-xs text-slate-500 dark:text-slate-400">No active employees found for this branch.</p>}</section>
      <section className={`${cardClass} p-5 sm:p-6`}>{selectedEmployee ? <form onSubmit={saveProfile} className="space-y-5"><div><p className="text-[10px] font-bold uppercase tracking-[0.14em] text-forest-800 dark:text-forest-300">Monthly compensation</p><h3 className="mt-1 text-lg font-semibold text-slate-950 dark:text-white">{selectedEmployee.firstName} {selectedEmployee.lastName}</h3><p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">Monthly fixed amount; no attendance-based proration is applied.</p></div><label className="grid gap-1.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300">BASE MONTHLY SALARY (INR)<input required min="0.01" step="0.01" inputMode="decimal" className={fieldClass} value={profile.monthlyBase} onChange={(event) => setProfile((current) => ({ ...current, monthlyBase: event.target.value }))} placeholder="e.g. 35000.00" /></label><div className="space-y-3"><div className="flex flex-wrap items-center justify-between gap-2"><div><h4 className="text-xs font-semibold text-slate-900 dark:text-white">Recurring components</h4><p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">Choose a fixed INR amount or a percentage of the base salary for each earning or deduction.</p></div><button type="button" onClick={addComponent} className={secondaryClass}><Plus size={14} />Add component</button></div>{profile.components.map((component, index) => <div key={`${selectedEmployee.id}-${index}`} className="grid gap-2 rounded-xl border border-slate-100 p-3 dark:border-white/[0.08] sm:grid-cols-[minmax(90px,0.7fr)_minmax(100px,1.3fr)_minmax(120px,0.9fr)_minmax(105px,0.8fr)_36px]"><select aria-label="Component type" className={fieldClass} value={component.kind} onChange={(event) => updateComponent(index, 'kind', event.target.value)}><option value="EARNING">Earning</option><option value="DEDUCTION">Deduction</option></select><input aria-label="Component name" required maxLength="80" className={fieldClass} value={component.name} onChange={(event) => updateComponent(index, 'name', event.target.value)} placeholder="e.g. Housing allowance" /><select aria-label="Component calculation" className={fieldClass} value={component.mode || 'AMOUNT'} onChange={(event) => updateComponent(index, 'mode', event.target.value)}><option value="AMOUNT">Fixed amount</option><option value="PERCENTAGE">Percent of base</option></select>{component.mode === 'PERCENTAGE' ? <div className="space-y-1"><div className="relative"><input aria-label="Component percentage of base salary" required min="0" max="100" step="0.01" inputMode="decimal" className={`${fieldClass} pr-8`} value={component.percentage ?? ''} onChange={(event) => updateComponent(index, 'percentage', event.target.value)} placeholder="Percentage" /><span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">%</span></div><p className="text-[10px] text-slate-500 dark:text-slate-400">Calculated: {money(Number(profile.monthlyBase || 0) * Number(component.percentage || 0) / 100)}</p></div> : <input aria-label="Component amount in INR" required min="0.01" step="0.01" inputMode="decimal" className={fieldClass} value={component.amount ?? ''} onChange={(event) => updateComponent(index, 'amount', event.target.value)} placeholder="Amount (INR)" />}<button type="button" aria-label="Remove component" onClick={() => removeComponent(index)} className="grid size-9 place-items-center rounded-xl text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-300/10 dark:hover:text-rose-200"><Trash2 size={15} /></button></div>)}</div><button type="submit" disabled={Boolean(busy)} className={buttonClass}>{busy === 'profile' ? <LoaderCircle size={15} className="animate-spin" /> : <Save size={15} />}Save compensation</button></form> : <div className="flex min-h-64 flex-col items-center justify-center text-center"><BadgeIndianRupee size={25} className="text-slate-300 dark:text-slate-600" /><p className="mt-3 text-xs font-semibold text-slate-700 dark:text-slate-300">Select an employee to manage monthly pay</p><p className="mt-1 max-w-sm text-[10px] leading-5 text-slate-500 dark:text-slate-400">Each pay profile is private to authorized payroll managers and is copied into future draft runs.</p></div>}</section></div>}

    {!loading && tab === 'compensation' && canManage && selectedEmployee && profileHistory.length > 0 && <section className={cardClass + ' overflow-hidden'}><div className="border-b border-slate-100 px-5 py-4 dark:border-white/[0.08]"><h3 className="text-sm font-semibold text-slate-900 dark:text-white">Salary history</h3><p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">Previous salary snapshots and the manager who changed them.</p></div><div className="divide-y divide-slate-100 dark:divide-white/[0.08]">{profileHistory.slice(0, 10).map((item) => <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3"><span className="text-xs font-semibold text-slate-900 dark:text-white">{money(item.snapshot.monthlyBase)}</span><span className="text-[10px] text-slate-500 dark:text-slate-400">{item.changedBy} · {new Date(item.createdAt).toLocaleString('en-IN')}</span></div>)}</div></section>}    {!loading && tab === 'runs' && canManage && !selectedRun && <div className="space-y-5"><form onSubmit={createRun} className={`${cardClass} flex flex-wrap items-end justify-between gap-4 p-4 sm:p-5`}><div><h3 className="text-sm font-semibold text-slate-900 dark:text-white">{existingPeriodRun ? 'Monthly run already exists' : 'Create monthly run'}</h3><p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">{existingPeriodRun ? `Each branch has one payroll batch per month. Open the ${existingPeriodRun.status.toLowerCase()} run to review or correct it.` : 'Creates one draft batch for active employees with compensation set.'}</p></div><div className="flex flex-wrap items-end gap-3"><label className="grid gap-1.5 text-[9px] font-bold tracking-wide text-slate-500 dark:text-slate-400">PAY PERIOD<input className={fieldClass} type="month" required value={period} onChange={(event) => setPeriod(event.target.value)} /></label>{existingPeriodRun ? <button type="button" onClick={() => openRun(existingPeriodRun.id)} disabled={Boolean(busy)} className={buttonClass}>{busy === `run:${existingPeriodRun.id}` ? <LoaderCircle size={15} className="animate-spin" /> : <FileText size={15} />}Open existing run</button> : <button type="submit" disabled={Boolean(busy) || (user.role === 'PROPRIETOR' && !branchId)} className={buttonClass}>{busy === 'create' ? <LoaderCircle size={15} className="animate-spin" /> : <Plus size={15} />}Create draft run</button>}</div></form><section className={`${cardClass} overflow-hidden`}><div className="border-b border-slate-100 px-5 py-4 dark:border-white/[0.08]"><h3 className="text-sm font-semibold text-slate-900 dark:text-white">Payroll history</h3><p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">Draft runs are private. Finalized slips are available to each employee.</p></div>{runs.length ? <div className="divide-y divide-slate-100 dark:divide-white/[0.08]">{runs.map((run) => <button key={run.id} type="button" onClick={() => openRun(run.id)} className="flex w-full flex-wrap items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-slate-50 dark:hover:bg-white/[0.025]"><span><span className="block text-xs font-semibold text-slate-900 dark:text-white">{periodLabel(run.periodStart)} · {run.branch.name}</span><span className="mt-1 block text-[10px] text-slate-500 dark:text-slate-400">{run.employeeCount} employees · INR</span></span><span className="flex items-center gap-3"><StatusPill status={run.status} />{busy === `run:${run.id}` && <LoaderCircle size={14} className="animate-spin" />}</span></button>)}</div> : <div className="py-14 text-center text-xs text-slate-500 dark:text-slate-400">No payroll runs for this branch yet.</div>}</section></div>}

    {!loading && tab === 'runs' && canManage && selectedRun && <section className={`${cardClass} overflow-hidden`}><div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-white/[0.08]"><div className="flex items-center gap-3"><button type="button" onClick={() => setSelectedRun(null)} className={secondaryClass}><ChevronLeft size={15} />All runs</button><div><h3 className="text-sm font-semibold text-slate-900 dark:text-white">{periodLabel(selectedRun.periodStart)} payroll · {selectedRun.branch.name}</h3><p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">{selectedRun.entries.length} employees · amounts shown in INR</p></div></div><div className="flex flex-wrap items-center gap-2"><StatusPill status={selectedRun.status} />{selectedRun.status === 'DRAFT' && <><button type="button" onClick={deleteDraftRun} disabled={Boolean(busy)} className={secondaryClass}><Trash2 size={14} />Delete run</button><button type="button" onClick={() => changeRunStatus('submit')} disabled={Boolean(busy)} className={buttonClass}>{busy === 'submit' ? <LoaderCircle size={15} className="animate-spin" /> : <Check size={15} />}Submit for approval</button></>}{selectedRun.status === 'PENDING_APPROVAL' && selectedRun.createdBy?.id !== user.id && <button type="button" onClick={() => changeRunStatus('approve')} disabled={Boolean(busy)} className={buttonClass}>{busy === 'approve' ? <LoaderCircle size={15} className="animate-spin" /> : <Check size={15} />}Approve run</button>}{selectedRun.status === 'PENDING_APPROVAL' && selectedRun.createdBy?.id === user.id && <span className="text-[10px] text-slate-500">Waiting for another payroll manager</span>}{selectedRun.status === 'APPROVED' && <button type="button" onClick={() => changeRunStatus('finalize')} disabled={Boolean(busy)} className={buttonClass}>{busy === 'finalize' ? <LoaderCircle size={15} className="animate-spin" /> : <Check size={15} />}Finalize & publish</button>}{selectedRun.status === 'FINALIZED' && <><button type="button" onClick={downloadPaymentAdvice} disabled={Boolean(busy)} className={secondaryClass}>{busy === 'advice' ? <LoaderCircle size={14} className="animate-spin" /> : <Download size={14} />}Payment advice CSV</button><button type="button" onClick={reopenRun} disabled={Boolean(busy)} className={secondaryClass}>{busy === 'reopen' ? <LoaderCircle size={14} className="animate-spin" /> : <Pencil size={14} />}Reopen for correction</button><button type="button" onClick={() => changeRunStatus('mark-paid')} disabled={Boolean(busy) || selectedRun.entries.some((entry) => entry.payment?.status !== 'PAID')} className={buttonClass}>{busy === 'mark-paid' ? <LoaderCircle size={15} className="animate-spin" /> : <Check size={15} />}Close as paid</button></>}{selectedRun.status === 'PAID' && <button type="button" onClick={downloadPaymentAdvice} disabled={Boolean(busy)} className={secondaryClass}><Download size={14} />Payment advice CSV</button>}</div></div>
      {selectedRun.status === 'DRAFT' && (() => { const candidates = employees.filter((employee) => employee.branch?.id === selectedRun.branch.id && employee.compensation && !selectedRun.entries.some((entry) => entry.employee.id === employee.id)); return candidates.length ? <div className="flex flex-wrap items-end gap-3 border-b border-slate-100 bg-slate-50/60 px-5 py-4 dark:border-white/[0.08] dark:bg-white/[0.02]"><label className="grid min-w-56 flex-1 gap-1.5 text-[9px] font-bold tracking-wide text-slate-500 dark:text-slate-400">ADD AN EMPLOYEE WITH SAVED COMPENSATION<select className={fieldClass} value={candidateEmployeeId} onChange={(event) => setCandidateEmployeeId(event.target.value)}><option value="">Choose employee</option>{candidates.map((employee) => <option key={employee.id} value={employee.id}>{employee.firstName} {employee.lastName} · {employee.employeeCode || employee.email}</option>)}</select></label><button type="button" onClick={addEmployeeToRun} disabled={!candidateEmployeeId || Boolean(busy)} className={buttonClass}>{busy === 'add-employee' ? <LoaderCircle size={14} className="animate-spin" /> : <Plus size={14} />}Add to draft</button></div> : null; })()}
      {selectedRun.entries.length ? <div className="divide-y divide-slate-100 dark:divide-white/[0.08]">
        {selectedRun.entries.map((entry) => <article key={entry.id} className="p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><h4 className="text-xs font-semibold text-slate-900 dark:text-white">{entry.employee.name}</h4><p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">{entry.employee.employeeCode || 'Employee code unavailable'}</p></div>
            <div className="text-right"><p className="text-[9px] uppercase tracking-wide text-slate-400">Net pay</p><p className="mt-1 text-sm font-bold text-slate-950 dark:text-white">{money(entry.netPay)}</p></div>
          </div>
          <div className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-100 px-3 dark:divide-white/[0.06] dark:border-white/[0.08]">
            {entry.items.map((item) => editingItem === `${entry.id}:${item.id}` ? <form key={item.id} onSubmit={(event) => saveItemEdit(event, entry.id, item.id)} className="grid gap-2 py-2 sm:grid-cols-[120px_minmax(120px,1fr)_140px_auto_auto]"><select aria-label="Pay item type" className={fieldClass} value={itemDraft.kind} onChange={(event) => setItemDraft((current) => ({ ...current, kind: event.target.value }))}><option value="EARNING">Earning</option><option value="DEDUCTION" disabled={item.source === 'BASE'}>Deduction</option></select><input aria-label="Pay item name" required maxLength="80" className={fieldClass} value={itemDraft.name} onChange={(event) => setItemDraft((current) => ({ ...current, name: event.target.value }))} /><input aria-label="Pay item amount in INR" required min="0.01" step="0.01" inputMode="decimal" className={fieldClass} value={itemDraft.amount} onChange={(event) => setItemDraft((current) => ({ ...current, amount: event.target.value }))} /><button type="submit" disabled={Boolean(busy)} className={buttonClass}>{busy === `item:${item.id}` ? <LoaderCircle size={14} className="animate-spin" /> : <Save size={14} />}Save</button><button type="button" onClick={() => setEditingItem(null)} className={secondaryClass}>Cancel</button></form> : <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-[10px]"><span className="text-slate-700 dark:text-slate-300">{item.name}<span className="ml-2 text-slate-400">{item.kind === 'EARNING' ? 'Earning' : 'Deduction'}{item.source === 'ADJUSTMENT' ? ' · one-off' : ''}</span></span><span className="flex items-center gap-2 font-medium text-slate-800 dark:text-slate-200">{money(item.amount)}{selectedRun.status === 'DRAFT' && <button type="button" title={`Edit ${item.name}`} aria-label={`Edit ${item.name}`} disabled={Boolean(busy)} onClick={() => startItemEdit(entry.id, item)} className="grid size-7 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/[0.06] dark:hover:text-white"><Pencil size={13} /></button>}{selectedRun.status === 'DRAFT' && item.source === 'ADJUSTMENT' && <button type="button" title="Remove adjustment" aria-label={`Remove ${item.name}`} disabled={Boolean(busy)} onClick={() => removeAdjustment(entry.id, item.id)} className="grid size-7 place-items-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-300/10 dark:hover:text-rose-200"><Trash2 size={13} /></button>}</span></div>)}
          </div>
          <div className="mt-3 flex flex-wrap gap-4 text-[10px] text-slate-500 dark:text-slate-400"><span>Gross {money(entry.grossEarnings)}</span><span>Deductions {money(entry.totalDeductions)}</span></div>
          {['FINALIZED', 'PAID'].includes(selectedRun.status) && <form onSubmit={(event) => savePayment(event, entry)} className="mt-4 grid gap-2 rounded-xl border border-slate-100 p-3 dark:border-white/[0.08] sm:grid-cols-[150px_minmax(160px,1fr)_auto]"><label className="grid gap-1 text-[9px] font-semibold text-slate-500">PAYMENT STATUS<select name="status" className={fieldClass} defaultValue={entry.payment?.status ?? 'PENDING'} disabled={selectedRun.status === 'PAID'}><option value="PENDING">Pending</option><option value="PAID">Paid</option><option value="FAILED">Failed</option></select></label><label className="grid gap-1 text-[9px] font-semibold text-slate-500">BANK / TRANSACTION REFERENCE<input name="reference" className={fieldClass} defaultValue={entry.payment?.reference ?? ''} maxLength="120" placeholder="Required when marked paid" disabled={selectedRun.status === 'PAID'} /></label>{selectedRun.status === 'FINALIZED' && <button type="submit" disabled={Boolean(busy)} className={`${secondaryClass} self-end`}>{busy === `payment:${entry.id}` ? <LoaderCircle size={14} className="animate-spin" /> : <Save size={14} />}Save reconciliation</button>}<p className="text-[9px] text-slate-500 dark:text-slate-400 sm:col-span-3">Record the payment completed outside SCTC. This does not initiate a transfer.</p></form>}
          {selectedRun.status === 'DRAFT' && <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            {adjustmentEntryId === entry.id ? <form onSubmit={(event) => addAdjustment(event, entry.id)} className="grid flex-1 gap-2 sm:grid-cols-[110px_minmax(100px,1fr)_130px_auto_auto]"><select aria-label="Adjustment type" className={fieldClass} value={adjustment.kind} onChange={(event) => setAdjustment((current) => ({ ...current, kind: event.target.value }))}><option value="EARNING">Earning</option><option value="DEDUCTION">Deduction</option></select><input required maxLength="80" className={fieldClass} value={adjustment.name} onChange={(event) => setAdjustment((current) => ({ ...current, name: event.target.value }))} placeholder="Adjustment name" /><input required min="0.01" step="0.01" inputMode="decimal" className={fieldClass} value={adjustment.amount} onChange={(event) => setAdjustment((current) => ({ ...current, amount: event.target.value }))} placeholder="Amount (INR)" /><button type="submit" disabled={Boolean(busy)} className={buttonClass}>{busy === `adjust:${entry.id}` ? <LoaderCircle size={14} className="animate-spin" /> : <Check size={14} />}Add</button><button type="button" onClick={() => setAdjustmentEntryId('')} className={secondaryClass}>Cancel</button></form> : <button type="button" onClick={() => setAdjustmentEntryId(entry.id)} className={secondaryClass}><Plus size={14} />Add one-off adjustment</button>}
            <button type="button" onClick={() => removeEmployeeFromRun(entry)} disabled={Boolean(busy)} className="inline-flex h-9 items-center gap-2 rounded-xl px-3 text-[10px] font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50 dark:text-rose-200 dark:hover:bg-rose-300/10">{busy === `employee:${entry.id}` ? <LoaderCircle size={13} className="animate-spin" /> : <Trash2 size={13} />}Remove employee</button>
          </div>}
        </article>)}
      </div> : <div className="py-14 text-center text-xs text-slate-500 dark:text-slate-400">This draft currently has no employees. Add someone with saved compensation before finalizing.</div>}
      {selectedRun.status === 'DRAFT' && <div className="border-t border-slate-100 bg-slate-50/70 px-5 py-3 text-[10px] text-slate-500 dark:border-white/[0.08] dark:bg-white/[0.02]">Review the entries, then submit for approval by a different payroll manager. Finalizing is available after approval.</div>}
    </section>}
  </div>;
}
