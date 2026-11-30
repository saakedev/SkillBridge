const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { once } = require('node:events');
const { access } = require('node:fs/promises');
const { resolve } = require('node:path');
const express = require('express');

async function checkBrowserOAuth(prisma, env) {
  const origin = new URL(process.env.SKILLBRIDGE_TEST_BROWSER_ORIGIN);
  if (origin.protocol !== 'http:' || origin.hostname !== '127.0.0.1' || !origin.port ||
      origin.href !== origin.origin + '/') throw new Error('Browser fixture requires a dedicated HTTP loopback origin');

  const build = resolve(__dirname, '../../../build');
  const index = resolve(build, 'index.html');
  await access(index);
  const { chromium } = require('../../../v2/tests/node_modules/playwright-core');
  const { createApp } = require('../../dist/app');
  const { loadConfig } = require('../../dist/config/env');
  const config = loadConfig({
    ...env,
    NODE_ENV: 'test',
    TRUST_LOOPBACK_PROXY: 'false',
    FRONTEND_URL: origin.origin,
    GITHUB_CALLBACK_URL: origin.origin + '/api/auth/github/callback',
  });

  const fixtureIdentity = { id: 271828, login: 'oauth-browser-fixture', email: 'oauth-browser@example.invalid', name: null, avatarUrl: null };
  await prisma.user.create({
    data: {
      githubId: fixtureIdentity.id,
      username: fixtureIdentity.login,
      email: fixtureIdentity.email,
      profile: { create: { currentRole: 'Fixture Developer', targetRole: 'Fixture Engineer', experienceLevel: 'beginner', careerGoals: [] } },
    },
  });

  let challenge;
  let providerCalls = 0;
  const app = express();
  const api = createApp(config, {
    authorize(state, verifier) {
      challenge = createHash('sha256').update(verifier).digest('base64url');
      const provider = new URL('/__fixture/authorize', origin);
      provider.searchParams.set('state', state);
      return provider.href;
    },
    async identity(code, verifier) {
      assert.equal(code, 'fixture-browser-code');
      assert.equal(createHash('sha256').update(verifier).digest('base64url'), challenge);
      providerCalls++;
      return fixtureIdentity;
    },
  });

  app.get('/__fixture/authorize', (req, res) => {
    if (typeof req.query.state !== 'string') return res.sendStatus(400);
    const url = new URL(config.callbackUrl);
    url.searchParams.set('state', req.query.state);
    url.searchParams.set('code', 'fixture-browser-code');
    return res.redirect(302, url.href);
  });
  app.use((req, res, next) => {
    if (req.path.startsWith('/api/')) api(req, res);
    else next();
  });
  app.use(express.static(build));
  app.get('*', (_req, res) => res.sendFile(index));

  const listener = app.listen(Number(origin.port), origin.hostname);
  let browser;
  try {
    await once(listener, 'listening');
    browser = await chromium.launch({
      executablePath: process.env.SKILLBRIDGE_TEST_CHROME,
      headless: true,
      args: ['--disable-background-networking', '--disable-component-update', '--no-proxy-server'],
    });
    const context = await browser.newContext({ serviceWorkers: 'block' });
    await context.route('**/*', route => {
      return new URL(route.request().url()).origin === origin.origin ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    const visited = [];
    const requests = [];
    page.on('framenavigated', frame => {
      if (frame === page.mainFrame()) visited.push(new URL(frame.url()));
    });
    page.on('request', request => {
      const url = new URL(request.url());
      if (url.origin === origin.origin && url.pathname.startsWith('/api/auth/')) requests.push({ url, method: request.method() });
    });

    const url = path => new URL(path, origin).href;
    await page.goto(url('/login'));
    await page.getByRole('button', { name: 'Connect GitHub & Start Free' }).click();
    await page.waitForURL(url('/dashboard'));
    await page.getByRole('heading', { name: fixtureIdentity.login, exact: true }).waitFor();
    assert.equal(providerCalls, 1);
    assert.equal(requests.filter(({ url }) => url.pathname === '/api/auth/exchange').length, 1);
    assert.ok(visited.some(url => url.pathname === '/auth/callback' && !url.search && !url.hash));

    const repeatedExchange = await page.evaluate(async () => {
      const response = await fetch('/api/auth/exchange', { method: 'POST', credentials: 'include' });
      return response.status;
    });
    assert.equal(repeatedExchange, 401);
    const session = await prisma.userSession.findFirstOrThrow({ where: { user: { githubId: fixtureIdentity.id } } });

    await page.reload();
    await page.getByRole('heading', { name: fixtureIdentity.login, exact: true }).waitFor();
    assert.equal(requests.filter(({ url }) => url.pathname === '/api/auth/refresh').length, 1);
    const rotated = await prisma.userSession.findUniqueOrThrow({ where: { id: session.id } });
    assert.ok(rotated.refreshTokenHash !== session.refreshTokenHash);
    if (process.env.SKILLBRIDGE_TEST_SCREENSHOT) {
      await page.screenshot({ path: process.env.SKILLBRIDGE_TEST_SCREENSHOT });
    }

    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.waitForURL(url('/login'));
    assert.equal(requests.filter(({ url }) => url.pathname === '/api/auth/logout').length, 1);
    assert.equal(await prisma.userSession.count({ where: { id: session.id } }), 0);
    await page.goto(url('/dashboard'));
    await page.waitForURL(url('/login'));

    assert.ok(visited.filter(url => url.pathname === '/auth/callback' || url.pathname === '/dashboard' || url.pathname === '/login')
      .every(url => !url.search && !url.hash));
    assert.ok(requests.filter(({ url }) => url.pathname !== '/api/auth/github/callback')
      .every(({ url }) => !url.search && !url.hash));
  } finally {
    if (browser) await browser.close();
    await new Promise(done => listener.close(done));
  }
}

module.exports = { checkBrowserOAuth };
