const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { readFile } = require('node:fs/promises');
const path = require('node:path');
const { before, after, test } = require('node:test');
const { chromium } = require('playwright-core');

const application = path.resolve(__dirname, '..');
const prefix = '/lab/skillbridge/';
const assets = new Map(['/', prefix].flatMap(base => [
  [base, ['index.html', 'text/html']],
  [base + 'index.html', ['index.html', 'text/html']],
  [base + 'style.css', ['style.css', 'text/css']],
  [base + 'app.js', ['app.js', 'text/javascript']],
]));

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
      const content = await readFile(path.join(application, name));
      response.writeHead(200, {
        'Content-Type': contentType + '; charset=utf-8',
        'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; connect-src 'none'; base-uri 'none'; object-src 'none'",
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
      page.setDefaultTimeout(3500);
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
        await exercise(page);
        assert.deepEqual(faults, []);
        assert.deepEqual(external, []);
        assert.equal(host.requests.slice(start).includes('/favicon.ico'), false);
      } finally {
        await page.close();
      }
    });
  }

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
    await quote(page, lead).waitFor({ state: 'visible' });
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
    const text = await download(page);
    assert.match(text, /SQL reporting[\s\S]*Maintained SQL reporting queries and documented reconciliation steps\./);
    assert.ok(text.includes(own));
    assert.match(text, /Stakeholder interviews[\s\S]*Gap[\s\S]*I have gathered written feedback\./);
    assert.doesNotMatch(text, /Built a SQL reporting dashboard/);
    assert.equal(await page.locator('#packet-body').getByText(own).count(), 1);
    assert.equal(await page.locator('#packet-body draft').count(), 0);
    await page.emulateMedia({ media: 'print' });
    assert.equal(await page.locator('#packet-body').isVisible(), true);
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
    assert.equal(await page.locator('#active-status').innerText(), 'Ready');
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

  scenario('reset is deliberate, blank input recovers, and reload discards memory', async page => {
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

  scenario('direct root, legacy assets, narrow layout and slower motion', async page => {
    assert.equal(await page.getByRole('link', { name: 'Back to Lab' }).getAttribute('href'), 'https://saake.dev/lab/');
    assert.equal((await page.goto(host.root)).status(), 200);
    assert.equal(await active(page).innerText(), 'SQL reporting');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    const slow = await sourceTab(page).evaluate(node => getComputedStyle(node).transitionDuration);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const normal = await sourceTab(page).evaluate(node => getComputedStyle(node).transitionDuration);
    assert.ok(parseFloat(slow) > parseFloat(normal));
    await page.getByRole('link', { name: 'Rehearse', exact: true }).click();
    assert.equal(await page.locator('#rehearse-title').evaluate(node => document.activeElement === node), true);
    await loadSources(page, 'AnExtremelyLongSyntheticRequirement'.repeat(15), 'A synthetic excerpt');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  }, { viewport: { width: 320, height: 760 }, reducedMotion: 'reduce' });
}
