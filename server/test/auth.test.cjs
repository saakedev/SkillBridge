const assert = require('node:assert/strict');
const { execFile, spawn } = require('node:child_process');
const { createHash, randomBytes } = require('node:crypto');
const { once } = require('node:events');
const { mkdtemp, rm, copyFile } = require('node:fs/promises');
const { createServer } = require('node:net');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { test } = require('node:test');
const { promisify } = require('node:util');
const jwt = require('jsonwebtoken');

const run = promisify(execFile);
const hash = value => createHash('sha256').update(value).digest('hex');
const fixtureKey = () => randomBytes(32).toString('hex');

async function fixture(t) {
  const { default: EmbeddedPostgres } = await import('embedded-postgres');
  const dir = await mkdtemp(join(tmpdir(), 'skillbridge-test-'));
  const reservation = createServer();
  reservation.listen(0, '127.0.0.1');
  await once(reservation, 'listening');
  const pgPort = reservation.address().port;
  await new Promise(done => reservation.close(done));
  const db = new EmbeddedPostgres({
    databaseDir: join(dir, 'pg'), port: pgPort, user: 'fixture',
    password: fixtureKey(), authMethod: 'trust', persistent: true,
    postgresFlags: ['-h', '127.0.0.1'], onLog() {}, onError() {},
  });
  let prisma, app, started = false;
  t.after(async () => {
    if (app) await new Promise(done => app.close(done));
    try {
      if (prisma) await prisma.$disconnect();
    } finally {
      if (started) await db.stop();
      await rm(dir, { force: true, recursive: true, maxRetries: 3 });
      delete process.env.DATABASE_URL;
    }
  });
  await db.initialise();
  await db.start();
  started = true;
  const database = 'postgresql://fixture@127.0.0.1:' + pgPort + '/postgres?sslmode=disable';
  process.env.DATABASE_URL = database;
  const env = Object.fromEntries(['PATH', 'SystemRoot', 'WINDIR', 'TEMP', 'TMP', 'USERPROFILE'].filter(key => process.env[key]).map(key => [key, process.env[key]]));
  Object.assign(env, {
    DATABASE_URL: database, NODE_ENV: 'production', HOST: '127.0.0.1', PORT: '3101',
    FRONTEND_URL: 'https://app.example.test', GITHUB_CALLBACK_URL: 'https://api.example.test/api/auth/github/callback',
    TRUST_LOOPBACK_PROXY: 'true', GITHUB_CLIENT_ID: 'fixture-client', GITHUB_CLIENT_SECRET: fixtureKey(),
    JWT_SECRET: fixtureKey(), JWT_REFRESH_SECRET: fixtureKey(),
    CHECKPOINT_DISABLE: '1', PRISMA_HIDE_UPDATE_MESSAGE: '1',
  });
  async function migrate(...args) {
    const cli = require.resolve('prisma/build/index.js');
    try {
      return await run(process.execPath, [cli, 'migrate', ...args], { env, timeout: 30000 });
    } catch {
      throw new Error('Fixture migration failed');
    }
  }
  await assert.rejects(run(process.execPath, ['dist/index.js'], { env, timeout: 10000 }), error =>
    error.code === 1 && /database is unavailable or migrations are incomplete/.test(error.stderr) && !error.stdout);
  await migrate('deploy');
  const { loadConfig } = require('../dist/config/env');
  const { createApp } = require('../dist/app');
  const { githubProvider } = require('../dist/lib/github');
  ({ prisma } = require('../dist/lib/prisma'));
  const config = loadConfig(env);
  const calls = [];
  const github = githubProvider(config, async (url, init) => {
    calls.push(url);
    if (url === 'https://github.com/login/oauth/access_token') {
      if (init.body.get('code') === 'fixture-denial') {
        throw new Error('sensitive-fixture-marker');
      }
      assert.equal(init.body.get('code'), 'fixture-code');
      assert.equal(init.body.get('redirect_uri'), config.callbackUrl);
      assert.ok(init.body.get('client_secret') === env.GITHUB_CLIENT_SECRET);
      const challenge = createHash('sha256').update(init.body.get('code_verifier')).digest('base64url');
      assert.ok(expectedChallenges.has(challenge));
      assert.equal(init.redirect, 'error');
      return Response.json({ access_token: 'fixture-provider-access' });
    }
    assert.ok(init.headers.Authorization === 'Bearer fixture-provider-access');
    if (url === 'https://api.github.com/user') {
      return Response.json({ id: 314159, login: 'fixture-user', name: null, avatar_url: null });
    }
    if (url === 'https://api.github.com/user/emails') {
      return Response.json([
        { email: 'unverified@example.invalid', verified: false, primary: false },
        { email: 'fixture@example.invalid', verified: true, primary: true },
      ]);
    }
    throw new Error('Unexpected request by provider adapter');
  });
  const expectedChallenges = new Set();
  app = createApp(config, github).listen(0, '127.0.0.1');
  await once(app, 'listening');
  const base = 'http://127.0.0.1:' + app.address().port;

  function request(path, { method = 'GET', body, origin = config.frontendOrigin, cookie, token, https = true } = {}) {
    const headers = { Origin: origin };
    if (https) headers['X-Forwarded-Proto'] = 'https';
    if (cookie) headers.Cookie = cookie;
    if (token) headers.Authorization = 'Bearer ' + token;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    return fetch(base + path, { method, headers, redirect: 'manual', signal: AbortSignal.timeout(5000),
      body: body === undefined ? undefined : JSON.stringify(body) });
  }
  function responseCookie(response, name) {
    const raw = response.headers.getSetCookie().find(value => value.startsWith('__Host-' + name + '='));
    assert.ok(raw);
    assert.match(raw, /;\s*HttpOnly/i);
    assert.match(raw, /;\s*Secure/i);
    assert.match(raw, /;\s*SameSite=Lax/i);
    assert.match(raw, /;\s*Path=\//i);
    assert.doesNotMatch(raw, /;\s*Domain=/i);
    return raw.split(';')[0];
  }
  async function begin() {
    const response = await request('/api/auth/github');
    assert.equal(response.status, 302);
    const url = new URL(response.headers.get('location'));
    assert.equal(url.origin, 'https://github.com');
    assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
    expectedChallenges.add(url.searchParams.get('code_challenge'));
    return { cookie: responseCookie(response, 'skillbridge-oauth'), state: url.searchParams.get('state') };
  }
  return { request, begin, responseCookie, prisma, config, calls, env, dir };
}

test('synthetic sign-in and protected CRUD against isolated PostgreSQL', { timeout: 60_000 }, async t => {
  const { request, begin, responseCookie, prisma, config, calls, env, dir } = await fixture(t);
  await t.test('legacy baseline upgrade preserves the account and revokes the old session', async () => {
    await checkLegacyMigration(prisma, env);
  });
  const healthy = await request('/health');
  assert.equal((await healthy.json()).status, 'healthy');
  assert.equal((await request('/api/auth/me')).status, 401);
  assert.equal((await request('/api/auth/me', { https: false })).status, 403);
  assert.equal((await request('/api/auth/refresh', { method: 'POST', body: {} })).status, 401);
  assert.equal((await request('/api')).status, 404);

  const flow = await begin();
  const otherBrowser = await begin();
  const callback = '/api/auth/github/callback?code=fixture-code&state=' + flow.state;
  const denied = await request(callback, { cookie: otherBrowser.cookie });
  assert.equal(denied.headers.get('location'), config.frontendOrigin + '/auth/error?message=authentication_failed');
  const expired = await begin();
  await prisma.oAuthState.update({ where: { stateHash: hash(expired.state) }, data: { expiresAt: new Date(0) } });
  const expiredResponse = await request('/api/auth/github/callback?code=fixture-code&state=' + expired.state, { cookie: expired.cookie });
  assert.equal(expiredResponse.headers.get('location'), denied.headers.get('location'));
  assert.equal(calls.length, 0);

  const signIn = await request(callback, { cookie: flow.cookie });
  assert.equal(signIn.headers.get('location'), config.frontendOrigin + '/auth/callback');
  assert.equal(signIn.headers.get('cache-control'), 'no-store');
  assert.equal(signIn.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(calls.length, 3);
  const grantCookie = responseCookie(signIn, 'skillbridge-exchange');
  const replay = await request(callback, { cookie: flow.cookie });
  assert.equal(replay.headers.get('location'), denied.headers.get('location'));
  assert.equal(calls.length, 3);

  const failedFlow = await begin();
  const logged = [];
  const originalError = console.error;
  try {
    console.error = (...args) => logged.push(args);
    const failure = await request('/api/auth/github/callback?code=fixture-denial&state=' + failedFlow.state, { cookie: failedFlow.cookie });
    assert.equal(failure.headers.get('location'), denied.headers.get('location'));
    assert.equal(failure.status, 303);
  } finally {
    console.error = originalError;
  }
  assert.deepEqual(logged, [['SkillBridge GitHub sign-in failed']]);

  const wrongOrigin = await request('/api/auth/exchange', { method: 'POST', cookie: grantCookie, origin: 'https://other.example.test' });
  assert.equal(wrongOrigin.status, 403);
  assert.equal(wrongOrigin.headers.get('access-control-allow-origin'), null);
  const exchanges = await Promise.all([1, 2].map(() => request('/api/auth/exchange', { method: 'POST', cookie: grantCookie })));
  assert.deepEqual(exchanges.map(r => r.status).sort(), [200, 401]);
  const exchanged = exchanges.find(r => r.ok);
  assert.equal(exchanged.headers.get('access-control-allow-origin'), config.frontendOrigin);
  assert.equal(exchanged.headers.get('access-control-allow-credentials'), 'true');
  assert.equal(exchanged.headers.get('cache-control'), 'no-store');
  const session = await exchanged.json();
  const stored = await prisma.userSession.findFirstOrThrow({ where: { userId: session.user.id } });
  assert.ok(stored.refreshTokenHash === hash(session.refreshToken));
  assert.ok(stored.refreshTokenHash !== session.refreshToken);

  const me = await request('/api/auth/me', { token: session.accessToken });
  assert.equal(me.status, 200);
  assert.equal((await me.json()).email, 'fixture@example.invalid');
  assert.equal((await request('/api/auth/me', { token: session.refreshToken })).status, 401);
  const decoded = jwt.decode(session.accessToken);
  const alternateAlgorithm = jwt.sign(decoded, config.jwtKey, { algorithm: 'HS384' });
  assert.equal((await request('/api/auth/me', { token: alternateAlgorithm })).status, 401);
  const expiredAccess = jwt.sign({ ...decoded, exp: 1 }, config.jwtKey, { algorithm: 'HS256' });
  assert.equal((await request('/api/auth/me', { token: expiredAccess })).status, 401);

  const token = session.accessToken;
  const profile = await request('/api/profiles', { method: 'PATCH', token, body: { targetRole: 'Fixture Developer' } });
  assert.equal(profile.status, 200);
  const created = await request('/api/skills', { method: 'POST', token, body: { skillName: 'Fixture TypeScript', proficiencyLevel: 7 } });
  assert.equal(created.status, 201);
  assert.equal(await prisma.userSkill.count({ where: { userId: session.user.id } }), 1);
  const dashboard = await request('/api/dashboard/widgets/bulk', { method: 'PATCH', token, body: { widgets: [{ widgetId: 'fixture-panel', position: 1 }] } });
  assert.equal(dashboard.status, 200);
  assert.equal((await dashboard.json())[0].position, 1);
  const mock = await request('/api/mcp/resume-analysis', { method: 'POST', token, body: { resumeContent: 'Fixture resume', userContext: { userId: session.user.id, targetRole: 'Fixture Developer' } } });
  assert.equal(mock.status, 200);
  assert.ok((await mock.json()).personalizedFeedback.roleSpecificTips.length > 0);

  const refresh = () => request('/api/auth/refresh', { method: 'POST', body: { refreshToken: session.refreshToken } });
  const rotations = await Promise.all([refresh(), refresh()]);
  assert.deepEqual(rotations.map(r => r.status).sort(), [200, 401]);
  const renewed = await rotations.find(r => r.ok).json();
  assert.ok(renewed.accessToken !== session.accessToken && renewed.refreshToken !== session.refreshToken);
  assert.ok((await prisma.userSession.findUniqueOrThrow({ where: { id: stored.id } })).refreshTokenHash === hash(renewed.refreshToken));
  const logout = await request('/api/auth/logout', { method: 'POST', token: renewed.accessToken, body: { refreshToken: renewed.refreshToken } });
  assert.equal(logout.status, 200);
  assert.equal(await prisma.userSession.count({ where: { userId: session.user.id } }), 0);
  assert.equal((await request('/api/auth/me', { token: renewed.accessToken })).status, 401);
  if (process.env.SKILLBRIDGE_TEST_CHROME) await checkChrome(t, env, dir);
  if (process.env.SKILLBRIDGE_TEST_BROWSER_ORIGIN) {
    const { checkBrowserOAuth } = require('./support/browser-oauth.cjs');
    await t.test('compiled React OAuth exchange, rotation and logout in Chrome', async () => {
      await checkBrowserOAuth(prisma, env);
    });
  }
});

async function checkChrome(t, env, dir) {
  const reservation = createServer();
  reservation.listen(0, '127.0.0.1');
  await once(reservation, 'listening');
  const port = reservation.address().port;
  await new Promise(done => reservation.close(done));

  const child = spawn(process.execPath, ['dist/index.js'], {
    env: { ...env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true,
  });
  const exited = once(child, 'exit');
  try {
    const ready = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Production listener startup timed out')), 10000);
      child.stdout.once('data', chunk => {
        clearTimeout(timer);
        if (chunk.toString().includes('authenticated API listening')) resolve();
        else reject(new Error('Unexpected production startup output'));
      });
      child.once('exit', () => {
        clearTimeout(timer);
        reject(new Error('Production process exited before browser check'));
      });
    });
    await ready;
    const url = 'http://127.0.0.1:' + port + '/health';
    const chrome = process.env.SKILLBRIDGE_TEST_CHROME;
    const args = ['--headless=new', '--disable-gpu', '--no-first-run', '--disable-background-networking',
      '--disable-component-update', '--disable-sync', '--no-proxy-server',
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
      '--user-data-dir=' + join(dir, 'chrome'), '--window-size=720,300'];
    const { stdout } = await run(chrome, [...args, '--dump-dom', url], { env, windowsHide: true, timeout: 15000 });
    assert.match(stdout, /"status"\s*:\s*"healthy"/);
    const screenshot = join(dir, 'health.png');
    await run(chrome, [...args, '--screenshot=' + screenshot, url], { env, windowsHide: true, timeout: 15000 });
    await copyFile(screenshot, join('dist', 'browser-health.png'));
    t.diagnostic('Chrome verified the compiled production listener');
  } finally {
    if (child.exitCode === null && child.signalCode === null) child.kill();
    await exited;
  }
}

async function checkLegacyMigration(prisma, env) {
  const { PrismaClient } = require('@prisma/client');
  await prisma.$executeRawUnsafe('CREATE DATABASE skillbridge_legacy_fixture');
  const url = new URL(env.DATABASE_URL);
  url.pathname = '/skillbridge_legacy_fixture';
  const legacyEnv = { ...env, DATABASE_URL: url.href };
  const cli = require.resolve('prisma/build/index.js');
  const runPrisma = args => run(process.execPath, [cli, ...args], { env: legacyEnv, timeout: 30000 });
  const client = new PrismaClient({ datasourceUrl: url.href, errorFormat: 'minimal' });
  try {
    await runPrisma(['db', 'execute', '--schema', 'prisma/schema.prisma', '--file',
      'prisma/migrations/20250701000000_recovered_baseline/migration.sql']);
    await client.$executeRaw`INSERT INTO users
      (id, github_id, username, email, updated_at) VALUES
      ('fixture-legacy-user', 12345, 'fixture-legacy', 'fixture-legacy@example.invalid', NOW())`;
    await client.$executeRaw`INSERT INTO user_sessions
      (id, user_id, refresh_token, expires_at) VALUES
      ('fixture-legacy-session', 'fixture-legacy-user', 'synthetic-legacy-value', NOW() + INTERVAL '1 day')`;
    await runPrisma(['migrate', 'resolve', '--applied', '20250701000000_recovered_baseline']);
    await runPrisma(['migrate', 'deploy']);
    assert.equal(await client.user.count({ where: { id: 'fixture-legacy-user' } }), 1);
    assert.equal(await client.userSession.count({ where: { userId: 'fixture-legacy-user' } }), 0);
    assert.equal(await client.oAuthGrant.count(), 0);
  } finally {
    await client.$disconnect();
  }
}
