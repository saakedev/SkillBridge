'use strict';
// Node-only tests of the interview question bank and the rules that pick from it.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const app = path.resolve(__dirname, '..');
const read = name => readFileSync(path.join(app, name), 'utf8');
function load() {
  const window = {};
  const context = vm.createContext({ window, URL, URLSearchParams });
  vm.runInContext(read('interview-bank.js'), context);
  vm.runInContext(read('career-data.js') + ';this.skills = careerSkills;', context);
  return { bank: window.SkillBridgeBank, skills: context.skills };
}
const { bank, skills } = load();
const plain = value => JSON.parse(JSON.stringify(value));
const ids = list => Array.from(list, item => item.id);
const requirement = (quote, more) => bank.questionsFor({ quote, ...more });

test('every question has a unique slug, unique text, and specific points and follow-ups', () => {
  const kinds = new Set(['behavioural', 'technical', 'opening', 'closing']);
  const seen = { id: new Set(), text: new Set() };
  for (const item of bank.questions) {
    assert.match(item.id, /^[a-z\d]+(?:-[a-z\d]+)+$/, item.id);
    assert.ok(kinds.has(item.kind), item.id);
    assert.equal(typeof (item.kind === 'technical' ? item.skill : item.theme), 'string', item.id);
    assert.ok(item.covers.length >= 2 && item.covers.length <= 4, item.id + ' covers');
    assert.ok(item.followUps.length >= 1 && item.followUps.length <= 3, item.id + ' follow-ups');
    for (const field of ['id', 'text']) {
      assert.ok(!seen[field].has(item[field]), 'repeated: ' + item[field]);
      seen[field].add(item[field]);
    }
    for (const line of [item.text, ...item.covers, ...item.followUps]) {
      assert.equal(line, line.trim(), item.id);
      assert.ok(line.length > 2 && line.length <= 180, item.id + ': ' + line);
      assert.doesNotMatch(line, /—|'|\s{2}/, item.id + ': ' + line);
    }
    for (const line of [item.text, ...item.followUps]) assert.match(line, /[.?]$/, item.id + ': ' + line);
    for (const line of item.covers) assert.doesNotMatch(line, /\.$/, item.id + ': ' + line);
  }
});

test('every catalogue skill and the planned ones have four or five questions', () => {
  const planned = ['git', 'testing', 'accessibility', 'java', 'spring', 'csharp', 'aspnet', 'go', 'airflow', 'dbt',
    'spark', 'e2e', 'web-security', 'threat-modelling', 'security-scanning', 'android-architecture', 'swift-concurrency', 'xcode-testing'];
  for (const key of new Set([...Object.keys(skills), ...planned])) {
    const count = bank.questions.filter(item => item.skill === key).length;
    assert.ok(count >= 4 && count <= 5, key + ' has ' + count);
    assert.ok(bank.skills[key], key);
  }
});

test('behavioural questions cover eleven themes and closing ones cover who you are talking to', () => {
  const themes = ['ownership', 'conflict', 'failure', 'ambiguity', 'deadlines', 'feedback', 'collaboration', 'learning',
    'leadership', 'customer-impact', 'incident'];
  for (const theme of themes) {
    assert.equal(bank.questions.filter(item => item.kind === 'behavioural' && item.theme === theme).length, 4, theme);
    assert.ok(bank.themes[theme], theme);
  }
  assert.deepEqual(plain(bank.askInterviewer.map(group => group.key)),
    ['ask-recruiter', 'ask-hiring-manager', 'ask-peer', 'ask-leadership']);
  for (const group of bank.askInterviewer) assert.ok(group.label && group.questions.length >= 3, group.key);
  const texts = bank.questions.map(item => item.text);
  assert.ok(texts.includes('Tell me about yourself.'));
  assert.ok(texts.some(text => text.startsWith('Why this role')));
});

// The wording the interview view had before the bank existed.
const incident = 'Tell me about an incident you had to explain. Who needed to hear from you, and what did they need to know?';
const customers = 'Walk me through an incident you had to explain to customers. How did you decide what to tell them?';
const analysis = 'Tell me about a time your reporting or analysis helped someone make a decision. What did you do, and what changed?';
const problem = 'Walk me through a time you found or prevented a problem. How did you find it, and how did you know your response worked?';
const input = 'Tell me about a time you needed input from other people to move something forward. How did you get it, and what did you do with it?';
const rehearsals = [
  [{ quote: 'SQL reporting' }, analysis, 'How did you check the result, and what would you change next time?'],
  [{ quote: 'SQL reporting', attachment: 'Built a SQL reporting dashboard for weekly order reviews.' }, analysis,
    'How did you choose what to show, and how did you check it was accurate?'],
  [{ quote: 'SQL reporting', attachment: 'Maintained SQL reporting queries and documented reconciliation steps.' }, analysis,
    'How did you check that the query matched the source data?'],
  [{ quote: 'Data validation' }, problem, 'What did you check yourself, and what would have told you the approach was failing?'],
  [{ quote: 'Stakeholder interviews' }, input, 'What did you do when people had different needs or incomplete information?'],
  [{ quote: 'Explain outages to customers' }, customers, 'What did you tell customers while the cause was unclear? What changed once you knew more?'],
  [{ quote: 'Explain outages to customers', attachment: 'Wrote the postmortem.' }, customers,
    'What would you tell customers while the cause was still unknown? How would your message change once you could confirm it?'],
  [{ quote: 'Incident communication' }, incident, 'How did you separate what you knew from what was still uncertain?'],
  [{ quote: 'Incident communication', attachment: 'Ran the retrospective' }, incident,
    'What did you include in the recap that you could not have said during the incident?'],
  [{ quote: 'Juggling' }, 'Tell me about a time you did this.', 'What did you own, and how did it turn out?'],
  [{ quote: 'Data validation', attachment: 'x', gap: true }, problem, 'What have you done in a similar situation? Where would you need support?'],
];

test('the first question for a requirement keeps the existing wording', () => {
  for (const [row, question, follow] of rehearsals) {
    assert.deepEqual(plain(bank.rehearse(row)), { question, follow });
    const [first] = bank.questionsFor(row);
    assert.equal(first.text, question);
    assert.deepEqual(plain(first.followUps), [follow]);
    assert.equal(first.kind, 'behavioural');
    assert.ok(first.covers.length >= 2);
    assert.equal(bank.find(first.id).text, question);
  }
  assert.equal(bank.questionsFor().length, 5);
  assert.equal(bank.questionsFor({ quote: null, limit: 1 })[0].text, 'Tell me about a time you did this.');
});

test('a requirement that names a skill gets its technical questions next, without repeats', () => {
  const react = requirement('Strong React experience');
  assert.equal(react.length, 5);
  assert.ok(react.slice(1).every(item => item.skill === 'react'));
  const both = requirement('React and TypeScript');
  assert.deepEqual(plain(both.slice(1).map(item => item.skill)), ['react', 'typescript', 'react', 'typescript']);
  const long = requirement('React, SQL and working with designers', { limit: 40 });
  assert.equal(new Set(ids(long)).size, long.length);
  assert.deepEqual(plain(requirement('React and TypeScript')), plain(both));
});

test('themes come from the wording of the requirement, closest question first', () => {
  assert.equal(requirement('Mentor junior developers')[1].id, 'lead-helped-someone-grow');
  assert.equal(requirement('Communicate with non-technical stakeholders')[1].id, 'collab-explain-simply');
  assert.equal(requirement('Join the on-call rotation')[1].id, 'incident-first-ten-minutes');
  assert.equal(requirement('SQL performance tuning')[1].id, 'sql-query-got-slow');
  // One place is kept for a behavioural question when a skill could fill the list.
  const mixed = requirement('Own our React front end');
  assert.deepEqual(plain(mixed.map(item => item.skill ?? item.theme)), ['ownership', 'react', 'react', 'react', 'ownership']);
  assert.ok(requirement('Kubernetes', { gap: true }).some(item => item.theme === 'learning'));
  // Nothing recognised: general questions, never someone else's technology.
  assert.deepEqual(plain(requirement('Go to market with the rest of the team').filter(item => item.kind === 'technical')), []);
});

test('limit and exclude are respected', () => {
  assert.equal(requirement('React', { limit: 1 }).length, 1);
  assert.equal(requirement('React', { limit: 3 }).length, 3);
  assert.equal(requirement('React', { limit: Infinity }).length, 5);
  const used = ids(requirement('React').slice(1, 3));
  const next = ids(requirement('React', { exclude: used }));
  assert.ok(used.every(id => !next.includes(id)));
});

test('a practice session is balanced, ordered and repeatable', () => {
  const requirements = ['React and TypeScript', { quote: 'Mentor junior developers' }, 'SQL reporting'];
  const kinds = { opening: 0, technical: 1, behavioural: 2, closing: 3 };
  for (let count = 3; count <= 20; count++) {
    const session = bank.mockInterview({ requirements, skills: ['docker', 'made-up'], count, seed: count });
    assert.equal(session.length, count);
    assert.equal(new Set(ids(session)).size, count);
    assert.equal(session[0].id, 'open-about-yourself');
    assert.equal(session.at(-1).kind, 'closing');
    const order = session.map(item => kinds[item.kind]);
    assert.deepEqual(plain(order), plain([...order].sort()));
    const tally = kind => session.filter(item => item.kind === kind).length;
    assert.ok(Math.abs(tally('technical') - tally('behavioural')) <= 1, String(count));
  }
  const session = seed => plain(bank.mockInterview({ requirements, count: 8, seed }));
  assert.deepEqual(session('monday'), session('monday'));
  assert.notDeepEqual(session('monday'), session('tuesday'));
  const react = bank.mockInterview({ requirements, count: 12 }).find(item => item.skill === 'react');
  assert.equal(react.requirement, 'React and TypeScript');
});

test('a session works without a posting, without skills and with odd counts', () => {
  const plainSession = bank.mockInterview();
  assert.equal(plainSession.length, 6);
  assert.ok(plainSession.every(item => item.kind !== 'technical' && item.requirement === null));
  assert.equal(bank.mockInterview({ count: 0 }).length, 6);
  assert.equal(bank.mockInterview({ count: 1 }).length, 3);
  assert.equal(bank.mockInterview({ count: 500 }).length, 20);
  assert.equal(bank.mockInterview({ count: 'many', requirements: [null, 3, ' '] }).length, 6);
});

test('STAR parts add up to a two-minute answer with most time on the action', () => {
  assert.deepEqual(plain(bank.starPrompts.map(part => part.label)), ['Situation', 'Task', 'Action', 'Result']);
  assert.equal(bank.starPrompts.reduce((sum, part) => sum + part.seconds, 0), 120);
  assert.ok(Math.abs(bank.starPrompts.reduce((sum, part) => sum + part.share, 0) - 1) < 1e-9);
  assert.ok(bank.starPrompts.every(part => part.prompt && part.share <= bank.starPrompts[2].share));
});

const checks = notes => Object.fromEntries(bank.answerChecks(notes).map(check => [check.id, check.ok]));

test('answer checks look for a numeric result', () => {
  for (const notes of ['Build time fell from 14 minutes to 6.', 'I cut errors by 30%.', 'We halved the bill.', 'Reduced it by £2,000 a month',
    'The page loaded 3x faster', 'It now handles 2000 requests a second', 'We fixed forty bugs']) {
    assert.equal(checks(notes)['result-number'], true, notes);
  }
  for (const notes of ['', 'It went well.', 'I joined in 2023.', 'I used Python 3 in a team of 5 people.', 'I have 6 years with S3 and HTML5.',
    'I worked on it for 3 months.']) {
    assert.equal(checks(notes)['result-number'], false, notes);
  }
});

test('answer checks tell "I" from "we" and recognise tools', () => {
  assert.equal(checks('We shipped our new checkout.')['first-person'], false);
  assert.match(bank.answerChecks('We shipped our new checkout.')[1].hint, /only say “we”/);
  assert.equal(checks('We were stuck, so I wrote a script.')['first-person'], true);
  assert.equal(checks('i fixed it')['first-person'], true);
  assert.equal(checks('Moved I/O to a queue, i.e. off the CI box.')['first-person'], false);
  assert.equal(checks('I asked everyone nicely.').method, false);
  assert.equal(checks('I added an index in Postgres.').method, true);
  assert.equal(checks('I ran a load test.').method, true);
});

test('answer length is judged at 140 words a minute', () => {
  const words = count => 'word '.repeat(count);
  assert.equal(checks(words(30)).length, false);
  assert.equal(checks(words(280)).length, true);
  assert.equal(checks(words(600)).length, false);
  assert.match(bank.answerChecks(words(280))[2].hint, /^About 2 min at 140 words a minute/);
  assert.match(bank.answerChecks('')[2].hint, /rule of thumb/);
});

test('answer checks say they are rules of thumb and survive odd input', () => {
  assert.match(bank.answerChecksNote, /rules of thumb/);
  assert.match(bank.answerChecksNote, /not a score/);
  for (const notes of [undefined, null, 42, '🙂 – …', 'Ich habe die Ladezeit um 40 % gesenkt', 'x'.repeat(50000), '\n'.repeat(50000)]) {
    const result = bank.answerChecks(notes);
    assert.deepEqual(plain(result.map(check => check.id)), ['result-number', 'first-person', 'length', 'method']);
    assert.ok(result.every(check => typeof check.ok === 'boolean' && check.label && check.hint));
  }
});

test('shared data cannot be changed by a caller', () => {
  assert.ok(Object.isFrozen(bank) && Object.isFrozen(bank.questions) && Object.isFrozen(bank.questions[0].covers));
  const [first] = requirement('SQL reporting');
  first.covers.push('changed');
  assert.ok(!requirement('SQL reporting')[0].covers.includes('changed'));
  assert.equal(bank.find('no-such-question'), null);
});
