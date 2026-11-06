const configuredBaseUrl = import.meta.env.PROD ? '' : (import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, '') ?? '');

async function request(path, options = {}) {
  const response = await fetch(`${configuredBaseUrl}${path}`, { credentials: 'include', ...options });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
  return data;
}

function query(values) {
  const params = new URLSearchParams(Object.entries(values).filter(([, value]) => value !== undefined && value !== ''));
  return params.toString() ? `?${params}` : '';
}

export const reportsApi = {
  summary: (from, to, branchId, signal) => request(`/api/reports${query({ from, to, branchId })}`, { signal }),
  async exportCsv(type, from, to, branchId) {
    const response = await fetch(`${configuredBaseUrl}/api/reports/export${query({ type, from, to, branchId })}`, { credentials: 'include' });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || `Export failed (${response.status})`);
    }
    return { blob: await response.blob(), filename: response.headers.get('content-disposition')?.match(/filename="?([^";]+)"?/i)?.[1] };
  },
};
