const configuredBaseUrl = (import.meta.env.VITE_API_BASE_URL?.trim().replace(/\/+$/, '') ?? '');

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

export const employeeApi = {
  async list({ q = '', status = '', role = '', branchId = '', page = 1, pageSize = 10, signal } = {}) {
    const query = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
    if (q.trim()) query.set('q', q.trim());
    if (status) query.set('status', status);
    if (role) query.set('role', role);
    if (branchId) query.set('branchId', branchId);
    return request(`/api/employees?${query}`, { signal });
  },
  getSelf: () => request('/api/employees/me'),
  exportSelf: () => request('/api/employees/me/export'),
  updateSelf: (profile) => request('/api/employees/me', { method: 'PATCH', body: JSON.stringify(profile) }),
  update: (id, profile) => request(`/api/employees/${id}`, { method: 'PATCH', body: JSON.stringify(profile) }),
  setStatus: (id, accountStatus) => request(`/api/employees/${id}/status`, { method: 'PATCH', body: JSON.stringify({ accountStatus }) }),
};
