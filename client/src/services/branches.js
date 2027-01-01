const configuredBaseUrl = (import.meta.env.VITE_API_BASE_URL?.trim().replace(/\/+$/, '') ?? '');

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

export const branchApi = {
  list: (signal) => request('/api/branches', { signal }),
  create: (branch) => request('/api/branches', { method: 'POST', body: JSON.stringify(branch) }),
  update: (id, branch) => request(`/api/branches/${id}`, { method: 'PATCH', body: JSON.stringify(branch) }),
  location: (id, location) => request(`/api/branches/${id}/location`, { method: 'PATCH', body: JSON.stringify(location) }),
  settings: (id) => request(`/api/branches/${id}/settings`),
  updateSettings: (id, settings) => request(`/api/branches/${id}/settings`, { method: 'PATCH', body: JSON.stringify(settings) }),
  assignEmployee: (employeeId, branchId) => request(`/api/branches/employees/${employeeId}/assignment`, { method: 'PATCH', body: JSON.stringify({ branchId }) }),
};
