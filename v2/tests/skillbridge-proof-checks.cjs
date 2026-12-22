const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { suite } = require('./lib/harness.js');

const { scenario } = suite();
const account = 'fixture-proof';
const cors = {
  'access-control-allow-origin': '*',
  'access-control-expose-headers': 'x-ratelimit-remaining, x-ratelimit-reset',
};

function listed(name, language, topics, pushed) {
  return { name, full_name: account + '/' + name, owner: { login: account }, private: false, fork: false,
    language, topics, pushed_at: pushed };
}

async function mockGitHub(page, options = {}) {
  const requests = [];
  await page.route('https://api.github.com/users/' + account + '/repos?*', route => route.fulfill({ headers: cors, json: [
    listed('service', 'JavaScript', ['nodejs'], '2026-11-01T00:00:00Z'),
    listed('reports', 'Python', [], '2026-10-01T00:00:00Z'),
  ] }));
  await page.route('https://api.github.com/repos/' + account + '/**', route => {
    const url = new URL(route.request().url());
    requests.push(url.pathname);
    const [, , , repo, part] = url.pathname.split('/');
    const headers = { ...cors, 'x-ratelimit-remaining': '40', 'x-ratelimit-reset': '1900000000' };
    if (repo === 'reports' && options.limitReports) {
      return route.fulfill({ status: 403, headers: { ...headers, 'x-ratelimit-remaining': '0' }, json: { message: 'API rate limit exceeded' } });
    }
    if (part === 'contents') {
      return route.fulfill({ headers, json: repo === 'service'
        ? [{ name: 'package.json', type: 'file' }, { name: 'Dockerfile', type: 'file' }, { name: 'openapi.yaml', type: 'file' }]
        : [{ name: 'tests', type: 'dir' }, { name: 'report.py', type: 'file' }] });
    }
    if (part === 'readme') {
      if (repo !== 'service') return route.fulfill({ status: 404, headers, json: { message: 'Not Found' } });
      const text = '# Service\n\nBuild with `docker build .` and poll the health check.\n\n`GET /items` lists items; bad input returns 422.';
      return route.fulfill({ headers, json: { path: 'README.md', encoding: 'base64', content: Buffer.from(text).toString('base64') } });
    }
    return route.fulfill({ headers, json: repo === 'service' ? { JavaScript: 4000, Dockerfile: 90 } : { Python: 2000 } });
  });
  return requests;
}

async function plan(page, host) {
  await page.goto(host.url);
  await page.getByLabel('Target role').selectOption('backend');
  await page.getByLabel('GitHub username').fill(account);
  await page.getByRole('button', { name: 'Save career plan' }).click();
  await page.getByRole('button', { name: 'Refresh GitHub evidence' }).click();
  await page.locator('#skill-coverage').getByRole('link', { name: 'service', exact: true }).first().waitFor();
}

const milestone = (page, name) => page.locator('#milestones > li').filter({ has: page.getByRole('heading', { name }) });

async function openMilestone(page, name) {
  const toggle = milestone(page, name).getByRole('button', { name, expanded: false }).first();
  if (await toggle.count()) await toggle.click();
  return milestone(page, name).locator('.proof-check');
}

scenario('proof checks read README, files and languages and link each criterion to its evidence', async (page, host) => {
  const requests = await mockGitHub(page);
  await plan(page, host);
  assert.equal(await page.locator('.proof-check').count(), 0);
  await page.getByRole('button', { name: 'Check proof in repositories' }).click();
  await page.locator('#proof-status', { hasText: /Checked 2 repositories on .* 4 of 5 skills show every sign/ }).waitFor();
  assert.equal(requests.length, 6);

  const docker = await openMilestone(page, /^Docker$/);
  assert.match(await docker.innerText(), /2 of 2 signs in service, last push on 1 November 2026/);
  assert.equal(await docker.getByRole('link', { name: 'Dockerfile' }).getAttribute('href'),
    'https://github.com/fixture-proof/service/blob/HEAD/Dockerfile');
  assert.equal(await docker.getByRole('link', { name: /README mentions/ }).getAttribute('href'),
    'https://github.com/fixture-proof/service/blob/HEAD/README.md');
  const python = await openMilestone(page, /^Python$/);
  assert.equal(await python.getByRole('link', { name: 'tests' }).getAttribute('href'),
    'https://github.com/fixture-proof/reports/tree/HEAD/tests');
  const sql = await openMilestone(page, /^SQL$/);
  assert.equal(await sql.getAttribute('data-status'), 'none');
  assert.match(await sql.innerText(), /Missing:\s*Schema or query files/);
  assert.match(await page.locator('#skill-coverage').innerText(), /API design\s*service/);
  await openMilestone(page, /^API design$/);
  assert.match(await milestone(page, /^API design$/).locator('.evidence-sources').innerText(), /service\s*Proof check: every sign found/);

  const downloaded = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download plan text' }).click();
  assert.match(await readFile(await (await downloaded).path(), 'utf8'), /Proof check: 2 of 2 signs in service/);

  // Saved with the evidence: a reload shows it, and an unchanged repository is not fetched again.
  await page.reload();
  await (await openMilestone(page, /^Docker$/)).waitFor();
  await page.getByRole('button', { name: 'Refresh GitHub evidence' }).click();
  await page.locator('#coverage-summary', { hasText: /From 2 public repositories/ }).waitFor();
  assert.equal(await page.locator('.proof-check').count(), 5);
  await page.getByRole('button', { name: 'Check proof in repositories' }).click();
  await page.locator('#check-proof:not([aria-disabled])').waitFor();
  assert.equal(requests.length, 6);
});

scenario('a GitHub rate limit stops the proof check and keeps what was read', async (page, host) => {
  const requests = await mockGitHub(page, { limitReports: true });
  await plan(page, host);
  await page.getByRole('button', { name: 'Check proof in repositories' }).click();
  await page.locator('#proof-status', { hasText: /rate limit was reached/ }).waitFor();
  assert.match(await page.locator('#proof-status').innerText(), /Try again after/);
  assert.match(await page.locator('#proof-status').innerText(), /Checked 1 repository/);
  assert.match(await (await openMilestone(page, /^Docker$/)).innerText(), /2 of 2 signs in service/);
  assert.ok(requests.some(path => path.includes('/reports/')));
});
