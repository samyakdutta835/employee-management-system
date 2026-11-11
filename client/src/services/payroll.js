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

const json = (method, value) => ({ method, body: JSON.stringify(value) });

export const payrollApi = {
  slips: (signal) => request('/api/payroll/me/slips', { signal }),
  compensation: (branchId, signal) => request(`/api/payroll/compensation${branchId ? `?branchId=${encodeURIComponent(branchId)}` : ''}`, { signal }),
  saveCompensation: (userId, profile) => request(`/api/payroll/compensation/${userId}`, json('PUT', profile)),
  runs: (branchId, signal) => request(`/api/payroll/runs${branchId ? `?branchId=${encodeURIComponent(branchId)}` : ''}`, { signal }),
  run: (runId) => request(`/api/payroll/runs/${runId}`),
  createRun: (details) => request('/api/payroll/runs', json('POST', details)),
  addEmployee: (runId, userId) => request(`/api/payroll/runs/${runId}/entries`, json('POST', { userId })),
  removeEmployee: (runId, entryId) => request(`/api/payroll/runs/${runId}/entries/${entryId}`, { method: 'DELETE' }),
  deleteDraftRun: (runId) => request(`/api/payroll/runs/${runId}`, { method: 'DELETE' }),
  addAdjustment: (runId, entryId, item) => request(`/api/payroll/runs/${runId}/entries/${entryId}/items`, json('POST', item)),
  removeAdjustment: (runId, entryId, itemId) => request(`/api/payroll/runs/${runId}/entries/${entryId}/items/${itemId}`, { method: 'DELETE' }),
  finalize: (runId) => request(`/api/payroll/runs/${runId}/finalize`, json('POST', {})),
  markPaid: (runId) => request(`/api/payroll/runs/${runId}/mark-paid`, json('POST', {})),
};
