// Node-only tests of the plan dates and the calendar file.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const source = readFileSync(path.resolve(__dirname, '..', 'schedule.js'), 'utf8');
function load() {
  const window = {};
  vm.runInContext(source, vm.createContext({ window, URL }));
  return window.SkillBridgeSchedule;
}
const schedule = load();
const plain = value => JSON.parse(JSON.stringify(value));
// Errors made inside the vm have their own RangeError class, so compare by name.
const throws = (run, name, message) => assert.throws(run, error => error.name === name && message.test(error.message));

const item = (key, hours, done = false) => ({ key, title: key.toUpperCase(), hours, done });
const dates = plan => plain(plan.items.map(({ start, end }) => [start, end]));

test('the module exposes a frozen API on window, or on the global object without one', () => {
  assert.deepEqual(Object.keys(schedule).sort(), ['build', 'formatRange', 'toICS', 'today', 'weekPlan']);
  assert.ok(Object.isFrozen(schedule));
  const context = vm.createContext({});
  vm.runInContext(source, context);
  assert.equal(typeof context.SkillBridgeSchedule.build, 'function');
});

test('milestones run one after another and fill whole plan weeks', () => {
  const plan = schedule.build({ startDate: '2027-01-05', hoursPerWeek: 5, items: [item('a', 10), item('b', 5)] });
  assert.deepEqual(plain(plan.items[0]), {
    key: 'a', title: 'A', hours: 10, done: false, start: '2027-01-05', end: '2027-01-18', weeks: 2, firstWeek: 1, lastWeek: 2,
  });
  assert.deepEqual(dates(plan)[1], ['2027-01-19', '2027-01-25']);
  assert.equal(plan.end, '2027-01-25');
  assert.equal(plan.totalHours, 15);
  assert.equal(plan.remainingHours, 15);
});

test('short milestones share a week, and even a day', () => {
  const plan = schedule.build({ startDate: '2027-03-01', hoursPerWeek: 7, items: [item('a', 2), item('b', 3), item('c', 2)] });
  assert.deepEqual(dates(plan), [['2027-03-01', '2027-03-02'], ['2027-03-03', '2027-03-05'], ['2027-03-06', '2027-03-07']]);
  assert.deepEqual(plain(plan.items.map(entry => [entry.firstWeek, entry.lastWeek, entry.weeks])), [[1, 1, 1], [1, 1, 1], [1, 1, 1]]);
  const fast = schedule.build({ startDate: '2027-03-01', hoursPerWeek: 40, items: [item('a', 2), item('b', 3), item('c', 4)] });
  assert.deepEqual(dates(fast), [['2027-03-01', '2027-03-01'], ['2027-03-01', '2027-03-01'], ['2027-03-01', '2027-03-02']]);
});

test('finished milestones take no future time', () => {
  const plan = schedule.build({ startDate: '2027-01-04', hoursPerWeek: 5, items: [item('a', 5, true), item('b', 5), item('c', 3, true), item('d', 5)] });
  assert.deepEqual(dates(plan), [[null, null], ['2027-01-04', '2027-01-10'], [null, null], ['2027-01-11', '2027-01-17']]);
  assert.equal(plan.items[0].weeks, 0);
  assert.equal(plan.totalHours, 18);
  assert.equal(plan.remainingHours, 10);
  const finished = schedule.build({ startDate: '2027-01-04', hoursPerWeek: 5, items: [item('a', 5, true)] });
  assert.deepEqual([finished.end, finished.totalHours, finished.remainingHours], [null, 5, 0]);
  assert.deepEqual(plain(schedule.build({ startDate: '2027-01-04', hoursPerWeek: 5, items: [] })), { items: [], end: null, totalHours: 0, remainingHours: 0 });
});

test('fewer study days a week leave the rest of each plan week free', () => {
  // 4 January 2027 is a Monday, so five days means Monday to Friday.
  const plan = schedule.build({ startDate: '2027-01-04', hoursPerWeek: 5, daysPerWeek: 5, items: [item('a', 5), item('b', 3), item('c', 4)] });
  assert.deepEqual(dates(plan), [['2027-01-04', '2027-01-08'], ['2027-01-11', '2027-01-13'], ['2027-01-14', '2027-01-19']]);
  assert.deepEqual(plain(plan.items.map(entry => [entry.firstWeek, entry.lastWeek])), [[1, 1], [2, 2], [2, 3]]);
  const weekly = schedule.build({ startDate: '2027-01-04', hoursPerWeek: 3, daysPerWeek: 1, items: [item('a', 6), item('b', 1)] });
  assert.deepEqual(dates(weekly), [['2027-01-04', '2027-01-11'], ['2027-01-18', '2027-01-18']]);
});

test('dates are right across months, years and leap days', () => {
  assert.deepEqual(dates(schedule.build({ startDate: '2026-12-28', hoursPerWeek: 7, items: [item('a', 7), item('b', 1)] })),
    [['2026-12-28', '2027-01-03'], ['2027-01-04', '2027-01-04']]);
  assert.deepEqual(dates(schedule.build({ startDate: '2028-02-28', hoursPerWeek: 7, items: [item('a', 2), item('b', 1)] })),
    [['2028-02-28', '2028-02-29'], ['2028-03-01', '2028-03-01']]);
  assert.deepEqual(dates(schedule.build({ startDate: '2027-02-28', hoursPerWeek: 7, items: [item('a', 2)] })), [['2027-02-28', '2027-03-01']]);
});

test('clock changes and time zones never move a date', () => {
  const zone = process.env.TZ;
  const run = () => {
    const fresh = load();
    const options = { hoursPerWeek: 7, items: [item('a', 7), item('b', 7)] };
    return [
      // Clocks change on 14 and 28 March and on 31 October 2027 in some of these zones.
      dates(fresh.build({ ...options, startDate: '2027-03-10' })), dates(fresh.build({ ...options, startDate: '2027-03-25' })),
      dates(fresh.build({ ...options, startDate: '2027-10-27' })), fresh.formatRange('2027-03-28', '2027-10-31'),
      fresh.toICS({ items: fresh.build({ ...options, startDate: '2027-03-25' }).items, now: new Date(0) }),
    ];
  };
  try {
    process.env.TZ = 'UTC';
    const expected = run();
    assert.deepEqual(expected[1], [['2027-03-25', '2027-03-31'], ['2027-04-01', '2027-04-07']]);
    for (const name of ['Europe/London', 'America/New_York', 'Asia/Kolkata', 'Pacific/Kiritimati', 'Pacific/Pago_Pago', 'Australia/Lord_Howe']) {
      process.env.TZ = name;
      assert.deepEqual(run(), expected, name);
    }
    process.env.TZ = 'Asia/Kolkata';
    assert.equal(schedule.today(new Date('2026-12-31T20:00:00Z')), '2027-01-01');
    process.env.TZ = 'America/New_York';
    assert.equal(schedule.today(new Date('2027-01-01T02:00:00Z')), '2026-12-31');
  } finally {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  }
  assert.match(schedule.today(), /^\d{4}-\d{2}-\d{2}$/);
});

test('rounding never adds or drops a day', () => {
  for (const hoursPerWeek of [1, 3, 6, 7, 9, 11, 13, 40]) {
    for (let daysPerWeek = 1; daysPerWeek <= 7; daysPerWeek += 1) {
      // Exactly ten weeks of work, cut into ten equal milestones.
      const items = Array.from({ length: 10 }, (_, index) => item('m' + index, hoursPerWeek));
      const plan = schedule.build({ startDate: '2027-01-04', hoursPerWeek, daysPerWeek, items });
      const label = hoursPerWeek + ' h over ' + daysPerWeek + ' days';
      plan.items.forEach((entry, index) => {
        assert.equal(entry.start, new Date(Date.UTC(2027, 0, 4 + index * 7)).toISOString().slice(0, 10), label);
        assert.equal(entry.end, new Date(Date.UTC(2027, 0, 4 + index * 7 + daysPerWeek - 1)).toISOString().slice(0, 10), label);
        assert.equal(entry.weeks, 1, label);
      });
    }
  }
  const fractions = schedule.build({ startDate: '2027-01-04', hoursPerWeek: 0.7, items: [item('a', 0.1), item('b', 0.2), item('c', 0.4)] });
  assert.deepEqual(dates(fractions), [['2027-01-04', '2027-01-04'], ['2027-01-05', '2027-01-06'], ['2027-01-07', '2027-01-10']]);
});

test('milestones never overlap by more than the day they share', () => {
  const items = [3, 5, 4, 6, 2, 5, 1, 4].map((hours, index) => item('m' + index, hours, index === 3));
  for (let hoursPerWeek = 1; hoursPerWeek <= 40; hoursPerWeek += 1) {
    const plan = schedule.build({ startDate: '2026-12-22', hoursPerWeek, items });
    const scheduled = plan.items.filter(entry => entry.start);
    assert.equal(scheduled[0].start, '2026-12-22');
    scheduled.forEach((entry, index) => {
      assert.ok(entry.start <= entry.end);
      if (index) assert.ok(entry.start >= scheduled[index - 1].end, hoursPerWeek + ' h: ' + entry.key);
    });
    const days = (Date.parse(plan.end) - Date.parse('2026-12-22')) / 86400000 + 1;
    assert.equal(days, Math.ceil(24 / hoursPerWeek * 7 - 1e-9), hoursPerWeek + ' h');
  }
});

test('bad input is refused with a clear message and never changed in place', () => {
  const good = { startDate: '2027-01-04', hoursPerWeek: 5, items: [item('a', 5)] };
  for (const startDate of ['2027-02-30', '2027-13-01', '2027-1-4', '04/01/2027', '', null, undefined, 20270104, '2027-01-04T00:00:00Z', '0050-01-01']) {
    throws(() => schedule.build({ ...good, startDate }), 'RangeError', /startDate/);
  }
  for (const hoursPerWeek of [0, -1, NaN, Infinity, '5', undefined]) throws(() => schedule.build({ ...good, hoursPerWeek }), 'RangeError', /hoursPerWeek/);
  for (const daysPerWeek of [0, 8, 2.5, '5', null]) throws(() => schedule.build({ ...good, daysPerWeek }), 'RangeError', /daysPerWeek/);
  for (const hours of [0, -2, NaN, '3', undefined]) throws(() => schedule.build({ ...good, items: [item('a', hours)] }), 'RangeError', /hours/);
  throws(() => schedule.build({ ...good, items: undefined }), 'TypeError', /items/);
  throws(() => schedule.build({ ...good, startDate: '9999-12-30' }), 'RangeError', /last supported date/);
  const frozen = Object.freeze({ ...good, items: Object.freeze([Object.freeze(item('a', 5))]) });
  assert.equal(schedule.build(frozen).end, '2027-01-10');
});

test('the week plan splits the current week between milestones', () => {
  const options = { startDate: '2027-01-04', hoursPerWeek: 5, items: [item('css', 3), item('old', 9, true), item('react', 5), item('ts', 4)] };
  assert.deepEqual(plain(schedule.weekPlan(options)), {
    week: 1, start: '2027-01-04', end: '2027-01-10', hours: 5,
    items: [{ key: 'css', title: 'CSS', hours: 3 }, { key: 'react', title: 'REACT', hours: 2 }],
  });
  const second = schedule.weekPlan({ ...options, date: '2027-01-17' });
  assert.deepEqual([second.week, second.start, second.end], [2, '2027-01-11', '2027-01-17']);
  assert.deepEqual(plain(second.items.map(entry => [entry.key, entry.hours])), [['react', 3], ['ts', 2]]);
  const last = schedule.weekPlan({ ...options, date: '2027-01-18' });
  assert.deepEqual([last.week, last.hours], [3, 2]);
  assert.deepEqual(plain(schedule.weekPlan({ ...options, date: '2027-02-10' })), { week: 6, start: '2027-02-08', end: '2027-02-14', items: [], hours: 0 });
  assert.equal(schedule.weekPlan({ ...options, date: '2026-12-01' }).week, 1);
  throws(() => schedule.weekPlan({ ...options, date: 'today' }), 'RangeError', /date/);
});

test('the weeks add up to the remaining hours', () => {
  const items = [3, 5, 4, 6, 2].map((hours, index) => item('m' + index, hours, index === 1));
  for (const hoursPerWeek of [1, 4, 7, 9, 40]) {
    let total = 0;
    for (let day = Date.UTC(2027, 0, 4); day < Date.UTC(2027, 5, 1); day += 7 * 86400000) {
      total += schedule.weekPlan({ startDate: '2027-01-04', hoursPerWeek, items, date: new Date(day).toISOString().slice(0, 10) }).hours;
    }
    assert.ok(Math.abs(total - 15) < 1e-6, hoursPerWeek + ' h: ' + total);
  }
});

test('ranges are short and drop what both ends share', () => {
  const { formatRange } = schedule;
  assert.equal(formatRange('2027-01-05', '2027-01-18'), '5 to 18 Jan 2027');
  assert.equal(formatRange('2027-01-28', '2027-02-03'), '28 Jan to 3 Feb 2027');
  assert.equal(formatRange('2026-12-28', '2027-01-03'), '28 Dec 2026 to 3 Jan 2027');
  assert.equal(formatRange('2027-01-05', '2027-01-05'), '5 Jan 2027');
  assert.equal(formatRange('2027-01-05', '2027-01-18', 'en-US'), 'Jan 5 to 18, 2027');
  assert.match(formatRange('2027-01-05', '2027-01-18', 'de-DE'), /^5\.\D+18\. Jan\. 2027$/);
  assert.equal(formatRange(null, null), '');
  throws(() => formatRange('2027-01-18', '2027-01-05'), 'RangeError', /before/);
  throws(() => formatRange('2027-01-32', '2027-02-05'), 'RangeError', /start/);
});

// ---- Calendar file ----------------------------------------------------------
const now = new Date('2026-12-22T07:08:09.123Z');

// A small strict reader: checks line endings and lengths, unfolds and unescapes.
function parse(text) {
  assert.ok(text.endsWith('\r\n'));
  const physical = text.slice(0, -2).split('\r\n');
  for (const line of physical) {
    assert.doesNotMatch(line, /[\r\n]/, 'every line ends in CRLF');
    assert.ok(Buffer.byteLength(line, 'utf8') <= 75, 'at most 75 octets: ' + line);
    assert.equal(Buffer.from(line, 'utf8').toString('utf8'), line, 'no character is cut in two');
    assert.ok(line.length > 0);
  }
  const lines = physical.join('\r\n').replace(/\r\n[ \t]/g, '').split('\r\n');
  assert.equal(lines[0], 'BEGIN:VCALENDAR');
  assert.equal(lines.at(-1), 'END:VCALENDAR');
  const calendar = {};
  const events = [];
  let target = calendar;
  for (const line of lines.slice(1, -1)) {
    const match = /^([A-Z-]+)((?:;[A-Z-]+=[^:;]+)*):(.*)$/.exec(line);
    assert.ok(match, 'a property line: ' + line);
    const [, name, params, value] = match;
    if (line === 'BEGIN:VEVENT') { target = {}; events.push(target); continue; }
    if (line === 'END:VEVENT') { target = calendar; continue; }
    assert.ok(!Object.hasOwn(target, name), 'one ' + name + ' per component');
    target[name] = ['SUMMARY', 'DESCRIPTION', 'NAME', 'X-WR-CALNAME'].includes(name)
      ? value.replace(/\\([\\;,nN])/g, (_, char) => char.toLowerCase() === 'n' ? '\n' : char) : value;
    if (name === 'DTSTART' || name === 'DTEND') assert.equal(params, ';VALUE=DATE');
  }
  return { calendar, events };
}

test('the calendar file is valid and holds one all-day event per scheduled milestone', () => {
  const plan = schedule.build({ startDate: '2026-12-28', hoursPerWeek: 5, items: [item('css', 5), item('old', 2, true), item('react', 5)] });
  const text = schedule.toICS({ name: 'Frontend plan', items: plan.items, url: 'https://example.com/plan', now });
  const { calendar, events } = parse(text);
  assert.equal(calendar.VERSION, '2.0');
  assert.ok(calendar.PRODID);
  assert.equal(calendar['X-WR-CALNAME'], 'Frontend plan');
  assert.equal(events.length, 2);
  assert.deepEqual([events[0].DTSTART, events[0].DTEND], ['20261228', '20270104'], 'DTEND is the day after the last one');
  assert.deepEqual([events[1].DTSTART, events[1].DTEND], ['20270104', '20270111']);
  for (const event of events) {
    assert.equal(event.DTSTAMP, '20261222T070809Z');
    assert.match(event.SEQUENCE, /^\d+$/);
    assert.ok(Number(event.SEQUENCE) < 2 ** 31);
    assert.equal(event.URL, 'https://example.com/plan');
    assert.equal(event.TRANSP, 'TRANSPARENT');
  }
  assert.equal(events[0].SUMMARY, 'CSS');
  assert.equal(events[0].DESCRIPTION, undefined);
});

test('text is escaped and survives a round trip', () => {
  const title = 'Git, code review; C:\\work';
  const description = 'Build a list.\r\nDone when: tests pass, and\nthe README says so; \\n is not a line break.\u0007';
  const text = schedule.toICS({ name: 'A, B; C', items: [{ key: 'a', title, description, start: '2027-01-04', end: '2027-01-04' }], now });
  const { calendar, events: [event] } = parse(text);
  assert.equal(calendar.NAME, 'A, B; C');
  assert.equal(event.SUMMARY, title);
  assert.equal(event.DESCRIPTION, 'Build a list.\nDone when: tests pass, and\nthe README says so; \\n is not a line break. ');
  assert.match(text, /SUMMARY:Git\\, code review\\; C:\\\\work\r\n/);
});

test('text cannot add properties or events of its own', () => {
  const attack = 'x\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nSUMMARY:injected';
  const { events } = parse(schedule.toICS({ name: attack, items: [{ key: attack, title: attack, description: attack, start: '2027-01-04', end: '2027-01-05' }],
    url: 'https://example.com/\r\nATTACH:https://example.com/x', now }));
  assert.equal(events.length, 1);
  assert.equal(events[0].SUMMARY, attack.replace(/\r\n/g, '\n'));
  for (const url of ['javascript:alert(1)', 'not a link', '', null, 42]) {
    assert.equal(parse(schedule.toICS({ items: [{ key: 'a', title: 'A', start: '2027-01-04', end: '2027-01-04' }], url, now })).events[0].URL, undefined);
  }
});

test('long lines fold at 75 octets without splitting a character', () => {
  for (const sample of ['résumé ', '日本語', '👩‍💻🎉', 'plain ', 'ß,;\\']) {
    for (let length = 1; length <= 60; length += 1) {
      const description = sample.repeat(length);
      const { events: [event] } = parse(schedule.toICS({ items: [{ key: 'a', title: 'A', description, start: '2027-01-04', end: '2027-01-04' }], now }));
      assert.equal(event.DESCRIPTION, description);
    }
  }
  const exact = 'x'.repeat(75 - 'SUMMARY:'.length);
  assert.ok(schedule.toICS({ items: [{ key: 'a', title: exact, start: '2027-01-04', end: '2027-01-04' }], now }).includes('SUMMARY:' + exact + '\r\nTRANSP'));
});

test('a later export updates the same events', () => {
  const items = [item('css', 5), item('react', 5)];
  const read = (startDate, at, planId) => parse(schedule.toICS({ planId, items: schedule.build({ startDate, hoursPerWeek: 5, items }).items, now: at })).events;
  const first = read('2027-01-04', now, 'frontend');
  const second = read('2027-02-01', new Date(now.getTime() + 3600000), 'frontend');
  assert.deepEqual(first.map(event => event.UID), second.map(event => event.UID));
  assert.equal(new Set(first.map(event => event.UID)).size, 2);
  assert.notEqual(first[0].DTSTART, second[0].DTSTART);
  assert.ok(Number(second[0].SEQUENCE) > Number(first[0].SEQUENCE));
  assert.notEqual(read('2027-01-04', now, 'backend')[0].UID, first[0].UID, 'two plans do not overwrite each other');
  assert.match(read('2027-01-04', now)[0].UID, /^css@/);
});

test('an empty plan is still a readable file, and bad items are refused', () => {
  assert.equal(parse(schedule.toICS({ items: [], now })).events.length, 0);
  assert.equal(parse(schedule.toICS({ items: [{ key: 'a', title: 'A', start: null, end: null }], now })).events.length, 0);
  const entry = { key: 'a', title: 'A', start: '2027-01-04', end: '2027-01-04' };
  throws(() => schedule.toICS({ items: [entry, entry], now }), 'RangeError', /own key/);
  throws(() => schedule.toICS({ items: [{ ...entry, end: '2027-01-03' }], now }), 'RangeError', /before start/);
  throws(() => schedule.toICS({ items: [{ ...entry, start: 'soon' }], now }), 'RangeError', /start/);
  throws(() => schedule.toICS({ items: [entry], now: 'never' }), 'RangeError', /now/);
  throws(() => schedule.toICS({ now }), 'TypeError', /items/);
  assert.match(parse(schedule.toICS({ items: [entry] })).events[0].DTSTAMP, /^\d{8}T\d{6}Z$/);
});
