import { useEffect } from 'react';
import { currentLocation, locationRequest } from '../services/location.js';
import { readTestLocation } from '../services/devLocation.js';

export default function LocationMonitor({ onEnded }) {
  useEffect(() => {
    let stopped = false;
    let busy = false;
    let lastSent = 0;
    let lastSuccess = Date.now();
    let retryTimer;
    const verificationGraceMs = 60_000;

    function endSession(message) {
      if (stopped) return;
      stopped = true;
      clearTimeout(retryTimer);
      onEnded(message);
    }

    function retryOrEnd(message) {
      if (Date.now() - lastSuccess >= verificationGraceMs) {
        // The server still accepts this session during the grace period, so it can
        // close the session and any open attendance record at the last verified time.
        locationRequest('leave').catch(() => {}).finally(() => endSession(message));
        return;
      }
      clearTimeout(retryTimer);
      retryTimer = setTimeout(check, 10000);
    }

    async function check() {
      if (stopped || busy) return;
      clearTimeout(retryTimer);
      busy = true;
      try {
        const location = await currentLocation();
        if (stopped) return;
        await locationRequest('heartbeat', location);
        lastSuccess = Date.now();
        lastSent = lastSuccess;
      } catch (error) {
        if (stopped) return;
        if (error.code === 'LOCATION_OUTSIDE') {
          endSession('You are outside your branch’s attendance area. Sign in again when you return.');
        } else if (error.status === 401 || error.status === 403 || error.code === 'LOCATION_SESSION_CHANGED') {
          endSession('Your office location session ended. Sign in again at your branch.');
        } else {
          const permissionMessage = error.message?.includes('permission was denied')
            ? 'Location permission is blocked. Allow location for this site and sign in again at your branch.'
            : 'Location could not be verified for 60 seconds. Check your device location and site permission, then sign in again at your branch.';
          retryOrEnd(permissionMessage);
        }
      } finally { busy = false; }
    }
    const onVisible = () => { if (document.visibilityState === 'visible') check(); };
    const watch = readTestLocation() ? undefined : navigator.geolocation?.watchPosition(() => { if (Date.now() - lastSent >= 10000) check(); }, () => check(), { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 });
    const timer = setInterval(check, 15000);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('sctc-test-location-changed', check);
    check();
    return () => { stopped = true; clearTimeout(retryTimer); clearInterval(timer); if (watch !== undefined) navigator.geolocation.clearWatch(watch); document.removeEventListener('visibilitychange', onVisible); window.removeEventListener('sctc-test-location-changed', check); };
  }, [onEnded]);
  return null;
}
