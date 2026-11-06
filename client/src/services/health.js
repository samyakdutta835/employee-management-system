export async function getApiHealth(signal) {
  const configuredBaseUrl = import.meta.env.PROD ? '' : (import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, '') ?? '');
  const response = await fetch(`${configuredBaseUrl}/api/health`, { signal });
  if (!response.ok) throw new Error(`API health check failed (${response.status})`);
  return response.json();
}
