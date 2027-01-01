import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';

// Integration tests require a fresh, disposable local database. Never use Neon.
const url = process.env.TEST_DATABASE_URL;
test('account, attendance, leave, payroll and audit workflows', { skip: !url }, async () => {
  const parsed = new URL(url);
  if (!['localhost', '127.0.0.1', '::1'].includes(parsed.hostname) || !/^\/(?:[a-z0-9_]+_ci|[a-z0-9_]+_test)$/i.test(parsed.pathname) || process.env.DATABASE_URL !== url) {
    throw new Error('Integration tests require matching DATABASE_URL and TEST_DATABASE_URL for a disposable local *_ci or *_test database.');
  }
  process.env.NODE_ENV = 'test';
  process.env.CLIENT_URL = 'http://localhost:5173';
  process.env.OTP_PEPPER = 'integration-test-only-pepper-32-characters';
  const [{ default: app }, { prisma }, { hashPassword }] = await Promise.all([
    import('../src/app.js'), import('../src/config/prisma.js'), import('../src/utils/passwords.js'),
  ]);
  let server;
  try {
    assert.equal(await prisma.user.count(), 0, 'Use a fresh disposable database');
    assert.equal(await prisma.office.count(), 0, 'Use a fresh disposable database');
    const office = await prisma.office.create({ data: { slug: 'main-office', name: 'Test office', timeZone: 'UTC', workingDays: [1, 2, 3, 4, 5, 6, 7] } });
    const branch = await prisma.branch.create({ data: { officeId: office.id, code: 'MAIN', name: 'Test branch', isDefault: true, latitude: 22.9, longitude: 88.4 } });
    const otherBranch = await prisma.branch.create({ data: { officeId: office.id, code: 'OTHER', name: 'Other branch', latitude: 23, longitude: 88.5 } });
    const password = 'Test-only-Password!42';
    const passwordHash = await hashPassword(password);
    const owner = await prisma.user.create({ data: { officeId: office.id, branchId: branch.id, email: 'owner@example.test', firstName: 'Test', lastName: 'Owner', passwordHash, role: 'PROPRIETOR', accountStatus: 'ACTIVE' } });
    const employee = await prisma.user.create({ data: { officeId: office.id, branchId: branch.id, email: 'employee@example.test', firstName: 'Test', lastName: 'Employee', passwordHash, accountStatus: 'ACTIVE' } });
    const other = await prisma.user.create({ data: { officeId: office.id, branchId: otherBranch.id, email: 'other@example.test', firstName: 'Other', lastName: 'Employee', passwordHash, role: 'SENIOR_STAFF', accountStatus: 'ACTIVE' } });
    await prisma.permissionGrant.create({ data: { userId: other.id, permission: 'MANAGE_PAYROLL', grantedById: owner.id } });
    server = await new Promise((resolve) => { const listener = app.listen(0, '127.0.0.1', () => resolve(listener)); });
    const base = `http://127.0.0.1:${server.address().port}`;
    async function request(path, { method = 'GET', body, cookie, origin = 'http://localhost:5173' } = {}) {
      const response = await fetch(`${base}${path}`, { method, headers: { Origin: origin, ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
      const data = await response.json().catch(() => null);
      return { status: response.status, data, headers: response.headers };
    }
    async function login(email) {
      const location = email === other.email ? { latitude: 23, longitude: 88.5, accuracy: 10 } : { latitude: 22.9, longitude: 88.4, accuracy: 10 };
      const result = await request('/api/auth/login', { method: 'POST', body: { email, password, location } });
      assert.equal(result.status, 200);
      const cookie = result.headers.getSetCookie().find((value) => value.startsWith('worklance_session='))?.split(';')[0];
      assert.ok(cookie);
      assert.equal((await request('/api/auth/me', { cookie })).status, 200);
      return cookie;
    }
    assert.equal((await request('/api/dashboard')).status, 401);
    assert.equal((await request('/api/auth/login', { method: 'POST', origin: 'https://untrusted.example', body: { email: owner.email, password } })).status, 403);
    const ownerCookie = await login(owner.email);
    let employeeCookie = await login(employee.email);
    const otherCookie = await login(other.email);
    assert.equal((await request('/api/audit', { cookie: employeeCookie })).status, 403);
    assert.equal((await request('/api/reports', { cookie: ownerCookie })).status, 200);
    assert.equal((await request('/api/payroll/runs', { method: 'POST', cookie: otherCookie, body: { period: '2026-01', branchId: branch.id } })).status, 404);

    const email = `request-${randomUUID()}@example.test`;
    const code = '123456';
    const codeHash = createHmac('sha256', process.env.OTP_PEPPER).update(`${email}\0SIGNUP\0${code}`).digest('hex');
    await prisma.emailOtp.create({ data: { email, purpose: 'SIGNUP', codeHash, expiresAt: new Date(Date.now() + 600_000) } });
    const signup = await request('/api/auth/signup', { method: 'POST', body: { firstName: 'New', lastName: 'Employee', email, password, emailOtp: code, gender: 'PREFER_NOT_TO_SAY', dateOfBirth: '1990-01-01' } });
    assert.equal(signup.status, 201);
    assert.equal((await request('/api/auth/login', { method: 'POST', body: { email, password } })).status, 403);
    const approval = await request(`/api/approvals/accounts/${signup.data.user.id}/decision`, { method: 'POST', cookie: ownerCookie, body: { decision: 'approve', monthlySalary: '10000', dutyStart: '08:00' } });
    assert.equal(approval.status, 200);
    await login(email);
    const location = { latitude: 22.9, longitude: 88.4, accuracy: 10 };
    assert.equal((await request('/api/auth/login', { method: 'POST', body: { email: employee.email, password } })).data.code, 'LOCATION_REQUIRED');
    const automaticAttendance = await request('/api/attendance/me', { cookie: employeeCookie });
    assert.equal(automaticAttendance.status, 200);
    assert.ok(automaticAttendance.data.openAttendance, 'a verified staff sign-in automatically starts attendance');
    assert.equal((await request('/api/attendance/check-in', { method: 'POST', cookie: employeeCookie, body: { location } })).status, 409);
    assert.equal((await request('/api/attendance/check-in', { method: 'POST', cookie: employeeCookie, body: { location } })).status, 409);
    assert.equal((await request('/api/location/heartbeat', { method: 'POST', cookie: employeeCookie, body: { location: { latitude: 23, longitude: 88.4, accuracy: 10 } } })).status, 401);
    assert.equal((await request('/api/auth/me', { cookie: employeeCookie })).status, 401);
    employeeCookie = await login(employee.email);
    const resumedAttendance = await request('/api/attendance/me', { cookie: employeeCookie });
    assert.equal(resumedAttendance.status, 200);
    assert.ok(resumedAttendance.data.openAttendance, 'a return sign-in automatically resumes attendance');
    assert.equal(resumedAttendance.data.openAttendance.locationReviewRequired, true);
    assert.equal((await request('/api/attendance/check-in', { method: 'POST', cookie: employeeCookie, body: { location } })).status, 409);
    const leave = await request('/api/leave/requests', { method: 'POST', cookie: employeeCookie, body: { type: 'UNPAID', startDate: '2099-01-05', endDate: '2099-01-05', reason: 'Test request' } });
    assert.equal(leave.status, 201);
    assert.equal((await request(`/api/leave/team/${leave.data.request.id}/decision`, { method: 'PATCH', cookie: ownerCookie, body: { decision: 'approve' } })).status, 200);
    assert.equal((await request(`/api/leave/team/${leave.data.request.id}/decision`, { method: 'PATCH', cookie: ownerCookie, body: { decision: 'approve' } })).status, 409);
    assert.equal((await request(`/api/payroll/compensation/${employee.id}`, { method: 'PUT', cookie: ownerCookie, body: { monthlyBase: '10000', components: [] } })).status, 200);
    const created = await request('/api/payroll/runs', { method: 'POST', cookie: ownerCookie, body: { period: '2026-01', branchId: branch.id } });
    assert.equal(created.status, 201);
    const runId = created.data.run.id;
    const entryId = created.data.run.entries.find((entry) => entry.employee.id === employee.id).id;
    assert.equal((await request('/api/payroll/runs', { method: 'POST', cookie: ownerCookie, body: { period: '2026-01', branchId: branch.id } })).status, 409);
    assert.equal((await request(`/api/payroll/runs/${runId}/submit`, { method: 'POST', cookie: ownerCookie, body: {} })).status, 200);
    assert.equal((await request(`/api/payroll/runs/${runId}/approve`, { method: 'POST', cookie: otherCookie, body: {} })).status, 403);
    assert.equal((await request(`/api/payroll/runs/${runId}/approve`, { method: 'POST', cookie: ownerCookie, body: {} })).status, 200);
    assert.equal((await request(`/api/payroll/runs/${runId}/finalize`, { method: 'POST', cookie: ownerCookie, body: {} })).status, 200);
    assert.equal((await request(`/api/payroll/runs/${runId}/mark-paid`, { method: 'POST', cookie: ownerCookie, body: {} })).status, 409);
    assert.equal((await request(`/api/payroll/runs/${runId}/entries/${entryId}/payment`, { method: 'PATCH', cookie: ownerCookie, body: { status: 'PAID', reference: 'TEST-REF' } })).status, 200);
    // The approved signup also has a profile, so reconcile every entry.
    for (const entry of created.data.run.entries.filter((item) => item.id !== entryId)) {
      assert.equal((await request(`/api/payroll/runs/${runId}/entries/${entry.id}/payment`, { method: 'PATCH', cookie: ownerCookie, body: { status: 'PAID', reference: 'TEST-REF-2' } })).status, 200);
    }
    assert.equal((await request(`/api/payroll/runs/${runId}/mark-paid`, { method: 'POST', cookie: ownerCookie, body: {} })).status, 200);
    assert.equal((await request(`/api/payroll/runs/${runId}/reopen`, { method: 'POST', cookie: ownerCookie, body: {} })).status, 409);
    const audit = await request('/api/audit?category=payroll', { cookie: ownerCookie });
    assert.equal(audit.status, 200);
    assert.ok(audit.data.entries.some((entry) => entry.action === 'PAYROLL_RUN_MARKED_PAID'));
    const exportResult = await request('/api/employees/me/export', { cookie: employeeCookie });
    assert.equal(exportResult.status, 200);
    assert.equal(exportResult.data.profile.id, employee.id);
    assert.equal(exportResult.data.payslips.length, 1);
    assert.equal(JSON.stringify(exportResult.data).includes('passwordHash'), false);
    assert.equal(JSON.stringify(exportResult.data).includes(owner.email), false);
    assert.equal((await request('/api/employees/me/export')).status, 401);
    assert.equal((await request('/api/auth/logout', { method: 'POST', cookie: employeeCookie, body: {} })).status, 204);
    assert.equal((await request('/api/auth/me', { cookie: employeeCookie })).status, 401);
    const branchLocationPath = `/api/branches/${otherBranch.id}/location`;
    const branchLocation = { latitude: 23, longitude: 88.5, radiusMeters: 100 };
    assert.equal((await request(branchLocationPath, { method: 'PATCH', cookie: otherCookie, body: branchLocation })).status, 403);
    assert.equal((await request(branchLocationPath, { method: 'PATCH', cookie: ownerCookie, body: { ...branchLocation, radiusMeters: 1 } })).status, 400);
    assert.equal((await request(branchLocationPath, { method: 'PATCH', cookie: ownerCookie, body: branchLocation })).status, 200);
    assert.equal((await request('/api/auth/me', { cookie: otherCookie })).status, 401);
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    await prisma.$disconnect();
  }
});
