import { useEffect, useState } from 'react';
import { MapPin } from 'lucide-react';
import { branchApi } from '../services/branches.js';
import { currentLocation } from '../services/location.js';
import BranchLocationMap from './BranchLocationMap.jsx';

const input = 'mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-white/10 dark:bg-[#090a0a] dark:text-white';

export default function BranchLocationSettings({ branches, onSaved }) {
  const [id, setId] = useState('');
  const [draft, setDraft] = useState({ latitude: '', longitude: '', radiusMeters: '100' });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const active = branches.filter((branch) => branch.isActive);
  useEffect(() => {
    const branch = active.find((item) => item.id === id) ?? active[0];
    if (!branch) return;
    setId(branch.id);
    setDraft({ latitude: branch.latitude?.toString() ?? '', longitude: branch.longitude?.toString() ?? '', radiusMeters: String(branch.geofenceRadiusMeters ?? 100) });
  }, [branches, id]);

  async function useCurrent() {
    setBusy(true); setError(''); setMessage('');
    try {
      const location = await currentLocation({ maxAccuracy: 25 });
      setDraft((value) => ({ ...value, latitude: String(location.latitude), longitude: String(location.longitude) }));
      setMessage(`Device accuracy is about ${Math.round(location.accuracy)} metres. Save to apply this position.`);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  async function save(event) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    try {
      await branchApi.location(id, { latitude: Number(draft.latitude), longitude: Number(draft.longitude), radiusMeters: Number(draft.radiusMeters) });
      setMessage('Branch location saved. Staff must sign in again using the new location.');
      await onSaved();
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  return <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-[#0b0d0c] sm:p-6">
    <div className="flex items-center gap-2 text-forest-800 dark:text-forest-300"><MapPin size={19} /><h3 className="font-semibold">Attendance locations</h3></div>
    <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">Set the centre and allowed radius for each branch. Staff must allow location access to sign in and remain signed in.</p>
    {!active.length ? <p className="mt-4 text-sm">Create an active branch first.</p> : <form onSubmit={save} className="mt-4 grid gap-3 sm:grid-cols-2">
      <label className="text-xs font-semibold">Branch<select className={input} value={id} onChange={(event) => { setId(event.target.value); setMessage(''); setError(''); }}>{active.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}{branch.latitude == null ? ' · location needed' : ''}</option>)}</select></label>
      <div className="flex items-end"><button type="button" disabled={busy} onClick={useCurrent} className="h-10 rounded-xl border border-slate-300 px-3 text-sm dark:border-white/15">Use my current location</button></div>
      <BranchLocationMap key={id} latitude={draft.latitude} longitude={draft.longitude} radiusMeters={draft.radiusMeters} onChange={(point) => { setDraft((value) => ({ ...value, ...point })); setMessage(''); setError(''); }} />
      {['latitude', 'longitude'].map((field) => <label key={field} className="text-xs font-semibold">{field === 'latitude' ? 'Latitude' : 'Longitude'}<input className={input} type="number" step="any" min={field === 'latitude' ? -90 : -180} max={field === 'latitude' ? 90 : 180} value={draft[field]} onChange={(event) => setDraft((v) => ({ ...v, [field]: event.target.value }))} required /></label>)}
      <label className="text-xs font-semibold">Allowed radius (metres)<input className={input} type="number" min="50" max="1000" step="1" value={draft.radiusMeters} onChange={(event) => setDraft((v) => ({ ...v, radiusMeters: event.target.value }))} required /></label>
      <div className="flex items-end"><button disabled={busy || !id} className="h-10 rounded-xl bg-forest-900 px-4 text-sm font-semibold text-white dark:bg-forest-300 dark:text-[#10221f]">Save location</button></div>
    </form>}
    {error && <p role="alert" className="mt-3 text-sm text-rose-600 dark:text-rose-300">{error}</p>}
    {message && <p role="status" className="mt-3 text-sm text-emerald-700 dark:text-emerald-300">{message}</p>}
  </section>;
}
