import { localLocationTestingAvailable, readTestLocation } from './devLocation.js';

const baseUrl = (import.meta.env.VITE_API_BASE_URL?.trim().replace(/\/+$/, '') ?? '');

export function currentLocation({ maxAccuracy = 250, timeoutMs = 15000 } = {}) {
  const simulated = readTestLocation();
  if (simulated) return Promise.resolve(simulated);
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('Location is unavailable in this browser. Use a secure HTTPS connection.'));
    let best = null;
    let watchId;
    let fallbackTimer;
    let finished = false;
    const finish = (error) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      clearTimeout(fallbackTimer);
      if (watchId !== undefined) navigator.geolocation.clearWatch(watchId);
      if (best && !error && best.accuracy <= maxAccuracy) resolve(best);
      else if (best && !error) reject(new Error(`Location accuracy is about ${Math.round(best.accuracy)} m. Move near a window or check device location settings and try again.`));
      else reject(error || new Error(localLocationTestingAvailable()
        ? 'No location fix was available. Allow location for this site, or use Local location testing / Chrome DevTools Sensors to set a location.'
        : 'No location fix was available. Allow location for this site and enable location services on your device, then try again.'));
    };
    const recordFix = ({ coords }) => {
      if (finished || !Number.isFinite(coords.accuracy) || coords.accuracy < 0) return;
      const fix = { latitude: coords.latitude, longitude: coords.longitude, accuracy: coords.accuracy };
      if (!best || fix.accuracy < best.accuracy) best = fix;
      if (best.accuracy <= maxAccuracy) finish();
    };
    const timer = setTimeout(() => finish(), timeoutMs);
    fallbackTimer = setTimeout(() => {
      if (finished) return;
      navigator.geolocation.getCurrentPosition(recordFix, () => {}, {
        enableHighAccuracy: false,
        maximumAge: 30_000,
        timeout: Math.max(5_000, timeoutMs - 5_000),
      });
    }, 5_000);
    watchId = navigator.geolocation.watchPosition(recordFix, (error) => {
      if (error.code === 1) finish(new Error('Location permission was denied. Allow location for this site and try again.'));
    }, { enableHighAccuracy: true, maximumAge: 0, timeout: timeoutMs });
  });
}

export async function locationRequest(path, location) {
  const response = await fetch(`${baseUrl}/api/location/${path}`, {
    method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(location ? { location } : {}),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const error = new Error(body.error || 'Location verification failed.');
    error.status = response.status; error.code = body.code;
    throw error;
  }
}
