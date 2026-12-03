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

function query(values) {
  const params = new URLSearchParams(Object.entries(values).filter(([, value]) => value !== undefined && value !== ''));
  return params.size ? `?${params}` : '';
}

export const officeApi = {
  settings: () => request('/api/office/settings'),
  updateSettings: (values) => request('/api/office/settings', { method: 'PATCH', body: JSON.stringify(values) }),
  holidays: (year, branchId) => request(`/api/office/holidays${query({ year, branchId })}`),
  createHoliday: (values) => request('/api/office/holidays', { method: 'POST', body: JSON.stringify(values) }),
  updateHoliday: (id, values) => request(`/api/office/holidays/${id}`, { method: 'PATCH', body: JSON.stringify(values) }),
  deleteHoliday: (id) => request(`/api/office/holidays/${id}`, { method: 'DELETE' }),
  announcements: (status) => request(`/api/office/announcements${query({ status })}`),
  createAnnouncement: (values) => request('/api/office/announcements', { method: 'POST', body: JSON.stringify(values) }),
  updateAnnouncement: (id, values) => request(`/api/office/announcements/${id}`, { method: 'PATCH', body: JSON.stringify(values) }),
  deleteAnnouncement: (id) => request(`/api/office/announcements/${id}`, { method: 'DELETE' }),
  policies: (status) => request(`/api/office/policies${query({ status })}`),
  createPolicy: (values) => request('/api/office/policies', { method: 'POST', body: JSON.stringify(values) }),
  updatePolicy: (id, values) => request(`/api/office/policies/${id}`, { method: 'PATCH', body: JSON.stringify(values) }),
  deletePolicy: (id) => request(`/api/office/policies/${id}`, { method: 'DELETE' }),
};
