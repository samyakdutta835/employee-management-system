const configuredBaseUrl = import.meta.env.PROD ? '' : (import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, '') ?? '');

async function request(path, options = {}) {
  const response = await fetch(`${configuredBaseUrl}${path}`, {
    credentials: 'include',
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || `Request failed (${response.status})`);
    error.status = response.status;
    error.code = data.code;
    throw error;
  }
  return data;
}

export const leaveApi = {
  mine: (signal) => request('/api/leave/me', { signal }),
  team: (status, branchId, signal) => request(`/api/leave/team?${new URLSearchParams({ status, ...(branchId ? { branchId } : {}) })}`, { signal }),
  create: (payload) => request('/api/leave/requests', { method: 'POST', body: JSON.stringify(payload) }),
  cancel: (id) => request(`/api/leave/requests/${id}/cancel`, { method: 'PATCH', body: '{}' }),
  decide: (id, payload) => request(`/api/leave/team/${id}/decision`, { method: 'PATCH', body: JSON.stringify(payload) }),
};
