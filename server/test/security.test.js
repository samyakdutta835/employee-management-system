import test from 'node:test';
import assert from 'node:assert/strict';
import { decryptTotpSecret, encryptTotpSecret, hashRecoveryCode, totp, verifyTotp } from '../src/utils/totp.js';
import { effectiveOfficeRules } from '../src/utils/officeRules.js';

test('TOTP follows the RFC SHA-1 test vector and accepts the adjacent time window', () => {
  const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
  assert.equal(totp(secret, 59_000), '287082');
  assert.equal(verifyTotp(secret, '287082', 59_000), true);
  assert.equal(verifyTotp(secret, '287082', 89_000), true);
  assert.equal(verifyTotp(secret, 'bad', 59_000), false);
});

test('TOTP secrets are encrypted and recovery-code matching is normalized', () => {
  const previous = process.env.MFA_ENCRYPTION_KEY;
  process.env.MFA_ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  try {
    const encrypted = encryptTotpSecret('JBSWY3DPEHPK3PXP');
    assert.notEqual(encrypted, 'JBSWY3DPEHPK3PXP');
    assert.equal(decryptTotpSecret(encrypted), 'JBSWY3DPEHPK3PXP');
    assert.equal(hashRecoveryCode('AABB-CCDD'), hashRecoveryCode('aabb ccdd'));
  } finally {
    if (previous === undefined) delete process.env.MFA_ENCRYPTION_KEY;
    else process.env.MFA_ENCRYPTION_KEY = previous;
  }
});

test('branch rules inherit office defaults and override only supplied values', () => {
  const office = { timeZone: 'Asia/Kolkata', workingDays: [1, 2, 3, 5, 6], workDayStart: '09:00', workDayEnd: '19:00', annualLeaveDays: 20, sickLeaveDays: 10 };
  const rules = effectiveOfficeRules(office, { timeZone: null, workingDays: [1, 2, 3, 5], workDayStart: '08:00', workDayEnd: null, annualLeaveDays: 12, sickLeaveDays: null });
  assert.deepEqual(rules.workingDays, [1, 2, 3, 5]);
  assert.equal(rules.workDayStart, '08:00');
  assert.equal(rules.workDayEnd, '19:00');
  assert.equal(rules.annualLeaveDays, 12);
  assert.equal(rules.sickLeaveDays, 10);
});
