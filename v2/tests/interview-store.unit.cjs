// Node-only tests of the interview preps: reading postings, matching, answers,
// states, what is saved and how the older single draft is taken over.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const app = path.resolve(__dirname, '..');
const plain = value => JSON.parse(JSON.stringify(value));
// Objects made in the page's own realm have other prototypes.
const same = (actual, expected) => assert.deepEqual(plain(actual), plain(expected));

function load(initial = {}) {
  const items = new Map(Object.entries(initial));
  const localStorage = {
    full: false,
    getItem: key => items.get(key) ?? null,
    setItem(key, value) {
      if (localStorage.full) throw new Error('QuotaExceededError');
      items.set(key, String(value));
    },
    removeItem: key => { items.delete(key); },
  };
  const window = {};
  const context = vm.createContext({ window, localStorage, crypto: globalThis.crypto });
  for (const name of ['interview-bank.js', 'interview-store.js', 'resume-model.js']) vm.runInContext(readFileSync(path.join(app, name), 'utf8'), context);
  return { store: window.SkillBridgeInterviewStore, bank: window.SkillBridgeBank, resume: window.SkillBridgeResume, items, localStorage };
}

const { store, bank, resume } = load();
const rowOf = (prep, text) => prep.rows.find(row => row.quote.startsWith(text));
const wanted = prep => prep.rows.filter(row => !row.skipped).map(row => row.quote);
const posting = `Frontend Developer
Acme, London

About us
We make booking software.

What you’ll do
- Build interfaces in React
- Work with designers
  and product managers

Requirements:
- Automated testing
Benefits
- 28 days of holiday`;

test('a whole posting becomes requirements, and the rest is set aside but kept', () => {
  const prep = store.newPrep({ requirements: posting });
  same(wanted(prep), ['Build interfaces in React', 'Work with designers\nand product managers', 'Automated testing']);
  same(prep.rows.filter(row => row.skipped).map(row => row.quote),
    ['Frontend Developer', 'Acme, London', 'We make booking software.', '28 days of holiday']);
  // A plain list has no introduction, so nothing is set aside.
  same(wanted(store.newPrep({ requirements: 'SQL reporting\nData validation\n\nStakeholder interviews' })), ['SQL reporting', 'Data validation', 'Stakeholder interviews']);
  same(wanted(store.newPrep({ requirements: 'Requirements\nSQL\nExcel' })), ['SQL', 'Excel']);
});

test('a line that was put back or skipped by hand stays that way while the posting changes', () => {
  const prep = store.newPrep({ requirements: posting });
  store.setSkipped(rowOf(prep, 'We make'), false);
  store.setSkipped(rowOf(prep, 'Automated'), true);
  store.setSources(prep, { requirements: posting + '\n- Pension' });
  assert.ok(wanted(prep).includes('We make booking software.'));
  assert.ok(!wanted(prep).includes('Automated testing'));
  assert.ok(!wanted(prep).includes('Pension'));
  const again = store.openPrep(store.toSaved(prep));
  same(wanted(again), wanted(prep));
  // Lines typed before the heading that explains them follow along.
  const typed = store.newPrep({ requirements: 'Senior developer' });
  store.setSources(typed, { requirements: 'Senior developer\n\nRequirements\n- SQL' });
  same(wanted(typed), ['SQL']);
});

test('answers are kept for each question and the weakest rating is the state', () => {
  const prep = store.newPrep({ requirements: 'SQL reporting', resume: 'Built SQL reports.' });
  const [row] = prep.rows;
  same(store.statusOf(row), ['new', 'To prep']);
  assert.equal(store.isPristine(prep), false);
  const [first, second] = store.questionsOf(row);
  assert.equal(first.text, 'Tell me about a time your reporting or analysis helped someone make a decision. What did you do, and what changed?');
  assert.equal(store.questionsOf(row).length, 5);

  store.editAnswer(row).notes = 'I built it.';
  same(store.statusOf(row), ['evidence', 'Needs evidence']);
  row.attachment = 'Built SQL reports.';
  same(store.statusOf(row), ['drafted', 'Drafted']);
  store.editAnswer(row).rating = 'ready';
  same(store.statusOf(row), ['ready', 'Ready']);
  row.question = second.id;
  assert.equal(store.answerOf(row).notes, '');
  store.editAnswer(row).rating = 'shaky';
  same(store.statusOf(row), ['shaky', 'Shaky']);
  assert.equal(store.answerOf(row, first.id).notes, 'I built it.');
  same(store.progressOf(prep), { total: 1, ready: 0, states: ['shaky'] });
});

test('a chosen question stays available when the suggestions change', () => {
  const prep = store.newPrep({ requirements: 'SQL reporting' });
  const [row] = prep.rows;
  row.question = 'css-z-index-loses';
  assert.equal(store.questionOf(row).id, 'css-z-index-loses');
  assert.equal(store.questionsOf(row).at(-1).id, 'css-z-index-loses');
  row.question = 'not-in-the-bank';
  assert.equal(store.questionOf(row).id, store.questionsOf(row)[0].id);
});

test('free notes and STAR parts are both kept, and the chosen form is used', () => {
  const prep = store.newPrep({ requirements: 'SQL' });
  const [row] = prep.rows;
  const answer = store.editAnswer(row);
  answer.notes = 'Free text';
  answer.mode = 'star';
  same(store.writtenIn(answer), { notes: 'Free text', text: 'Free text' });
  answer.parts.result = 'It took 2 minutes';
  answer.parts.situation = 'Slow report';
  same(store.writtenIn(answer).parts, [{ label: 'Situation', text: 'Slow report' }, { label: 'Result', text: 'It took 2 minutes' }]);
  answer.mode = 'free';
  assert.equal(store.writtenIn(answer).notes, 'Free text');
  const [saved] = store.openPrep(store.toSaved(prep)).rows;
  same(saved.answers, plain(row.answers));
});

test('next goes to what is missing first, then to what is not ready', () => {
  const prep = store.newPrep({ requirements: 'SQL\nExcel\nPython', resume: 'Did it all.' });
  for (const row of prep.rows) {
    row.gap = true;
    store.editAnswer(row).notes = 'Something';
  }
  prep.rows[2].answers = {};
  same([store.nextRow(prep).row.quote, store.nextRow(prep).reason], ['Python', 'unanswered']);
  store.editAnswer(prep.rows[2]).notes = 'Now too';
  store.editAnswer(prep.rows[1]).rating = 'ready';
  same([store.nextRow(prep).row.quote, store.nextRow(prep).reason], ['Python', 'practise']);
  store.editAnswer(prep.rows[2]).rating = 'ready';
  assert.equal(store.nextRow(prep), null);
});

test('the old draft moves over with nothing lost, even where lines are read differently now', () => {
  const draft = {
    version: 1, requirements: 'What we offer\nSQL reporting\nBuild APIs', resume: 'Built SQL reports.',
    rows: [
      // This version reads the first line as a heading. Its notes must survive.
      { key: 'what we offer', quote: 'What we offer', source: 'What we offer', notes: 'Odd but mine', gap: false, skipped: false },
      { key: 'sql reporting', quote: 'SQL reporting', source: 'SQL reporting', notes: 'Story', attachment: 'Built SQL reports.', gap: false, skipped: false },
      { key: 'build apis', quote: 'Build APIs', source: 'Build APIs', notes: '', nextStep: 'Read a book', gap: true, skipped: false },
    ],
    archive: [{ key: 'excel', quote: 'Excel', source: '- Excel', notes: 'Pivot tables', ambiguous: true }], active: 2,
  };
  const { store: fresh, items } = load({ 'skillbridge-interview-v1': JSON.stringify(draft) });
  const { doc, error } = fresh.read();
  assert.equal(error, '');
  const prep = fresh.openPrep(doc.preps[doc.active]);
  same(prep.rows.map(row => row.quote), ['SQL reporting', 'Build APIs']);
  assert.equal(fresh.answerOf(prep.rows[0]).notes, 'Story');
  assert.equal(prep.rows[0].attachment, 'Built SQL reports.');
  same([prep.rows[1].gap, prep.rows[1].nextStep], [true, 'Read a book']);
  assert.equal(prep.activeId, prep.rows[1].id);
  const kept = [...prep.archive.values()].map(row => [row.quote, Object.values(row.answers)[0].notes, row.ambiguous]);
  same(kept, [['What we offer', 'Odd but mine', false], ['Excel', 'Pivot tables', true]]);
  // What people already had in their queue is not set aside behind their back.
  assert.ok(prep.rows.every(row => !row.skipped));
  assert.equal(items.has('skillbridge-interview-v1'), false);
  assert.equal(JSON.parse(items.get('skillbridge-interview-v2')).version, 2);
});

test('an old draft written after the change is added next to the preps, once', () => {
  const draft = { version: 1, requirements: 'SQL', resume: '', rows: [], archive: [], active: 0 };
  const { store: fresh, items } = load({ 'skillbridge-interview-v1': JSON.stringify(draft) });
  fresh.read();
  items.set('skillbridge-interview-v1', JSON.stringify(draft));
  assert.equal(Object.keys(fresh.read().doc.preps).length, 1);
  items.set('skillbridge-interview-v1', JSON.stringify({ ...draft, requirements: 'Excel' }));
  same(Object.values(fresh.read().doc.preps).map(prep => prep.requirements), ['SQL', 'Excel']);
  // The old copy stays when the new one cannot be written.
  const full = load({ 'skillbridge-interview-v1': JSON.stringify(draft) });
  full.localStorage.full = true;
  assert.equal(Object.keys(full.store.read().doc.preps).length, 1);
  assert.ok(full.items.has('skillbridge-interview-v1'));
});

test('damaged data is dropped piece by piece', () => {
  for (const value of [null, [], 'x', { version: 1 }, { version: 3, preps: {} }, { version: 2, preps: [] }]) assert.equal(store.normalise(value), null);
  const doc = store.normalise({
    version: 2, active: 'gone', preps: {
      good: { requirements: 'SQL\nExcel', resume: '', title: '  Data\n analyst ', jobId: 7, active: 1.5, rows: [
        { key: 'sql', quote: 'SQL', notes: 'old field', answers: { 'practice-did-this': { notes: 5, rating: 'great', mode: 'poem', parts: { action: 'Did', extra: 'x' } }, 'Bad Id': { notes: 'x' } } },
        'not a row', { key: 'excel' }], ask: { picked: ['ask-peer-surprise', 4], own: [{ text: ' ' }, { text: 'Why?' }, null] } },
      bad: { requirements: 5, resume: '' }, 'has space': { requirements: '', resume: '' },
    },
    sessions: [{ at: 'soon', items: [{}] }, { at: '2026-12-01T10:00:00Z', items: [{ question: 'sql-last-seat', rating: 'ready', seconds: -4 }, null], focus: 'x' }, { at: '2026-12-01T10:00:00Z', items: [] }],
  });
  same(Object.keys(doc.preps), ['good']);
  const { good } = plain(doc.preps);
  assert.equal(good.title, 'Data analyst');
  assert.equal(good.jobId, null);
  assert.equal(good.active, -1);
  same(good.rows[0].answers, { 'practice-did-this': { notes: '', parts: { action: 'Did' }, mode: 'free', rating: null } });
  same(good.rows.slice(1), [null, null]);
  same(good.ask, { picked: ['ask-peer-surprise'], own: [{ text: 'Why?', on: true }] });
  assert.equal(doc.active, null);
  same(doc.sessions, [{ at: '2026-12-01T10:00:00.000Z', prepId: '', title: '', focus: 'job', items: [{ question: 'sql-last-seat', rating: 'ready', seconds: 0 }] }]);
  assert.equal(load({ 'skillbridge-interview-v2': '{oops' }).store.read().error, 'Your saved prep could not be read in this browser.');
});

test('an untouched sample is never stored, and an empty document leaves no key', () => {
  const { store: fresh, items } = load();
  const prep = fresh.newPrep(fresh.sample);
  assert.equal(fresh.isPristine(prep), true);
  assert.equal(fresh.nameOf(prep), 'Sample job');
  fresh.commit(doc => fresh.place(doc, prep));
  assert.equal(items.size, 0);
  fresh.editAnswer(prep.rows[0]).notes = 'Mine';
  fresh.commit(doc => fresh.place(doc, prep));
  assert.equal(JSON.parse(items.get(fresh.key)).active, prep.id);
  // Rows without work take little room.
  same(JSON.parse(items.get(fresh.key)).preps[prep.id].rows[1], { key: 'data validation', quote: 'Data validation', source: 'Data validation' });
  fresh.editAnswer(prep.rows[0]).notes = '';
  fresh.commit(doc => fresh.place(doc, prep));
  assert.equal(items.size, 0);
});

test('tabs that work on different jobs do not overwrite each other', () => {
  const tab = load();
  const first = tab.store.newPrep({ title: 'One', requirements: 'SQL' });
  const second = tab.store.newPrep({ title: 'Two', requirements: 'Excel' });
  tab.store.commit(doc => tab.store.place(doc, first, new Date('2026-12-01')));
  tab.store.commit(doc => tab.store.place(doc, second, new Date('2026-12-02')));
  tab.store.editAnswer(first.rows[0]).notes = 'Later work';
  const { doc } = tab.store.commit(saved => tab.store.place(saved, first, new Date('2026-12-03')));
  same(tab.store.listPreps(doc).map(prep => prep.title), ['One', 'Two']);
  // Saving without a change keeps the date, so the list does not jump about.
  const unchanged = tab.store.commit(saved => tab.store.place(saved, second, new Date('2026-12-09')));
  assert.equal(unchanged.doc.preps[second.id].updatedAt, '2026-12-02T00:00:00.000Z');
});

test('what could not be written stays available and is written with the next change', () => {
  const tab = load();
  const first = tab.store.newPrep({ title: 'One', requirements: 'SQL' });
  tab.localStorage.full = true;
  assert.equal(tab.store.commit(doc => tab.store.place(doc, first)).ok, false);
  tab.localStorage.full = false;
  const second = tab.store.newPrep({ title: 'Two', requirements: 'Excel' });
  const { ok, doc } = tab.store.commit(saved => tab.store.place(saved, second));
  assert.equal(ok, true);
  same(Object.values(doc.preps).map(prep => prep.title), ['One', 'Two']);
});

test('passages are matched whole, ranked and shown without their bullet', () => {
  const passages = store.parsePassages('- Shared SQL results.\n- Did SQL reporting.\n\nUnrelated');
  const { suggested, other } = store.findPassages('SQL reporting', passages);
  same(suggested.map(result => [result.passage.quote, result.label]), [['- Did SQL reporting.', 'Exact phrase'], ['- Shared SQL results.', 'Shared words']]);
  assert.equal(other.length, 1);
  assert.equal(store.withoutBullet('- Did SQL reporting.'), 'Did SQL reporting.');
  same(store.addPassages('- Did SQL reporting.\n', '- Did SQL reporting.\n- New one'), { text: '- Did SQL reporting.\n\n- New one', added: 1 });
  same(store.addPassages('', 'One'), { text: 'One', added: 1 });
});

test('the résumé builder gives passages without contact details or headings', () => {
  const text = store.excerptsFrom(resume, {
    version: 1, basics: { name: 'Zoë Tester', email: 'zoe@example.com' }, summary: 'Front-end developer.',
    experience: [{ title: 'Developer', company: 'SQL Co', bullets: ['Built the checkout'] }],
    projects: [{ name: 'SQL', url: 'https://example.com/x', bullets: ['Wrote a parser'] }],
  });
  assert.doesNotMatch(text, /zoe@|Zoë|EXPERIENCE|PROJECTS|https/);
  assert.match(text, /^Front-end developer\.\n\nDeveloper\nSQL Co\n- Built the checkout\n\nSQL\n- Wrote a parser$/);
});

test('every question the store relies on is in the bank', () => {
  for (const id of ['practice-did-this', 'open-about-yourself', 'close-questions-for-us']) assert.ok(bank.find(id), id);
});
