import { useEffect, useState } from 'react';
import { Bell, CalendarDays, Check, Clock3, Download, FileText, LoaderCircle, Megaphone, Pencil, Plus, RefreshCw, Save, Settings2, Trash2, X } from 'lucide-react';
import { officeApi } from '../services/office.js';
import { branchApi } from '../services/branches.js';
import { downloadPrintablePdf } from '../utils/printablePdf.js';

const cardClass = 'rounded-2xl border border-slate-200/80 bg-white shadow-[0_2px_10px_rgba(15,23,42,0.025)] dark:border-white/10 dark:bg-[#0b0d0c]';
const fieldClass = 'h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-forest-500 focus:ring-4 focus:ring-forest-500/10 disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/10 dark:bg-[#090a0a] dark:text-white dark:focus:border-forest-300';
const textAreaClass = 'min-h-28 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-forest-500 focus:ring-4 focus:ring-forest-500/10 disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/10 dark:bg-[#090a0a] dark:text-white dark:focus:border-forest-300';
const weekdays = [
  { value: 1, label: 'Monday' }, { value: 2, label: 'Tuesday' }, { value: 3, label: 'Wednesday' },
  { value: 4, label: 'Thursday' }, { value: 5, label: 'Friday' }, { value: 6, label: 'Saturday' }, { value: 7, label: 'Sunday' },
];
const tabs = [
  { id: 'office', label: 'Office rules', icon: Settings2 },
  { id: 'holidays', label: 'Holidays', icon: CalendarDays },
  { id: 'announcements', label: 'Announcements', icon: Megaphone },
  { id: 'policies', label: 'Shared policies', icon: FileText },
];
const emptyHoliday = { date: '', name: '', description: '' };
const emptyContent = { title: '', body: '', published: false, expiresOn: '', category: 'GENERAL' };

function formatDate(value) {
  if (!value) return '—';
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${value.slice(0, 10)}T00:00:00Z`));
}

function fileSlug(value) {
  return String(value || 'SCTC').normalize('NFKD').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'sctc';
}

function Field({ label, children }) {
  return <label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300"><span>{label}</span>{children}</label>;
}

function EmptyState({ icon: Icon, title, detail }) {
  return <div className="flex flex-col items-center py-10 text-center"><span className="grid size-11 place-items-center rounded-xl bg-forest-50 text-forest-800 dark:bg-forest-300/10 dark:text-forest-200"><Icon size={18} /></span><p className="mt-3 text-xs font-semibold text-slate-800 dark:text-slate-100">{title}</p><p className="mt-1 max-w-sm text-[10px] leading-5 text-slate-500 dark:text-slate-400">{detail}</p></div>;
}

function HolidaySection({ holidays, year, onYearChange, onDownload, canManage, draft, setDraft, editingId, setEditingId, onSave, onEdit, onDelete, busy }) {
  return <div className="grid gap-5 xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
    {canManage && <section className={`${cardClass} p-5 sm:p-6`}>
      <div className="flex items-center gap-2"><span className="grid size-9 place-items-center rounded-xl bg-forest-50 text-forest-800 dark:bg-forest-300/10 dark:text-forest-200"><Plus size={16} /></span><div><h3 className="text-sm font-semibold text-slate-900 dark:text-white">{editingId ? 'Edit holiday' : 'Add an office holiday'}</h3><p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">A holiday closes attendance check-in for that date.</p></div></div>
      <form className="mt-5 space-y-3" onSubmit={onSave}>
        <Field label="HOLIDAY NAME"><input className={`${fieldClass} mt-1.5 w-full`} value={draft.name} onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))} maxLength={120} required placeholder="For example, Office closed" /></Field>
        <Field label="DATE"><input className={`${fieldClass} mt-1.5 w-full`} type="date" value={draft.date} onChange={(event) => setDraft((current) => ({ ...current, date: event.target.value }))} required /></Field>
        <Field label="DETAILS · OPTIONAL"><textarea className={`${textAreaClass} mt-1.5 min-h-20`} value={draft.description} onChange={(event) => setDraft((current) => ({ ...current, description: event.target.value }))} maxLength={500} placeholder="Add a note for the team" /></Field>
        <div className="flex justify-end gap-2">{editingId && <button type="button" onClick={() => { setEditingId(''); setDraft(emptyHoliday); }} className="h-9 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-600 dark:border-white/10 dark:text-slate-300">Cancel</button>}<button type="submit" disabled={busy} className="inline-flex h-9 items-center gap-2 rounded-lg bg-forest-900 px-3.5 text-xs font-semibold text-white disabled:opacity-50 dark:bg-forest-300 dark:text-[#10221f]">{busy ? <LoaderCircle size={14} className="animate-spin" /> : editingId ? <Save size={14} /> : <Plus size={14} />}{editingId ? 'Save holiday' : 'Add holiday'}</button></div>
      </form>
    </section>}
    <section className={`${cardClass} overflow-hidden`}>
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-white/[0.08] sm:px-6"><div><h3 className="text-sm font-semibold text-slate-900 dark:text-white">Office holidays</h3><p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">Shared calendar · {holidays.length} {holidays.length === 1 ? 'date' : 'dates'}</p></div><div className="flex w-full flex-wrap items-center gap-2 sm:w-auto"><button type="button" onClick={onDownload} disabled={!holidays.length} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/[0.05]"><Download size={14} />Download PDF</button><label className="flex items-center gap-2 text-[10px] font-semibold text-slate-500 dark:text-slate-400">YEAR<input type="number" min="2000" max="2100" aria-label="Holiday calendar year" className={`${fieldClass} h-9 w-24 text-xs`} value={year} onChange={(event) => onYearChange(Number(event.target.value))} /></label></div></header>
      {holidays.length ? <div className="divide-y divide-slate-100 dark:divide-white/[0.07]">{holidays.map((holiday) => <article key={holiday.id} className="flex flex-wrap items-start gap-3 px-5 py-4 sm:px-6"><span className="grid size-9 shrink-0 place-items-center rounded-xl bg-copper-50 text-copper-700 dark:bg-copper-300/10 dark:text-copper-200"><CalendarDays size={16} /></span><div className="min-w-0 flex-1 sm:min-w-[180px]"><p className="text-xs font-semibold text-slate-900 dark:text-white">{holiday.name}</p><p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">{formatDate(holiday.date)}</p>{holiday.description && <p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-slate-600 dark:text-slate-300">{holiday.description}</p>}</div>{canManage && <div className="flex gap-1"><button type="button" onClick={() => onEdit(holiday)} aria-label={`Edit ${holiday.name}`} className="grid size-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-white/[0.06] dark:hover:text-white"><Pencil size={14} /></button><button type="button" onClick={() => onDelete(holiday)} aria-label={`Delete ${holiday.name}`} className="grid size-8 place-items-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-300/10 dark:hover:text-rose-200"><Trash2 size={14} /></button></div>}</article>)}</div> : <EmptyState icon={CalendarDays} title="No holidays for this year" detail={canManage ? 'Add office closures to share them with your team and keep attendance accurate.' : 'Your office has not added any holidays for this year.'} />}
    </section>
  </div>;
}

function ContentSection({ kind, items, canManage, draft, setDraft, editingId, setEditingId, onSave, onEdit, onDelete, onDownload, busy }) {
  const isPolicy = kind === 'policy';
  const title = isPolicy ? 'Shared workplace policies' : 'Office announcements';
  const Icon = isPolicy ? FileText : Megaphone;
  return <div className="grid gap-5 xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
    {canManage && <section className={`${cardClass} p-5 sm:p-6`}>
      <div className="flex items-center gap-2"><span className="grid size-9 place-items-center rounded-xl bg-forest-50 text-forest-800 dark:bg-forest-300/10 dark:text-forest-200"><Plus size={16} /></span><div><h3 className="text-sm font-semibold text-slate-900 dark:text-white">{editingId ? 'Edit content' : `Create ${isPolicy ? 'a policy' : 'an announcement'}`}</h3><p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">Drafts stay private until you publish them.</p></div></div>
      <form onSubmit={onSave} className="mt-5 space-y-3">
        <Field label="TITLE"><input className={`${fieldClass} mt-1.5 w-full`} value={draft.title} onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))} maxLength={140} required placeholder={isPolicy ? 'Policy title' : 'Announcement title'} /></Field>
        {isPolicy && <Field label="CATEGORY"><select className={`${fieldClass} mt-1.5 w-full`} value={draft.category} onChange={(event) => setDraft((current) => ({ ...current, category: event.target.value }))}><option value="GENERAL">General</option><option value="ATTENDANCE">Attendance</option><option value="LEAVE">Time off</option><option value="WORKPLACE">Workplace</option><option value="SECURITY">Security</option></select></Field>}
        <Field label="BODY"><textarea className={`${textAreaClass} mt-1.5`} value={draft.body} onChange={(event) => setDraft((current) => ({ ...current, body: event.target.value }))} maxLength={20000} required placeholder="Write the details for your team" /></Field>
        {!isPolicy && <Field label="EXPIRY DATE · OPTIONAL"><input type="date" className={`${fieldClass} mt-1.5 w-full`} value={draft.expiresOn} onChange={(event) => setDraft((current) => ({ ...current, expiresOn: event.target.value }))} /></Field>}
        <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 px-3 py-2.5 dark:border-white/10"><input type="checkbox" className="mt-0.5 size-3.5 accent-[#2f6b50]" checked={draft.published} onChange={(event) => setDraft((current) => ({ ...current, published: event.target.checked }))} /><span><span className="block text-xs font-semibold text-slate-800 dark:text-slate-100">Publish to the team</span><span className="mt-0.5 block text-[10px] text-slate-500 dark:text-slate-400">Turn this off to save a private draft.</span></span></label>
        <div className="flex justify-end gap-2">{editingId && <button type="button" onClick={() => { setEditingId(''); setDraft(emptyContent); }} className="h-9 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-600 dark:border-white/10 dark:text-slate-300">Cancel</button>}<button type="submit" disabled={busy} className="inline-flex h-9 items-center gap-2 rounded-lg bg-forest-900 px-3.5 text-xs font-semibold text-white disabled:opacity-50 dark:bg-forest-300 dark:text-[#10221f]">{busy ? <LoaderCircle size={14} className="animate-spin" /> : editingId ? <Save size={14} /> : <Plus size={14} />}{editingId ? 'Save changes' : 'Save content'}</button></div>
      </form>
    </section>}
    <section className={`${cardClass} overflow-hidden`}>
      <header className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-white/[0.08] sm:px-6"><div><h3 className="text-sm font-semibold text-slate-900 dark:text-white">{title}</h3><p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">{canManage ? 'Published items and private drafts' : 'Published for everyone in this office'}</p></div><span className="grid size-8 place-items-center rounded-lg bg-forest-50 text-forest-800 dark:bg-forest-300/10 dark:text-forest-200"><Icon size={15} /></span></header>
      {items.length ? <div className="divide-y divide-slate-100 dark:divide-white/[0.07]">{items.map((item) => {
        const expired = item.expiresOn && new Date(`${item.expiresOn.slice(0, 10)}T00:00:00Z`) < new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`);
        return <article key={item.id} className="px-5 py-4 sm:px-6"><div className="flex items-start gap-3"><span className={`mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg ${item.publishedAt ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-300/10 dark:text-emerald-200' : 'bg-amber-50 text-amber-700 dark:bg-amber-300/10 dark:text-amber-200'}`}>{item.publishedAt ? <Bell size={14} /> : <FileText size={14} />}</span><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h4 className="text-xs font-semibold text-slate-900 dark:text-white">{item.title}</h4>{canManage && <span className={`rounded-full px-2 py-0.5 text-[9px] font-semibold ${expired ? 'bg-slate-100 text-slate-500 dark:bg-white/[0.07] dark:text-slate-400' : item.publishedAt ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-300/10 dark:text-emerald-200' : 'bg-amber-50 text-amber-700 dark:bg-amber-300/10 dark:text-amber-200'}`}>{expired ? 'Expired' : item.publishedAt ? 'Published' : 'Draft'}</span>}{isPolicy && <span className="rounded-full bg-forest-50 px-2 py-0.5 text-[9px] font-semibold text-forest-800 dark:bg-forest-300/10 dark:text-forest-200">{item.category}</span>}</div><p className="mt-1.5 whitespace-pre-wrap text-xs leading-5 text-slate-600 dark:text-slate-300">{item.body}</p><p className="mt-2 text-[9px] text-slate-400">Updated {formatDate(item.updatedAt.slice(0, 10))}{item.expiresOn ? ` · Expires ${formatDate(item.expiresOn)}` : ''}{item.createdBy ? ` · ${item.createdBy.firstName} ${item.createdBy.lastName}` : ''}</p></div><div className="flex gap-1">{!isPolicy && (item.publishedAt || canManage) && <button type="button" onClick={() => onDownload(item)} aria-label={`Download ${item.title} as PDF`} title="Download as PDF" className="grid size-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-white/[0.06] dark:hover:text-white"><Download size={14} /></button>}{canManage && <><button type="button" onClick={() => onEdit(item)} aria-label={`Edit ${item.title}`} className="grid size-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-white/[0.06] dark:hover:text-white"><Pencil size={14} /></button><button type="button" onClick={() => onDelete(item)} aria-label={`Delete ${item.title}`} className="grid size-8 place-items-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-300/10 dark:hover:text-rose-200"><Trash2 size={14} /></button></>}</div></div></article>;
      })}</div> : <EmptyState icon={Icon} title={canManage ? 'No content yet' : `No published ${isPolicy ? 'policies' : 'announcements'}`} detail={canManage ? `Create ${isPolicy ? 'a shared policy' : 'an announcement'} or save it as a draft.` : 'Published office information will appear here.'} />}
    </section>
  </div>;
}

export default function OfficeOperationsPanel({ user }) {
  const [tab, setTab] = useState('office');
  const [year, setYear] = useState(new Date().getFullYear());
  const [branchId, setBranchId] = useState('');
  const [branches, setBranches] = useState([]);
  const [settings, setSettings] = useState(null);
  const [settingsDraft, setSettingsDraft] = useState(null);
  const [holidays, setHolidays] = useState([]);
  const [announcements, setAnnouncements] = useState([]);
  const [policies, setPolicies] = useState([]);
  const [holidayDraft, setHolidayDraft] = useState(emptyHoliday);
  const [holidayEditing, setHolidayEditing] = useState('');
  const [contentDraft, setContentDraft] = useState(emptyContent);
  const [contentEditing, setContentEditing] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    if (user.role !== 'PROPRIETOR') return;
    branchApi.list().then(({ branches: items }) => setBranches(items.filter((branch) => branch.isActive))).catch(() => {});
  }, [user.role]);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError('');
    const settingsRequest = branchId ? branchApi.settings(branchId) : officeApi.settings();
    Promise.all([settingsRequest, officeApi.holidays(year, branchId), officeApi.announcements(), officeApi.policies()])
      .then(([settingsResult, holidayResult, announcementResult, policyResult]) => {
        if (!current) return;
        setSettings(settingsResult.settings);
        setSettingsDraft({ ...settingsResult.settings, workingDays: [...settingsResult.settings.workingDays] });
        setHolidays(holidayResult.holidays);
        setAnnouncements(announcementResult.announcements);
        setPolicies(policyResult.policies);
      })
      .catch((loadError) => { if (current) setError(loadError.message); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [year, refreshKey, branchId]);

  // The API returns canManage beside `settings`, not inside it. The role is
  // authoritative for the UI; the update endpoint independently enforces it.
  const canManage = user.role === 'PROPRIETOR';

  async function saveSettings(event) {
    event.preventDefault(); setBusy('settings'); setError(''); setNotice('');
    try {
      const payload = {
        timeZone: settingsDraft.timeZone,
        workingDays: settingsDraft.workingDays,
        workDayStart: settingsDraft.workDayStart,
        workDayEnd: settingsDraft.workDayEnd,
        annualLeaveDays: settingsDraft.annualLeaveDays,
        sickLeaveDays: settingsDraft.sickLeaveDays,
      };
      const { settings: updated } = branchId
        ? await branchApi.updateSettings(branchId, payload)
        : await officeApi.updateSettings({ ...payload, name: settingsDraft.name });
      setSettings(updated); setSettingsDraft({ ...updated, workingDays: [...updated.workingDays] });
      setNotice(branchId ? 'Branch rules saved. New attendance and leave requests will use them.' : 'Office defaults saved. Branches without overrides will use these settings.');
    } catch (saveError) { setError(saveError.message); }
    finally { setBusy(''); }
  }

  async function saveHoliday(event) {
    event.preventDefault(); setBusy('holiday'); setError(''); setNotice('');
    try {
      const payload = { ...holidayDraft, branchId: branchId || null };
      if (holidayEditing) await officeApi.updateHoliday(holidayEditing, payload);
      else await officeApi.createHoliday(payload);
      setHolidayDraft(emptyHoliday); setHolidayEditing(''); setNotice(holidayEditing ? 'Holiday updated.' : 'Holiday added to the office calendar.'); setRefreshKey((key) => key + 1);
    } catch (saveError) { setError(saveError.message); }
    finally { setBusy(''); }
  }

  async function deleteHoliday(holiday) {
    if (!window.confirm(`Remove ${holiday.name} from the office calendar?`)) return;
    setBusy(holiday.id); setError(''); setNotice('');
    try { await officeApi.deleteHoliday(holiday.id); setNotice('Holiday removed.'); setRefreshKey((key) => key + 1); }
    catch (deleteError) { setError(deleteError.message); }
    finally { setBusy(''); }
  }

  async function resetBranchRules() {
    if (!branchId || !window.confirm('Remove this branch’s overrides and inherit the office defaults?')) return;
    setBusy('settings'); setError(''); setNotice('');
    try {
      await branchApi.updateSettings(branchId, { timeZone: null, workingDays: null, workDayStart: null, workDayEnd: null, annualLeaveDays: null, sickLeaveDays: null });
      setNotice('Branch now inherits the office defaults.'); setRefreshKey((key) => key + 1);
    } catch (resetError) { setError(resetError.message); }
    finally { setBusy(''); }
  }

  async function saveContent(event) {
    event.preventDefault(); setBusy('content'); setError(''); setNotice('');
    const kind = tab === 'policies' ? 'policy' : 'announcement';
    const payload = kind === 'policy'
      ? { title: contentDraft.title, body: contentDraft.body, category: contentDraft.category, published: contentDraft.published }
      : { title: contentDraft.title, body: contentDraft.body, published: contentDraft.published, expiresOn: contentDraft.expiresOn || null };
    try {
      if (contentEditing) {
        if (kind === 'policy') await officeApi.updatePolicy(contentEditing, payload);
        else await officeApi.updateAnnouncement(contentEditing, payload);
      } else if (kind === 'policy') await officeApi.createPolicy(payload);
      else await officeApi.createAnnouncement(payload);
      setContentDraft(emptyContent); setContentEditing(''); setNotice(`${kind === 'policy' ? 'Policy' : 'Announcement'} saved.`); setRefreshKey((key) => key + 1);
    } catch (saveError) { setError(saveError.message); }
    finally { setBusy(''); }
  }

  async function deleteContent(item) {
    const kind = tab === 'policies' ? 'policy' : 'announcement';
    if (!window.confirm(`Delete “${item.title}”?`)) return;
    setBusy(item.id); setError(''); setNotice('');
    try {
      if (kind === 'policy') await officeApi.deletePolicy(item.id);
      else await officeApi.deleteAnnouncement(item.id);
      setNotice(`${kind === 'policy' ? 'Policy' : 'Announcement'} deleted.`); setRefreshKey((key) => key + 1);
    } catch (deleteError) { setError(deleteError.message); }
    finally { setBusy(''); }
  }

  function editContent(item) {
    setContentEditing(item.id);
    setContentDraft({ title: item.title, body: item.body, published: Boolean(item.publishedAt), expiresOn: item.expiresOn?.slice(0, 10) ?? '', category: item.category ?? 'GENERAL' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function downloadHolidayCalendar() {
    downloadPrintablePdf({
      title: `${settings?.name ?? 'SCTC'} - Office Holidays ${year}`,
      subtitle: 'Office holiday notice board',
      sections: holidays.map((holiday) => ({ heading: `${formatDate(holiday.date)}  |  ${holiday.name}`, body: holiday.description ? [holiday.description] : [] })),
      filename: `${fileSlug(settings?.name)}-holidays-${year}.pdf`,
    });
  }

  function downloadAnnouncement(item) {
    downloadPrintablePdf({
      title: item.title,
      subtitle: `${!item.publishedAt ? 'PRIVATE DRAFT · ' : ''}${settings?.name ?? 'SCTC'} office announcement${item.createdAt ? ` · ${formatDate(item.createdAt.slice(0, 10))}` : ''}`,
      sections: [{ heading: 'Announcement', body: [item.body, ...(item.expiresOn ? [`Expires ${formatDate(item.expiresOn)}`] : []), ...(item.createdBy ? [`Announced by ${item.createdBy.firstName} ${item.createdBy.lastName}`] : [])] }],
      filename: `${fileSlug(item.title)}-announcement.pdf`,
    });
  }

  return <div className="mx-auto max-w-[1280px] space-y-5">
    <section className="relative overflow-hidden rounded-[22px] border border-forest-200/90 bg-gradient-to-r from-[#e8f1e5] via-[#faf8f1] to-[#f4e8dc] px-5 py-5 dark:border-white/10 dark:from-[#07100c] dark:via-[#080a09] dark:to-[#100a07] sm:px-7 sm:py-6"><div className="pointer-events-none absolute -right-10 -top-24 size-64 rounded-full border-[34px] border-white/40 dark:border-white/[0.025]" /><div className="relative flex flex-wrap items-end justify-between gap-4"><div><p className="text-[10px] font-bold uppercase tracking-[0.15em] text-forest-900 dark:text-forest-300">Office operations</p><h2 className="mt-2 text-2xl font-semibold tracking-[-0.045em] text-slate-950 dark:text-white">Make SCTC fit your office</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600 dark:text-slate-300">Keep work rules, office closures, announcements, and shared policies current for everyone.</p></div><div className="rounded-xl border border-white/70 bg-white/70 px-4 py-2.5 dark:border-white/10 dark:bg-black/20"><p className="text-[10px] font-medium text-slate-500 dark:text-slate-400">Access</p><p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-white">{canManage ? 'You can manage office operations' : 'Shared office information'}</p></div></div></section>
    <div className="flex flex-wrap gap-2" role="tablist" aria-label="Office operations sections">{tabs.map(({ id, label, icon: Icon }) => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => { setTab(id); setError(''); setNotice(''); }} className={`inline-flex h-9 items-center gap-2 rounded-xl px-3 text-xs font-semibold transition ${tab === id ? 'bg-forest-900 text-white dark:bg-forest-300 dark:text-[#10221f]' : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:bg-[#0b0d0c] dark:text-slate-300 dark:hover:bg-white/[0.05]'}`}><Icon size={14} />{label}</button>)}</div>
    {canManage && ['office', 'holidays'].includes(tab) && <div className="flex flex-wrap items-center gap-2"><label className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">RULES AND HOLIDAYS FOR <select className={`${fieldClass} ml-2 min-w-48`} value={branchId} onChange={(event) => { setBranchId(event.target.value); setHolidayEditing(''); setHolidayDraft(emptyHoliday); }}><option value="">Office defaults / all branches</option>{branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></label>{branchId && tab === 'office' && <button type="button" onClick={resetBranchRules} disabled={busy === 'settings'} className="h-9 rounded-lg border border-slate-200 px-3 text-[10px] font-semibold text-slate-600 disabled:opacity-50 dark:border-white/10 dark:text-slate-300">Reset to office defaults</button>}</div>}
    {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-300/15 dark:bg-rose-300/[0.06] dark:text-rose-200">{error}</p>}
    {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-300/15 dark:bg-emerald-300/[0.06] dark:text-emerald-200">{notice}</p>}
    {loading ? <section className={`${cardClass} flex items-center justify-center gap-2 py-16 text-sm text-slate-500 dark:text-slate-400`}><LoaderCircle size={17} className="animate-spin" />Loading office information…</section> : <>
      {tab === 'office' && settingsDraft && <section className={`${cardClass} p-5 sm:p-6`}><div className="flex flex-wrap items-start justify-between gap-3"><div className="flex items-center gap-2"><span className="grid size-9 place-items-center rounded-xl bg-forest-50 text-forest-800 dark:bg-forest-300/10 dark:text-forest-200"><Clock3 size={16} /></span><div><h3 className="text-sm font-semibold text-slate-900 dark:text-white">Office schedule and leave allowances</h3><p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">These rules apply to future attendance and leave requests.</p></div></div><button type="button" aria-label="Refresh office details" onClick={() => setRefreshKey((key) => key + 1)} className="grid size-9 place-items-center rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/[0.06]"><RefreshCw size={14} /></button></div>
        <form onSubmit={saveSettings} className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3"><Field label="OFFICE NAME"><input className={`${fieldClass} mt-1.5 w-full`} value={settingsDraft.name} disabled={!canManage || Boolean(branchId)} maxLength={120} onChange={(event) => setSettingsDraft((current) => ({ ...current, name: event.target.value }))} /></Field><Field label="IANA TIMEZONE"><input className={`${fieldClass} mt-1.5 w-full`} value={settingsDraft.timeZone} disabled={!canManage} maxLength={64} onChange={(event) => setSettingsDraft((current) => ({ ...current, timeZone: event.target.value }))} placeholder="Asia/Kolkata" /></Field><div className="grid grid-cols-2 gap-3"><Field label="WORKDAY START"><input className={`${fieldClass} mt-1.5 w-full`} type="time" lang="en-US" value={settingsDraft.workDayStart} disabled={!canManage} onChange={(event) => setSettingsDraft((current) => ({ ...current, workDayStart: event.target.value }))} /></Field><Field label="WORKDAY END"><input className={`${fieldClass} mt-1.5 w-full`} type="time" lang="en-US" value={settingsDraft.workDayEnd} disabled={!canManage} onChange={(event) => setSettingsDraft((current) => ({ ...current, workDayEnd: event.target.value }))} /></Field></div><Field label="ANNUAL LEAVE · DAYS PER YEAR"><input className={`${fieldClass} mt-1.5 w-full`} type="number" min="0" max="366" value={settingsDraft.annualLeaveDays} disabled={!canManage} onChange={(event) => setSettingsDraft((current) => ({ ...current, annualLeaveDays: Number(event.target.value) }))} /></Field><Field label="SICK LEAVE · DAYS PER YEAR"><input className={`${fieldClass} mt-1.5 w-full`} type="number" min="0" max="366" value={settingsDraft.sickLeaveDays} disabled={!canManage} onChange={(event) => setSettingsDraft((current) => ({ ...current, sickLeaveDays: Number(event.target.value) }))} /></Field><fieldset className="md:col-span-2 xl:col-span-3"><legend className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">SCHEDULED WORK DAYS</legend><div className="mt-2 flex flex-wrap gap-2">{weekdays.map((day) => <label key={day.value} className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-[11px] ${settingsDraft.workingDays.includes(day.value) ? 'border-forest-300 bg-forest-50 text-forest-900 dark:border-forest-300/20 dark:bg-forest-300/10 dark:text-forest-200' : 'border-slate-200 text-slate-500 dark:border-white/10 dark:text-slate-400'} ${!canManage ? 'opacity-60' : ''}`}><input type="checkbox" className="size-3.5 accent-[#2f6b50]" disabled={!canManage} checked={settingsDraft.workingDays.includes(day.value)} onChange={(event) => setSettingsDraft((current) => ({ ...current, workingDays: event.target.checked ? [...current.workingDays, day.value].sort((a, b) => a - b) : current.workingDays.filter((value) => value !== day.value) }))} />{day.label}</label>)}</div></fieldset>{canManage && <div className="flex justify-end md:col-span-2 xl:col-span-3"><button type="submit" disabled={busy === 'settings'} className="inline-flex h-10 items-center gap-2 rounded-xl bg-forest-900 px-4 text-xs font-semibold text-white disabled:opacity-50 dark:bg-forest-300 dark:text-[#10221f]">{busy === 'settings' ? <LoaderCircle size={14} className="animate-spin" /> : <Save size={14} />}Save office rules</button></div>}</form>
        <p className="mt-4 border-t border-slate-100 pt-4 text-[10px] leading-5 text-slate-400 dark:border-white/[0.08]">Changes affect new check-ins and leave requests. Existing leave requests retain the working-day counts recorded when submitted.</p>
      </section>}
      {tab === 'holidays' && <HolidaySection holidays={holidays} year={year} onYearChange={(value) => { if (value >= 2000 && value <= 2100) setYear(value); }} onDownload={downloadHolidayCalendar} canManage={canManage} draft={holidayDraft} setDraft={setHolidayDraft} editingId={holidayEditing} setEditingId={setHolidayEditing} onSave={saveHoliday} onEdit={(holiday) => { setBranchId(holiday.branchId ?? ''); setHolidayEditing(holiday.id); setHolidayDraft({ date: holiday.date.slice(0, 10), name: holiday.name, description: holiday.description ?? '' }); }} onDelete={deleteHoliday} busy={busy === 'holiday'} />}
      {tab === 'announcements' && <ContentSection kind="announcement" items={announcements} canManage={canManage} draft={contentDraft} setDraft={setContentDraft} editingId={contentEditing} setEditingId={setContentEditing} onSave={saveContent} onEdit={editContent} onDelete={deleteContent} onDownload={downloadAnnouncement} busy={busy === 'content'} />}
      {tab === 'policies' && <ContentSection kind="policy" items={policies} canManage={canManage} draft={contentDraft} setDraft={setContentDraft} editingId={contentEditing} setEditingId={setContentEditing} onSave={saveContent} onEdit={editContent} onDelete={deleteContent} busy={busy === 'content'} />}
    </>}
  </div>;
}
