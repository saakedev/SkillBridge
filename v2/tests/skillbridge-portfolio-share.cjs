const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { createServer } = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { before, after, test } = require('node:test');
const { launch } = require('./skillbridge.cjs');

const app = path.resolve(__dirname, '..');
const mime = { html: 'text/html', js: 'text/javascript', css: 'text/css', woff2: 'font/woff2' };
const csp = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src https://api.github.com; media-src blob:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
const legacy = '/lab/skillbridge/';
const release = legacy + 'r-0123456789ab/';
const account = 'fixture-share';
const goal = 'Synthetic private career goal';
const privateMarker = 'synthetic-private';
let server, origin, browser;

// The app file behind an address at the root, the legacy path or a versioned release.
function assetName(pathname) {
  const name = pathname.replace(/^\/lab\/skillbridge\/(r-[a-f0-9]{12}\/)?/, '').replace(/^\//, '') || 'index.html';
  return Object.hasOwn(mime, name.split('.').pop()) && !name.startsWith('tests/') ? name : null;
}

before(async () => {
  server = createServer(async (req, res) => {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    if (pathname === legacy) return res.writeHead(307, { location: release }).end();
    const filename = assetName(pathname);
    if (!filename) return res.writeHead(404).end();
    const type = mime[filename.split('.').pop()];
    try {
      const body = await readFile(path.join(app, filename));
      res.writeHead(200, { 'content-type': type, 'content-security-policy': csp }).end(body);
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
  await context.route('https://api.github.com/repos/**', route => route.abort('internetdisconnected'));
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
  await page.getByRole('link', { name: 'Portfolio', exact: true }).click();
}
const control = page => page.getByRole('button', { name: 'Create public link' });
const output = page => page.getByLabel('Public portfolio link');

test('shares only human-selected public repositories into a fresh Chrome context', async t => {
  const page = await session(t, { permissions: ['clipboard-read', 'clipboard-write'] });
  await github(page).ready;
  await setup(page, origin + '/');
  assert.equal(await output(page).isVisible(), false);
  await page.getByRole('checkbox', { name: 'Include exclude-me' }).uncheck();
  const selection = page.locator('#portfolio-projects');
  await selection.getByRole('link', { name: 'exclude-me' }).waitFor({ state: 'detached' });
  await selection.getByRole('link', { name: 'selected-two' }).waitFor();
  assert.doesNotMatch(await page.locator('#portfolio-projects, #portfolio-preview').allTextContents().then(texts => texts.join()), /exclude-me|synthetic-private|goal/);
  assert.match(await page.locator('#share-terms').textContent(), /holds only the addresses/);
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
  assert.deepEqual(requests.filter(url => new URL(url).origin !== origin).sort(), [
    'https://api.github.com/repos/' + account + '/selected-one',
    'https://api.github.com/repos/' + account + '/selected-two',
  ]);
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
  await page.locator('#share-create:disabled').waitFor({ state: 'attached' });
  assert.equal(await output(page).isVisible(), false);
  await page.getByRole('checkbox', { name: 'Include selected-one' }).check();
  await page.locator('#share-create:enabled').waitFor();
  await other.goto(origin + '/');
  await other.getByRole('link', { name: 'Portfolio', exact: true }).click();
  await control(other).click();
  assert.equal(await output(other).isVisible(), true);

  await page.getByRole('link', { name: 'Career plan', exact: true }).click();
  api.setStatus(429);
  await page.getByRole('button', { name: 'Refresh GitHub evidence' }).click();
  await other.locator('#share-status', { hasText: /cached.*20\d{2}/i }).waitFor();
  assert.equal(await output(other).isVisible(), false);
  await control(other).click();
  const savedLink = await output(other).inputValue();
  assert.match(savedLink, /#portfolio-v1=fixture-share\/selected-one$/);
  api.setStatus(404);
  await page.getByRole('button', { name: 'Refresh GitHub evidence' }).click();
  await other.locator('#repos-status', { hasText: /not found/i }).waitFor();
  assert.equal(await other.locator('#share-create').isDisabled(), true);
  assert.equal(await output(other).isVisible(), false);
  assert.equal(await other.locator('#share-url').inputValue(), '');
  const recipient = await session(t);
  await recipient.goto(savedLink);
  await recipient.locator('#public-projects a[href$="/selected-one"]').waitFor();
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
  assert.equal(await page.getByRole('link', { name: /Open preview/ }).getAttribute('href'), await field.inputValue());
});

test('publishes a stable saake.dev link and opens it through the legacy 307 in a clean context', async t => {
  const page = await session(t);
  await github(page).ready;
  await page.route('https://saake.dev/lab/skillbridge/**', async route => {
    const asset = assetName(new URL(route.request().url()).pathname);
    if (!asset) return route.abort();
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
    const asset = assetName(new URL(route.request().url()).pathname);
    if (!asset) return route.abort();
    return route.fulfill({
      contentType: mime[asset.split('.').pop()], headers: { 'content-security-policy': csp },
      body: await readFile(path.join(app, asset)),
    });
  });
  await setup(page, 'https://skillbridge.saake.dev/');
  await control(page).click();
  assert.match(await output(page).inputValue(), /^https:\/\/skillbridge\.saake\.dev\/portfolio\.html#portfolio-v1=/);
});

test('visitor page has the SkillBridge icon, description and share metadata', async t => {
  const page = await session(t);
  const requested = [];
  page.on('request', request => requested.push(new URL(request.url()).pathname));
  await page.goto(origin + release + 'portfolio.html#portfolio-v1=fixture-share/selected-one');
  const head = await page.evaluate(() => ({
    icon: document.querySelector('link[rel="icon"]')?.getAttribute('href'),
    iconType: document.querySelector('link[rel="icon"]')?.type,
    description: document.querySelector('meta[name="description"]')?.content,
    ogTitle: document.querySelector('meta[property="og:title"]')?.content,
    robots: document.querySelector('meta[name="robots"]')?.content,
  }));
  assert.match(head.icon, /^data:image\/svg\+xml,/);
  assert.equal(head.iconType, 'image/svg+xml');
  assert.match(head.description, /GitHub/);
  assert.equal(head.ogTitle, 'Project portfolio · SkillBridge');
  assert.equal(head.robots, 'noindex, nofollow');
  assert.equal(requested.includes('/favicon.ico'), false);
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

const apiOrigin = 'https://api.github.com/repos/';
const richMetadata = full_name => ({
  full_name, private: false, visibility: 'public', pushed_at: '2026-11-03T21:00:00Z',
  license: { spdx_id: 'MIT', name: 'Synthetic unvetted license name' },
  description: '<img src=x onerror=window.bad=1>', owner: { name: 'Synthetic Person Name', location: 'Synthetic City' },
  readme: 'Synthetic raw README', html_url: 'https://attacker.invalid/',
});

test('shows structured GitHub evidence and source links immediately in a narrow visitor view', async t => {
  const page = await session(t, { viewport: { width: 320, height: 760 } });
  const refs = ['fixture-share/toolkit', 'fixture-share/docs-site', 'fixture-share/starter'];
  const seen = [];
  let active = 0;
  let peak = 0;
  let release;
  const wait = new Promise(resolve => { release = resolve; });
  t.after(release);
  await page.route(apiOrigin + '**', async route => {
    const ref = route.request().url().slice(apiOrigin.length);
    seen.push(ref);
    assert.equal(route.request().method(), 'GET');
    assert.equal(route.request().headers().authorization, undefined);
    assert.equal(route.request().headers().referer, undefined);
    active++;
    peak = Math.max(peak, active);
    await wait;
    await new Promise(resolve => setTimeout(resolve, 30));
    active--;
    await route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: ref.endsWith('/languages')
      ? { TypeScript: 750, CSS: 150, '<img src=x>': 100, Python: -1 } : richMetadata(ref) });
  });
  await page.goto(origin + '/portfolio.html#portfolio-v1=' + refs.join(','));
  await page.getByRole('heading', { name: 'toolkit', exact: true }).waitFor();
  assert.equal(await page.getByRole('link', { name: /view source/i }).count(), 3);
  await page.getByText('Loading GitHub details…').first().waitFor();
  release();

  const toolkit = page.locator('#public-projects > li').filter({ has: page.getByRole('heading', { name: 'toolkit', exact: true }) });
  await toolkit.getByText('TypeScript 75%', { exact: true }).waitFor();
  for (const item of ['CSS 15%', 'Other 10%', 'MIT']) await toolkit.getByText(item, { exact: true }).waitFor();
  assert.equal(await toolkit.locator('time').getAttribute('datetime'), '2026-11-03');
  assert.equal(await toolkit.getByRole('link').getAttribute('href'), 'https://github.com/fixture-share/toolkit');
  assert.equal(await toolkit.getByText('<img src=x onerror=window.bad=1>', { exact: true }).count(), 1, 'the description is shown as text');
  assert.equal(await page.locator('#public-portfolio img').count(), 0);
  assert.equal(await page.evaluate(() => window.bad), undefined);
  assert.equal(await page.getByText('Stars').count(), 0, 'no star count is shown when there are none');
  await page.getByText('TypeScript 75%', { exact: true }).nth(2).waitFor();
  assert.deepEqual(seen.sort(), refs.flatMap(ref => [ref, ref + '/languages']).sort());
  assert.ok(peak <= 2, 'GitHub request concurrency is bounded');
  assert.doesNotMatch(await page.locator('#public-projects').innerText(), /Synthetic|README/);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
  if (process.argv.includes('--visual')) {
    await page.screenshot({ path: path.join(os.tmpdir(), 'skillbridge-evidence-mobile.png') });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.screenshot({ path: path.join(os.tmpdir(), 'skillbridge-evidence-desktop.png') });
  }
});

test('keeps source links offline and stops queued requests when GitHub rate-limits', async t => {
  const offline = await session(t, { viewport: { width: 320, height: 760 } });
  await offline.goto(origin + '/portfolio.html#portfolio-v1=fixture-share/toolkit,fixture-share/docs-site');
  await offline.getByText(/GitHub details unavailable/).first().waitFor();
  assert.equal(await offline.getByRole('link', { name: /view source/i }).count(), 2);
  assert.equal(await offline.locator('time, .public-language-bar').count(), 0);
  assert.equal(await offline.evaluate(() => document.documentElement.scrollWidth), 320);
  if (process.argv.includes('--visual')) {
    await offline.screenshot({ path: path.join(os.tmpdir(), 'skillbridge-evidence-offline.png') });
  }

  const page = await session(t);
  const seen = [];
  await page.route(apiOrigin + '**', async route => {
    const ref = route.request().url().slice(apiOrigin.length);
    seen.push(ref);
    if (ref.endsWith('/removed')) await new Promise(resolve => setTimeout(resolve, 100));
    return route.fulfill({ status: ref.endsWith('/removed') ? 404 : 429,
      headers: { 'access-control-allow-origin': '*', 'retry-after': '75' }, json: {} });
  });
  await page.goto(origin + '/portfolio.html#portfolio-v1=fixture-share/removed,fixture-share/limited,fixture-share/queued');
  await page.getByText(/no longer available at this public address/i).waitFor();
  await page.getByText(/GitHub is limiting requests/i).nth(1).waitFor();
  assert.deepEqual(seen.sort(), ['fixture-share/limited', 'fixture-share/removed']);
  assert.equal(await page.getByRole('link', { name: /view source/i }).count(), 3);
});

test('withholds metadata for private or mismatched responses and renders approved partial details', async t => {
  const page = await session(t);
  const seen = [];
  await page.route(apiOrigin + '**', route => {
    const ref = route.request().url().slice(apiOrigin.length);
    seen.push(ref);
    const data = richMetadata(ref);
    if (ref.endsWith('/private')) data.private = true;
    if (ref.endsWith('/moved')) data.full_name = 'different/repo';
    if (ref.endsWith('/partial')) data.license.spdx_id = '<script>secret</script>';
    const status = ref.endsWith('/languages') ? 503 : 200;
    return route.fulfill({ status, headers: { 'access-control-allow-origin': '*' }, json: data });
  });
  await page.goto(origin + '/portfolio.html#portfolio-v1=fixture-share/private,fixture-share/moved,fixture-share/partial');
  await page.getByText(/no longer available at this public address/i).nth(1).waitFor();
  await page.getByText('Language breakdown unavailable.').waitFor();
  assert.deepEqual(seen.sort(), ['fixture-share/moved', 'fixture-share/partial', 'fixture-share/partial/languages', 'fixture-share/private']);
  assert.equal(await page.locator('#public-projects time').count(), 1);
  await page.getByText('Not identified', { exact: true }).waitFor();
  assert.doesNotMatch(await page.locator('#public-projects').textContent(), /secret|Synthetic/);
});

const v2 = data => '#portfolio-v2=' + Buffer.from(typeof data === 'string' ? data : JSON.stringify(data)).toString('base64url');
const person = {
  n: 'Zoë Example', h: 'Frontend developer', a: 'I build <b>accessible</b> interfaces.', l: ['https://zoe.example.dev/', 'https://www.example.org/in/zoe'],
  r: [['fixture-share/second', 'Made search work offline.'], ['other-team/first', '<img src=x onerror=window.bad=1>'], ['fixture-share/third', '']],
};

test('a v2 link opens with the person first and their projects in the chosen order', async t => {
  const page = await session(t, { viewport: { width: 320, height: 760 } });
  const requests = [];
  page.on('request', request => requests.push(request.url()));
  await page.route(apiOrigin + '**', route => {
    const ref = route.request().url().slice(apiOrigin.length);
    if (ref.endsWith('/languages')) return route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { TypeScript: 999, Shell: 1 } });
    return route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { ...richMetadata(ref),
      description: 'About ' + ref + '\u202e', stargazers_count: ref.endsWith('second') ? 1240 : 0, topics: ['offline', '<b>', 'search'],
      homepage: ref.endsWith('second') ? 'https://search.example.org/demo' : ref.endsWith('first') ? 'http://plain.example.org/' : 'javascript:alert(1)' } });
  });
  await page.goto(origin + '/portfolio.html' + v2(person));
  await page.getByRole('heading', { name: 'Zoë Example', level: 1 }).waitFor();
  assert.equal(await page.title(), 'Zoë Example, project portfolio');
  assert.deepEqual(await page.locator('#public-projects h2').allTextContents(), ['second', 'first', 'third']);
  await page.getByText('I build <b>accessible</b> interfaces.', { exact: true }).waitFor();
  await page.getByText('<img src=x onerror=window.bad=1>', { exact: true }).waitFor();
  assert.deepEqual(await page.locator('.folio-contact a').evaluateAll(links => links.map(link => [link.href, link.firstChild.textContent])),
    [['https://zoe.example.dev/', 'zoe.example.dev'], ['https://www.example.org/in/zoe', 'example.org/in/zoe']]);
  await page.getByText(/sender’s own words/).waitFor();

  const second = page.locator('#public-projects > li').first();
  await second.getByText('1,240', { exact: true }).waitFor();
  await second.getByText('TypeScript 99.9%').waitFor();
  assert.equal(await second.getByRole('link', { name: /Visit site/ }).getAttribute('href'), 'https://search.example.org/demo');
  assert.deepEqual(await second.locator('.folio-topics li').allTextContents(), ['offline', 'search']);
  await page.getByText('About fixture-share/third', { exact: true }).waitFor();
  await page.getByText('TypeScript 99.9%').nth(2).waitFor();
  const links = await page.locator('#public-portfolio a').evaluateAll(all => all.map(link => [link.protocol, link.rel]));
  assert.equal(links.length, 6, 'http and script addresses from GitHub are not linked');
  assert.ok(links.every(([protocol, rel]) => protocol === 'https:' && /noreferrer/.test(rel)));
  assert.equal(await page.locator('#public-portfolio :is(img, script, b)').count(), 0);
  assert.equal(await page.evaluate(() => window.bad), undefined);
  assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length), 0);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
  assert.ok(requests.every(url => [origin, 'https://api.github.com'].includes(new URL(url).origin)));
  assert.ok(requests.every(url => !/portfolio-v2|Zo/.test(url)), 'nothing the sender typed leaves the page');
  assert.equal(await page.getByRole('link', { name: 'Made with SkillBridge' }).getAttribute('href'), './landing.html');

  await page.emulateMedia({ media: 'print' });
  assert.equal(await page.getByRole('link', { name: 'Made with SkillBridge' }).isVisible(), false);
  assert.match(await second.locator('.folio-source').evaluate(link => getComputedStyle(link, '::after').content), /github\.com\/fixture-share\/second/);
});

test('refuses tampered v2 links whole', async t => {
  const page = await session(t);
  const failures = [];
  page.on('pageerror', error => failures.push(error.message));
  await page.goto(origin + '/portfolio.html');
  const bad = [
    { ...person, l: ['javascript:alert(1)'] }, { ...person, l: ['http://example.org'] }, { ...person, n: 'x'.repeat(61) },
    { ...person, n: 'Zoë\u202e' }, { ...person, extra: 1 }, { ...person, r: [['../x', '']] }, { ...person, r: [] }, { ...person, a: { toString: 1 } }, '{', 'null',
  ].map(v2);
  for (const hash of [...bad, v2(person).slice(0, -3), '#portfolio-v2=<script>', '#portfolio-v2=' + 'A'.repeat(5000)]) {
    await page.goto('about:blank');
    await page.goto(origin + '/portfolio.html' + hash);
    await page.getByText('This portfolio link is invalid or incomplete.').waitFor();
    assert.equal(await page.locator('#public-portfolio a').count(), 0, hash.slice(0, 60));
    assert.equal(await page.getByRole('heading', { level: 1 }).textContent(), 'Project portfolio');
  }
  assert.deepEqual(failures, []);
});

test('details that failed to load can be asked for again', async t => {
  const page = await session(t);
  let healthy = false;
  const seen = [];
  await page.route(apiOrigin + '**', route => {
    const ref = route.request().url().slice(apiOrigin.length);
    seen.push(ref);
    if (!healthy && !ref.startsWith('fixture-share/fine')) return route.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' }, json: {} });
    return route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: ref.endsWith('/languages') ? { Go: 10 } : richMetadata(ref) });
  });
  await page.goto(origin + '/portfolio.html#portfolio-v1=fixture-share/fine,fixture-share/flaky');
  const retry = page.getByRole('button', { name: 'Load missing details again' });
  await retry.waitFor();
  assert.equal(await page.locator('time').count(), 1);
  seen.length = 0;
  healthy = true;
  await retry.click();
  await page.locator('time').nth(1).waitFor();
  await page.getByText('Go 100%').nth(1).waitFor();
  assert.deepEqual(seen, ['fixture-share/flaky', 'fixture-share/flaky/languages']);
  assert.equal(await retry.isVisible(), false);
});

test('renders metadata and language bytes from the live public GitHub API', { skip: !process.argv.includes('--live') }, async t => {
  const page = await session(t);
  const path = apiOrigin + 'mdn/dom-examples';
  await page.context().unroute('https://api.github.com/repos/**');
  await page.context().route(apiOrigin + '**', route =>
    [path, path + '/languages'].includes(route.request().url()) ? route.continue() : route.abort());
  await page.goto(origin + '/portfolio.html#portfolio-v1=mdn/dom-examples');
  await page.locator('#public-projects time').waitFor({ timeout: 15000 });
  await page.locator('#public-projects .public-language-bar').waitFor({ timeout: 15000 });
  assert.equal(await page.getByRole('link', { name: /view source/i }).getAttribute('href'), 'https://github.com/mdn/dom-examples');
});
