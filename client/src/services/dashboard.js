const configuredBaseUrl = (import.meta.env.VITE_API_BASE_URL?.trim().replace(/\/+$/, '') ?? '');

export async function getDashboard(signal) {
  const response = await fetch(`${configuredBaseUrl}/api/dashboard`, { credentials: 'include', signal });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
  return data;
}
