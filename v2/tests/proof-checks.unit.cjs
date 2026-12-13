// Node-only tests of the proof-check rules and the GitHub repository reader.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

function load(fetch) {
  const context = vm.createContext({ URL, URLSearchParams, AbortSignal, atob, TextDecoder, Uint8Array, fetch });
  vm.runInContext(readFileSync(path.resolve(__dirname, '..', 'career-data.js'), 'utf8') +
    ';this.api = { proofChecks, proofSignals, proofFor, fetchRepositoryFacts, GitHubLimitError, careerSkills, publicRepositories };', context);
  return context.api;
}

const plain = value => JSON.parse(JSON.stringify(value));

function reply(status, body, remaining = 50) {
  const headers = new Map([['x-ratelimit-remaining', String(remaining)], ['x-ratelimit-reset', '1900000000']]);
  return { status, ok: status >= 200 && status < 300, headers: { get: name => headers.get(name.toLowerCase()) ?? null },
    json: async () => body };
}

test('every skill has proof signals with at least one test each', () => {
  const { proofChecks, careerSkills } = load();
  for (const skill of Object.keys(careerSkills)) {
    assert.ok(Array.isArray(proofChecks[skill]) && proofChecks[skill].length >= 2, skill);
    for (const [label, tests] of proofChecks[skill]) {
      assert.ok(label, skill);
      assert.ok(tests.files || tests.readme || tests.languages, skill + ' → ' + label);
    }
  }
});

test('a criterion is met only when one repository shows every signal', () => {
  const { proofFor } = load();
  const repos = {
    'only-dockerfile': { files: [{ name: 'Dockerfile', type: 'file' }], readme: '', languages: {} },
    service: { files: [{ name: 'compose.yaml', type: 'file' }], readme: 'Run docker compose up and call /health', languages: {} },
  };
  const result = proofFor('docker', repos);
  assert.equal(result.status, 'met');
  assert.equal(result.repo, 'service');
  assert.deepEqual(plain(result.signals.map(signal => [signal.kind, signal.detail])), [['file', 'compose.yaml'], ['readme', 'docker compose']]);
  assert.equal(proofFor('docker', { 'only-dockerfile': repos['only-dockerfile'] }).status, 'partial');
  assert.equal(proofFor('terraform', repos).status, 'none');
  assert.equal(proofFor('docker', {}), null);
  const language = proofFor('terraform', { infra: { files: [], readme: 'terraform plan -out tfplan', languages: { HCL: 900 } } });
  assert.equal(language.status, 'met');
  assert.equal(language.signals[0].detail, 'HCL');
});

test('repository facts come from contents, README and languages with limits applied', async () => {
  const calls = [];
  const readme = Buffer.from('# Tool\n\nUsage: `./check.sh` exits non-zero when the service is down. Café ✓').toString('base64');
  const api = load(async (url, options) => {
    calls.push([String(url), options.credentials, options.signal instanceof AbortSignal]);
    if (String(url).endsWith('/contents/')) return reply(200, [{ name: 'check.sh', type: 'file' }, { name: 'scripts', type: 'dir' },
      { name: 'link', type: 'symlink' }, { type: 'file' }]);
    if (String(url).endsWith('/readme')) return reply(200, { path: 'docs/README.md', encoding: 'base64', content: readme }, 12);
    return reply(200, { Shell: 1200, Makefile: 30, '': 'x' });
  });
  const facts = await api.fetchRepositoryFacts('fixture-user', { name: 'ops tools', pushedAt: '2026-11-01T00:00:00.000Z' });
  assert.deepEqual(calls.map(call => call[0]).sort(), [
    'https://api.github.com/repos/fixture-user/ops%20tools/contents/',
    'https://api.github.com/repos/fixture-user/ops%20tools/languages',
    'https://api.github.com/repos/fixture-user/ops%20tools/readme',
  ]);
  assert.ok(calls.every(([, credentials, signal]) => credentials === 'omit' && signal));
  assert.deepEqual(plain(facts.files.map(file => file.name)), ['check.sh', 'scripts']);
  assert.equal(facts.readmePath, 'docs/README.md');
  assert.match(facts.readme, /exits non-zero/);
  assert.match(facts.readme, /Café ✓/);
  assert.deepEqual(plain(Object.keys(facts.languages)), ['Shell', 'Makefile']);
  assert.equal(facts.remaining, 12);
  assert.equal(api.proofFor('shell', { tools: facts }).status, 'met');
});

test('a missing README is not an error, but a rate limit stops the check', async () => {
  const quiet = load(async url => String(url).endsWith('/readme') ? reply(404, {}) : reply(200, String(url).endsWith('/contents/') ? [] : {}));
  const facts = await quiet.fetchRepositoryFacts('fixture-user', { name: 'empty', pushedAt: '' });
  assert.equal(facts.readme, '');
  const limited = load(async () => reply(403, { message: 'API rate limit exceeded' }, 0));
  await assert.rejects(limited.fetchRepositoryFacts('fixture-user', { name: 'x', pushedAt: '' }),
    error => error instanceof limited.GitHubLimitError && error.resetAt === '2030-03-17T17:46:40.000Z');
  const offline = load(async () => { throw new TypeError('Failed to fetch'); });
  await assert.rejects(offline.fetchRepositoryFacts('fixture-user', { name: 'x', pushedAt: '' }), /Could not reach GitHub/);
});

test('the public repository sample keeps the last push date', () => {
  const { publicRepositories } = load();
  const [repo] = publicRepositories([{ name: 'a', owner: { login: 'u' }, private: false, fork: false,
    language: 'Go', topics: [], pushed_at: '2026-01-04T00:00:00Z' }], 'u');
  assert.equal(repo.pushedAt, '2026-01-04T00:00:00.000Z');
});
