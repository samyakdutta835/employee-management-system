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
  if (response.status === 204) return null;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || `Request failed (${response.status})`);
    error.status = response.status;
    error.code = data.code;
    throw error;
  }
  return data;
}

export const authApi = {
  setupStatus: () => request('/api/auth/setup-status'),
  me: () => request('/api/auth/me'),
  login: (credentials) => request('/api/auth/login', { method: 'POST', body: JSON.stringify(credentials) }),
  verifyMfa: (challengeToken, code, location) => request('/api/auth/mfa/challenge/verify', { method: 'POST', body: JSON.stringify({ challengeToken, code, location }) }),
  mfaStatus: () => request('/api/auth/mfa/status'),
  startMfaSetup: (password) => request('/api/auth/mfa/setup', { method: 'POST', body: JSON.stringify({ password }) }),
  enableMfa: (code) => request('/api/auth/mfa/enable', { method: 'POST', body: JSON.stringify({ code }) }),
  disableMfa: (password, code) => request('/api/auth/mfa/disable', { method: 'POST', body: JSON.stringify({ password, code }) }),
  sessions: () => request('/api/auth/sessions'),
  revokeSession: (id) => request(`/api/auth/sessions/${id}`, { method: 'DELETE' }),
  revokeOtherSessions: () => request('/api/auth/sessions/revoke-others', { method: 'POST', body: '{}' }),
  requestEmailOtp: (details) => request('/api/auth/email/request-otp', { method: 'POST', body: JSON.stringify(details) }),
  forgotPassword: (details) => request('/api/auth/password/forgot', { method: 'POST', body: JSON.stringify(details) }),
  resetPassword: (details) => request('/api/auth/password/reset', { method: 'POST', body: JSON.stringify(details) }),
  signup: (details) => request('/api/auth/signup', { method: 'POST', body: JSON.stringify(details) }),
  setupProprietor: (details) => request('/api/auth/setup-proprietor', { method: 'POST', body: JSON.stringify(details) }),
  logout: () => request('/api/auth/logout', { method: 'POST', body: '{}' }),
  pendingAccounts: () => request('/api/approvals/pending-accounts'),
  decideAccount: (id, decision, details = {}) => request(`/api/approvals/accounts/${id}/decision`, { method: 'POST', body: JSON.stringify({ decision, ...details }) }),
  staffAccess: () => request('/api/approvals/staff'),
  updateStaffAccess: (id, access) => request(`/api/approvals/staff/${id}/access`, { method: 'PUT', body: JSON.stringify(access) }),
};
