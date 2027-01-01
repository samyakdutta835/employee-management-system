import { useEffect, useRef, useState } from 'react';
import OpenStreetLocationMap from './OpenStreetLocationMap.jsx';

const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim();
const mapId = import.meta.env.VITE_GOOGLE_MAPS_MAP_ID?.trim() || 'DEMO_MAP_ID';
const defaultCenter = { lat: 22.93, lng: 88.38 };
let mapsPromise;

function loadMaps() {
  if (!mapsPromise) {
    mapsPromise = new Promise((resolve, reject) => {
      if (window.google?.maps?.importLibrary) { resolve(window.google.maps); return; }
      window.sctcMapsReady = () => { delete window.sctcMapsReady; resolve(window.google.maps); };
      window.gm_authFailure = () => window.dispatchEvent(new Event('sctc-maps-auth-failed'));
      const script = document.createElement('script');
      const params = new URLSearchParams({ key: apiKey, v: 'weekly', loading: 'async', callback: 'sctcMapsReady' });
      script.src = `https://maps.googleapis.com/maps/api/js?${params}`;
      script.async = true;
      script.onerror = () => { mapsPromise = undefined; script.remove(); reject(new Error('Google Maps could not be loaded.')); };
      document.head.appendChild(script);
    });
  }
  return mapsPromise;
}

function pointFromFields(latitude, longitude) {
  if (latitude === '' || longitude === '') return null;
  const lat = Number(latitude), lng = Number(longitude);
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

function GoogleLocationMap({ latitude, longitude, radiusMeters, onChange, onUnavailable }) {
  const mapElement = useRef(null);
  const searchElement = useRef(null);
  const objects = useRef(null);
  const latest = useRef({ latitude, longitude, radiusMeters, onChange, onUnavailable });
  latest.current = { latitude, longitude, radiusMeters, onChange, onUnavailable };
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    let cancelled = false;
    let cleanup = () => {};
    const authFailed = () => { if (!cancelled) latest.current.onUnavailable('Google Maps rejected the API key or project configuration.'); };
    window.addEventListener('sctc-maps-auth-failed', authFailed);
    async function initialize() {
      try {
        const maps = await loadMaps();
        const [{ Map, Circle }, { AdvancedMarkerElement }, { PlaceAutocompleteElement }] = await Promise.all([
          maps.importLibrary('maps'), maps.importLibrary('marker'), maps.importLibrary('places'),
        ]);
        if (cancelled) return;
        const point = pointFromFields(latest.current.latitude, latest.current.longitude);
        const map = new Map(mapElement.current, { center: point ?? defaultCenter, zoom: 17, mapId, mapTypeControl: true, streetViewControl: false, fullscreenControl: true, clickableIcons: true });
        const marker = new AdvancedMarkerElement({ map: point ? map : null, position: point ?? undefined, gmpDraggable: true, title: 'Office location' });
        const circle = new Circle({ map: point ? map : null, center: point ?? defaultCenter, radius: Number(latest.current.radiusMeters) || 100, strokeColor: '#08764b', strokeWeight: 2, fillColor: '#16845b', fillOpacity: 0.2, clickable: false });
        const search = new PlaceAutocompleteElement();
        searchElement.current.appendChild(search);
        const choose = (position) => {
          if (!position) return;
          const lat = typeof position.lat === 'function' ? position.lat() : position.lat;
          const lng = typeof position.lng === 'function' ? position.lng() : position.lng;
          if (Number.isFinite(lat) && Number.isFinite(lng)) latest.current.onChange({ latitude: lat.toFixed(6), longitude: lng.toFixed(6) });
        };
        const click = map.addListener('click', (event) => choose(event.latLng));
        const drag = marker.addListener('dragend', () => choose(marker.position));
        const select = async ({ placePrediction }) => {
          try {
            setMessage('');
            const place = placePrediction.toPlace();
            await place.fetchFields({ fields: ['location'] });
            if (cancelled) return;
            if (!place.location) { setMessage('This place has no location. Try another result.'); return; }
            choose(place.location); map.panTo(place.location); map.setZoom(17);
          } catch { if (!cancelled) setMessage('Place lookup failed. Try another result or place the pin on the map.'); }
        };
        const searchError = () => setMessage('Google place search is unavailable. Check that Places API (New) is enabled.');
        search.addEventListener('gmp-select', select);
        search.addEventListener('gmp-error', searchError);
        objects.current = { map, marker, circle };
        cleanup = () => { click.remove(); drag.remove(); search.removeEventListener('gmp-select', select); search.removeEventListener('gmp-error', searchError); search.remove(); marker.map = null; circle.setMap(null); objects.current = null; };
        setReady(true);
      } catch { if (!cancelled) latest.current.onUnavailable('Google Maps could not load. Check the API key and enabled APIs.'); }
    }
    initialize();
    return () => { cancelled = true; window.removeEventListener('sctc-maps-auth-failed', authFailed); cleanup(); };
  }, []);

  useEffect(() => {
    if (!ready || !objects.current) return;
    const { map, marker, circle } = objects.current;
    const point = pointFromFields(latitude, longitude);
    marker.map = point ? map : null;
    circle.setMap(point ? map : null);
    if (point) {
      marker.position = point; circle.setCenter(point); map.panTo(point);
    }
    circle.setRadius(Math.max(0, Math.min(1000, Number(radiusMeters) || 0)));
  }, [latitude, longitude, radiusMeters, ready]);

  return <div className="min-w-0 space-y-3 sm:col-span-2">
    <div className="text-xs font-semibold">Search for an office, address or landmark</div>
    <div ref={searchElement} className="google-place-search rounded-xl bg-white text-slate-900" />
    {!ready && <p role="status" className="text-sm text-slate-500">Loading Google Maps…</p>}
    <div ref={mapElement} className="h-72 w-full overflow-hidden rounded-xl bg-slate-200 sm:h-80" />
    {message && <p role="status" className="text-sm text-amber-700 dark:text-amber-300">{message}</p>}
    <p className="text-xs text-slate-500 dark:text-slate-400">Search for a landmark or click the map to place the office pin. Drag the pin to adjust it. The circle shows the attendance radius.</p>
  </div>;
}

export default function BranchLocationMap(props) {
  const [unavailable, setUnavailable] = useState(import.meta.env.VITE_MAP_PROVIDER === 'google' && !apiKey ? 'Google Maps needs a configured API key.' : '');
  if (import.meta.env.VITE_MAP_PROVIDER !== 'google') return <OpenStreetLocationMap {...props} />;
  if (unavailable) return <div className="min-w-0 space-y-3 sm:col-span-2">
    <p role="status" className="rounded-xl border border-amber-300/40 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-300/10 dark:text-amber-200">{unavailable} Showing OpenStreetMap. Set VITE_GOOGLE_MAPS_API_KEY and rebuild to use Google Maps.</p>
    <OpenStreetLocationMap {...props} />
  </div>;
  return <GoogleLocationMap {...props} onUnavailable={setUnavailable} />;
}
