import { test, expect } from '@playwright/test';

const owner = { id: 'test-owner', firstName: 'Test', lastName: 'Owner', role: 'PROPRIETOR', permissions: [], office: { name: 'Test office', timeZone: 'UTC' }, branch: { name: 'Test branch' } };

test('sign-in verifies the session before showing the workspace and audit history', async ({ page, isMobile }) => {
  let authenticated = false;
  let blockSession = true;
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    let status = 200;
    let body = {};
    if (path === '/api/auth/setup-status') body = { setupAvailable: false, officeName: 'Test office' };
    else if (path === '/api/auth/me') {
      if (!authenticated || blockSession) { status = 401; body = { error: 'Please sign in to continue.' }; }
      else body = { user: owner };
    } else if (path === '/api/auth/login') { authenticated = true; body = { user: owner }; }
    else if (path === '/api/dashboard') body = { date: '2026-01-05', office: owner.office, today: { isWorkingDay: true }, announcements: [], personal: {} };
    else if (path === '/api/notifications') body = { notifications: [], unreadCount: 0 };
    else if (path === '/api/audit') body = { entries: [{ id: 'event', action: 'PAYROLL_RUN_APPROVED', targetType: 'PayrollRun', actor: 'Test Owner', createdAt: '2026-01-05T12:00:00Z' }], nextCursor: null };
    await route.fulfill({ status, json: body });
  });
  await page.goto('/');
  await page.getByLabel('Work email').fill('owner@example.test');
  await page.getByLabel('Password', { exact: true }).fill('Test-only-Password!42');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('could not save the sign-in session');
  blockSession = false;
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeAttached();
  if (isMobile) {
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.getByRole('button', { name: 'Open navigation' }).click();
  }
  await page.getByRole('link', { name: 'Audit history' }).click();
  await expect(page.getByRole('main').getByRole('heading', { name: 'Audit history' })).toBeVisible();
  await expect(page.getByText('payroll run approved')).toBeVisible();
  if (isMobile) expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByLabel('Category').selectOption('payroll');
  await expect(page.getByText('payroll run approved')).toBeVisible();
});
