import test from 'node:test';
import assert from 'node:assert/strict';
import { setSessionCookie, clearSessionCookie } from '../src/utils/sessions.js';

test('production cross-site sessions use and clear partitioned secure cookies', () => {
  const previous = { node: process.env.NODE_ENV, sameSite: process.env.COOKIE_SAME_SITE };
  process.env.NODE_ENV = 'production';
  process.env.COOKIE_SAME_SITE = 'none';
  try {
    const calls = [];
    const response = {
      cookie: (name, token, options) => calls.push({ action: 'set', name, token, options }),
      clearCookie: (name, options) => calls.push({ action: 'clear', name, options }),
    };
    setSessionCookie(response, 'test-token');
    clearSessionCookie(response);
    assert.equal(calls[0].options.partitioned, false);
    assert.equal(calls[1].options.partitioned, true);
    assert.equal(calls[1].options.secure, true);
    assert.equal(calls[1].options.httpOnly, true);
    assert.equal(calls[1].options.sameSite, 'none');
    assert.equal(calls[2].options.partitioned, true);
    assert.equal(calls[3].options.partitioned, false);
  } finally {
    if (previous.node === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous.node;
    if (previous.sameSite === undefined) delete process.env.COOKIE_SAME_SITE;
    else process.env.COOKIE_SAME_SITE = previous.sameSite;
  }
});
