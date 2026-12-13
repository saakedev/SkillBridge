'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  AuthError,
  ConfigError,
  allowedReturnOrigin,
  bearerToken,
  packOAuthCookie,
  readCookie,
  unpackOAuthCookie,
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

const allowed = ['https://skillbridge-career-dev.web.app', 'https://skillbridgev1.vercel.app', 'http://localhost:3000'];

test('only allow-listed origins are accepted as the place to return after sign-in', () => {
  assert.equal(allowedReturnOrigin('https://skillbridgev1.vercel.app', allowed), 'https://skillbridgev1.vercel.app');
  assert.equal(allowedReturnOrigin('https://skillbridgev1.vercel.app/dashboard?x=1', allowed), 'https://skillbridgev1.vercel.app');
  assert.equal(allowedReturnOrigin('http://localhost:3000', allowed), 'http://localhost:3000');
  assert.equal(allowedReturnOrigin('https://evil.example', allowed), null);
  assert.equal(allowedReturnOrigin('https://skillbridgev1.vercel.app.evil.example', allowed), null);
  assert.equal(allowedReturnOrigin('javascript:alert(1)', allowed), null);
  assert.equal(allowedReturnOrigin('not a url', allowed), null);
  assert.equal(allowedReturnOrigin(undefined, allowed), null);
  assert.equal(allowedReturnOrigin(['https://skillbridgev1.vercel.app'], allowed), null);
});

test('the OAuth cookie carries the state and the return origin together', () => {
  const state = 'a'.repeat(64);
  const packed = packOAuthCookie(state, 'https://skillbridgev1.vercel.app');
  assert.match(packed, /^[a-f0-9]+~[A-Za-z0-9_-]+$/);
  assert.deepEqual(unpackOAuthCookie(packed), { state, returnOrigin: 'https://skillbridgev1.vercel.app' });
  assert.equal(packOAuthCookie(state, null), state);
  assert.deepEqual(unpackOAuthCookie(state), { state, returnOrigin: null });
  assert.deepEqual(unpackOAuthCookie(null), { state: null, returnOrigin: null });
  assert.equal(readCookie(`__session=${packed}`, '__session'), packed);
});
