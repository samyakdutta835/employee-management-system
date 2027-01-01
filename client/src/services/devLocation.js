const storageKey = 'sctc-local-test-location';

export function localLocationTestingAvailable() {
  if (!import.meta.env.DEV || typeof window === 'undefined' || !['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)) return false;
  try {
    const api = import.meta.env.VITE_API_BASE_URL?.trim();
    return !api || ['localhost', '127.0.0.1', '[::1]'].includes(new URL(api, window.location.origin).hostname);
  } catch { return false; }
}

export function readTestLocation() {
  if (!localLocationTestingAvailable()) return null;
  try {
    const value = JSON.parse(sessionStorage.getItem(storageKey) || 'null');
    return validTestLocation(value) ? value : null;
  } catch { return null; }
}

export function validTestLocation(value) {
  return value && Number.isFinite(value.latitude) && Math.abs(value.latitude) <= 90
    && Number.isFinite(value.longitude) && Math.abs(value.longitude) <= 180;
}

export function saveTestLocation(value) {
  if (!localLocationTestingAvailable()) return false;
  try {
    if (validTestLocation(value)) sessionStorage.setItem(storageKey, JSON.stringify({ latitude: value.latitude, longitude: value.longitude, accuracy: 10 }));
    else sessionStorage.removeItem(storageKey);
    window.dispatchEvent(new Event('sctc-test-location-changed'));
    return true;
  } catch { return false; }
}
