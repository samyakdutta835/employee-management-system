const configuredBaseUrl = import.meta.env.PROD ? '' : (import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, '') ?? '');

async function request(path, options = {}) {
  const response = await fetch(`${configuredBaseUrl}${path}`, {
    credentials: 'include',
    ...options,
    headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
  return data;
}

export const notificationsApi = {
  list: (signal) => request('/api/notifications?limit=20', { signal }),
  markRead: (id) => request(`/api/notifications/${id}/read`, { method: 'PATCH', body: '{}' }),
  markAllRead: () => request('/api/notifications/read-all', { method: 'POST', body: '{}' }),
};
