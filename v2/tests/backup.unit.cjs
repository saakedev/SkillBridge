// Node-only tests of the backup file: what goes in, which files are refused,
// and that a restore is all or nothing under store.js's generation scheme.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const app = path.resolve(__dirname, '..');
const plain = value => JSON.parse(JSON.stringify(value));

// A localStorage with a quota, in characters of keys and values together.
function load(initial = {}, { quota = Infinity, locks } = {}) {
  const items = new Map(Object.entries(initial));
  const events = [];
  const size = () => [...items].reduce((sum, [key, value]) => sum + key.length + value.length, 0);
  const localStorage = {
    get length() { return items.size; },
    key: index => [...items.keys()][index] ?? null,
    getItem: key => items.get(key) ?? null,
    setItem(key, value) {
      const previous = items.get(key);
      items.set(key, String(value));
      if (size() > localStorage.quota) {
        if (previous === undefined) items.delete(key);
        else items.set(key, previous);
        throw new Error('QuotaExceededError');
      }
      events.push(['set', key]);
    },
    removeItem(key) {
      if (items.delete(key)) events.push(['remove', key]);
    },
    quota,
  };
  const window = {};
  const context = vm.createContext({ window, localStorage, navigator: { locks }, crypto: { randomUUID: () => 'new-generation' } });
  vm.runInContext(readFileSync(path.join(app, 'career-data.js'), 'utf8'), context);
  vm.runInContext(readFileSync(path.join(app, 'backup.js'), 'utf8'), context);
  return { backup: window.SkillBridgeBackup, items, events, localStorage, state: () => Object.fromEntries(items) };
}

const plan = {
  profile: { role: 'frontend', hours: 5, username: 'ada', goal: 'Junior role', start: '2026-12-01', extraSkills: ['docker'], hiddenSkills: ['typescript'] },
  evidence: { ada: { status: 'snapshot', fetchedAt: '2026-12-01T00:00:00.000Z', startedAt: 1, repos: [{ name: 'site', language: 'CSS', topics: [] }],
    proof: { checkedAt: '2026-12-01T00:00:00.000Z', message: '', resetAt: '', repos: { site: { pushedAt: '', files: [{ name: 'index.html', type: 'file' }], readme: '', readmePath: '', languages: { CSS: 1 } } } } } },
  progress: { 'frontend:ada': ['html', 'css', 'react'], 'backend:ada': ['sql'] },
  selections: { 'frontend:ada': ['site'] },
  nextSteps: { 'frontend:ada': { react: 'Finish the list' } },
  steps: { 'frontend:ada': { react: ['state-plan', 'build'] } },
  proofs: { 'frontend:ada': { html: 'https://github.com/ada/site' } },
  finished: { 'frontend:ada': { html: '2026-12-20' } },
  order: { 'frontend:ada': ['typescript', 'javascript'] },
};
const interview = { version: 1, requirements: 'SQL\n\nTesting', resume: 'Built it', rows: [{ key: 'sql', notes: 'Story' }, { key: 'testing', notes: ' ' }], archive: [], active: 0 };
const preps = { version: 2, active: 'prep-a', preps: {
  'prep-a': { id: 'prep-a', requirements: 'SQL', resume: 'Built it', rows: [{ key: 'sql', answers: { 'practice-did-this': { notes: 'Story' }, 'sql-last-seat': { mode: 'star', parts: { action: 'I locked the row' } }, 'own-built-less': { rating: 'shaky' } } }] },
  'prep-b': { id: 'prep-b', requirements: '', resume: '' },
}, sessions: [{ at: '2026-12-22T06:00:00.000Z', items: [] }] };
const resume = { version: 1, basics: { name: 'Ada\u202e Lovelace' }, experience: [{}, {}], projects: [{}] };
const careerState = 'skillbridge-career-v2:';
const generationKey = careerState + 'generation';
const full = {
  [generationKey]: 'gen-a', [careerState + 'gen-a']: JSON.stringify(plan), [careerState + 'gen-old']: '{"profile":null}', 'skillbridge-career-v1': '{"stale":true}',
  'skillbridge-interview-v1': JSON.stringify(interview), 'skillbridge-resume-v1': JSON.stringify(resume), 'skillbridge-theme': 'dark',
  'skillbridge-practice-log-v1': '[1,2]', 'someone-else': 'private',
};
const fileOf = (data, extra) => JSON.stringify({ format: 'skillbridge-backup', version: 1, exportedAt: '2026-12-22T06:00:00.000Z', data, ...extra });

test('collect takes the current plan and every SkillBridge key, and nothing else', () => {
  const { backup } = load(full);
  const file = plain(backup.collect());
  assert.equal(file.format, 'skillbridge-backup');
  assert.equal(file.version, 1);
  assert.ok(Date.parse(file.exportedAt));
  assert.deepEqual(file.data, {
    'skillbridge-career-v2': full[careerState + 'gen-a'], 'skillbridge-interview-v1': full['skillbridge-interview-v1'],
    'skillbridge-practice-log-v1': '[1,2]', 'skillbridge-resume-v1': full['skillbridge-resume-v1'], 'skillbridge-theme': 'dark',
  });
  assert.equal(file.skipped, undefined);
  assert.equal(backup.filename(new Date(2026, 0, 5)), 'skillbridge-backup-2026-01-05.json');
});

test('collect reads plans saved before generations, and ignores them after a clear', () => {
  const old = JSON.stringify(plan);
  assert.equal(load({ 'skillbridge-career-v1': old }).backup.collect().data['skillbridge-career-v2'], old);
  assert.equal(load({ [careerState + 'initial']: old, 'skillbridge-career-v1': '{}' }).backup.collect().data['skillbridge-career-v2'], old);
  assert.deepEqual(plain(load({ [generationKey]: 'cleared', 'skillbridge-career-v1': old }).backup.collect().data), {});
});

test('damaged data is named instead of blocking the backup', () => {
  const { backup } = load({ 'skillbridge-interview-v1': '{oops', 'skillbridge-theme': 'dark' });
  const file = plain(backup.collect());
  assert.deepEqual(file.data, { 'skillbridge-theme': 'dark' });
  assert.deepEqual(file.skipped, ['interview prep']);
  assert.equal(backup.inspect(JSON.stringify(file)).ok, true);
  const blocked = load();
  blocked.localStorage.getItem = () => { throw new Error('SecurityError'); };
  assert.equal(blocked.backup.collect(), null);
});

test('inspect describes a backup in plain words', () => {
  const { backup } = load(full);
  const result = plain(backup.inspect(JSON.stringify(backup.collect())));
  assert.equal(result.ok, true);
  assert.deepEqual(result.summary, [
    'Career plan: Frontend developer, 3 milestones complete',
    'Interview prep: 2 lines from a job posting, 1 answer with notes',
    'Résumé: Ada Lovelace, 2 roles, 1 project',
    'Theme: dark',
    'Also saved: practice log',
  ]);
  assert.deepEqual(plain(backup.inspect(fileOf({ 'skillbridge-career-v2': '{"profile":null}' })).summary), ['Career plan: not started']);
});

test('interview preps, one for each job, are counted and checked', () => {
  const { backup } = load({ 'skillbridge-interview-v2': JSON.stringify(preps) });
  const text = JSON.stringify(backup.collect());
  assert.deepEqual(plain(backup.inspect(text).summary), ['Interview prep: 2 jobs, 2 answers with notes, 1 practice session']);
  const damaged = [{ version: 2 }, { version: 2, preps: [] }, { version: 2, preps: { a: { requirements: 'SQL' } } }, { version: 2, preps: {}, sessions: 'x' }, { version: 1, preps: {} }];
  for (const value of damaged) {
    const result = backup.inspect(fileOf({ 'skillbridge-interview-v2': JSON.stringify(value) }));
    assert.equal(result.error, 'The interview prep in this backup is damaged.');
  }
  assert.equal(backup.inspect(fileOf({ 'skillbridge-interview-v2': '{"version":2,"preps":{}}' })).summary[0], 'Interview prep: 0 jobs, 0 answers with notes');
});

test('inspect refuses files that are not a sound backup', () => {
  const { backup } = load();
  const refuse = (text, pattern) => {
    const result = backup.inspect(text);
    assert.equal(result.ok, false, String(text).slice(0, 80));
    assert.match(result.error, pattern);
  };
  for (const text of [undefined, null, 5, {}, '', '  ']) refuse(text, /empty/);
  for (const text of ['{', 'null', '[]', '"x"', '{}', '{"format":"other","version":1}']) refuse(text, /not a SkillBridge backup/);
  refuse(' '.repeat(12000001) + '{}', /empty|too large/);
  refuse('{' + 'x'.repeat(12000001), /too large/);
  refuse(fileOf({ 'skillbridge-theme': 'dark' }, { version: 2 }), /newer version/);
  for (const version of [0, 1.5, '1', null]) refuse(fileOf({ 'skillbridge-theme': 'dark' }, { version }), /damaged/);
  refuse(fileOf({ 'skillbridge-theme': 'dark' }, { exportedAt: 'soon' }), /damaged/);
  for (const data of [null, [], 'x']) refuse(fileOf(data), /damaged/);
  refuse(fileOf({}), /no saved data/);
  refuse(fileOf(Object.fromEntries(Array.from({ length: 201 }, (_, index) => ['skillbridge-' + index, 'x']))), /damaged/);
  for (const key of ['token', 'skillbridge', 'skillbridge-', 'skillbridge-a b', 'Xskillbridge-theme', generationKey, careerState + 'x', 'skillbridge-career-v1']) {
    refuse(fileOf({ [key]: 'dark' }), /does not belong/);
  }
  refuse('{"format":"skillbridge-backup","version":1,"exportedAt":"2026-12-22","data":{"__proto__":"x"}}', /does not belong/);
  refuse(fileOf({ 'skillbridge-theme': { a: 1 } }), /does not belong/);
  refuse(fileOf({ 'skillbridge-theme': 'neon' }), /theme in this backup is damaged/);
  refuse(fileOf({ 'skillbridge-interview-v1': '{"version":1,"requirements":5,"resume":""}' }), /interview prep/);
  refuse(fileOf({ 'skillbridge-resume-v1': '[]' }), /résumé/);
});

test('inspect refuses plans that would break the career page', () => {
  const { backup } = load();
  const check = change => backup.inspect(fileOf({ 'skillbridge-career-v2': JSON.stringify({ ...plan, ...change }) }));
  assert.equal(check({}).ok, true);
  assert.equal(check({ addedLater: { anything: 1 } }).ok, true);
  const broken = [
    { progress: null }, { progress: [] }, { progress: { a: 'html' } }, { progress: { a: [1] } }, { selections: { a: {} } }, { nextSteps: { a: null } },
    { nextSteps: { a: { b: 1 } } }, { evidence: 'x' }, { evidence: { ada: null } }, { evidence: { ada: { repos: {} } } }, { profile: 'x' },
    { profile: { role: 1, username: 'a' } }, { profile: { role: 'frontend', username: 'a', goal: {} } },
    { evidence: { ada: { proof: { repos: { site: { files: [null] } } } } } }, { evidence: { ada: { proof: { repos: { site: { pushedAt: 5 } } } } } },
    { evidence: { ada: { proof: { repos: { site: { readmePath: 5 } } } } } },
    { steps: { a: ['x'] } }, { steps: { a: { html: 'outline' } } }, { steps: { a: { html: [1] } } }, { proofs: { a: { html: {} } } }, { proofs: [] },
    { finished: { a: { html: 5 } } }, { order: { a: 'html' } }, { order: 1 }, { profile: { role: 'custom', username: '', skills: 'html' } },
    { profile: { role: 'frontend', username: 'a', start: 5 } }, { profile: { role: 'frontend', username: 'a', extraSkills: [1] } },
  ];
  for (const change of broken) assert.match(check(change).error ?? '', /career plan in this backup is damaged/, JSON.stringify(change));
});

test('inspect accepts plans from before steps, dates and own skills, and names a custom plan', () => {
  const { backup } = load();
  const { profile, evidence, progress, selections, nextSteps } = plan;
  const old = { profile: { role: profile.role, hours: 5, username: 'ada', goal: '' }, evidence, progress, selections, nextSteps };
  assert.equal(backup.inspect(fileOf({ 'skillbridge-career-v2': JSON.stringify(old) })).ok, true);
  const custom = { profile: { role: 'custom', customTitle: 'Support engineer', skills: ['sql'], hours: 3, username: '', goal: '' }, progress: { 'custom:': ['sql'] } };
  assert.deepEqual(plain(backup.inspect(fileOf({ 'skillbridge-career-v2': JSON.stringify(custom) })).summary), ['Career plan: Support engineer, 1 milestone complete']);
});

test('restore replaces everything and switches the plan to a new generation', async () => {
  const text = JSON.stringify(load(full).backup.collect());
  const target = load({ [generationKey]: 'gen-b', [careerState + 'gen-b']: '{"profile":null}', 'skillbridge-career-v1': '{}', 'skillbridge-goals-v1': 'x', 'someone-else': 'keep' });
  const result = await target.backup.restore(text, { mode: 'replace' });
  assert.equal(result.ok, true);
  assert.equal(result.summary[0], 'Career plan: Frontend developer, 3 milestones complete');
  assert.deepEqual(plain(result.removed), ['goals']);
  assert.deepEqual(target.state(), {
    'someone-else': 'keep', [generationKey]: 'new-generation', [careerState + 'new-generation']: full[careerState + 'gen-a'],
    'skillbridge-interview-v1': full['skillbridge-interview-v1'], 'skillbridge-resume-v1': full['skillbridge-resume-v1'],
    'skillbridge-theme': 'dark', 'skillbridge-practice-log-v1': '[1,2]',
  });
  // Other tabs must never see the new generation before its data exists.
  const order = target.events.map(event => event.join(' '));
  assert.ok(order.indexOf('set ' + careerState + 'new-generation') < order.indexOf('set ' + generationKey));
  assert.ok(order.indexOf('set ' + generationKey) < order.indexOf('remove ' + careerState + 'gen-b'));
  assert.deepEqual(plain(target.backup.collect().data), JSON.parse(text).data);
});

test('a backup without a plan clears the plan for every tab', async () => {
  const target = load(full);
  assert.equal((await target.backup.restore(fileOf({ 'skillbridge-theme': 'light' }))).ok, true);
  assert.deepEqual(target.state(), { 'someone-else': 'private', [generationKey]: 'new-generation', 'skillbridge-theme': 'light' });
});

test('a restore that does not fit puts everything back', async () => {
  const used = Object.entries(full).reduce((sum, [key, value]) => sum + key.length + value.length, 0);
  const big = { 'skillbridge-career-v2': JSON.stringify(plan), 'skillbridge-theme': 'light', 'skillbridge-interview-v1': JSON.stringify({ ...interview, resume: 'x'.repeat(200) }),
    'skillbridge-z-big': 'y'.repeat(5000) };
  for (const room of [0, 40, 300, 4000]) {
    const target = load(full, { quota: used + room });
    const result = await target.backup.restore(fileOf(big));
    assert.equal(result.ok, false);
    assert.equal(result.unchanged, true);
    assert.match(result.error, /has not been changed/);
    assert.deepEqual(target.state(), full, 'room ' + room);
  }
  // The very last write fails: the plan is stored but not switched on.
  const target = load(full);
  const { setItem } = target.localStorage;
  let failed = false;
  target.localStorage.setItem = (key, value) => {
    if (key === generationKey && !failed) {
      failed = true;
      throw new Error('QuotaExceededError');
    }
    setItem(key, value);
  };
  assert.equal((await target.backup.restore(fileOf(big))).unchanged, true);
  assert.deepEqual(target.state(), full);
});

test('bad files and unknown modes change nothing, and blocked storage is reported', async () => {
  const target = load(full);
  assert.equal((await target.backup.restore('{}')).ok, false);
  assert.equal((await target.backup.restore(fileOf({ 'skillbridge-theme': 'light' }), { mode: 'merge' })).ok, false);
  assert.deepEqual(target.state(), full);
  assert.equal(target.events.length, 0);
  target.localStorage.key = () => { throw new Error('SecurityError'); };
  const result = await target.backup.restore(fileOf({ 'skillbridge-theme': 'light' }));
  assert.deepEqual([result.ok, result.unchanged], [false, true]);
});

test('restore waits for the lock store.js saves under', async () => {
  const names = [];
  const target = load(full, { locks: { request: async (name, work) => {
    names.push(name);
    return work();
  } } });
  assert.equal((await target.backup.restore(fileOf({ 'skillbridge-theme': 'light' }))).ok, true);
  assert.deepEqual(names, ['skillbridge-career-v2']);
});
