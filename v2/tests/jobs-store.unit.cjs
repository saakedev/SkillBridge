'use strict';
// Node-only tests of the jobs records, their storage and the files made from
// them. Companies and postings are invented.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { webcrypto } = require('node:crypto');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const app = path.resolve(__dirname, '..');
const sources = ['posting-match.js', 'jobs-store.js'].map(name => readFileSync(path.join(app, name), 'utf8'));
const data = readFileSync(path.join(app, 'career-data.js'), 'utf8');
const key = 'skillbridge-jobs-v1';

// One browser tab. Tabs that share `saved` share their localStorage.
function openTab(saved = new Map(), { blocked = false, full = false } = {}) {
  const listeners = {};
  const events = [];
  const window = {
    addEventListener: (type, listener) => { (listeners[type] ??= []).push(listener); },
    dispatchEvent: event => { events.push(event); },
  };
  const localStorage = {
    getItem: name => { if (blocked) throw new Error('blocked'); return saved.get(name) ?? null; },
    setItem: (name, value) => { if (blocked || full) throw new Error('no room'); saved.set(name, value); },
  };
  class CustomEvent { constructor(type, options) { this.type = type; this.detail = options.detail; } }
  const context = vm.createContext({ window, localStorage, crypto: webcrypto, URL, CustomEvent });
  for (const source of sources) vm.runInContext(source, context);
  vm.runInContext(data + ';this.skills = careerSkills;', context);
  const fire = event => { for (const listener of listeners[event.type] ?? []) listener(event); };
  return { store: window.SkillBridgeJobsStore, api: window.SkillBridgeJobs, posting: window.SkillBridgePosting, skills: context.skills, events, saved, fire };
}
const plain = value => JSON.parse(JSON.stringify(value));
const stages = job => plain(job.log.map(entry => [entry.at, entry.done ?? entry.status]));

test('a new job gets an id that fits a route, its first history entry and clean text', () => {
  const { store, api, saved } = openTab();
  const { job } = store.add({ title: '  Web \n developer ', company: 'Osier\u0000 Health', url: 'jobs.example.com/1', contactEmail: 'not an address', notes: 'a\r\nb\u0007' }, { at: '2026-12-01' });
  assert.match(job.id, /^[a-z]{10}$/);
  assert.equal(job.title, 'Web developer');
  assert.equal(job.company, 'Osier Health');
  assert.equal(job.url, 'https://jobs.example.com/1');
  assert.equal(job.contactEmail, '');
  assert.equal(job.notes, 'a\nb');
  assert.deepEqual(stages(job), [['2026-12-01', 'saved']]);
  assert.equal(JSON.parse(saved.get(key)).version, 1);
  assert.deepEqual(plain(api.list()), [{ id: job.id, title: 'Web developer', company: 'Osier Health', status: 'saved', posting: '' }]);
  assert.equal(api.get('missing'), null);
  // Callers get copies, so they can't change the saved list by accident.
  api.get(job.id).title = 'Changed';
  assert.equal(api.get(job.id).title, 'Web developer');
});

test('a job needs a title or a company', () => {
  const { store } = openTab();
  assert.equal(store.add({ title: '   ' }).error, 'Add a job title.');
  assert.equal(store.add({ company: 'Tidewell' }).job.title, 'Untitled role');
});

test('only https addresses are kept for a posting', () => {
  const { store } = openTab();
  const { postingUrl } = store;
  assert.equal(postingUrl('https://example.com/a?b=1').url, 'https://example.com/a?b=1');
  assert.equal(postingUrl('').url, '');
  for (const bad of ['http://example.com', 'javascript:alert(1)', 'data:text/html,x', 'https://user:pass@example.com', 'https://localhost', 'two words', 'https://' + 'a'.repeat(600) + '.com']) {
    assert.ok(postingUrl(bad).error, bad.slice(0, 40));
  }
  assert.equal(store.add({ title: 'A', url: 'javascript:alert(1)' }).job.url, '');
});

test('moves are dated, and a quick correction replaces the move before it', () => {
  const { store } = openTab();
  const { job } = store.add({ title: 'A' }, { at: '2026-12-01' });
  const now = Date.UTC(2026, 11, 5);
  store.move(job.id, 'applied', { at: '2026-12-05', now });
  store.move(job.id, 'interview', { at: '2026-12-05', now: now + 1000 });
  assert.deepEqual(stages(store.get(job.id)), [['2026-12-01', 'saved'], ['2026-12-05', 'interview']]);
  store.move(job.id, 'saved', { at: '2026-12-05', now: now + 2000 });
  assert.deepEqual(stages(store.get(job.id)), [['2026-12-01', 'saved']]);
  store.move(job.id, 'applied', { at: '2026-12-06', now: now + 86400000 });
  store.move(job.id, 'closed', { outcome: 'silent', at: '2026-12-20', now: now + 9e8 });
  assert.deepEqual(stages(store.get(job.id)), [['2026-12-01', 'saved'], ['2026-12-06', 'applied'], ['2026-12-20', 'closed']]);
  assert.equal(store.get(job.id).outcome, 'silent');
  store.move(job.id, 'closed', { outcome: 'rejected', now: now + 9.1e8 });
  assert.deepEqual(plain(store.get(job.id).log.at(-1)), { at: '2026-12-20', status: 'closed', outcome: 'rejected' });
  store.move(job.id, 'interview', { at: '2026-12-22', now: now + 2e9 });
  assert.equal(store.get(job.id).outcome, '');
  store.move(job.id, 'nonsense');
  assert.equal(store.get(job.id).status, 'interview');
});

test('history dates stay in order, and the current stage cannot be removed', () => {
  const { store } = openTab();
  const { job } = store.add({ title: 'A' }, { at: '2026-12-10' });
  store.move(job.id, 'applied', { at: '2026-12-12', now: 1e12 });
  store.setNext(job.id, { text: 'Follow up', date: '2026-12-15' });
  store.finishNext(job.id, '2026-12-15');
  store.setLogDate(job.id, 1, '2026-12-08');
  assert.deepEqual(stages(store.get(job.id)), [['2026-12-08', 'saved'], ['2026-12-08', 'applied'], ['2026-12-15', 'Follow up']]);
  store.setLogDate(job.id, 1, '2026-02-30');
  assert.equal(store.get(job.id).log[1].at, '2026-12-08');
  assert.equal(store.canRemoveLog(store.get(job.id), 1), false);
  store.removeLog(job.id, 1);
  assert.equal(store.get(job.id).log.length, 3);
  store.removeLog(job.id, 0);
  assert.deepEqual(stages(store.get(job.id)), [['2026-12-08', 'applied'], ['2026-12-15', 'Follow up']]);
});

test('what is due comes first by day and time, and closed jobs ask for nothing', () => {
  const { store } = openTab();
  const add = (title, next, status = 'applied') => store.add({ title, status, next }).job.id;
  add('Later', { text: 'Call', date: '2026-12-30' });
  add('Afternoon', { text: 'Interview', date: '2026-12-22', time: '15:00' });
  add('Morning', { text: 'Interview', date: '2026-12-22', time: '09:30' });
  add('Any time', { text: 'Send portfolio', date: '2026-12-22' });
  add('Late', { text: 'Follow up', date: '2026-12-18' });
  add('Closed', { text: 'Follow up', date: '2026-12-01' }, 'closed');
  add('Undated', { text: 'Think it over' });
  assert.deepEqual(plain(store.due('2026-12-22').map(job => job.title)), ['Late', 'Morning', 'Afternoon', 'Any time']);
  assert.equal(store.upcoming('2026-12-22').title, 'Later');
  assert.equal(store.upcoming('2026-12-30'), null);
});

test('the list filters by stage and words, and sorts by next step or age', () => {
  const { store } = openTab();
  const add = (fields, day) => store.add(fields, { now: new Date('2026-12-' + day + 'T10:00:00Z') });
  add({ title: 'React Developer', company: 'Quillmark', notes: 'Priya called' }, '01');
  add({ title: 'Ingénieur web', company: 'Osier', status: 'applied', next: { text: 'Follow up', date: '2026-12-24' } }, '02');
  add({ title: 'API developer', company: 'Tidewell', status: 'interview', next: { text: 'Interview', date: '2026-12-23' } }, '03');
  add({ title: 'Old one', status: 'closed', outcome: 'rejected' }, '04');
  const titles = options => plain(store.arrange(options).map(job => job.title));
  assert.deepEqual(titles({}), ['API developer', 'Ingénieur web', 'React Developer']);
  assert.deepEqual(titles({ sort: 'newest' }), ['API developer', 'Ingénieur web', 'React Developer']);
  assert.deepEqual(titles({ stage: 'closed' }), ['Old one']);
  assert.deepEqual(titles({ stage: 'applied' }), ['Ingénieur web']);
  assert.deepEqual(titles({ query: 'ingenieur' }), ['Ingénieur web']);
  assert.deepEqual(titles({ query: 'priya quillmark' }), ['React Developer']);
  assert.deepEqual(titles({ query: 'nothing here' }), []);
  // A job that was just moved stays where it was until the filter changes.
  const [first] = store.arrange({ stage: 'applied' });
  store.move(first.id, 'interview');
  assert.deepEqual(titles({ stage: 'applied', keep: new Set([first.id]) }), ['Ingénieur web']);
  assert.deepEqual(plain(store.counts()), { saved: 1, applied: 0, interview: 2, offer: 0, closed: 1, open: 3 });
});

test('removed jobs come back exactly as they were', () => {
  const { store } = openTab();
  const { job } = store.add({ title: 'A', notes: 'keep me', next: { text: 'Call', date: '2027-01-02' } });
  store.add({ title: 'B' });
  const removed = store.remove(job.id);
  assert.equal(store.jobs.length, 1);
  store.restore(removed);
  assert.deepEqual(plain(store.get(job.id)), plain(job));
  assert.equal(store.jobs.length, 2);
  assert.deepEqual(plain(store.remove('missing')), []);
});

test('the list has a limit and long text is trimmed', () => {
  const saved = new Map([[key, JSON.stringify({ version: 1, jobs: Array.from({ length: 499 }, (_, index) => ({ title: 'Job ' + index })) })]]);
  const { store } = openTab(saved);
  assert.equal(store.jobs.length, 499);
  assert.equal(store.add({ title: 'x'.repeat(500), posting: 'y'.repeat(50000) }).job.posting.length, store.limits.posting);
  assert.match(store.add({ title: 'One too many' }).error, /holds 500 jobs/);
  assert.equal(store.jobs.length, 500);
});

test('two tabs add to the same list and hear about each other', () => {
  const saved = new Map();
  const [one, two] = [openTab(saved), openTab(saved)];
  const first = one.store.add({ title: 'From one' }).job;
  two.fire({ type: 'storage', key });
  assert.equal(two.events.at(-1).type, 'skillbridge:jobs-change');
  assert.equal(two.events.at(-1).detail.external, true);
  two.store.add({ title: 'From two' });
  // Tab one has not heard yet, but its next change still starts from the newest list.
  one.store.update(first.id, { notes: 'Edited' });
  assert.deepEqual(plain(one.api.list().map(job => job.title).sort()), ['From one', 'From two']);
  two.fire({ type: 'storage', key: 'skillbridge-theme' });
  assert.notEqual(two.api.get(first.id).notes, 'Edited');
  two.fire({ type: 'storage', key });
  assert.equal(two.api.get(first.id).notes, 'Edited');
  saved.clear();
  two.fire({ type: 'storage', key: null });
  assert.equal(two.store.jobs.length, 0);
});

test('blocked or full storage keeps the page working and says so', () => {
  const blocked = openTab(new Map(), { blocked: true }).store;
  assert.match(blocked.message, /could not save/);
  const { job } = blocked.add({ title: 'Only here' });
  blocked.move(job.id, 'applied');
  assert.equal(blocked.get(job.id).status, 'applied');
  const full = openTab(new Map(), { full: true }).store;
  assert.equal(full.message, '');
  full.add({ title: 'Only here' });
  assert.match(full.message, /could not save/);
  assert.equal(full.jobs.length, 1);
});

test('saved data is checked, and data it cannot read is set aside', () => {
  const good = { id: 'abcdefghij', title: 'Good', status: 'applied', log: [{ at: '2026-12-01', status: 'applied' }], createdAt: '2026-12-01T00:00:00.000Z' };
  const odd = [good, { ...good, title: 'Same id' }, null, 7, { title: 5 }, { id: '<b>', title: 'Odd', status: 'nope', url: 'javascript:1', log: 'x', next: { text: 9 }, notes: {}, notSkills: ['react', 4, 'NO GOOD'] }];
  const { store } = openTab(new Map([[key, JSON.stringify({ version: 1, jobs: odd })]]));
  assert.deepEqual(plain(store.jobs.map(job => job.title)), ['Good', 'Odd']);
  const job = store.jobs[1];
  assert.match(job.id, /^[a-z]{10}$/);
  assert.deepEqual(plain([job.status, job.url, job.next, job.notes, job.notSkills]), ['saved', '', null, '', ['react']]);
  assert.equal(job.log.length, 1);

  for (const raw of ['{broken', '{"version":2,"jobs":[]}']) {
    const tab = openTab(new Map([[key, raw]]));
    assert.match(tab.store.message, /could not be read/);
    assert.equal(tab.saved.get(key), raw);
    tab.store.add({ title: 'New' });
    assert.equal(tab.saved.get(key + ':unread'), raw);
    assert.equal(tab.store.message, '');
  }
});

test('the same posting is recognised, by address or by title and company', () => {
  const { store } = openTab();
  store.add({ title: 'Web Developer', company: 'Osier Health', url: 'https://jobs.example.com/1' });
  assert.ok(store.duplicateOf({ title: 'Other', url: 'https://jobs.example.com/1' }));
  assert.ok(store.duplicateOf({ title: 'web  developer', company: 'OSIER HEALTH' }));
  assert.equal(store.duplicateOf({ title: 'Web Developer', company: 'Osier Health', url: 'https://jobs.example.com/2' }), undefined);
  assert.equal(store.duplicateOf({ title: 'Web Developer' }), undefined);
});

test('fit sorts skills by what the posting asks and what the person has', () => {
  const { store, posting, skills } = openTab();
  const { job } = store.add({ title: 'A', posting: store.samplePosting, notSkills: ['css'] });
  const repos = { react: ['skybridge-ui'], node: ['api-notes'] };
  const fit = plain(store.fitOf(job, { posting, skills }, { plan: ['html', 'css', 'react'], done: ['html'], reposFor: skill => repos[skill] ?? [] }));
  const states = list => Object.fromEntries(list.map(item => [item.key, item.state]));
  assert.deepEqual(states(fit.required), { html: 'done', javascript: 'gap', react: 'plan', typescript: 'gap', accessibility: 'gap' });
  assert.equal(fit.nice.find(item => item.key === 'node').state, 'repo');
  assert.deepEqual(fit.required.find(item => item.key === 'react').repos, ['skybridge-ui']);
  assert.ok(fit.missing.includes('typescript') && !fit.missing.includes('node') && !fit.missing.includes('css'));
  assert.deepEqual(fit.others.map(item => item.name), ['GraphQL']);
});

test('a next step becomes one calendar event', () => {
  const { store } = openTab();
  const { job } = store.add({ title: 'Développeuse; web', company: 'Osier, Health', contactName: 'Priya', url: 'https://jobs.example.com/1',
    next: { text: 'Interview', date: '2026-12-31', time: '23:30' } });
  const now = new Date('2026-12-22T10:00:00Z');
  const file = store.toICS(job, now);
  assert.ok(file.endsWith('END:VCALENDAR\r\n'));
  assert.match(file, /DTSTART:20261231T233000\r\nDTEND:20270101T003000\r\n/);
  const unfolded = file.replace(/\r\n /g, '');
  assert.match(unfolded, /SUMMARY:Interview: Développeuse\\; web at Osier\\, Health\r\n/);
  assert.match(unfolded, /DESCRIPTION:Contact: Priya\r\n/);
  assert.ok(file.split('\r\n').every(row => Buffer.byteLength(row) <= 75));
  const uid = text => /UID:(.+)/.exec(text)[1];
  store.setNext(job.id, { text: 'Interview', date: '2027-01-04' });
  const later = store.toICS(store.get(job.id), new Date('2026-12-23T10:00:00Z'));
  assert.equal(uid(later), uid(file));
  assert.match(later, /DTSTART;VALUE=DATE:20270104\r\nDTEND;VALUE=DATE:20270105\r\n/);
  store.finishNext(job.id);
  assert.equal(store.toICS(store.get(job.id)), '');
  store.setNext(job.id, { text: 'Offer call', date: '2027-01-08' });
  assert.notEqual(uid(store.toICS(store.get(job.id))), uid(file));
});

test('a CSV export is quoted, safe to open in a spreadsheet and comes back the same', () => {
  const one = openTab();
  const { job } = one.store.add({
    title: '=HYPERLINK("https://evil.example","x")', company: 'Harrow, "Pike"', location: 'Leeds', workplace: 'Hybrid', salary: '-5%', experience: '+3 years',
    url: 'https://jobs.example.com/1', contactName: '@priya', contactEmail: 'priya@example.com', notes: "- first line\n'=quoted\n\tthird", posting: one.store.samplePosting,
    next: { text: 'Follow up; then wait', date: '2027-01-05', time: '09:00' },
  }, { at: '2026-12-01', now: new Date(2026, 11, 1, 12) });
  one.store.move(job.id, 'applied', { at: '2026-12-03', now: 1e12 });
  one.store.setNext(job.id, { text: 'Send portfolio', date: '2026-12-04' });
  one.store.finishNext(job.id, '2026-12-04');
  one.store.move(job.id, 'closed', { outcome: 'withdrew', at: '2026-12-10', now: 2e12 });
  one.store.setNext(job.id, { text: 'Ask again', date: '2027-03-01' });
  one.store.add({ title: "'=literal", company: 'B' });
  const csv = one.store.toCSV();
  assert.ok(csv.startsWith('\ufeffTitle,Company,Status,'));
  assert.ok(csv.includes('"\'=HYPERLINK(""https://evil.example"",""x"")"'));
  assert.ok(csv.includes('"Harrow, ""Pike"""'));
  assert.ok(csv.includes("'-5%,'+3 years"));

  const two = openTab();
  const result = two.store.readCSV(csv);
  assert.deepEqual(plain([result.duplicates, result.empty, result.ignored, result.unknown]), [0, 0, [], []]);
  assert.equal(two.store.jobs.length, 0);
  assert.equal(two.store.importJobs(result.jobs).length, 2);
  const strip = ({ id, movedAt, notSkills, next, ...rest }) => ({ ...rest, next: next && { ...next, id: '' } });
  const back = title => plain(strip(two.store.jobs.find(item => item.title === title)));
  assert.deepEqual(back(job.title), plain(strip(one.store.get(job.id))));
  assert.equal(two.store.jobs.some(item => item.title === "'=literal"), true);
  // The same file again adds nothing.
  assert.deepEqual(plain([two.store.readCSV(csv).jobs.length, two.store.readCSV(csv).duplicates]), [0, 2]);
});

test('an import understands the columns people use in their own trackers', () => {
  const { store } = openTab();
  const text = 'Employer;Position;Application Status;Date Applied;Follow up;Recruiter;Remote?;Mood\r\n' +
    'Tidewell;Product Engineer;Phone screen;14/12/2026;20/12/2026;priya@example.com;Yes;good\r\n' +
    'Quillmark;"React; Developer";Ghosted;03/11/2026;;Sam;no;\r\n' +
    'Lumen Row;Junior Developer;Mystery;;;;;\r\n;;;;;;;\r\n;;Applied;;;;;\r\n';
  const { jobs, ignored, unknown, empty, dates } = store.readCSV(text, { day: '2026-12-22' });
  assert.deepEqual(plain(jobs.map(job => [job.title, job.company, job.status, job.outcome])), [
    ['Product Engineer', 'Tidewell', 'interview', ''], ['React; Developer', 'Quillmark', 'closed', 'silent'], ['Junior Developer', 'Lumen Row', 'saved', ''],
  ]);
  assert.deepEqual(stages(jobs[0]), [['2026-12-14', 'applied'], ['2026-12-14', 'interview']]);
  assert.deepEqual(plain([jobs[0].next.text, jobs[0].next.date, jobs[0].contactEmail, jobs[0].workplace]), ['Follow up', '2026-12-20', 'priya@example.com', 'Remote']);
  assert.deepEqual(plain([jobs[1].contactName, jobs[1].workplace]), ['Sam', '']);
  assert.deepEqual(plain([ignored, unknown, empty, dates]), [['Mood'], ['Mystery'], 1, { known: true, dayFirst: true }]);
});

test('an import asks about dates that can be read two ways', () => {
  const { store } = openTab();
  const text = 'Company,Title,Applied\nTidewell,Engineer,03/04/2026\n';
  const applied = options => { const { jobs, dates } = store.readCSV(text, { day: '2026-12-22', ...options }); return [dates.known, jobs[0].log[0].at]; };
  assert.deepEqual(plain(applied()), [false, '2026-04-03']);
  assert.deepEqual(plain(applied({ dayFirst: false })), [false, '2026-03-04']);
  const american = store.readCSV('Company,Title,Applied\nTidewell,Engineer,12/25/2025\nQuillmark,Engineer,3 Apr 2026\nOsier,Engineer,"April 5, 2026"\n', { day: '2026-12-22' });
  assert.deepEqual(plain(american.jobs.map(job => job.log[0].at)), ['2025-12-25', '2026-04-03', '2026-04-05']);
  assert.equal(american.dates.known, true);
});

test('an import explains a file it cannot use', () => {
  const { store } = openTab();
  assert.match(store.readCSV('').error, /empty/);
  assert.match(store.readCSV('Name,Colour\nA,B\n').error, /Title or Company/);
  assert.deepEqual(plain(store.readCSV('Title\n').jobs), []);
});
