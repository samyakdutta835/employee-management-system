const api = process.env.SCTC_API_URL;
const frontend = process.env.SCTC_FRONTEND_URL;

function httpsUrl(value, name) {
  if (!value) throw new Error(`${name} is required.`);
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error(`${name} must be an HTTPS URL without credentials.`);
  return url;
}

const checks = [
  ['API readiness', new URL('/api/health/ready', httpsUrl(api, 'SCTC_API_URL')), async (response) => (await response.json()).status === 'ready'],
  ['Frontend', httpsUrl(frontend, 'SCTC_FRONTEND_URL'), async (response) => (await response.text()).includes('SCTC')],
];

const failures = [];
for (const [name, url, validate] of checks) {
  let healthy = false;
  for (let attempt = 0; attempt < 3 && !healthy; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(15000), cache: 'no-store' });
      healthy = response.ok && await validate(response);
    } catch { /* Retry without exposing response content. */ }
    if (!healthy && attempt < 2) await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  console.log(`${name}: ${healthy ? 'healthy' : 'failed'}`);
  if (!healthy) failures.push(name);
}

if (failures.length) {
  const webhook = process.env.OPS_ALERT_WEBHOOK_URL;
  if (webhook) {
    try {
      await fetch(httpsUrl(webhook, 'OPS_ALERT_WEBHOOK_URL'), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event: 'sctc_production_health_failed', checks: failures }),
        signal: AbortSignal.timeout(5000),
      });
    } catch { console.error('Could not send the health alert.'); }
  }
  process.exitCode = 1;
}
