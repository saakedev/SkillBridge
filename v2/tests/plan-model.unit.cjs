// Node-only tests of the saved plan (store.js) and what is worked out from it
// (plan-model.js): old and damaged data, added and removed skills, order and dates.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const app = path.resolve(__dirname, '..');
const plain = value => JSON.parse(JSON.stringify(value));
const key = 'skillbridge-career-v2:initial';

function load(saved, { blocked = false } = {}) {
  const items = new Map(saved === undefined ? [] : [[key, typeof saved === 'string' ? saved : JSON.stringify(saved)]]);
  const localStorage = {
    getItem: name => { if (blocked) throw new Error('SecurityError'); return items.get(name) ?? null; },
    setItem: (name, value) => { if (blocked) throw new Error('SecurityError'); items.set(name, String(value)); },
    removeItem: name => items.delete(name),
  };
  const window = { addEventListener() {} };
  const context = vm.createContext({ window, localStorage, navigator: {}, crypto: { randomUUID: () => 'next' }, URL, Intl });
  for (const name of ['career-data.js', 'skill-guides.js', 'schedule.js', 'store.js', 'plan-model.js']) {
    vm.runInContext(readFileSync(path.join(app, name), 'utf8'), context);
  }
  return { store: window.SkillBridgeStore, plan: window.SkillBridgePlan, schedule: window.SkillBridgeSchedule,
    saved: () => JSON.parse(items.get(key)) };
}

const profile = { role: 'frontend', hours: 5, username: '', goal: '' };
const names = list => plain(list.map(entry => entry.key));

test('a plan saved before steps and dates existed loads with everything it had', () => {
  const { store, plan } = load({ profile: { ...profile, username: 'ada', hours: 3 }, evidence: {}, selections: {},
    progress: { 'frontend:ada': ['css'] }, nextSteps: { 'frontend:ada': { react: 'Finish the list' } } });
  const current = plan.current();
  assert.deepEqual(names(current.built), ['css']);
  assert.deepEqual(names(current.open), ['html', 'javascript', 'react', 'typescript']);
  assert.equal(current.open[2].note, 'Finish the list');
  assert.equal(store.state.profile.hours, 3);
  assert.equal(current.next.key, 'html');
});

test('damaged parts are dropped one by one, and a plan without a usable profile is dropped whole', () => {
  const id = 'frontend:';
  const { store, plan } = load({
    profile: { ...profile, hours: 900, start: '2026-02-30', extraSkills: ['docker', 'docker', 'cobol', 'html', 5], hiddenSkills: ['css', 'sql'] },
    evidence: [], progress: { [id]: ['html', 'cobol', 7] }, finished: { [id]: { html: 'yesterday' } }, steps: { [id]: { css: 'x', react: ['build', 3] } },
    proofs: { [id]: { html: 'javascript:alert(1)', react: 'https://example.com/a' } }, nextSteps: { [id]: { react: 5, cobol: 'x' } }, order: 'x', selections: null,
  });
  assert.equal(store.state.profile.hours, 5);
  assert.equal(store.state.profile.start, undefined);
  assert.deepEqual(plain(store.roleOf().skills), ['html', 'javascript', 'react', 'typescript', 'docker']);
  const entries = Object.fromEntries(plan.current().milestones.map(entry => [entry.key, entry]));
  assert.equal(entries.html.done, true);
  assert.equal(entries.html.finishedOn, '');
  assert.equal(entries.html.proofLink, '');
  assert.equal(entries.react.proofLink, 'https://example.com/a');
  assert.equal(entries.react.note, '');
  assert.deepEqual(plain(entries.react.steps.filter(step => step.ticked).map(step => step.id)), ['build']);
  for (const broken of ['not json', { profile: { ...profile, role: 'wizard' } }, { profile: { ...profile, role: '__proto__' } }, { profile: { ...profile, username: '../x' } },
    { profile: { ...profile, role: 'custom', skills: [] } }, { profile: { ...profile, role: 'custom', skills: ['cobol'] } }, { profile: [] }, null]) {
    assert.equal(load(broken).store.state.profile, null, JSON.stringify(broken));
  }
});

test('only https addresses without a password count as a proof link', () => {
  const { store } = load();
  assert.equal(store.cleanLink('https://github.com/ada/site'), 'https://github.com/ada/site');
  for (const bad of ['http://example.com', 'javascript:alert(1)', 'https://ada:secret@example.com', 'example.com', '', 5, 'https://example.com/' + 'x'.repeat(600)]) {
    assert.equal(store.cleanLink(bad), '');
  }
});

test('skills can be added and removed, up to 12 and never down to none', async () => {
  const { store, saved } = load({ profile });
  const changes = [];
  store.subscribe(change => changes.push(change));
  assert.deepEqual(plain(await store.addSkills(['docker', 'html', 'cobol', 'docker'])), ['docker']);
  assert.equal(changes.length, 1);
  assert.deepEqual(saved().profile.extraSkills, ['docker']);
  assert.equal(await store.removeSkill('css'), true);
  assert.deepEqual(plain(store.roleOf().skills), ['html', 'javascript', 'react', 'typescript', 'docker']);
  assert.equal(await store.removeSkill('css'), false);
  assert.deepEqual(plain(await store.addSkills(['css'])), ['css']);
  assert.equal(store.state.profile.hiddenSkills, undefined);
  const many = ['git', 'testing', 'accessibility', 'ci', 'node', 'python', 'sql', 'api'];
  assert.equal((await store.addSkills(many)).length, 6);
  assert.equal(store.roleOf().skills.length, store.maxSkills);
  assert.deepEqual(plain(await store.addSkills(['api'])), []);
  const custom = load({ profile: { ...profile, role: 'custom', customTitle: 'Support engineer', skills: ['sql'] } }).store;
  assert.equal(custom.roleOf().title, 'Support engineer');
  assert.equal(await custom.removeSkill('sql'), false);
  assert.deepEqual(plain(await custom.addSkills(['shell'])), ['shell']);
  assert.deepEqual(plain(custom.roleOf().skills), ['sql', 'shell']);
  assert.deepEqual(plain(await load().store.addSkills(['sql'])), []);
});

test('progress follows the person when the GitHub username is added, fixed or removed', async () => {
  const { store } = load({ profile, progress: { 'frontend:': ['html'] }, steps: { 'frontend:': { css: ['layout'] } } });
  await store.addSkills(['docker']);
  await store.saveProfile({ ...profile, username: 'adaa' });
  await store.saveProfile({ ...profile, username: 'ada' });
  assert.deepEqual(plain(store.state.progress), { 'frontend:ada': ['html'] });
  assert.deepEqual(plain(store.state.steps['frontend:ada']), { css: ['layout'] });
  assert.ok(store.roleOf().skills.includes('docker'), 'added skills stay while the role does');
  await store.saveProfile({ ...profile, role: 'backend', username: 'ada' });
  assert.equal(store.roleOf().skills.length, 5);
  assert.equal(store.state.progress['backend:ada'], undefined);
  // A name that has its own progress keeps it.
  await store.savePlan((current, id) => { current.progress[id] = ['sql']; });
  store.state.progress['backend:grace'] = ['docker'];
  await store.saveProfile({ ...profile, role: 'backend', username: 'grace' });
  assert.deepEqual(plain(store.state.progress['backend:grace']), ['docker']);
  assert.deepEqual(plain(store.state.progress['backend:ada']), ['sql']);
});

test('milestones follow the chosen order, then the default one, with added skills last', async () => {
  const evidence = { ada: { status: 'snapshot', fetchedAt: '2026-12-01T00:00:00Z', repos: [{ name: 'site', language: 'HTML', topics: ['docker'] }] } };
  const { store, plan } = load({ profile: { ...profile, username: 'ada', extraSkills: ['docker', 'git'] }, evidence });
  assert.deepEqual(names(plan.current().open), ['css', 'javascript', 'react', 'typescript', 'html', 'docker', 'git']);
  await store.savePlan((current, id) => { current.order[id] = ['react', 'css']; });
  assert.deepEqual(names(plan.current().open), ['react', 'css', 'html', 'javascript', 'typescript', 'docker', 'git']);
  await store.savePlan((current, id) => { current.progress[id] = ['git', 'react']; });
  assert.deepEqual(names(plan.current().milestones).slice(0, 3), ['git', 'react', 'css']);
  assert.equal(plan.current().next.key, 'css');
});

test('ticked steps shorten the plan, and dates start from today or a later start', async () => {
  const { store, plan, schedule } = load({ profile: { ...profile, start: '2020-01-06' } });
  const today = schedule.today();
  const before = plan.current();
  assert.equal(before.start, today);
  assert.equal(before.open[0].start, today);
  assert.equal(before.hoursLeft, 18);
  await store.savePlan((current, id) => { current.steps[id] = { html: ['outline', 'form', 'check', 'document'], css: ['layout'] }; });
  const after = plan.current();
  assert.equal(after.open[0].progress, 1);
  assert.equal(after.open[0].done, false);
  assert.equal(after.open[0].hoursLeft, 0.25);
  assert.ok(Math.abs(after.open[1].progress - 0.3) < 1e-9);
  assert.ok(after.hoursLeft < before.hoursLeft);
  assert.equal(after.week.hours, 5);
  const later = load({ profile: { ...profile, start: '2090-01-02' } }).plan.current();
  assert.equal(later.startsLater, true);
  assert.equal(later.open[0].start, '2090-01-02');
  assert.equal(later.week.start, '2090-01-02');
});

test('the calendar file has one event per open milestone and keeps its ids when the username changes', async () => {
  const { store, plan } = load({ profile, progress: { 'frontend:': ['html'] } });
  const uids = () => plan.calendar().text.replace(/\r\n /g, '').match(/UID:.*/g).map(line => line.trim());
  const first = uids();
  assert.equal(plan.calendar().count, 4);
  assert.deepEqual(first, ['css', 'javascript', 'react', 'typescript'].map(name => 'UID:frontend.' + name + '@skillbridge.invalid'));
  await store.saveProfile({ ...profile, username: 'ada' });
  assert.deepEqual(uids(), first);
  await store.savePlan((current, id) => { current.progress[id] = ['html', 'css', 'javascript', 'react', 'typescript']; });
  assert.equal(plan.calendar(), null);
  assert.equal(plan.current().next, null);
  assert.equal(plan.current().end, null);
});

test('hours and days read well', () => {
  const { plan } = load();
  assert.deepEqual([0.02, 0.5, 0.99, 1, 1.2, 1.3, 3].map(plan.duration), ['5 min', '30 min', '1 hour', '1 hour', '1 hour', '1.5 hours', '3 hours']);
  assert.equal(plan.formatDay('2026-12-02'), '2 December 2026');
  assert.equal(plan.formatRange('2090-01-02', '2090-01-05'), '2 to 5 Jan 2090');
  assert.deepEqual(plain(plan.resourcesFor('html')[0]), { title: 'Structuring content', source: 'MDN', kind: 'docs',
    url: 'https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Structuring_content' });
});

test('with storage blocked the plan still works until the page closes', async () => {
  const { store, plan } = load(undefined, { blocked: true });
  assert.equal(await store.saveProfile(profile), true);
  assert.equal(await store.savePlan((current, id) => { current.progress[id] = ['html']; }), true);
  assert.deepEqual(names(plan.current().built), ['html']);
  assert.match(store.message, /could not save changes/);
});
