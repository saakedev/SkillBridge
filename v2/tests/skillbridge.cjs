const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { readFile } = require('node:fs/promises');
const path = require('node:path');
const { before, after, test } = require('node:test');
const { chromium } = require('playwright-core');

const application = path.resolve(__dirname, '..');
const prefix = '/lab/skillbridge/';
const types = {
  '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json',
};

// Files of the app itself, at the root and under the legacy path. Anything else is a 404.
function assetFor(address) {
  const { pathname } = new URL(address, 'http://localhost');
  const name = (pathname.startsWith(prefix) ? pathname.slice(prefix.length) : pathname.slice(1)) || 'index.html';
  const contentType = types[path.extname(name)];
  const file = path.join(application, name);
  if (!contentType || name.startsWith('tests/') || !file.startsWith(application + path.sep)) return null;
  return [file, contentType];
}

async function serve() {
  const requests = [];
  const server = createServer(async (request, response) => {
    requests.push(request.url);
    const asset = assetFor(request.url);
    if (!asset) {
      response.writeHead(404).end();
      return;
    }
    const [file, contentType] = asset;
    try {
      const content = await readFile(file);
      response.writeHead(200, {
        'Content-Type': contentType + '; charset=utf-8',
        'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; connect-src https://api.github.com; media-src blob:; base-uri 'none'; object-src 'none'",
      }).end(content);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const root = 'http://127.0.0.1:' + server.address().port + '/';
  return { server, requests, root, url: new URL(prefix, root).href };
}

async function launch() {
  const chrome = process.env.CHROME_PATH
    ? { executablePath: process.env.CHROME_PATH }
    : { channel: 'chrome' };
  return chromium.launch(chrome);
}

module.exports = { serve, launch };
if (require.main === module) registerTests();

function registerTests() {
  let host;
  let browser;
  before(async () => {
    host = await serve();
    browser = await launch();
  });
  after(async () => {
    await browser?.close();
    await new Promise(resolve => host?.server.close(resolve) ?? resolve());
  });

  function scenario(name, exercise, options = {}, career = false) {
    test(name, async () => {
      const context = await browser.newContext(options);
      context.setDefaultTimeout(3500);
      const page = await context.newPage();
      const faults = [];
      const external = [];
      const start = host.requests.length;
      page.on('pageerror', error => faults.push(error.message));
      page.on('console', message => {
        if (message.type() === 'error') faults.push(message.text());
      });
      page.on('request', request => {
        if (new URL(request.url()).origin !== new URL(host.root).origin) external.push(request.url());
      });
      try {
        assert.equal((await page.goto(host.url)).status(), 200);
        if (!career) await page.getByRole('link', { name: 'Interview prep', exact: true }).click();
        await exercise(page);
        assert.deepEqual(faults.filter(error => !career || !/Failed to load resource/.test(error)), []);
        assert.deepEqual(external.filter(url => !career || new URL(url).origin !== 'https://api.github.com'), []);
        assert.equal(host.requests.slice(start).includes('/favicon.ico'), false);
      } finally {
        await context.close();
      }
    });
  }

  function repository(owner, name, language, topics = [], fork = false) {
    return { name, full_name: owner + '/' + name, owner: { login: owner },
      private: false, fork, language, topics, pushed_at: '2025-07-01T00:00:00Z' };
  }

  // Opens a milestone, unless it is open already.
  async function openMilestone(page, name) {
    const toggle = page.locator('#career-results').getByRole('heading', { name, exact: true }).getByRole('button');
    if (await toggle.getAttribute('aria-expanded') === 'false') await toggle.click();
  }

  async function editPlan(page) {
    await page.getByRole('button', { name: 'Edit plan' }).click();
  }

  scenario('a confirmed 404 retires cached projects and exports across tabs', async page => {
    const account = 'fixture-stale';
    let response = 200;
    let name = 'old-project';
    await page.context().route('https://api.github.com/users/fixture-stale/repos?*', route =>
      route.fulfill({ status: response, json: response === 200 ? [repository(account, name, 'HTML')] : {} }));
    await page.getByLabel('Target role').selectOption('frontend');
    await page.getByLabel('GitHub username').fill(account);
    await page.getByLabel('Career goal').fill('Synthetic private goal');
    await page.getByRole('button', { name: 'Save career plan' }).click();
    const refresh = () => page.getByRole('button', { name: 'Refresh GitHub evidence' }).click();
    await refresh();
    await page.locator('#skill-coverage').getByRole('link', { name, exact: true }).waitFor();
    const other = await page.context().newPage();
    await other.goto(host.url);
    await other.getByRole('link', { name: 'Portfolio', exact: true }).click();
    response = 429;
    await refresh();
    await other.locator('#showcase').getByText(/Cached GitHub evidence/i).waitFor();
    const readPortfolio = tab => tab.evaluate(() => window.getSkillBridgePortfolio());
    const cached = await readPortfolio(other);
    assert.equal(cached.evidence.status, 'cached');
    assert.deepEqual(cached.projects, [{ name: 'old-project', url: 'https://github.com/fixture-stale/old-project' }]);
    assert.equal(Object.hasOwn(cached, 'role'), false);
    assert.doesNotMatch(JSON.stringify(cached), /Synthetic private goal/);
    const download = other.waitForEvent('download');
    await other.getByRole('button', { name: 'Download as text' }).click();
    const file = await readFile(await (await download).path(), 'utf8');
    assert.match(file, /Cached GitHub evidence.*retrieved.*\d{4}/i);
    assert.doesNotMatch(file, /Synthetic private goal/);
    await other.evaluate(() => { window.print = () => window.dispatchEvent(new Event('beforeprint')); });
    await other.getByRole('button', { name: 'Print or save as PDF' }).click();
    assert.match(await other.locator('#career-print-document').textContent(), /old-project.*Cached GitHub evidence|Cached GitHub evidence.*old-project/i);
    assert.doesNotMatch(await other.locator('#career-print-document, #portfolio-preview').allTextContents().then(texts => texts.join()), /Synthetic private goal/);
    response = 404;
    await refresh();
    await other.locator('#repos-status', { hasText: /not found/i }).waitFor();
    assert.equal(await readPortfolio(other), null);
    assert.equal(await other.locator('#portfolio-download').isDisabled(), true);
    assert.doesNotMatch(await other.locator('#portfolio-preview').textContent(), /old-project/);
    await other.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
    assert.doesNotMatch(await other.locator('#career-print-document').textContent(), /old-project/);
    await other.reload();
    await other.getByRole('link', { name: 'Portfolio', exact: true }).click();
    await other.locator('#repos-status', { hasText: /not found/i }).waitFor();
    assert.equal(await readPortfolio(other), null);
    response = 200;
    name = 'replacement-project';
    await page.getByRole('button', { name: 'Check on GitHub' }).click();
    await other.getByRole('link', { name, exact: true }).first().waitFor();
    assert.deepEqual((await readPortfolio(other)).projects.map(repo => repo.name), [name]);
  }, {}, true);

  scenario('clearing another tab cancels in-flight evidence and discards stale edits', async page => {
    const setup = page.getByLabel('Target role');
    await setup.selectOption('frontend');
    await page.getByLabel('GitHub username').fill('fixture-clear');
    await page.getByLabel('Career goal').fill('Retired synthetic goal');
    await page.getByRole('button', { name: 'Save career plan' }).click();
    const other = await page.context().newPage();
    await other.goto(host.url);
    await other.getByLabel('Notes for HTML').fill('Retired synthetic step');
    assert.equal(await other.evaluate(() => navigator.locks.request('skillbridge-career-v2', () =>
      localStorage.getItem('skillbridge-career-v2:initial').includes('Retired synthetic step'))), true);
    let releaseRequest;
    const holdRequest = new Promise(resolve => { releaseRequest = resolve; });
    let startRequest;
    const requested = new Promise(resolve => { startRequest = resolve; });
    await page.route('https://api.github.com/users/fixture-clear/repos?*', async route => {
      startRequest();
      await holdRequest;
      await route.fulfill({ json: [repository('fixture-clear', 'retired-project', 'HTML')] });
    });
    try {
      await page.getByRole('button', { name: 'Refresh GitHub evidence' }).click();
      await requested;
      await editPlan(other);
      await other.getByRole('button', { name: 'Clear saved career data' }).click();
      await other.getByRole('button', { name: 'Clear data', exact: true }).click();
      await page.locator('#career-results').waitFor({ state: 'hidden' });
      assert.equal(await setup.inputValue(), '');
      assert.equal(await page.getByLabel('Career goal').inputValue(), '');
      await other.evaluate(() => localStorage.setItem('skillbridge-career-v1', JSON.stringify({
        profile: { username: 'fixture-clear', role: 'frontend', goal: 'Obsolete release write', hours: 5 },
      })));
      assert.equal(await page.evaluate(() => window.getSkillBridgePortfolio()), null);
    } finally {
      releaseRequest();
    }
    await page.reload();
    assert.equal(await setup.inputValue(), '');
    await setup.selectOption('frontend');
    await page.getByRole('button', { name: 'Save career plan' }).click();
    assert.equal(await page.getByLabel('Notes for HTML').inputValue(), '');
    assert.equal(await page.evaluate(() => window.getSkillBridgePortfolio()), null);
  }, {}, true);

  scenario('an older in-flight success cannot undo a confirmed 404 in another tab', async page => {
    const account = 'fixture-race';
    const endpoint = 'https://api.github.com/users/' + account + '/repos?*';
    await page.route(endpoint, route => route.fulfill({ json: [repository(account, 'first-project', 'HTML')] }));
    await page.getByLabel('Target role').selectOption('frontend');
    await page.getByLabel('GitHub username').fill(account);
    await page.getByRole('button', { name: 'Save career plan' }).click();
    await page.getByRole('button', { name: 'Refresh GitHub evidence' }).click();
    await page.locator('#skill-coverage').getByRole('link', { name: 'first-project', exact: true }).waitFor();
    const other = await page.context().newPage();
    await other.goto(host.url);
    await other.route(endpoint, route => route.fulfill({ status: 404, json: {} }));
    await page.unroute(endpoint);
    let unblock;
    const held = new Promise(resolve => { unblock = resolve; });
    let started;
    const requested = new Promise(resolve => { started = resolve; });
    await page.route(endpoint, async route => {
      started();
      await held;
      await route.fulfill({ json: [repository(account, 'expired-project', 'HTML')] });
    });
    try {
      await page.getByRole('button', { name: 'Refresh GitHub evidence' }).click();
      await requested;
      await other.getByRole('button', { name: 'Refresh GitHub evidence' }).click();
      await other.locator('#github-status', { hasText: /not found/i }).waitFor();
    } finally {
      unblock();
    }
    await page.locator('#github-status', { hasText: /not found/i }).waitFor();
    await page.locator('#evidence-panel[aria-busy="false"]').waitFor();
    assert.match(await page.locator('#github-status').innerText(), /not found/i);
    assert.equal(await page.evaluate(() => window.getSkillBridgePortfolio()), null);
    assert.equal(await other.evaluate(() => window.getSkillBridgePortfolio()), null);
  }, {}, true);

  scenario('existing saved plans migrate without promoting private or malformed cache entries', async page => {
    await page.evaluate(() => localStorage.setItem('skillbridge-career-v1', JSON.stringify({
      profile: { username: 'fixture-legacy', role: 'frontend', goal: 'Private goal', hours: 3 },
      evidence: { 'fixture-legacy': { fetchedAt: '2025-07-01T00:00:00Z', repos: [
        { name: 'public-project', language: 'HTML', topics: ['html'], description: 'Unexpected private field' },
        { name: 'private-project', language: 'HTML', topics: [], private: true },
        { name: 'foreign-project', language: 'HTML', topics: [], owner: { login: 'fixture-foreign' } },
        { name: '..', language: 'HTML', topics: [] },
      ] } },
      progress: { 'frontend:fixture-legacy': ['css'] },
    })));
    await page.reload();
    assert.equal(await page.getByLabel('Hours per week').inputValue(), '3');
    assert.match(await page.locator('#plan-progress').innerText(), /1 of/);
    const portfolio = await page.evaluate(() => window.getSkillBridgePortfolio());
    assert.deepEqual(portfolio, {
      username: 'fixture-legacy',
      evidence: { status: 'snapshot', fetchedAt: '2025-07-01T00:00:00.000Z' },
      projects: [{ name: 'public-project', url: 'https://github.com/fixture-legacy/public-project' }],
    });
    await openMilestone(page, 'HTML');
    await page.getByRole('button', { name: 'Mark HTML complete' }).click();
    await page.locator('#plan-progress', { hasText: /2 of/ }).waitFor();
    assert.equal(await page.evaluate(() => localStorage.getItem('skillbridge-career-v1')), null);
  }, {}, true);

  scenario('first-run example fetches public MDN evidence on demand', async page => {
    let requests = 0;
    await page.route('https://api.github.com/users/mdn/repos?*', route => {
      requests += 1;
      return route.fulfill({ json: [repository('mdn', 'learning-area', 'HTML')] });
    });
    const field = page.getByLabel('Target role');
    assert.equal(await field.inputValue(), '');
    assert.ok((await field.boundingBox()).height >= 48);
    assert.equal(requests, 0);
    await page.getByRole('button', { name: 'Explore the frontend example' }).click();
    await page.locator('#skill-coverage').getByRole('link', { name: 'learning-area', exact: true }).waitFor();
    assert.equal(await field.inputValue(), 'frontend');
    assert.equal(await page.getByLabel('GitHub username').inputValue(), 'mdn');
    assert.equal(requests, 1);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  }, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, true);

  scenario('public evidence changes role priorities and drives both work samples', async page => {
    const repos = {
      'fixture-ui': [repository('fixture-ui', 'component-library', 'TypeScript', ['react', 'accessibility']),
        repository('fixture-ui', 'unrelated-fork', 'Python', ['pandas'], true)],
      'fixture-data': [repository('fixture-data', 'dataset-study', 'Python', ['pandas', 'statistics'])],
    };
    await page.route('https://api.github.com/users/*/repos?*', route => {
      const account = new URL(route.request().url()).pathname.split('/')[2];
      assert.equal(route.request().headers().authorization, undefined);
      return route.fulfill({ json: repos[account] });
    });
    await page.getByLabel('Target role').selectOption('frontend');
    await page.getByLabel('GitHub username').fill('fixture-ui');
    await page.getByRole('button', { name: 'Save career plan' }).click();
    await page.getByRole('button', { name: 'Refresh GitHub evidence' }).click();
    await page.locator('#skill-coverage').getByText('component-library', { exact: true }).first().waitFor();
    await openMilestone(page, 'React');
    assert.match(await page.locator('#milestone-react .evidence-sources').innerText(), /component-library\s*GitHub topic: react/);
    assert.match(await page.locator('#coverage-missing').innerText(), /^Not seen yet: HTML, CSS and JavaScript\.$/);
    assert.match(await page.locator('#milestones h3').first().innerText(), /HTML/);
    await page.getByRole('link', { name: 'Portfolio', exact: true }).click();
    assert.deepEqual(await page.locator('[data-view][aria-current="page"]').allTextContents(), ['Portfolio']);
    assert.equal(await page.locator('#portfolio-projects').getByRole('link', { name: 'component-library' }).getAttribute('href'),
      'https://github.com/fixture-ui/component-library');
    assert.doesNotMatch(await page.locator('#showcase').innerText(), /unrelated-fork/);
    assert.match(await page.locator('#portfolio-preview').innerText(), /component-library[\s\S]*TypeScript/);
    const saved = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download as text' }).click();
    assert.match(await readFile(await (await saved).path(), 'utf8'), /github\.com\/fixture-ui\/component-library/);
    await page.evaluate(() => { window.print = () => window.dispatchEvent(new Event('beforeprint')); });
    await page.getByRole('button', { name: 'Print or save as PDF' }).click();
    await page.emulateMedia({ media: 'print' });
    const printed = page.locator('#career-print-document');
    assert.equal(await printed.getByRole('heading', { name: 'Project portfolio' }).isVisible(), true);
    assert.equal(await printed.getByRole('link', { name: /View source/ }).getAttribute('href'), 'https://github.com/fixture-ui/component-library');
    assert.equal((await page.pdf()).subarray(0, 4).toString(), '%PDF');
    await page.emulateMedia({ media: 'screen' });
    await page.getByRole('checkbox', { name: 'Include component-library' }).uncheck();
    await page.locator('#portfolio-download[disabled]').waitFor({ state: 'attached' });
    assert.doesNotMatch(await page.locator('#portfolio-preview').innerText(), /component-library/);
    await page.reload();
    await page.getByRole('link', { name: 'Portfolio', exact: true }).click();
    assert.equal(await page.getByRole('checkbox', { name: 'Include component-library' }).isChecked(), false);
    await page.getByRole('link', { name: 'Career plan', exact: true }).click();
    await editPlan(page);
    await page.getByLabel('Target role').selectOption('data-science');
    await page.getByLabel('GitHub username').fill('fixture-data');
    await page.getByRole('button', { name: 'Save career plan' }).click();
    await page.getByRole('button', { name: 'Refresh GitHub evidence' }).click();
    await page.locator('#skill-coverage').getByText('dataset-study', { exact: true }).first().waitFor();
    await openMilestone(page, 'Pandas');
    assert.match(await page.locator('#milestone-pandas .evidence-sources').innerText(), /dataset-study\s*GitHub topic: pandas/);
    assert.doesNotMatch(await page.locator('#skill-coverage').innerText(), /component-library|React/);
    assert.match(await page.locator('#milestones h3').first().innerText(), /SQL/);
    assert.ok(await page.locator('#milestones a[href^="https://"]').count() > 0);
  }, {}, true);

  scenario('saved plan, progress and evidence survive visits, quota and network failures', async page => {
    let response = 'ok';
    await page.route('https://api.github.com/users/*/repos?*', route => {
      if (response === 'offline') return route.abort('internetdisconnected');
      if (response === 'quota') return route.fulfill({ status: 429, json: {} });
      return route.fulfill({ json: [repository('fixture-api', 'service', 'JavaScript', ['nodejs', 'rest-api'])] });
    });
    await page.getByLabel('Target role').selectOption('backend');
    await page.getByLabel('GitHub username').fill('fixture-api');
    await page.getByLabel('Hours per week').fill('2');
    await page.getByRole('button', { name: 'Save career plan' }).click();
    await page.getByRole('button', { name: 'Refresh GitHub evidence' }).click();
    await page.locator('#skill-coverage').getByText('service', { exact: true }).first().waitFor();
    const lockingTab = await page.context().newPage();
    await lockingTab.goto(host.url);
    await lockingTab.evaluate(() => new Promise(acquired => {
      navigator.locks.request('skillbridge-career-v2', () => new Promise(release => {
        window.releaseCareerTestLock = release;
        acquired();
      }));
    }));
    try {
      await openMilestone(page, 'Python');
      await page.getByLabel('Notes for Python').fill('Publish the validation fixture.');
      await page.locator('#milestones').getByRole('checkbox').first().check();
      await page.reload();
    } finally {
      await lockingTab.evaluate(() => window.releaseCareerTestLock());
      await lockingTab.close();
    }
    assert.equal(await page.getByLabel('Target role').inputValue(), 'backend');
    assert.equal(await page.getByLabel('Hours per week').inputValue(), '2');
    assert.equal(await page.locator('#milestones').getByRole('checkbox').first().isChecked(), true);
    assert.match(await page.locator('#milestones').innerText(), /1 of 5 steps done/);
    assert.equal(await page.getByLabel('Notes for Python').inputValue(), 'Publish the validation fixture.');
    const downloaded = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download plan text' }).click();
    assert.match(await readFile(await (await downloaded).path(), 'utf8'), /Notes\nPublish the validation fixture/);
    await page.evaluate(() => { window.print = () => window.dispatchEvent(new Event('beforeprint')); });
    await page.getByRole('button', { name: 'Print / save plan PDF' }).click();
    await page.emulateMedia({ media: 'print' });
    assert.equal(await page.locator('#career-print-document').getByText('Publish the validation fixture.').isVisible(), true);
    await page.emulateMedia({ media: 'screen' });
    for (const [mode, expected] of [['quota', /rate limit/i], ['offline', /could not reach GitHub/i]]) {
      response = mode;
      await page.getByRole('button', { name: 'Refresh GitHub evidence' }).click();
      await page.locator('#github-status', { hasText: expected }).waitFor();
      assert.match(await page.locator('#skill-coverage').innerText(), /service/);
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await editPlan(page);
    await page.getByRole('button', { name: 'Clear saved career data' }).click();
    await page.getByRole('button', { name: 'Keep data' }).click();
    assert.equal(await page.getByLabel('Target role').inputValue(), 'backend');
    await page.getByRole('button', { name: 'Clear saved career data' }).click();
    await page.getByRole('button', { name: 'Clear data', exact: true }).click();
    await page.locator('#storage-status', { hasText: 'Saved career data cleared' }).waitFor();
    await page.reload();
    assert.equal(await page.getByLabel('Target role').inputValue(), '');
    assert.equal(await page.locator('#career-results').isVisible(), false);
  }, { viewport: { width: 320, height: 760 } }, true);

  const requirements = page => page.getByLabel('Job posting');
  const resume = page => page.getByLabel('Résumé excerpts');
  const notes = page => page.getByLabel('Your answer notes');
  const active = page => page.locator('#active-title');
  const quote = (page, text) => page.locator('#candidates blockquote').filter({ hasText: text });
  const candidate = (page, text) => page.locator('#candidates .candidate').filter({ hasText: text });
  const sourceTab = page => page.getByRole('button', { name: 'Job & résumé' });

  async function showSources(page) {
    if (!(await requirements(page).isVisible())) await sourceTab(page).click();
  }

  async function loadSources(page, posting, excerpts) {
    await showSources(page);
    await requirements(page).fill(posting);
    await resume(page).fill(excerpts);
    await page.getByRole('button', { name: 'Review evidence', exact: true }).click();
  }

  async function pick(page, name) {
    await page.locator('#queue-list').getByRole('button', { name, exact: false }).first().click();
  }

  async function showPacket(page) {
    await page.getByRole('button', { name: 'Prep packet', exact: true }).click();
  }

  async function download(page) {
    if (!(await page.getByRole('button', { name: 'Download text' }).isVisible())) await showPacket(page);
    const pending = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download text' }).click();
    const file = await pending;
    assert.equal(file.suggestedFilename(), 'skillbridge-prep-packet.txt');
    return readFile(await file.path(), 'utf8');
  }

  scenario('sample opens with competing verbatim passages and keyboard attachment', async page => {
    assert.equal(await active(page).innerText(), 'SQL reporting');
    const first = 'Built a SQL reporting dashboard for weekly order reviews.';
    const second = 'Maintained SQL reporting queries and documented reconciliation steps.';
    assert.deepEqual(await page.locator('#candidates blockquote:visible').allTextContents(), [first, second]);
    const attach = candidate(page, first).getByRole('button', { name: 'Attach passage' });
    await attach.focus();
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('blockquote:focus').textContent(), first);
    assert.match(await page.locator('#follow-up').innerText(), /choose what to show/);
    assert.equal(await candidate(page, second).getByRole('button', { name: 'Use this passage' }).isVisible(), true);
    const icon = page.locator('link[rel="icon"]');
    assert.equal(await icon.evaluate(async link => {
      const image = new Image();
      image.src = link.href;
      await image.decode();
      return image.naturalWidth > 0;
    }), true);
  });

  scenario('pasting replacement job and résumé brings matching quotes into the active workspace', async page => {
    await showSources(page);
    const origin = new URL(host.root).origin;
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
    async function paste(field, value) {
      await page.evaluate(text => navigator.clipboard.writeText(text), value);
      await field.focus();
      await page.keyboard.press('Control+A');
      await page.keyboard.press('Control+V');
    }
    const lead = 'Led incident response for a service outage.';
    await paste(requirements(page), 'Requirements\n• Conduct stakeholder interviews\n• Incident response\n  during service outages');
    await paste(resume(page), lead + '\n\nPracticed incident response in a tabletop exercise.');
    // The setup step answers with counts; the matches are on the workbench.
    assert.equal(await page.locator('#posting-count').innerText(), '2 requirements found');
    assert.equal(await page.locator('#resume-count').innerText(), '2 passages to choose from');
    assert.match(await page.locator('#resume-match').innerText(), /1 of 2 requirements share words/);
    assert.match(await active(page).innerText(), /Incident response\s+during service outages/);
    assert.equal(await page.locator('#queue-list button').count(), 2);
    await page.getByRole('button', { name: 'Review evidence' }).click();
    assert.equal(await quote(page, lead).isVisible(), true);
    await page.getByRole('button', { name: 'Next unanswered' }).click();
    assert.equal(await active(page).innerText(), 'Conduct stakeholder interviews');
    assert.equal(await quote(page, lead).isVisible(), true, 'Manual candidates remain visible without shared words');
  });

  scenario('one-click change and printable packet include proof, gaps, questions and authored notes', async page => {
    await candidate(page, 'weekly order reviews').getByRole('button', { name: 'Attach passage' }).click();
    assert.match(await page.locator('#follow-up').innerText(), /choose what to show/);
    await candidate(page, 'documented reconciliation steps').getByRole('button', { name: 'Use this passage' }).click();
    assert.match(await page.locator('#follow-up').innerText(), /query matched the source data/);
    const own = 'I owned the query <draft>.\nI would explain how I checked the totals.';
    await notes(page).fill(own);
    await pick(page, 'Stakeholder interviews');
    await page.getByRole('button', { name: 'Mark as gap' }).click();
    await notes(page).fill('I have gathered written feedback.');
    const nextStep = 'Ask a teammate for a mock stakeholder interview.';
    await page.getByLabel('Next step for this gap').fill('Draft next step');
    await pick(page, 'SQL reporting');
    assert.equal(await page.getByLabel('Next step for this gap').isVisible(), false);
    await pick(page, 'Stakeholder interviews');
    assert.equal(await page.getByLabel('Next step for this gap').inputValue(), 'Draft next step');
    await page.getByLabel('Next step for this gap').fill(nextStep);
    const text = await download(page);
    assert.match(text, /SQL reporting[\s\S]*Maintained SQL reporting queries and documented reconciliation steps\./);
    assert.ok(text.includes(own));
    assert.match(text, /Stakeholder interviews[\s\S]*Gap[\s\S]*I have gathered written feedback\./);
    assert.ok(text.includes('Next step for this gap\n' + nextStep));
    assert.doesNotMatch(text, /Draft next step/);
    assert.doesNotMatch(text, /Built a SQL reporting dashboard/);
    assert.equal(await page.locator('#packet-body').getByText(own).count(), 1);
    assert.equal(await page.locator('#packet-body draft').count(), 0);
    await page.emulateMedia({ media: 'print' });
    assert.equal(await page.locator('#packet-body').isVisible(), true);
    assert.equal(await page.locator('#packet-body').getByText(nextStep).isVisible(), true);
    assert.equal(await sourceTab(page).isVisible(), false);
    const pdf = await page.pdf({ format: 'A4' });
    assert.equal(pdf.subarray(0, 4).toString(), '%PDF');
    assert.ok(pdf.length > 5000);
  });

  scenario('customer incident rehearsal uses a standalone question and keeps the postmortem proof separate', async page => {
    const requirement = 'Explain operational incidents to customers';
    const proof = 'Wrote postmortems for customers after two outages.';
    const live = 'Sent customer updates during service outages.';
    await loadSources(page, requirement, proof + '\n\n' + live);
    assert.equal(await active(page).innerText(), requirement);
    await candidate(page, proof).getByRole('button', { name: 'Attach passage' }).click();
    assert.equal(await page.locator('.attached blockquote').textContent(), proof);
    assert.match(await page.locator('#practice-question').innerText(), /explain to customers/);
    const retrospective = await page.locator('#follow-up').innerText();
    assert.match(retrospective, /What would you tell customers while the cause was still unknown\?/);
    assert.match(retrospective, /How would your message change once you could confirm it\?/);
    assert.doesNotMatch(retrospective, /postmortems|in the passage/i);
    await page.getByText(/Browse .* more passage/).click();
    await candidate(page, live).getByRole('button', { name: 'Use this passage' }).click();
    assert.match(await page.locator('#follow-up').innerText(), /What did you tell customers while the cause was unclear\?/);
    await candidate(page, proof).getByRole('button', { name: 'Use this passage' }).click();
    await notes(page).fill('I separated confirmed facts from open questions.');
    const packet = await download(page);
    assert.equal(packet.split(proof).length - 1, 1);
    assert.ok(packet.includes(retrospective));
    assert.ok(packet.includes('I separated confirmed facts from open questions.'));
    assert.doesNotMatch(packet, /in the passage/i);
  });

  scenario('edits preserve notes and verbatim proof when compatible, then retire changed proof', async page => {
    await candidate(page, 'weekly order reviews').getByRole('button', { name: 'Attach passage' }).click();
    await notes(page).fill('I validated each total.');
    await showSources(page);
    const before = await resume(page).inputValue();
    await requirements(page).fill('Qualifications:\n• Data validation\n• sql reporting\n• Stakeholder interviews');
    await resume(page).fill(before.split('\n\n').reverse().join('\n\n'));
    assert.equal(await notes(page).inputValue(), 'I validated each total.');
    assert.equal(await page.locator('#active-status').innerText(), 'Drafted');
    await resume(page).fill((await resume(page).inputValue()).replace('weekly order reviews', 'daily order reviews'));
    assert.equal(await page.locator('#active-status').innerText(), 'Review evidence');
    await resume(page).fill(before);
    assert.equal(await page.locator('#active-status').innerText(), 'Review evidence');
    await page.getByRole('button', { name: 'Review evidence', exact: true }).click();
    const text = await download(page);
    assert.ok(text.includes('I validated each total.'));
    assert.doesNotMatch(text, /weekly order reviews|daily order reviews/);
    await showSources(page);
    await requirements(page).fill('A different criterion');
    const edited = await download(page);
    assert.match(edited, /Notes from removed requirements[\s\S]*I validated each total\./);
    await showSources(page);
    await requirements(page).fill('SQL reporting');
    assert.equal(await notes(page).inputValue(), 'I validated each total.');
  });

  scenario('a changed duplicate group never silently transfers its attachment or notes', async page => {
    await candidate(page, 'weekly order reviews').getByRole('button', { name: 'Attach passage' }).click();
    await notes(page).fill('Which item did I own?');
    await loadSources(page, 'SQL reporting\nSQL reporting\nData validation', await resume(page).inputValue());
    assert.equal(await page.locator('#active-status').innerText(), 'Review evidence');
    assert.equal(await notes(page).inputValue(), '');
    await pick(page, 'Data validation');
    await page.getByRole('button', { name: 'Skip this line' }).click();
    assert.match(await page.locator('#queue-list').innerText(), /Skipped/);
    const text = await download(page);
    assert.doesNotMatch(text, /Data validation|weekly order reviews/);
    assert.match(text, /Notes from removed requirements[\s\S]*Which item did I own\?/);
  });

  scenario('ranks literal matches, preserves punctuation, highlights whole tokens and inserts plain text', async page => {
    await loadSources(page, 'SQL reporting\nC++\n.NET\nNode.js\n!!!\n<em>draft</em>\nSQL migration',
      'Shared SQL results.\n\nNoSQL, C++17, planet.NET, and NodeXjs.\n\nUsed C++, .NET, Node.js, and sQl\nreporting. !!! <em>draft</em>');
    assert.match(await page.locator('#candidates blockquote').first().innerText(), /Used C\+\+/);
    for (const literal of ['C++', '.NET', 'Node.js', '!!!', '<em>draft</em>']) {
      await pick(page, literal);
      assert.equal(await page.locator('#candidates .suggested').count(), 1, literal);
      assert.equal(await page.locator('#candidates mark').first().textContent(), literal);
    }
    assert.equal(await page.locator('#candidates em').count(), 0);
    await pick(page, 'SQL migration');
    assert.deepEqual(await page.locator('#candidates mark').allTextContents(), ['SQL', 'sQl']);
  });

  scenario('reset is deliberate, blank input recovers, and reload keeps the saved draft until reset', async page => {
    await notes(page).fill('Only in this tab');
    await showSources(page);
    await page.getByRole('button', { name: 'Start blank' }).click();
    let dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Keep draft' }).click();
    assert.equal(await notes(page).inputValue(), 'Only in this tab');
    await page.getByRole('button', { name: 'Start blank' }).click();
    dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Discard draft' }).click();
    assert.equal(await requirements(page).inputValue(), '');
    assert.equal(await resume(page).inputValue(), '');
    await requirements(page).fill(' \n \n');
    assert.equal(await page.locator('#queue-list button').count(), 0);
    await requirements(page).fill('Synthetic private draft');
    assert.equal(await active(page).innerText(), 'Synthetic private draft');
    await page.reload();
    await page.getByRole('link', { name: 'Interview prep', exact: true }).click();
    assert.equal(await active(page).innerText(), 'Synthetic private draft');
    assert.equal(await notes(page).inputValue(), '');
    await showSources(page);
    await page.getByRole('button', { name: 'Reload sample' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Discard draft' }).click();
    assert.equal(await active(page).innerText(), 'SQL reporting');
    await page.reload();
    await page.getByRole('link', { name: 'Interview prep', exact: true }).click();
    assert.equal(await active(page).innerText(), 'SQL reporting');
    assert.equal(await notes(page).inputValue(), '');
    assert.deepEqual(await page.evaluate(() => [localStorage.length, sessionStorage.length]), [0, 0]);
  });

  scenario('download failure can be retried with notes intact', async page => {
    await notes(page).fill('Retry this answer');
    await showPacket(page);
    await page.evaluate(() => {
      const makeURL = URL.createObjectURL;
      URL.createObjectURL = () => {
        URL.createObjectURL = makeURL;
        throw new Error('Synthetic download failure');
      };
    });
    await page.getByRole('button', { name: 'Download text' }).click();
    assert.match(await page.getByRole('alert').innerText(), /could not be downloaded/);
    assert.match(await download(page), /Retry this answer/);
    assert.equal(await page.getByRole('alert').isVisible(), false);
  });

  scenario('theme toggle cycles system, light and dark and saves only an explicit choice', async page => {
    const toggle = page.getByRole('button', { name: /^Colour theme/ });
    const theme = () => page.evaluate(() => document.documentElement.dataset.theme ?? 'system');
    const saved = () => page.evaluate(() => localStorage.getItem('skillbridge-theme'));
    const canvas = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    assert.equal(await theme(), 'system');
    assert.equal(await canvas(), 'rgb(236, 241, 239)');
    await toggle.click();
    assert.equal(await theme(), 'light');
    await toggle.click();
    assert.equal(await theme(), 'dark');
    assert.equal(await saved(), 'dark');
    assert.equal(await canvas(), 'rgb(15, 27, 25)');
    await page.reload();
    assert.equal(await theme(), 'dark');
    assert.match(await toggle.innerText(), /Dark/);
    await toggle.click();
    assert.equal(await theme(), 'system');
    assert.equal(await saved(), null);
    assert.equal(await canvas(), 'rgb(236, 241, 239)');
  }, { colorScheme: 'light' }, true);

  scenario('dark system preference switches the workspace palette', async page => {
    assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(15, 27, 25)');
    assert.equal(await page.evaluate(() => localStorage.length), 0);
  }, { colorScheme: 'dark' }, true);

  scenario('direct root, legacy assets, narrow layout and reduced motion', async page => {
    assert.equal(await page.getByRole('link', { name: 'Back to Lab' }).getAttribute('href'), 'https://saake.dev/lab/');
    assert.equal((await page.goto(host.root)).status(), 200);
    await page.getByRole('link', { name: 'Interview prep', exact: true }).click();
    assert.equal(await active(page).innerText(), 'SQL reporting');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    const still = await sourceTab(page).evaluate(node => getComputedStyle(node).transitionDuration);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const normal = await sourceTab(page).evaluate(node => getComputedStyle(node).transitionDuration);
    assert.ok(parseFloat(still) < 0.01 && parseFloat(normal) > 0.1);
    await page.getByRole('link', { name: 'Rehearse', exact: true }).click();
    assert.equal(await page.locator('#rehearse-title').evaluate(node => document.activeElement === node), true);
    await loadSources(page, 'AnExtremelyLongSyntheticRequirement'.repeat(15), 'A synthetic excerpt');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  }, { viewport: { width: 320, height: 760 }, reducedMotion: 'reduce' });
}
