'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  AuthError,
  ConfigError,
  bearerToken,
  readCookie,
  signSession,
  verifySession,
} = require('../lib/session');

const secret = 'test-secret-that-is-long-enough-for-hmac-0123456789';

test('a signed token verifies and carries the user id', () => {
  const token = signSession({ userId: 12345, login: 'octocat' }, { secret });
  const payload = verifySession(token, { secret });
  assert.equal(payload.sub, '12345');
  assert.equal(payload.login, 'octocat');
  assert.ok(payload.exp > payload.iat);
});

test('the old forgeable github_<id>_ format is rejected', () => {
  assert.throws(() => verifySession('github_12345_1700000000000_Zm9v', { secret }), AuthError);
});

test('a token with an edited payload is rejected', () => {
  const token = signSession({ userId: 1, login: 'a' }, { secret });
  const [prefix, , signature] = token.split('.');
  const forged = Buffer.from(JSON.stringify({ v: 1, sub: '2', login: 'b', iat: 1, exp: 9999999999 })).toString('base64url');
  assert.throws(() => verifySession(`${prefix}.${forged}.${signature}`, { secret }), AuthError);
});

test('a token signed with another secret is rejected', () => {
  const token = signSession({ userId: 1, login: 'a' }, { secret: `${secret}-other` });
  assert.throws(() => verifySession(token, { secret }), AuthError);
});

test('an expired token is rejected', () => {
  const now = Date.now();
  const token = signSession({ userId: 1, login: 'a' }, { secret, ttlSeconds: 60, now });
  assert.throws(() => verifySession(token, { secret, now: now + 61 * 1000 }), /expired/);
});

test('a missing or short secret fails closed', () => {
  assert.throws(() => signSession({ userId: 1, login: 'a' }, { secret: 'short' }), ConfigError);
  assert.throws(() => verifySession('sb1.a.b', { secret: '' }), ConfigError);
});

test('bearerToken and readCookie parse headers', () => {
  assert.equal(bearerToken('Bearer abc'), 'abc');
  assert.throws(() => bearerToken('Basic abc'), AuthError);
  assert.throws(() => bearerToken(undefined), AuthError);
  assert.equal(readCookie('a=1; __session=xyz; b=2', '__session'), 'xyz');
  assert.equal(readCookie('a=1', '__session'), null);
});
