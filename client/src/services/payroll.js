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
  ownerSlips: (branchId, period, signal) => {
    const query = new URLSearchParams(Object.entries({ branchId, period }).filter(([, value]) => value));
    const queryString = query.toString();
    return request(`/api/payroll/admin/slips${queryString ? `?${queryString}` : ''}`, { signal });
  },
  ownerSlip: (entryId) => request(`/api/payroll/admin/slips/${entryId}`),
  async downloadPdf(entryId, ownerAccess = false) {
    const path = ownerAccess ? `/api/payroll/admin/slips/${entryId}/pdf` : `/api/payroll/me/slips/${entryId}/pdf`;
    const response = await fetch(`${configuredBaseUrl}${path}`, { credentials: 'include' });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || `PDF download failed (${response.status})`);
    }
    return {
      blob: await response.blob(),
      filename: response.headers.get('content-disposition')?.match(/filename="?([^";]+)"?/i)?.[1],
    };
  },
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
  updateItem: (runId, entryId, itemId, item) => request(`/api/payroll/runs/${runId}/entries/${entryId}/items/${itemId}`, json('PUT', item)),
  reopen: (runId) => request(`/api/payroll/runs/${runId}/reopen`, json('POST', {})),
  finalize: (runId) => request(`/api/payroll/runs/${runId}/finalize`, json('POST', {})),
  markPaid: (runId) => request(`/api/payroll/runs/${runId}/mark-paid`, json('POST', {})),
  submit: (runId) => request(`/api/payroll/runs/${runId}/submit`, json('POST', {})),
  approve: (runId) => request(`/api/payroll/runs/${runId}/approve`, json('POST', {})),
  reconcile: (runId, entryId, payment) => request(`/api/payroll/runs/${runId}/entries/${entryId}/payment`, { method: 'PATCH', body: JSON.stringify(payment) }),
  async downloadPaymentAdvice(runId) {
    const response = await fetch(`${configuredBaseUrl}/api/payroll/runs/${runId}/payment-advice.csv`, { credentials: 'include' });
    if (!response.ok) { const data = await response.json().catch(() => ({})); throw new Error(data.error || `Export failed (${response.status})`); }
    return { blob: await response.blob(), filename: response.headers.get('content-disposition')?.match(/filename="?([^";]+)"?/i)?.[1] };
  },
  compensationHistory: (userId) => request(`/api/payroll/compensation/${userId}/history`),
};
