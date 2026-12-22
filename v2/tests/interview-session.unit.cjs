// Node-only tests of the practice sessions: which questions are asked and what
// the ratings add up to.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const app = path.resolve(__dirname, '..');
const plain = value => JSON.parse(JSON.stringify(value));
// Objects made in the page's own realm have other prototypes.
const same = (actual, expected) => assert.deepEqual(plain(actual), plain(expected));
const window = {};
const context = vm.createContext({ window, crypto: globalThis.crypto });
for (const name of ['interview-bank.js', 'interview-store.js', 'interview-session.js']) vm.runInContext(readFileSync(path.join(app, name), 'utf8'), context);
const { SkillBridgeSession: session, SkillBridgeInterviewStore: store } = window;

const rows = store.newPrep({ requirements: 'React and TypeScript\nWork with designers\nSQL reporting\nAutomated testing' }).rows;
const ids = list => list.map(entry => entry.question.id);

test('every length and focus gives that many different questions of the right kind', () => {
  for (const seed of [1, 2, 3, 99]) for (const count of [3, 5, 8]) for (const focus of ['job', 'technical', 'behavioural']) for (const given of [rows, []]) {
    const list = session.plan({ rows: given, focus, count, seed });
    assert.equal(list.length, count, [focus, count, seed].join());
    assert.equal(new Set(list.map(entry => entry.question.id + entry.requirement)).size, count);
    if (focus !== 'job') assert.ok(list.every(entry => entry.question.kind === focus), focus);
  }
  assert.equal(session.plan({ rows, count: 4 }).length, 5);
});

test('the same seed gives the same session and another seed a different one', () => {
  const plan = seed => ids(session.plan({ rows, focus: 'behavioural', count: 5, seed }));
  same(plan(7), plan(7));
  assert.ok([1, 2, 3, 4].some(seed => plan(seed).join() !== plan(7).join()));
});

test('a session for the job starts with an introduction and the weakest requirements', () => {
  const list = store.newPrep({ requirements: 'SQL reporting\nWork with designers\nAutomated testing' }).rows;
  store.editAnswer(list[0]).rating = 'ready';
  store.editAnswer(list[1]).rating = 'getting';
  store.editAnswer(list[2]).rating = 'shaky';
  const plan = session.plan({ rows: list, focus: 'job', count: 5, seed: 3 });
  assert.equal(plan[0].question.id, 'open-about-yourself');
  same(plan.slice(1, 4).map(entry => entry.requirement), ['Automated testing', 'Work with designers', 'SQL reporting']);
  same(plan.slice(1, 4).map(entry => entry.rowId), [list[2].id, list[1].id, list[0].id]);
  // The question worked on at the workbench is the one that comes up.
  list[2].question = 'testing-mocks';
  assert.equal(session.plan({ rows: list, focus: 'job', count: 3, seed: 3 })[0].question.id, 'testing-mocks');
  // Skipped lines are not asked about.
  store.setSkipped(list[1], true);
  assert.ok(session.plan({ rows: list, focus: 'job', count: 8, seed: 3 }).every(entry => entry.requirement !== 'Work with designers'));
});

test('“Tell me about a time you did this” is left for the workbench unless it was prepared there', () => {
  const list = store.newPrep({ requirements: 'React' }).rows;
  assert.equal(store.questionOf(list[0]).id, 'practice-did-this');
  assert.notEqual(session.plan({ rows: list, focus: 'job', count: 3 })[0].question.id, 'practice-did-this');
  store.editAnswer(list[0]).notes = 'My story';
  assert.equal(session.plan({ rows: list, focus: 'job', count: 3 })[0].question.id, 'practice-did-this');
});

test('a requirement that names no subject gets the open question, once for each', () => {
  const list = store.newPrep({ requirements: 'Fluent German\nA clean driving licence' }).rows;
  const plan = session.plan({ rows: list, focus: 'job', count: 3 });
  same(plan.slice(0, 2).map(entry => entry.question.id), ['practice-did-this', 'practice-did-this']);
  same(plan.slice(0, 2).map(entry => entry.requirement).sort(), ['A clean driving licence', 'Fluent German']);
  assert.notEqual(plan[2].question.id, 'practice-did-this');
});

test('questions from the last sessions come back only when nothing else is left', () => {
  const first = session.plan({ rows, focus: 'technical', count: 5, seed: 1 });
  const history = [{ items: first.map(entry => ({ question: entry.question.id })) }];
  const second = session.plan({ rows, focus: 'technical', count: 5, seed: 1, recent: session.recentQuestions(history) });
  assert.equal(ids(second).some(id => ids(first).includes(id)), false);
});

test('technical questions come from the posting, else the career plan, else common ground', () => {
  assert.ok(session.plan({ rows, focus: 'technical', count: 3, skills: ['go'] }).every(entry => entry.requirement));
  assert.ok(session.plan({ focus: 'technical', count: 5, skills: ['go'] }).every(entry => entry.question.skill === 'go'));
  assert.equal(session.sourceOf({ rows, focus: 'technical' }), 'React, TypeScript, SQL and Automated testing, as named in the posting.');
  assert.equal(session.sourceOf({ focus: 'technical', skills: ['go', 'sql', 'nonsense'] }), 'Go and SQL, from your career plan.');
  assert.match(session.sourceOf({ focus: 'technical' }), /^JavaScript, API design, SQL and 2 more\. Add a posting/);
  assert.match(session.sourceOf({ focus: 'job' }), /Add a job posting/);
});

test('ratings add up to a headline that does not flatter', () => {
  const of = (...ratings) => session.headline(session.tally(ratings.map(rating => ({ rating, seconds: 10 }))));
  assert.equal(of('ready', 'ready', 'ready'), 'You rated all 3 ready');
  assert.equal(of('ready', 'shaky', null), '1 of 3 rated ready');
  assert.equal(of('getting', 'shaky'), 'None ready yet, 1 getting there');
  assert.equal(of('shaky', 'shaky', null), '2 of 3 felt shaky');
  assert.equal(of(null, null), '2 questions practised');
  assert.equal(of('shaky'), 'Still shaky');
  assert.equal(session.describe(session.tally([{ rating: 'ready' }, { rating: 'shaky' }, { rating: null }])), '1 ready, 1 shaky, 1 not rated');
  same([0, 59.9, 60, 135].map(session.clock), ['0:00', '0:59', '1:00', '2:15']);
});

test('progress compares first and latest sessions only when there are enough', () => {
  const of = (...ratings) => ({ items: ratings.map(rating => ({ rating })) });
  assert.equal(session.progress([of('ready'), of('ready'), of('ready')]), null);
  same(session.progress([of('shaky', 'ready'), of('shaky', 'shaky'), of(null, null), of('ready', 'shaky'), of('ready', 'ready')]), { before: 25, now: 75, size: 2 });
  assert.equal(session.progress([of('ready'), of('ready'), of('shaky'), of('shaky')]).now, 0);
});
