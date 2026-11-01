import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, BellDot, CheckCheck, Clock3, LoaderCircle } from 'lucide-react';
import { notificationsApi } from '../services/notifications.js';

const panelClass = 'absolute right-0 top-12 z-50 w-[min(360px,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_18px_55px_rgba(15,23,42,0.16)] dark:border-white/10 dark:bg-[#0b0d0c]';

function timeLabel(value) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}

export default function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  const rootRef = useRef(null);

  const refresh = useCallback(async (signal) => {
    try {
      const result = await notificationsApi.list(signal);
      setNotifications(result.notifications);
      setUnreadCount(result.unreadCount);
      setError('');
    } catch (loadError) {
      if (loadError.name !== 'AbortError') setError(loadError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    refresh(controller.signal);
    const timer = window.setInterval(() => refresh(), 60_000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [refresh]);

  useEffect(() => {
    if (!open) return undefined;
    const closeOnOutside = (event) => { if (!rootRef.current?.contains(event.target)) setOpen(false); };
    const closeOnEscape = (event) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', closeOnOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);

  async function markAllRead() {
    setBusyId('all');
    try {
      await notificationsApi.markAllRead();
      setNotifications((current) => current.map((item) => ({ ...item, readAt: item.readAt ?? new Date().toISOString() })));
      setUnreadCount(0);
    } catch (actionError) { setError(actionError.message); }
    finally { setBusyId(''); }
  }

  async function openNotification(item) {
    if (!item.readAt) {
      setBusyId(item.id);
      try {
        await notificationsApi.markRead(item.id);
        setNotifications((current) => current.map((notification) => notification.id === item.id ? { ...notification, readAt: new Date().toISOString() } : notification));
        setUnreadCount((count) => Math.max(0, count - 1));
      } catch (actionError) { setError(actionError.message); }
      finally { setBusyId(''); }
    }
    setOpen(false);
    if (item.href?.startsWith('#')) window.location.hash = item.href.slice(1);
  }

  return (
    <div className="relative" ref={rootRef}>
      <button type="button" onClick={() => { setOpen((value) => !value); if (!open) refresh(); }} aria-label={unreadCount ? `${unreadCount} unread notifications` : 'Notifications'} aria-haspopup="dialog" aria-expanded={open} className="relative grid size-9 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 dark:border-white/10 dark:bg-[#0b0d0c] dark:text-slate-300 dark:hover:bg-white/[0.08]">
        {unreadCount > 0 ? <BellDot size={17} /> : <Bell size={17} />}
        {unreadCount > 0 && <span className="absolute -right-1 -top-1 grid min-h-4 min-w-4 place-items-center rounded-full bg-rose-600 px-1 text-[9px] font-bold text-white ring-2 ring-[#f6f4ed] dark:ring-black">{unreadCount > 99 ? '99+' : unreadCount}</span>}
      </button>
      {open && <section className={panelClass} role="dialog" aria-label="Notifications">
        <header className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 dark:border-white/[0.08]">
          <div><h2 className="text-sm font-semibold text-slate-900 dark:text-white">Notifications</h2><p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">Updates for your account and requests</p></div>
          <button type="button" disabled={!unreadCount || busyId === 'all'} onClick={markAllRead} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[10px] font-semibold text-forest-800 hover:bg-forest-50 disabled:opacity-45 dark:text-forest-200 dark:hover:bg-forest-300/10"><CheckCheck size={13} />Mark all read</button>
        </header>
        {error && <p role="alert" className="px-4 py-2 text-[11px] text-rose-600 dark:text-rose-300">{error}</p>}
        <div className="max-h-[min(440px,65vh)] overflow-y-auto">
          {loading ? <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-500 dark:text-slate-400"><LoaderCircle size={15} className="animate-spin" />Loading updates…</div>
            : notifications.length ? notifications.map((item) => <button key={item.id} type="button" onClick={() => openNotification(item)} disabled={Boolean(busyId)} className={`flex w-full items-start gap-3 border-b border-slate-100 px-4 py-3 text-left transition last:border-0 hover:bg-slate-50 dark:border-white/[0.06] dark:hover:bg-white/[0.04] ${item.readAt ? 'opacity-75' : 'bg-forest-50/45 dark:bg-forest-300/[0.035]'}`}>
              <span className={`mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg ${item.readAt ? 'bg-slate-100 text-slate-500 dark:bg-white/[0.06] dark:text-slate-400' : 'bg-forest-100 text-forest-800 dark:bg-forest-300/10 dark:text-forest-200'}`}>{busyId === item.id ? <LoaderCircle size={14} className="animate-spin" /> : item.readAt ? <Clock3 size={14} /> : <BellDot size={14} />}</span>
              <span className="min-w-0 flex-1"><span className="flex items-center gap-2"><span className="truncate text-xs font-semibold text-slate-900 dark:text-white">{item.title}</span>{!item.readAt && <span className="size-1.5 shrink-0 rounded-full bg-forest-600 dark:bg-forest-300" />}</span><span className="mt-1 block text-[11px] leading-5 text-slate-600 dark:text-slate-300">{item.message}</span><span className="mt-1.5 block text-[9px] text-slate-400">{timeLabel(item.createdAt)}</span></span>
            </button>)
              : <div className="px-5 py-10 text-center"><span className="mx-auto grid size-10 place-items-center rounded-xl bg-forest-50 text-forest-700 dark:bg-forest-300/10 dark:text-forest-200"><Bell size={17} /></span><p className="mt-3 text-xs font-semibold text-slate-800 dark:text-slate-100">You’re all caught up</p><p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">New approval and request updates will show here.</p></div>}
        </div>
      </section>}
    </div>
  );
}
