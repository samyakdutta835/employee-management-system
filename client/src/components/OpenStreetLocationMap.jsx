import { useEffect, useRef, useState } from 'react';
import { MapPin, Minus, Plus, Search } from 'lucide-react';
import { landmarkCategories, nearbyLandmarks } from '../services/nearbyLandmarks.js';

const TILE = 256;
const DEFAULT_CENTER = { latitude: 22.93, longitude: 88.38 };
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const wrapLongitude = (value) => ((value + 180) % 360 + 360) % 360 - 180;

function project({ latitude, longitude }, zoom) {
  const size = TILE * 2 ** zoom;
  const sin = Math.sin(clamp(latitude, -85.0511, 85.0511) * Math.PI / 180);
  return { x: (longitude + 180) / 360 * size, y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * size };
}

function unproject(x, y, zoom) {
  const size = TILE * 2 ** zoom;
  const n = Math.PI - 2 * Math.PI * clamp(y, 0, size) / size;
  return { latitude: 180 / Math.PI * Math.atan(Math.sinh(n)), longitude: wrapLongitude(x / size * 360 - 180) };
}

function coordinates(latitude, longitude) {
  if (latitude === '' || longitude === '') return null;
  const lat = Number(latitude), lon = Number(longitude);
  return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 85.0511 && Math.abs(lon) <= 180 ? { latitude: lat, longitude: lon } : null;
}

export default function OpenStreetLocationMap({ latitude, longitude, radiusMeters, onChange }) {
  const selected = coordinates(latitude, longitude);
  const [center, setCenter] = useState(() => selected ?? DEFAULT_CENTER);
  const [zoom, setZoom] = useState(16);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [preview, setPreview] = useState(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [status, setStatus] = useState('');
  const [searching, setSearching] = useState(false);
  const [landmarks, setLandmarks] = useState([]);
  const [categories, setCategories] = useState(() => Object.keys(landmarkCategories));
  const [activeLandmark, setActiveLandmark] = useState(null);
  const [landmarkStatus, setLandmarkStatus] = useState('');
  const [loadingLandmarks, setLoadingLandmarks] = useState(false);
  const landmarkController = useRef(null);
  const mapRef = useRef(null);
  const gesture = useRef(null);
  const lastSearch = useRef(0);
  const searchController = useRef(null);

  useEffect(() => {
    const element = mapRef.current;
    const observer = new ResizeObserver(([entry]) => setSize({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const point = coordinates(latitude, longitude);
    if (point) setCenter(point);
  }, [latitude, longitude]);
  useEffect(() => () => { searchController.current?.abort(); landmarkController.current?.abort(); }, []);

  const origin = project(center, zoom);
  const left = origin.x - size.width / 2, top = origin.y - size.height / 2;
  const tiles = [];
  const tileCount = 2 ** zoom;
  for (let y = Math.floor(top / TILE); y <= Math.floor((top + size.height) / TILE); y++) {
    if (y < 0 || y >= tileCount) continue;
    for (let x = Math.floor(left / TILE); x <= Math.floor((left + size.width) / TILE); x++) {
      const wrappedX = ((x % tileCount) + tileCount) % tileCount;
      tiles.push(<img key={`${zoom}/${x}/${y}`} alt="" draggable="false" src={`https://tile.openstreetmap.org/${zoom}/${wrappedX}/${y}.png`} style={{ left: x * TILE - left, top: y * TILE - top }} className="pointer-events-none absolute max-w-none select-none" width="256" height="256" />);
    }
  }
  const pin = preview ?? selected;
  const pinWorld = pin && project(pin, zoom);
  const worldSize = TILE * 2 ** zoom;
  const pinX = pinWorld && pinWorld.x + Math.round((origin.x - pinWorld.x) / worldSize) * worldSize - left;
  const pinY = pinWorld && pinWorld.y - top;
  const radius = pin ? clamp(Number(radiusMeters) || 0, 0, 1000) / (156543.03392 * Math.cos(pin.latitude * Math.PI / 180) / 2 ** zoom) : 0;
  const visibleLandmarks = landmarks.filter((place) => categories.includes(place.category));
  function landmarkPosition(place) {
    const point = project(place, zoom);
    return { x: point.x + Math.round((origin.x - point.x) / worldSize) * worldSize - left, y: point.y - top };
  }

  async function loadLandmarks() {
    if (loadingLandmarks) return;
    const controller = new AbortController(); landmarkController.current = controller;
    const timeout = setTimeout(() => controller.abort(), 25000);
    setLoadingLandmarks(true); setLandmarkStatus(''); setActiveLandmark(null);
    try {
      const places = await nearbyLandmarks(center, controller.signal);
      setLandmarks(places);
      setLandmarkStatus(places.length ? `${places.length} mapped places found within 1.5 km of the map centre. Zoom in to see markers.` : 'No named places found in this area. Move the map and try again.');
    } catch (error) {
      if (!controller.signal.aborted || landmarkController.current === controller) setLandmarkStatus('Landmark search is unavailable or busy. Please try again later.');
    } finally { clearTimeout(timeout); setLoadingLandmarks(false); }
  }

  function pointAt(event) {
    const bounds = mapRef.current.getBoundingClientRect();
    return unproject(left + event.clientX - bounds.left, top + event.clientY - bounds.top, zoom);
  }
  function choose(point) {
    onChange({ latitude: point.latitude.toFixed(6), longitude: point.longitude.toFixed(6) });
  }
  function pointerDown(event) {
    if (event.button !== 0 || event.target.closest('button, a')) return;
    gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY, origin, pin: Boolean(event.target.closest('[data-map-pin]')), moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function pointerMove(event) {
    const drag = gesture.current;
    if (!drag || drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (Math.hypot(dx, dy) > 4) drag.moved = true;
    if (!drag.moved) return;
    if (drag.pin) setPreview(pointAt(event));
    else setCenter(unproject(drag.origin.x - dx, drag.origin.y - dy, zoom));
  }
  function pointerUp(event) {
    const drag = gesture.current;
    if (!drag || drag.id !== event.pointerId) return;
    if (drag.pin && drag.moved) choose(pointAt(event));
    else if (!drag.moved && !drag.pin) choose(pointAt(event));
    gesture.current = null; setPreview(null);
  }
  function keyboard(event) {
    if (event.target !== mapRef.current) return;
    const offsets = { ArrowLeft: [-80, 0], ArrowRight: [80, 0], ArrowUp: [0, -80], ArrowDown: [0, 80] };
    if (offsets[event.key]) {
      event.preventDefault(); const [dx, dy] = offsets[event.key];
      setCenter(unproject(origin.x + dx, origin.y + dy, zoom));
    } else if (event.key === '+' || event.key === '=') { event.preventDefault(); setZoom((z) => clamp(z + 1, 3, 19)); }
    else if (event.key === '-') { event.preventDefault(); setZoom((z) => clamp(z - 1, 3, 19)); }
    else if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); choose(center); }
  }
  async function search() {
    if (query.trim().length < 3 || searching || Date.now() - lastSearch.current < 1100) return;
    lastSearch.current = Date.now(); setSearching(true); setStatus(''); setResults([]);
    const controller = new AbortController(); searchController.current = controller;
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const params = new URLSearchParams({ q: query.trim(), format: 'jsonv2', limit: '5' });
      const response = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, { signal: controller.signal });
      if (!response.ok) throw new Error('Search unavailable');
      const data = await response.json();
      setResults(data); if (!data.length) setStatus('No matching places found. Try a nearby landmark.');
    } catch { setStatus('Address search is unavailable. You can still place a pin or enter coordinates.'); }
    finally { clearTimeout(timeout); setSearching(false); }
  }

  return <div className="min-w-0 space-y-3 sm:col-span-2">
    <div className="flex flex-wrap gap-2">
      <label className="min-w-0 flex-1 text-xs font-semibold">Search office address or landmark
        <input value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); search(); } }} placeholder="e.g. Bandel, West Bengal" className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-white/10 dark:bg-[#090a0a] dark:text-white" />
      </label>
      <button type="button" onClick={search} disabled={searching || query.trim().length < 3} className="mt-auto inline-flex h-10 items-center gap-2 rounded-xl border border-slate-300 px-3 text-sm disabled:opacity-50 dark:border-white/15"><Search size={16} />{searching ? 'Searching…' : 'Search'}</button>
    </div>
    {results.length > 0 && <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 dark:divide-white/10 dark:border-white/10">{results.map((result) => <li key={result.place_id}><button type="button" className="w-full px-3 py-2 text-left text-sm hover:bg-slate-100 dark:hover:bg-white/5" onClick={() => { const point = coordinates(result.lat, result.lon); if (point) { setCenter(point); setZoom(17); choose(point); } setResults([]); }}>{result.display_name}</button></li>)}</ul>}
    {status && <p role="status" className="text-xs text-slate-500 dark:text-slate-400">{status}</p>}
    <div className="space-y-2 rounded-xl border border-slate-200 p-3 dark:border-white/10">
      <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs font-semibold">Nearby landmarks</span><button type="button" disabled={loadingLandmarks} onClick={loadLandmarks} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold disabled:opacity-50 dark:border-white/15">{loadingLandmarks ? 'Loading landmarks…' : 'Find landmarks near map centre'}</button></div>
      <p className="text-xs text-slate-500 dark:text-slate-400">Pan to the office area, then load places within 1.5 km. Results depend on OpenStreetMap coverage.</p>
      {landmarks.length > 0 && <div className="flex flex-wrap gap-2">{Object.entries(landmarkCategories).map(([key, category]) => <label key={key} className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 px-2 py-1 text-xs dark:border-white/15"><input type="checkbox" checked={categories.includes(key)} onChange={(event) => { setCategories((current) => event.target.checked ? [...current, key] : current.filter((item) => item !== key)); setActiveLandmark(null); }} /><span className="size-2 rounded-full" style={{ background: category.color }} />{category.label}</label>)}</div>}
      {landmarkStatus && <p role="status" className="text-xs text-slate-500 dark:text-slate-400">{landmarkStatus}</p>}
      {activeLandmark && <div className="flex flex-wrap items-center gap-2 text-sm"><strong>{activeLandmark.name}</strong><span>{landmarkCategories[activeLandmark.category].label}</span><button type="button" onClick={() => { choose(activeLandmark); setCenter(activeLandmark); setZoom(17); }} className="rounded-lg border border-slate-300 px-2 py-1 text-xs dark:border-white/15">Use as office pin</button></div>}
      {visibleLandmarks.length > 0 && <select aria-label="Select a nearby landmark" value={activeLandmark?.id ?? ''} onChange={(event) => { const place = visibleLandmarks.find((item) => item.id === event.target.value); setActiveLandmark(place ?? null); if (place) { setCenter(place); setZoom(17); } }} className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs dark:border-white/15 dark:bg-[#090a0a]"><option value="">Select a landmark to locate it on the map</option>{visibleLandmarks.map((place) => <option key={place.id} value={place.id}>{place.name} · {landmarkCategories[place.category].label}</option>)}</select>}
    </div>
    <div ref={mapRef} tabIndex={0} role="region" aria-label="Office location map. Drag to pan, use plus and minus to zoom, or press Enter to select the centre." onKeyDown={keyboard} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={() => { gesture.current = null; setPreview(null); }} className="relative h-72 w-full overflow-hidden rounded-xl border border-slate-300 bg-slate-200 outline-offset-2 dark:border-white/15 sm:h-80" style={{ touchAction: 'none', cursor: 'crosshair' }}>
      {tiles}
      {zoom >= 14 && visibleLandmarks.map((place) => {
        const { x, y } = landmarkPosition(place);
        if (x < 0 || y < 0 || x > size.width || y > size.height) return null;
        return <button key={place.id} type="button" title={place.name} aria-label={`Show ${place.name}`} onClick={() => setActiveLandmark(place)} className="absolute z-10 grid size-5 place-items-center rounded-full border-2 border-white text-[9px] font-bold text-white shadow" style={{ left: x, top: y, transform: 'translate(-50%, -50%)', background: landmarkCategories[place.category].color }}>{place.name[0]}</button>;
      })}
      {pin && <><svg className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true"><circle cx={pinX} cy={pinY} r={radius} fill="#16845b" fillOpacity="0.2" stroke="#08764b" strokeWidth="2" /></svg>
        <div data-map-pin className="absolute z-20 grid size-9 cursor-grab place-items-center rounded-full border-2 border-white bg-emerald-700 text-white shadow-lg" style={{ left: pinX, top: pinY, transform: 'translate(-50%, -100%)' }}><MapPin size={20} /></div></>}
      <div className="absolute left-3 top-3 z-20 flex flex-col overflow-hidden rounded-lg bg-white text-slate-900 shadow"><button type="button" aria-label="Zoom in" disabled={zoom >= 19} onClick={() => setZoom((z) => clamp(z + 1, 3, 19))} className="grid size-9 place-items-center border-b border-slate-200"><Plus size={17} /></button><button type="button" aria-label="Zoom out" disabled={zoom <= 3} onClick={() => setZoom((z) => clamp(z - 1, 3, 19))} className="grid size-9 place-items-center"><Minus size={17} /></button></div>
      <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="absolute bottom-0 right-0 bg-white/90 px-1 text-[10px] text-slate-700 underline">© OpenStreetMap contributors</a>
    </div>
    <p className="text-xs text-slate-500 dark:text-slate-400">Search or tap the map to place the office pin. Drag the pin to adjust it. The shaded circle shows the allowed attendance area. Address searches and map tiles use OpenStreetMap services.</p>
  </div>;
}
