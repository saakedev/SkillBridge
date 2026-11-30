const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { createServer } = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { before, after, test } = require('node:test');
const { launch } = require('./skillbridge.cjs');

const app = path.resolve(__dirname, '..');
const mime = { html: 'text/html', js: 'text/javascript', css: 'text/css' };
const files = new Set([
  'index.html', 'style.css', 'app.js', 'career.js', 'career-data.js',
  'portfolio.html', 'portfolio-share.js', 'portfolio-share.css',
]);
const csp = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src https://api.github.com; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
const legacy = '/lab/skillbridge/';
const release = legacy + 'r-0123456789ab/';
const account = 'fixture-share';
const goal = 'Synthetic private career goal';
const privateMarker = 'synthetic-private';
let server, origin, browser;

before(async () => {
  server = createServer(async (req, res) => {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    if (pathname === legacy) return res.writeHead(307, { location: release }).end();
    const filename = pathname.split('/').pop() || 'index.html';
    if (!files.has(filename)) return res.writeHead(404).end();
    try {
      const body = await readFile(path.join(app, filename));
      res.writeHead(200, { 'content-type': mime[filename.split('.').pop()], 'content-security-policy': csp }).end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  origin = 'http://127.0.0.1:' + server.address().port;
  browser = await launch();
});
after(async () => {
  await browser?.close();
  await new Promise(resolve => server?.close(resolve) ?? resolve());
});

async function session(t, options = {}) {
  const context = await browser.newContext(options);
  t.after(() => context.close());
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  return page;
}

function repo(name, extra = {}) {
  return {
    name, full_name: account + '/' + name, owner: { login: account }, private: false,
    fork: false, language: 'TypeScript', topics: ['synthetic-topic'],
    description: 'Synthetic private field', pushed_at: '2026-01-04T00:00:00Z', ...extra,
  };
}

function github(page) {
  let status = 200;
  const ready = page.route('https://api.github.com/users/' + account + '/repos?*', route =>
    route.fulfill({ status, headers: { 'access-control-allow-origin': '*' }, json: status === 200 ? [
      repo('selected-one'), repo('selected-two'), repo('exclude-me'), repo(privateMarker, { private: true }),
    ] : {} }));
  return { ready, setStatus(next) { status = next; } };
}

async function setup(page, entry) {
  await page.goto(entry);
  await page.getByLabel('Target role').selectOption('frontend');
  await page.getByLabel('GitHub username').fill(account);
  await page.getByLabel('Career goal').fill(goal);
  await page.getByRole('button', { name: 'Save career plan' }).click();
  await page.getByRole('button', { name: 'Refresh GitHub evidence' }).click();
  await page.locator('#skill-coverage').getByRole('link', { name: 'selected-one', exact: true }).first().waitFor();
  await page.getByRole('button', { name: 'Portfolio & résumé' }).click();
}
const control = page => page.getByRole('button', { name: 'Create public link' });
const output = page => page.getByLabel('Public portfolio link');

test('shares only human-selected public repositories into a fresh Chrome context', async t => {
  const page = await session(t, { permissions: ['clipboard-read', 'clipboard-write'] });
  await github(page).ready;
  await setup(page, origin + '/');
  assert.equal(await output(page).isVisible(), false);
  await page.getByRole('checkbox', { name: 'Include exclude-me' }).uncheck();
  await page.locator('#share-selection').getByText(account + '/selected-two').waitFor();
  assert.doesNotMatch(await page.locator('#share-selection').textContent(), /exclude-me|synthetic-private/);
  await control(page).click();
  const href = await output(page).inputValue();
  assert.equal(href, origin + '/portfolio.html#portfolio-v1=' + account + '/selected-one,' + account + '/selected-two');
  assert.doesNotMatch(href, /goal|frontend|evidence|topic|exclude-me|synthetic-private/);
  await page.getByRole('button', { name: 'Copy link' }).click();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), href);
  await page.getByText('Public link copied.').waitFor();

  const recipient = await session(t, { viewport: { width: 320, height: 720 } });
  const requests = [];
  const errors = [];
  recipient.on('request', request => requests.push(request.url()));
  recipient.on('pageerror', error => errors.push(error.message));
  assert.equal((await recipient.goto(href)).status(), 200);
  await recipient.getByRole('heading', { name: 'Project portfolio', exact: true }).waitFor();
  assert.deepEqual(await recipient.locator('#public-projects a').evaluateAll(links => links.map(link => link.href)), [
    'https://github.com/' + account + '/selected-one', 'https://github.com/' + account + '/selected-two',
  ]);
  assert.equal(await recipient.evaluate(() => localStorage.length), 0);
  assert.equal(await recipient.locator('#main, #showcase, #career-resume, #interview').count(), 0);
  assert.equal(await recipient.evaluate(() => document.documentElement.scrollWidth), 320);
  assert.ok(requests.every(url => new URL(url).origin === origin));
  assert.ok(requests.every(url => !/(?:career|\/app\.js)/.test(new URL(url).pathname)));
  assert.deepEqual(errors, []);
  if (process.argv.includes('--visual')) {
    await recipient.screenshot({ path: path.join(os.tmpdir(), 'skillbridge-share-mobile.png') });
    await recipient.setViewportSize({ width: 1280, height: 800 });
    await recipient.screenshot({ path: path.join(os.tmpdir(), 'skillbridge-share-desktop.png') });
    await page.locator('#portfolio-share').screenshot({ path: path.join(os.tmpdir(), 'skillbridge-share-controls.png') });
  }
});

test('updates link controls after selection changes and retires cached evidence after a 404', async t => {
  const page = await session(t);
  const other = await page.context().newPage();
  const api = github(page);
  await api.ready;
  await setup(page, origin + '/');
  await control(page).click();
  assert.equal(await output(page).isVisible(), true);
  for (const name of ['selected-one', 'selected-two', 'exclude-me']) {
    await page.getByRole('checkbox', { name: 'Include ' + name }).uncheck();
  }
  await page.locator('#share-create:disabled').waitFor();
  assert.equal(await output(page).isVisible(), false);
  await page.getByRole('checkbox', { name: 'Include selected-one' }).check();
  await page.locator('#share-create:enabled').waitFor();
  await other.goto(origin + '/');
  await other.getByRole('button', { name: 'Portfolio & résumé' }).click();
  await control(other).click();
  assert.equal(await output(other).isVisible(), true);

  await page.getByRole('button', { name: 'Career plan', exact: true }).click();
  api.setStatus(429);
  await page.getByRole('button', { name: 'Refresh GitHub evidence' }).click();
  await other.locator('#share-status', { hasText: /cached.*20\d{2}/i }).waitFor();
  assert.equal(await output(other).isVisible(), false);
  await control(other).click();
  const savedLink = await output(other).inputValue();
  assert.match(savedLink, /#portfolio-v1=fixture-share\/selected-one$/);
  api.setStatus(404);
  await page.getByRole('button', { name: 'Refresh GitHub evidence' }).click();
  await other.locator('#showcase-empty', { hasText: /not found/i }).waitFor();
  assert.equal(await other.locator('#share-create').isDisabled(), true);
  assert.equal(await output(other).isVisible(), false);
  assert.equal(await other.locator('#share-url').inputValue(), '');
  const recipient = await session(t);
  await recipient.goto(savedLink);
  await recipient.locator('#public-projects').getByRole('link', { name: account + '/selected-one' }).waitFor();
  assert.match(await recipient.locator('#public-portfolio-availability').textContent(), /ask the sender for an updated link/i);
});

test('offers manual copy when clipboard access is blocked', async t => {
  const page = await session(t);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: () => Promise.reject(new Error('Synthetic denied permission')) },
    });
  });
  await github(page).ready;
  await setup(page, origin + '/');
  await control(page).click();
  await page.getByRole('button', { name: 'Copy link' }).click();
  await page.getByText(/Use your device’s Copy command/).waitFor();
  const field = output(page);
  assert.equal(await field.evaluate(input =>
    document.activeElement === input && input.selectionStart === 0 && input.selectionEnd === input.value.length), true);
  assert.equal(await page.getByRole('link', { name: /Open visitor view/ }).getAttribute('href'), await field.inputValue());
});

test('publishes a stable saake.dev link and opens it through the legacy 307 in a clean context', async t => {
  const page = await session(t);
  await github(page).ready;
  await page.route('https://saake.dev/lab/skillbridge/**', async route => {
    const asset = new URL(route.request().url()).pathname.split('/').pop() || 'index.html';
    if (!files.has(asset)) return route.abort();
    return route.fulfill({
      contentType: mime[asset.split('.').pop()], headers: { 'content-security-policy': csp },
      body: await readFile(path.join(app, asset)),
    });
  });
  await setup(page, 'https://saake.dev' + release);
  await control(page).click();
  const published = new URL(await output(page).inputValue());
  assert.equal(published.origin, 'https://saake.dev');
  assert.equal(published.pathname, legacy);
  assert.match(published.hash, /^#portfolio-v1=/);

  // Mirror the production route and its 307 on a real loopback HTTP server.
  const recipient = await session(t);
  const seen = [];
  recipient.on('response', response => seen.push([new URL(response.url()).pathname, response.status()]));
  const destination = origin + release + 'portfolio.html';
  async function follow(fragment) {
    const ready = recipient.waitForURL(destination + fragment);
    await recipient.goto(origin + legacy + fragment, { waitUntil: 'commit' });
    await ready;
  }
  await follow(published.hash);
  await recipient.locator('#public-projects a').first().waitFor();
  assert.ok(seen.some(([pathname, status]) => pathname === legacy && status === 307));
  assert.ok(seen.some(([pathname, status]) => pathname === release && status === 200));
  assert.ok(seen.some(([pathname, status]) => pathname === release + 'portfolio.html' && status === 200));
  assert.equal(await recipient.evaluate(() => localStorage.length), 0);

  await follow('#portfolio-v99=fixture-share/selected-one');
  await recipient.getByText(/unsupported version/i).waitFor();
  await follow('#portfolio-v1=fixture-share/%3Cscript%3E');
  await recipient.getByText(/link is invalid or incomplete/i).waitFor();
  await follow('#portfolio-v1%3Dfixture-share/selected-one');
  await recipient.getByText(/link is invalid or incomplete/i).waitFor();
  await recipient.goto(origin + legacy + '#resume-title');
  assert.equal(recipient.url(), origin + release + '#resume-title');
  await recipient.getByRole('heading', { name: 'Career plan', exact: true }).waitFor();

  await page.route('https://skillbridge.saake.dev/**', async route => {
    const asset = new URL(route.request().url()).pathname.split('/').pop() || 'index.html';
    if (!files.has(asset)) return route.abort();
    return route.fulfill({
      contentType: mime[asset.split('.').pop()], headers: { 'content-security-policy': csp },
      body: await readFile(path.join(app, asset)),
    });
  });
  await setup(page, 'https://skillbridge.saake.dev/');
  await control(page).click();
  assert.match(await output(page).inputValue(), /^https:\/\/skillbridge\.saake\.dev\/portfolio\.html#portfolio-v1=/);
});

test('rejects missing, stale, oversized and malicious fragments without reflecting markup', async t => {
  const page = await session(t, { viewport: { width: 320, height: 720 } });
  const failures = [];
  page.on('pageerror', error => failures.push(error.message));
  assert.equal((await page.goto(origin + '/portfolio.html')).status(), 200);
  await page.getByText('This portfolio link is missing its project list.').waitFor();
  const navigate = hash => page.evaluate(value => new Promise(resolve => {
    window.addEventListener('hashchange', () => resolve(), { once: true });
    location.hash = value;
  }), hash);
  await navigate('portfolio-v1=a/' + 'long-project-name-'.repeat(5));
  await page.locator('#public-projects a').waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
  await navigate('portfolio-v99=a/repo');
  await page.getByText(/unsupported version/i).waitFor();
  assert.equal(await page.locator('#public-projects a').count(), 0);

  for (const payload of [
    'portfolio-v1=a/a,',
    'portfolio-v1=a/a,A/A',
    'portfolio-v1=a/..',
    'portfolio-v1=https://attacker.invalid/thing',
    'portfolio-v1=a/%3Cimg%20src=x%20onerror=window.bad=1%3E',
    'portfolio-v1=a/<script>alert(1)</script>',
    'portfolio-v1=a/a&goal=synthetic',
    'portfolio-v1=' + Array.from({ length: 13 }, (_, index) => 'a/project-' + index).join(','),
    'portfolio-v1=a/' + 'a'.repeat(2000),
  ]) {
    await navigate(payload);
    await page.getByText('This portfolio link is invalid or incomplete.').waitFor();
    assert.equal(await page.locator('#public-projects a, #public-projects img').count(), 0);
    assert.equal(await page.evaluate(() => window.bad), undefined);
  }
  assert.deepEqual(failures, []);
});
