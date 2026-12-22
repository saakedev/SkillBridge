// The portfolio composer: choosing, arranging and writing, the live preview, and
// what ends up in the link. The visitor page has its own suite.
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { suite, until } = require('./lib/harness.js');

const { scenario } = suite();
const cors = { 'access-control-allow-origin': '*' };
const account = 'fixture-maker';
const goal = 'Synthetic private goal';
const storageKey = 'skillbridge-portfolio-v1';

const repository = (name, extra = {}) => ({
  name, full_name: account + '/' + name, owner: { login: account }, private: false, fork: false, visibility: 'public',
  language: 'JavaScript', topics: [], description: null, homepage: '', stargazers_count: 0, license: { spdx_id: 'MIT' },
  pushed_at: '2026-03-01T00:00:00Z', ...extra,
});
const samples = [
  repository('notes-app', { topics: ['react'], description: 'Notes that sync', pushed_at: '2026-02-01T00:00:00Z' }),
  repository('zebra-api', { language: 'Go', pushed_at: '2026-09-01T00:00:00Z' }),
  repository('design-tokens', { language: 'CSS', pushed_at: '2026-05-01T00:00:00Z' }),
  repository('app-shell', { language: 'TypeScript', topics: ['react'], pushed_at: '2026-01-01T00:00:00Z' }),
  repository('alpha-cli', { language: 'Go', topics: ['offline'], pushed_at: '2026-08-01T00:00:00Z' }),
  repository('dotfiles', { language: 'Shell', pushed_at: '2026-04-01T00:00:00Z' }),
  repository('lab', { language: null, pushed_at: '2026-06-01T00:00:00Z' }),
];

function github(page, repos = samples) {
  const api = { status: 200, repos, requests: [] };
  api.ready = page.context().route('https://api.github.com/users/**', route => {
    api.requests.push(route.request().url());
    return route.fulfill({ status: api.status, headers: cors, json: api.status === 200 ? api.repos : {} });
  });
  return api;
}

const include = (page, name) => page.getByRole('checkbox', { name: 'Include ' + name, exact: true });
const chosen = page => page.locator('#portfolio-projects h3').allTextContents();
const listed = page => page.locator('#repos-list .repos-name').allTextContents();
const note = (page, name) => page.locator('#showcase').getByLabel('What you did and why it matters in ' + name, { exact: true });
const preview = page => page.getByRole('region', { name: 'Preview', exact: true });
const saved = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)), storageKey);
const shares = page => page.evaluate(() => {
  document.querySelector('#share-create').click();
  const { hash } = new URL(document.querySelector('#share-url').value);
  return { hash, ...window.SkillBridgePortfolioCodec.decode(hash) };
});

// A saved plan with an account, and its repositories fetched.
async function begin(page, host, profile = {}) {
  await page.goto(host.url);
  await page.evaluate(plan => localStorage.setItem('skillbridge-career-v2:initial', JSON.stringify(plan)),
    { profile: { role: 'frontend', hours: 5, goal, username: account, ...profile } });
  await page.goto(host.url + '#/portfolio');
  await page.reload();
  if (profile.username === '') return;
  await page.getByRole('button', { name: 'Fetch from GitHub' }).click();
  await include(page, 'notes-app').waitFor();
}

scenario('someone without a plan can fetch their repositories right here', async (page, host) => {
  const api = github(page);
  await api.ready;
  await page.goto(host.url + '#/portfolio');
  await preview(page).getByText('Your first project').waitFor();
  assert.equal(await page.locator('#portfolio-share').isVisible(), false, 'there is nothing to share yet');
  const field = page.locator('#showcase').getByLabel('GitHub account');
  await field.fill('not a name');
  await page.locator('#showcase').getByLabel('Role you are aiming for').selectOption('frontend');
  await page.getByRole('button', { name: 'Fetch from GitHub' }).click();
  assert.match(await field.evaluate(input => input.validationMessage), /GitHub username/);
  assert.deepEqual(api.requests, [], 'nothing is sent before a valid name and a click');
  await field.fill(' Fixture-Maker ');
  await page.getByRole('button', { name: 'Fetch from GitHub' }).click();
  await include(page, 'notes-app').waitFor();
  assert.equal(api.requests.length, 1);
  assert.match(api.requests[0], /\/users\/fixture-maker\/repos\?/);
  assert.equal(await field.isVisible(), false);
  assert.equal(await page.locator('#repos-title').evaluate(node => node === document.activeElement), true);
  assert.deepEqual(await chosen(page), ['notes-app', 'app-shell', 'design-tokens'], 'the projects that fit the role are suggested');
  await page.getByRole('link', { name: 'Career plan', exact: true }).click();
  assert.equal(await page.locator('#github-user').inputValue(), account);
  assert.equal(await page.locator('#target-role').inputValue(), 'frontend');
});

scenario('adding an account to a plan keeps the progress made without one', async (page, host) => {
  const api = github(page);
  await api.ready;
  await begin(page, host, { username: '' });
  await page.evaluate(() => {
    const key = 'skillbridge-career-v2:initial';
    localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)), progress: { 'frontend:': ['css'] } }));
  });
  await page.reload();
  assert.equal(await page.locator('#showcase').getByLabel('Role you are aiming for').isVisible(), false);
  await page.locator('#showcase').getByLabel('GitHub account').fill(account);
  api.status = 404;
  await page.getByRole('button', { name: 'Fetch from GitHub' }).click();
  await page.locator('#repos-status', { hasText: 'not found: @' + account }).waitFor();
  api.status = 429;
  await page.getByRole('button', { name: 'Fetch from GitHub' }).click();
  await page.locator('#repos-status', { hasText: /was not found last time|limiting/ }).waitFor();
  assert.equal(await page.locator('#showcase').getByLabel('GitHub account').inputValue(), account, 'the form stays for another try');
  api.status = 200;
  await page.getByRole('button', { name: 'Fetch from GitHub' }).click();
  await include(page, 'notes-app').waitFor();
  const plan = await page.evaluate(() => JSON.parse(localStorage.getItem('skillbridge-career-v2:initial')));
  assert.deepEqual(plan.progress['frontend:' + account], ['css']);
  assert.equal(plan.profile.goal, goal);
  api.repos = [];
  await page.getByRole('button', { name: 'Fetch again' }).click();
  await page.locator('#repos-status', { hasText: 'no public repositories to choose from' }).waitFor();
});

scenario('repositories added by hand work without a plan or an account', async (page, host) => {
  await page.goto(host.url + '#/portfolio');
  const field = page.locator('#showcase').getByLabel('Add a public repository by address');
  const add = async value => {
    await field.fill(value);
    await page.getByRole('button', { name: 'Add', exact: true }).click();
  };
  for (const bad of ['', 'just-a-name', '../etc', 'a/..', 'https://example.org/a/b', 'a/b c', '<script>/x']) {
    await add(bad);
    await page.locator('#repos-add-error', { hasText: 'owner/name' }).waitFor();
    assert.equal(await field.getAttribute('aria-invalid'), 'true');
  }
  assert.equal(await page.evaluate(key => localStorage.getItem(key), storageKey), null);
  await add('fixture-org/toolkit');
  await page.locator('#portfolio-projects').getByRole('link', { name: 'fixture-org/toolkit' }).waitFor();
  await add('https://github.com/Other-Org/Site.git');
  await add('github.com/third-org/deep/tree/main/src?tab=readme');
  await until(page, () => document.querySelectorAll('#portfolio-projects > li').length === 3);
  await add('FIXTURE-ORG/Toolkit');
  await page.locator('#repos-add-error', { hasText: 'already on your page' }).waitFor();
  assert.deepEqual((await saved(page)).added.map(item => item.ref), ['fixture-org/toolkit', 'Other-Org/Site', 'third-org/deep']);
  assert.equal((await shares(page)).hash, '#portfolio-v1=fixture-org/toolkit,Other-Org/Site,third-org/deep');

  await page.reload();
  await page.getByRole('button', { name: 'Delete Other-Org/Site' }).click();
  assert.deepEqual(await chosen(page), ['fixture-org/toolkit', 'third-org/deep']);
  await page.getByRole('button', { name: 'Undo' }).click();
  await until(page, () => document.querySelectorAll('#portfolio-projects > li').length === 3);
  assert.deepEqual(await chosen(page), ['fixture-org/toolkit', 'Other-Org/Site', 'third-org/deep']);
  await include(page, 'third-org/deep').uncheck();
  assert.deepEqual(await chosen(page), ['fixture-org/toolkit', 'Other-Org/Site']);
  assert.equal(await include(page, 'third-org/deep').isChecked(), false, 'it stays in the list for later');
});

scenario('the repository list can be searched, filtered and sorted', async (page, host) => {
  await github(page).ready;
  await begin(page, host);
  assert.equal((await listed(page)).length, 6);
  assert.deepEqual((await listed(page)).slice(0, 2), ['notes-app', 'app-shell'], 'two skills of the role each');
  const row = page.locator('#repos-list li').first();
  assert.match(await row.innerText(), /JavaScript\s+Pushed 1 Feb 2026\s+Fits your plan: JavaScript, React/);
  assert.doesNotMatch(await page.locator('#showcase').innerText(), /·/);
  await page.getByRole('button', { name: 'Show all 7' }).click();
  assert.equal(await include(page, 'lab').evaluate(node => node === document.activeElement), true);

  await page.locator('#showcase').getByLabel('Sort by').selectOption('Last push');
  assert.deepEqual((await listed(page)).slice(0, 3), ['zebra-api', 'alpha-cli', 'lab']);
  await page.locator('#showcase').getByLabel('Sort by').selectOption('Name');
  assert.deepEqual((await listed(page)).slice(0, 3), ['alpha-cli', 'app-shell', 'design-tokens']);
  await page.locator('#showcase').getByLabel('Language').selectOption('Go');
  assert.deepEqual(await listed(page), ['alpha-cli', 'zebra-api']);
  await page.locator('#showcase').getByLabel('Search repositories').fill('OFFLINE');
  assert.deepEqual(await listed(page), ['alpha-cli']);
  await page.locator('#showcase').getByLabel('Search repositories').fill('nothing like this');
  await page.getByText('No repository matches.').waitFor();
  assert.deepEqual(await chosen(page), ['notes-app', 'app-shell', 'design-tokens'], 'filters do not change the page');
});

scenario('projects are arranged with buttons that keep the focus, and the order reaches the link', async (page, host) => {
  await github(page).ready;
  await begin(page, host);
  await page.getByRole('button', { name: 'Move design-tokens up' }).press('Enter');
  assert.deepEqual(await chosen(page), ['notes-app', 'design-tokens', 'app-shell']);
  assert.match(await page.locator('#announcement').textContent(), /design-tokens is now 2 of 3/);
  await page.keyboard.press('Enter');
  assert.deepEqual(await chosen(page), ['design-tokens', 'notes-app', 'app-shell']);
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Move design-tokens down',
    'at the top the other arrow takes over');
  assert.equal(await page.getByRole('button', { name: 'Move design-tokens up' }).isDisabled(), true);
  assert.deepEqual(await preview(page).getByRole('heading', { level: 4 }).allTextContents(), ['design-tokens', 'notes-app', 'app-shell']);
  const link = '#portfolio-v1=' + ['design-tokens', 'notes-app', 'app-shell'].map(name => account + '/' + name).join(',');
  assert.equal((await shares(page)).hash, link);

  await note(page, 'notes-app').fill('Kept through an undo.');
  await page.getByRole('button', { name: 'Take notes-app off the page' }).click();
  assert.deepEqual(await chosen(page), ['design-tokens', 'app-shell']);
  await page.getByRole('button', { name: 'Undo' }).click();
  await note(page, 'notes-app').waitFor();
  assert.deepEqual(await chosen(page), ['design-tokens', 'notes-app', 'app-shell']);
  assert.equal(await note(page, 'notes-app').inputValue(), 'Kept through an undo.');
  await include(page, 'zebra-api').check();
  await page.locator('#portfolio-projects').getByRole('link', { name: 'zebra-api' }).waitFor();
  await page.reload();
  assert.deepEqual(await chosen(page), ['design-tokens', 'notes-app', 'app-shell', 'zebra-api'], 'new projects go last');
});

scenario('the page is written next to a live preview and packed into one link', async (page, host) => {
  await github(page).ready;
  await begin(page, host);
  await preview(page).getByRole('heading', { name: 'Project portfolio' }).waitFor();
  await preview(page).getByText('3 public projects from ' + account + ' on GitHub').waitFor();
  assert.match(await page.locator('#portfolio-next').innerText(), /notes-app/);
  await page.getByRole('button', { name: 'Write the note' }).click();
  await page.keyboard.type('Made <b>search</b> work offline.');
  assert.equal(await note(page, 'notes-app').inputValue(), 'Made <b>search</b> work offline.');
  await preview(page).getByText('Made <b>search</b> work offline.', { exact: true }).waitFor();
  await page.locator('#portfolio-note-0-count', { hasText: '32 of 160' }).waitFor();
  await page.locator('#showcase').getByLabel('Display name').fill('Zoë Example');
  await page.locator('#showcase').getByLabel('One-line headline').fill('Frontend developer');
  await page.locator('#showcase').getByLabel('Short introduction').fill('First line.\nSecond\u202e line.');
  await page.locator('#showcase').getByLabel('Link 1').fill('zoe.example.dev');
  await page.locator('#showcase').getByLabel('Link 2').fill('http://old.example.org');
  await page.locator('#showcase').getByLabel('Link 2').blur();
  assert.equal(await page.locator('#showcase').getByLabel('Link 1').inputValue(), 'https://zoe.example.dev');
  await page.getByText('left off the page until').waitFor();
  assert.equal(await page.locator('#showcase').getByLabel('Link 2').getAttribute('aria-invalid'), 'true');
  await preview(page).getByRole('heading', { name: 'Zoë Example', level: 3 }).waitFor();
  assert.equal(await preview(page).locator('b, img, script').count(), 0);
  assert.equal(await preview(page).locator('.folio-contact a').count(), 1);
  assert.match(await page.locator('#share-terms').textContent(), /Everything you typed is inside the link. Anyone who has the link can read it/);
  assert.match(await page.locator('#share-room-text').textContent(), /^3,\d{3} characters left/);

  const { data, version } = await shares(page);
  assert.equal(version, 'v2');
  assert.deepEqual(data, { n: 'Zoë Example', h: 'Frontend developer', a: 'First line. Second line.', l: ['https://zoe.example.dev/'],
    r: [[account + '/notes-app', 'Made <b>search</b> work offline.'], [account + '/app-shell', ''], [account + '/design-tokens', '']] });
  assert.doesNotMatch(JSON.stringify(data) + await preview(page).innerText(), new RegExp(goal));

  await page.locator('#showcase').getByLabel('One-line headline').fill('Frontend engineer');
  assert.equal(await page.locator('#share-url').isVisible(), false, 'an old link is not offered for a changed page');
  await page.locator('#share-feedback', { hasText: 'Links you already sent keep the old one' }).waitFor();

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download as text' }).click();
  const text = await readFile(await (await download).path(), 'utf8');
  assert.match(text, /^Zoë Example\nFrontend engineer\n[\s\S]*notes-app\nMade <b>search<\/b> work offline\.\nNotes that sync\nMain language: JavaScript\. Last push: 1 Feb 2026\. Licence: MIT\.\nhttps:\/\/github\.com\/fixture-maker\/notes-app/);
  assert.doesNotMatch(text, new RegExp(goal));

  await page.reload();
  assert.equal(await page.locator('#showcase').getByLabel('Display name').inputValue(), 'Zoë Example');
  assert.equal(await page.locator('#showcase').getByLabel('Link 2').inputValue(), 'http://old.example.org', 'what was typed is kept for correction');
  assert.equal(await note(page, 'notes-app').inputValue(), 'Made <b>search</b> work offline.');
});

scenario('a page holds twelve projects and says when it is full', async (page, host) => {
  await github(page, Array.from({ length: 14 }, (_, index) => repository('project-' + String(index).padStart(2, '0')))).ready;
  await page.goto(host.url);
  await page.evaluate(({ account }) => localStorage.setItem('skillbridge-career-v2:initial', JSON.stringify({
    profile: { role: 'frontend', hours: 5, goal: '', username: account },
    selections: { ['frontend:' + account]: Array.from({ length: 11 }, (_, index) => 'project-' + String(index).padStart(2, '0')) },
  })), { account });
  await page.goto(host.url + '#/portfolio');
  await page.reload();
  await page.getByRole('button', { name: 'Fetch from GitHub' }).click();
  await page.getByRole('button', { name: 'Show all 14' }).click();
  await include(page, 'project-11').check();
  await page.getByText('Your page is full at 12 projects.').waitFor();
  assert.equal(await include(page, 'project-12').isDisabled(), true);
  await page.locator('#showcase').getByLabel('Add a public repository by address').fill('other/one');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.locator('#repos-add-error', { hasText: 'up to 12' }).waitFor();
  assert.equal((await shares(page)).data.r.length, 12);
  await include(page, 'project-00').uncheck();
  await until(page, () => !document.querySelector('[aria-label="Include project-12"]').disabled);
});

scenario('a page that is too long for one link says so and keeps everything typed', async (page, host) => {
  await page.goto(host.url);
  await page.evaluate(key => {
    const refs = Array.from({ length: 12 }, (_, index) => 'fixture-organisation/a-long-repository-name-' + index);
    localStorage.setItem(key, JSON.stringify({ version: 1, name: 'Zoë', headline: 'Developer '.repeat(12), about: 'About. '.repeat(50), added: refs.map(ref => ({ ref, on: true })),
      notes: Object.fromEntries(refs.map(ref => [ref, 'A note that uses all the room it has. '.repeat(4)])) }));
  }, storageKey);
  await page.goto(host.url + '#/portfolio');
  await page.reload();
  await page.locator('#share-status', { hasText: 'too long for one link' }).waitFor();
  assert.equal(await page.locator('#share-create').isDisabled(), true);
  assert.match(await page.locator('#share-terms').textContent(), /Everything you typed/);
  assert.equal(await preview(page).locator('.folio-project').count(), 12);
  for (const index of [0, 1, 2, 3]) await page.locator('#portfolio-note-' + index).fill('Short.');
  await page.locator('#share-create:enabled').waitFor();
  assert.match(await page.locator('#share-room-text').textContent(), /characters left in the link. Some chat apps cut long links/);
});

scenario('two open tabs stay in step without disturbing what is being typed', async (page, host) => {
  await github(page).ready;
  await begin(page, host);
  const other = await page.context().newPage();
  await other.goto(host.url + '#/portfolio');
  await other.locator('#showcase').getByLabel('Display name').click();
  await other.locator('#showcase').getByLabel('Display name').pressSequentially('Zo');
  await page.locator('#showcase').getByLabel('One-line headline').fill('Written in the first tab');
  await note(page, 'notes-app').fill('A note from the first tab.');
  await until(other, () => document.querySelector('#portfolio-headline').value === 'Written in the first tab');
  await until(other, () => document.querySelector('#portfolio-note-0').value === 'A note from the first tab.');
  await other.locator('#showcase').getByLabel('Display name').pressSequentially('ë');
  await until(page, () => document.querySelector('#portfolio-name').value === 'Zoë');
  const state = await saved(page);
  assert.equal(state.name, 'Zoë');
  assert.equal(state.headline, 'Written in the first tab');
  await page.getByRole('button', { name: 'Move notes-app down' }).click();
  await until(other, () => document.querySelector('#portfolio-projects h3').textContent === 'app-shell');
});

scenario('damaged or hostile saved text is reduced to what the page can hold', async (page, host) => {
  await page.goto(host.url);
  await page.evaluate(key => localStorage.setItem(key, JSON.stringify({ version: 1, name: { x: 1 }, headline: 'x'.repeat(500), links: 'none',
    added: [{ ref: '../../etc' }, { ref: 'a/b', on: true }, { ref: 'A/B', on: true }, null, 'c/d'], notes: { 'a/b': 'Fine\u202e', '__proto__/x': 'no' }, order: [5, 'a/b'] })), storageKey);
  await page.goto(host.url + '#/portfolio');
  await page.reload();
  assert.deepEqual(await chosen(page), ['a/b']);
  assert.equal(await page.locator('#showcase').getByLabel('Display name').inputValue(), '');
  assert.equal((await page.locator('#showcase').getByLabel('One-line headline').inputValue()).length, 120);
  assert.deepEqual((await shares(page)).data.r, [['a/b', 'Fine']]);
  await page.evaluate(key => localStorage.setItem(key, '{broken'), storageKey);
  await page.reload();
  await page.locator('#portfolio-problem', { hasText: 'could not be read' }).waitFor();
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new Error('Synthetic quota'); }; });
  await page.locator('#showcase').getByLabel('Display name').fill('Still here');
  await page.locator('#portfolio-problem', { hasText: 'could not save' }).waitFor();
  await preview(page).getByRole('heading', { name: 'Still here' }).waitFor();
});

scenario('the preview reads GitHub only when asked and names what it cannot find', async (page, host) => {
  await github(page).ready;
  const seen = [];
  await page.route('https://api.github.com/repos/**', route => {
    const ref = new URL(route.request().url()).pathname.slice('/repos/'.length);
    seen.push(ref);
    if (ref.startsWith('typo/')) return route.fulfill({ status: 404, headers: cors, json: {} });
    if (ref.endsWith('/languages')) return route.fulfill({ headers: cors, json: { JavaScript: 60, CSS: 40 } });
    return route.fulfill({ headers: cors, json: { ...samples.find(repo => repo.full_name === ref), description: 'Fresh from GitHub' } });
  });
  await begin(page, host);
  await preview(page).getByText('Notes that sync').waitFor();
  assert.match(await page.locator('#portfolio-preview-note').textContent(), /^Details are from \d+ \w+ 20\d\d/);
  await page.locator('#showcase').getByLabel('Add a public repository by address').fill('typo/toolkti');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await preview(page).getByText('Details load from GitHub when the page opens.').waitFor();
  assert.deepEqual(seen, []);
  await page.getByRole('button', { name: 'Load details from GitHub' }).click();
  await page.locator('#portfolio-preview-note', { hasText: 'Not found on GitHub as a public repository: typo/toolkti' }).waitFor();
  assert.equal(seen.length, 7);
  await preview(page).getByText('JavaScript 60%').first().waitFor();
  await page.locator('#showcase').getByLabel('Display name').fill('Zoë');
  assert.equal(await preview(page).getByText('Fresh from GitHub').count(), 3, 'typing keeps what was loaded');
  assert.equal(seen.length, 7);
});

scenario('name, headline and links can be copied from the résumé', async (page, host) => {
  await page.goto(host.url + '#/portfolio');
  await page.evaluate(() => {
    window.SkillBridgeResume = { ...window.SkillBridgeResume, load: () => ({ ok: true, found: true, model: { basics: { name: 'Zoë Example', headline: 'Developer', email: 'zoe@example.org',
      phone: '555', links: [{ url: 'https://zoe.example.dev' }, { url: 'http://plain.example.org' }] } } }) };
    window.dispatchEvent(new Event('skillbridge:resume-change'));
  });
  await page.getByRole('button', { name: 'Copy from my résumé' }).click();
  assert.equal(await page.locator('#showcase').getByLabel('Display name').inputValue(), 'Zoë Example');
  const state = await saved(page);
  assert.deepEqual([state.name, state.headline, state.links], ['Zoë Example', 'Developer', ['https://zoe.example.dev/']]);
  assert.doesNotMatch(JSON.stringify(state), /555|@example/, 'contact details stay in the résumé');
  assert.equal(await page.getByRole('button', { name: 'Copy from my résumé' }).isVisible(), false);
});

scenario('on a phone, editing and the preview take turns', async (page, host) => {
  await github(page).ready;
  await begin(page, host);
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  assert.equal(await preview(page).isVisible(), false);
  assert.equal(await fits(), true);
  for (const box of await page.locator('#showcase :is(button, input, select, textarea):visible').evaluateAll(all =>
    all.filter(node => node.type !== 'checkbox').map(node => [node.textContent || node.id, node.getBoundingClientRect().height]))) {
    assert.ok(box[1] >= 44, box[0] + ' is ' + box[1] + 'px tall');
  }
  await page.locator('#showcase').getByLabel('Display name').fill('A-name-without-any-space-that-is-as-long-as-the-field-allows');
  await page.getByRole('button', { name: 'Preview and share' }).click();
  await preview(page).waitFor();
  assert.equal(await page.locator('#portfolio-projects').isVisible(), false);
  await page.getByRole('button', { name: 'Create public link' }).click();
  await page.locator('#showcase').getByLabel('Public portfolio link').waitFor();
  assert.equal(await fits(), true);
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  assert.equal(await page.locator('#showcase').getByLabel('Display name').isVisible(), true);
}, { viewport: { width: 320, height: 640 } });
