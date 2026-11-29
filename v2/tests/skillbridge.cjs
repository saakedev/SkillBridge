const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { readFile } = require('node:fs/promises');
const path = require('node:path');
const { before, after, test } = require('node:test');
const { chromium } = require('playwright-core');

const application = path.resolve(__dirname, '..');
const prefix = '/lab/skillbridge/';
const labFixture = '<title>Lab</title>' +
  '<link rel="icon" href="data:image/svg+xml,%3Csvg%20xmlns=\'http://www.w3.org/2000/svg\'%20width=\'1\'%20height=\'1\'/%3E">';
const assets = new Map([
  [prefix, ['index.html', 'text/html']],
  [prefix + 'index.html', ['index.html', 'text/html']],
  [prefix + 'style.css', ['style.css', 'text/css']],
  [prefix + 'app.js', ['app.js', 'text/javascript']],
  ['/lab/', [null, 'text/html']],
]);

async function serve() {
  const requests = [];
  const server = createServer(async (request, response) => {
    requests.push(request.url);
    const asset = assets.get(request.url);
    if (!asset) {
      response.writeHead(404).end();
      return;
    }
    const [name, contentType] = asset;
    try {
      const content = name ? await readFile(path.join(application, name)) : labFixture;
      response.writeHead(200, {
        'Content-Type': contentType + '; charset=utf-8',
        'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; connect-src 'none'; base-uri 'none'; object-src 'none'",
      }).end(content);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return { server, requests, url: 'http://127.0.0.1:' + server.address().port + prefix };
}

async function launch() {
  const chrome = process.env.CHROME_PATH
    ? { executablePath: process.env.CHROME_PATH }
    : { channel: 'chrome' };
  return chromium.launch({ ...chrome, headless: true });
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

  function scenario(name, exercise, options = {}) {
    test(name, async () => {
      const page = await browser.newPage(options);
      page.setDefaultTimeout(3000);
      const faults = [];
      page.on('pageerror', error => faults.push(error.message));
      page.on('console', message => {
        if (message.type() === 'error') faults.push(message.text());
      });
      try {
        const response = await page.goto(host.url);
        assert.equal(response.status(), 200, 'Evidence sheet must load at /lab/skillbridge/');
        await exercise(page);
        assert.deepEqual(faults, []);
      } finally {
        await page.close();
      }
    });
  }

  const requirements = page => page.getByLabel('Job requirements');
  const resume = page => page.getByLabel('Résumé excerpts');
  const row = (page, title) => page.locator('.evidence-row').filter({
    has: page.locator('.requirement').getByText(title, { exact: true }),
  });
  const candidate = (sheetRow, text) => sheetRow.locator('.candidate').filter({ hasText: text });

  async function open(sheetRow) {
    if (await sheetRow.getAttribute('open') === null) await sheetRow.locator('summary').first().click();
    await sheetRow.locator('.row-body > :first-child').first().waitFor({ state: 'visible' });
  }

  async function download(page) {
    const pending = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download prep sheet' }).click();
    const file = await pending;
    assert.equal(file.suggestedFilename(), 'skillbridge-prep-sheet.txt');
    return readFile(await file.path(), 'utf8');
  }

  scenario('example: offers competing quotes and attaches by keyboard', async page => {
    const sql = row(page, 'SQL reporting');
    const first = 'Built a SQL reporting dashboard for weekly order reviews.';
    const second = 'Maintained SQL reporting queries and documented reconciliation steps.';
    assert.deepEqual(await sql.locator('blockquote').allTextContents(), [first, second]);

    const attach = candidate(sql, first).getByRole('button', { name: 'Attach' });
    await sql.locator('summary').first().focus();
    await page.keyboard.press('Tab');
    assert.equal(await attach.evaluate(node => document.activeElement === node), true);
    await page.keyboard.press('Enter');
    assert.match(await sql.locator('summary').first().innerText(), /Attached/);
    assert.equal(await page.locator('blockquote:focus').textContent(), first);
    assert.equal(await candidate(sql, second).getByRole('button', { name: 'Use this instead' }).count(), 1);
    const favicon = page.locator('link[rel="icon"]');
    assert.match(await favicon.getAttribute('href'), /^data:image\/svg\+xml,/);
    assert.equal(await favicon.evaluate(async link => {
      const image = new Image();
      image.src = link.href;
      await image.decode();
      return image.naturalWidth > 0 && image.naturalHeight > 0;
    }), true);
    assert.deepEqual([...host.requests].sort(), [prefix, prefix + 'app.js', prefix + 'style.css']);
  });

  scenario('change a decision, export paired quotes and gaps, then remove it', async page => {
    const sql = row(page, 'SQL reporting');
    await candidate(sql, 'weekly order reviews').getByRole('button', { name: 'Attach' }).click();
    await candidate(sql, 'documented reconciliation steps').getByRole('button', { name: 'Use this instead' }).click();
    const sheet = await download(page);
    assert.match(sheet, /SQL reporting\r?\n[\s\S]*Maintained SQL reporting queries and documented reconciliation steps\./);
    assert.match(sheet, /Unanswered requirements[\s\S]*Stakeholder interviews/);
    assert.doesNotMatch(sheet, /weekly order reviews/);
    await sql.getByRole('button', { name: 'Remove attachment' }).click();
    assert.match(await sql.locator('summary').first().innerText(), /Gap/);
    assert.doesNotMatch(await download(page), /documented reconciliation steps/);
  });

  scenario('exact decisions survive reordering, stale evidence is invalidated, and other passages can be chosen', async page => {
    const sql = row(page, 'SQL reporting');
    await candidate(sql, 'weekly order reviews').getByRole('button', { name: 'Attach' }).click();
    const original = await resume(page).inputValue();
    await resume(page).fill(original.split('\n\n').reverse().join('\n\n'));
    const previousRequirements = await requirements(page).inputValue();
    await requirements(page).fill(previousRequirements.split('\n').reverse().join('\n'));
    assert.match(await sql.locator('summary').first().innerText(), /Attached/);
    await resume(page).fill((await resume(page).inputValue()).replace('weekly order reviews', 'daily order reviews'));
    assert.match(await sql.locator('summary').first().innerText(), /Review needed/);
    assert.match(await sql.innerText(), /previous passage changed or was removed/i);
    assert.doesNotMatch(await download(page), /daily order reviews|weekly order reviews/);
    await resume(page).fill(original.split('\n\n').reverse().join('\n\n'));
    assert.match(await sql.locator('summary').first().innerText(), /Review needed/);
    assert.doesNotMatch(await download(page), /weekly order reviews/);
    await resume(page).fill((await resume(page).inputValue()).replace('weekly order reviews', 'daily order reviews'));

    const interviews = row(page, 'Stakeholder interviews');
    await open(interviews);
    await interviews.getByText('Browse all passages', { exact: false }).click();
    await candidate(interviews, 'daily order reviews').getByRole('button', { name: 'Attach' }).click();
    assert.match(await download(page), /Stakeholder interviews[\s\S]*daily order reviews/);
  });

  scenario('duplicate or edited requirements never inherit another row’s attachment', async page => {
    const sql = row(page, 'SQL reporting');
    await candidate(sql, 'weekly order reviews').getByRole('button', { name: 'Attach' }).click();
    await requirements(page).fill('SQL reporting\nSQL reporting\nData validation');
    assert.match(await sql.nth(0).locator('summary').first().innerText(), /Review needed/);
    assert.match(await sql.nth(1).locator('summary').first().innerText(), /Review needed/);
    assert.doesNotMatch(await download(page), /weekly order reviews/);
    await requirements(page).fill('SQL auditing\nData validation');
    const edited = row(page, 'SQL auditing');
    await open(edited);
    await edited.getByRole('button', { name: 'Leave a gap' }).click();
    await resume(page).fill('Built a SQL auditing tool.');
    assert.match(await edited.locator('summary').first().innerText(), /Gap/);
    assert.doesNotMatch(await download(page), /Built a SQL auditing tool/);
  });

  scenario('whole-token boundaries, exact punctuation, multiline matching, and literal pasted markup', async page => {
    await requirements(page).fill('SQL\nC++\n.NET\nNode.js\nSQL reporting\n!!!\n<em>draft</em>');
    await resume(page).fill('NoSQL, C++17, planet.NET, and NodeXjs.\n\nUsed C++, .NET, Node.js, and sQl\nreporting. !!! <em>draft</em>');
    for (const literal of ['SQL', 'C++', '.NET', 'Node.js', 'SQL reporting', '!!!', '<em>draft</em>']) {
      const item = row(page, literal);
      await open(item);
      assert.equal(await item.locator('.suggestions .candidate').count(), 1, literal);
      assert.match(await item.locator('.suggestions blockquote').innerText(), /Used C\+\+/);
    }
    assert.equal(await page.locator('.evidence-row em').count(), 0);
    assert.equal(await row(page, '<em>draft</em>').locator('mark').first().textContent(), '<em>draft</em>');

    await requirements(page).fill('reporting SQL\nSQL migration');
    const migration = row(page, 'SQL migration');
    await open(migration);
    assert.match(await migration.locator('.suggestions').innerText(), /Whole words/);
    assert.deepEqual(await migration.locator('.suggestions mark').allTextContents(), ['sQl']);
  });

  scenario('empty input, memory-only reload, relative back link, narrow layout and slower motion', async page => {
    const external = [];
    page.on('request', request => {
      if (new URL(request.url()).origin !== new URL(host.url).origin) external.push(request.url());
    });
    await page.reload();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.getByRole('link', { name: 'Go to the evidence sheet' }).click();
    assert.equal(await page.getByRole('heading', { name: 'Requirement by requirement' }).evaluate(
      node => document.activeElement === node
    ), true);
    const link = page.getByRole('link', { name: 'Back to Lab' });
    assert.equal(await link.getAttribute('href'), '../');
    assert.equal(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches), true);
    const slow = await page.getByRole('button', { name: 'Clear inputs' }).evaluate(node => getComputedStyle(node).transitionDuration);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const normal = await page.getByRole('button', { name: 'Clear inputs' }).evaluate(node => getComputedStyle(node).transitionDuration);
    assert.ok(parseFloat(slow) > parseFloat(normal));

    await page.getByRole('button', { name: 'Clear inputs' }).click();
    assert.equal(await requirements(page).inputValue(), '');
    assert.equal(await resume(page).inputValue(), '');
    assert.equal(await page.getByRole('button', { name: 'Download prep sheet' }).isEnabled(), false);
    await requirements(page).fill('  \n\n  ');
    assert.equal(await page.locator('.evidence-row').count(), 0);
    await requirements(page).fill('Synthetic private draft');
    assert.match(await page.locator('.evidence-row').innerText(), /Paste résumé excerpts/);
    assert.match(await download(page), /Unanswered requirements[\s\S]*Synthetic private draft/);
    await page.reload();
    assert.doesNotMatch(await requirements(page).inputValue(), /Synthetic private draft/);
    assert.deepEqual(await page.evaluate(() => [localStorage.length, sessionStorage.length]), [0, 0]);
    assert.deepEqual(external, []);
    await link.click();
    assert.equal(new URL(page.url()).pathname, '/lab/');
  }, { viewport: { width: 360, height: 800 }, reducedMotion: 'reduce' });

  scenario('a download error is reported and retry keeps the draft', async page => {
    await requirements(page).fill('A synthetic requirement');
    await page.evaluate(() => {
      const makeURL = URL.createObjectURL;
      URL.createObjectURL = () => {
        URL.createObjectURL = makeURL;
        throw new Error('Synthetic download failure');
      };
    });
    await page.getByRole('button', { name: 'Download prep sheet' }).click();
    assert.match(await page.getByRole('alert').innerText(), /could not be downloaded/);
    assert.match(await download(page), /A synthetic requirement/);
    assert.equal(await page.getByRole('alert').isVisible(), false);
  });
}
