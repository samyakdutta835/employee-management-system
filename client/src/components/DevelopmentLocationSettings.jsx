import { useState } from 'react';
import { localLocationTestingAvailable, readTestLocation, saveTestLocation, validTestLocation } from '../services/devLocation.js';

export default function DevelopmentLocationSettings({ compact = false }) {
  const [saved, setSaved] = useState(readTestLocation);
  const [latitude, setLatitude] = useState(() => saved?.latitude?.toString() ?? '');
  const [longitude, setLongitude] = useState(() => saved?.longitude?.toString() ?? '');
  const [message, setMessage] = useState('');
  if (!localLocationTestingAvailable()) return null;
  if (compact && !saved) return null;

  function apply() {
    const point = { latitude: Number(latitude), longitude: Number(longitude) };
    if (!latitude.trim() || !longitude.trim() || !validTestLocation(point)) { setMessage('Enter valid decimal latitude and longitude.'); return; }
    if (!saveTestLocation(point)) { setMessage('Browser storage is unavailable.'); return; }
    setSaved(point); setMessage('Simulated location enabled for this tab.');
  }
  function clear() {
    if (!saveTestLocation(null)) { setMessage('Browser storage is unavailable.'); return; }
    setSaved(null); setMessage('Device location restored.');
  }
  return <details open={!compact && !saved} className={`rounded-xl border border-amber-300/50 bg-amber-50 p-3 text-xs text-amber-950 dark:bg-amber-300/10 dark:text-amber-100 ${compact ? 'mb-4' : ''}`}>
    <summary className="cursor-pointer font-semibold">Local location testing{saved ? ' · simulation active' : ''}</summary>
    <p className="mt-2 leading-5">For this local tab only. Desktop or phone emulation does not provide a GPS position by itself. Enter coordinates to simulate a device location, with 10 m reported accuracy, or set a position in Chrome DevTools → Sensors. Change the coordinates to test leaving the branch.</p>
    <div className="mt-2 grid gap-2 sm:grid-cols-2">
      <label>Test latitude<input inputMode="decimal" value={latitude} onChange={(event) => setLatitude(event.target.value)} className="mt-1 h-9 w-full rounded-lg border border-amber-300 bg-white px-2 text-slate-900" placeholder="Latitude" /></label>
      <label>Test longitude<input inputMode="decimal" value={longitude} onChange={(event) => setLongitude(event.target.value)} className="mt-1 h-9 w-full rounded-lg border border-amber-300 bg-white px-2 text-slate-900" placeholder="Longitude" /></label>
    </div>
    <div className="mt-2 flex flex-wrap gap-2"><button type="button" onClick={apply} className="rounded-lg bg-amber-800 px-3 py-2 font-semibold text-white">Use test location</button>{saved && <button type="button" onClick={clear} className="rounded-lg border border-amber-400 px-3 py-2 font-semibold">Use device location</button>}</div>
    {message && <p role="status" className="mt-2">{message}</p>}
  </details>;
}
