import { currentLocation } from './location.js';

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

function queryString({ from, to, page, pageSize, q, branchId, signal } = {}) {
  const query = new URLSearchParams();
  if (from) query.set('from', from);
  if (to) query.set('to', to);
  if (page) query.set('page', String(page));
  if (pageSize) query.set('pageSize', String(pageSize));
  if (q?.trim()) query.set('q', q.trim());
  if (branchId) query.set('branchId', branchId);
  return { query: query.size ? `?${query}` : '', signal };
}

export const attendanceApi = {
  mine: (options = {}) => {
    const { query, signal } = queryString(options);
    return request(`/api/attendance/me${query}`, { signal });
  },
  team: (options = {}) => {
    const { query, signal } = queryString(options);
    return request(`/api/attendance/team${query}`, { signal });
  },
  checkIn: async () => request('/api/attendance/check-in', { method: 'POST', body: JSON.stringify({ location: await currentLocation() }) }),
  checkOut: () => request('/api/attendance/check-out', { method: 'POST', body: '{}' }),
  startBreak: () => request('/api/attendance/break/start', { method: 'POST', body: '{}' }),
  endBreak: () => request('/api/attendance/break/end', { method: 'POST', body: '{}' }),
  correct: (id, correction) => request(`/api/attendance/${id}`, { method: 'PATCH', body: JSON.stringify(correction) }),
};
