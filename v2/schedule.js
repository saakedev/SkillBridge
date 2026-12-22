'use strict';

// Turns milestones and weekly hours into dates, and dates into a calendar file.
// Dates are 'YYYY-MM-DD' calendar days. All arithmetic runs on UTC midnights, so
// a clock change in the reader's time zone can never move a milestone by a day.
(root => {
  const dayMs = 86400000;
  const epsilon = 1e-9;

  function toDay(value, name) {
    const match = typeof value === 'string' && /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    const day = match ? Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) / dayMs : NaN;
    // Date.UTC rolls 30 February over to March, so check the day survives the trip.
    if (!Number.isFinite(day) || fromDay(day) !== value) throw new RangeError(name + ' must be a real YYYY-MM-DD date.');
    return day;
  }

  function fromDay(day) {
    const date = new Date(day * dayMs);
    if (!Number.isFinite(date.getTime()) || date.getUTCFullYear() > 9999) throw new RangeError('The plan runs past the last supported date.');
    return date.toISOString().slice(0, 10);
  }

  // The local calendar day. toISOString() would give yesterday or tomorrow near midnight.
  function today(now = new Date()) {
    return [String(now.getFullYear()).padStart(4, '0'), String(now.getMonth() + 1).padStart(2, '0'),
      String(now.getDate()).padStart(2, '0')].join('-');
  }

  function readPace({ startDate, hoursPerWeek, daysPerWeek = 7 }) {
    const start = toDay(startDate, 'startDate');
    if (!Number.isFinite(hoursPerWeek) || hoursPerWeek <= 0) throw new RangeError('hoursPerWeek must be more than 0.');
    if (!Number.isInteger(daysPerWeek) || daysPerWeek < 1 || daysPerWeek > 7) throw new RangeError('daysPerWeek must be a whole number from 1 to 7.');
    return { start, hoursPerWeek, daysPerWeek };
  }

  // Puts the milestones on one line of study hours: each covers [from, to).
  function layOut(items) {
    if (!Array.isArray(items)) throw new TypeError('items must be a list.');
    let clock = 0;
    return items.map(({ key, title, hours, done }) => {
      if (!Number.isFinite(hours) || hours <= 0) throw new RangeError('Every item needs hours above 0.');
      const from = clock;
      if (!done) clock += hours;
      return { key, title, hours, done: Boolean(done), from, to: clock };
    });
  }

  // Finished milestones take no time, so the rest are laid out from startDate on.
  // Plan weeks run from the start date, and the study days are the first
  // daysPerWeek days of each one: with 5 days and a Monday start, Monday to Friday.
  function build(options) {
    const { start, hoursPerWeek, daysPerWeek } = readPace(options);
    const perDay = hoursPerWeek / daysPerWeek;
    const dayOf = studyDay => fromDay(start + Math.floor(studyDay / daysPerWeek) * 7 + studyDay % daysPerWeek);
    let end = null;
    let totalHours = 0;
    let remainingHours = 0;
    const items = layOut(options.items).map(({ key, title, hours, done, from, to }) => {
      totalHours += hours;
      if (done) return { key, title, hours, done, start: null, end: null, weeks: 0, firstWeek: null, lastWeek: null };
      remainingHours += hours;
      const first = Math.floor(from / perDay + epsilon);
      const last = Math.max(first, Math.ceil(to / perDay - epsilon) - 1);
      end = dayOf(last);
      return {
        key, title, hours, done, start: dayOf(first), end,
        weeks: Math.ceil(hours / hoursPerWeek - epsilon),
        firstWeek: Math.floor(first / daysPerWeek) + 1, lastWeek: Math.floor(last / daysPerWeek) + 1,
      };
    });
    return { items, end, totalHours, remainingHours };
  }

  // The hours each unfinished milestone gets in the plan week that contains
  // `date` (the first week when `date` is missing or before the start).
  function weekPlan(options) {
    const { start, hoursPerWeek } = readPace(options);
    const day = options.date === undefined ? start : toDay(options.date, 'date');
    const week = Math.max(0, Math.floor((day - start) / 7));
    const from = week * hoursPerWeek;
    const to = from + hoursPerWeek;
    const items = layOut(options.items).filter(item => !item.done).flatMap(item => {
      const hours = Math.round((Math.min(item.to, to) - Math.max(item.from, from)) * 100) / 100;
      return hours > 0 ? [{ key: item.key, title: item.title, hours }] : [];
    });
    return {
      week: week + 1, start: fromDay(start + week * 7), end: fromDay(start + week * 7 + 6), items,
      hours: Math.round(items.reduce((sum, item) => sum + item.hours, 0) * 100) / 100,
    };
  }

  // '5 to 18 Jan 2027', '28 Jan to 3 Feb 2027', '28 Dec 2026 to 3 Jan 2027'.
  function formatRange(start, end, locale = 'en-GB') {
    if (!start || !end) return '';
    const [from, to] = [toDay(start, 'start'), toDay(end, 'end')].map(day => new Date(day * dayMs));
    if (to < from) throw new RangeError('end must not be before start.');
    const format = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
    const text = format.formatRange(from, to);
    // English copy in the app spells ranges out; other languages keep their own style.
    return /^en\b/i.test(format.resolvedOptions().locale) ? text.replace(/\s*[\u2012-\u2015]\s*/, ' to ') : text;
  }

  // ---- Calendar file (RFC 5545) ---------------------------------------------
  function escapeText(value) {
    return String(value ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ')
      .replace(/[\\;,]/g, '\\$&').replace(/\n/g, '\\n');
  }

  function byteLength(char) {
    const code = char.codePointAt(0);
    return code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }

  // A line may hold 75 octets, counted in UTF-8. Longer ones continue on a new
  // line that starts with a space, and a character is never split in two.
  function fold(line) {
    let folded = '';
    let octets = 0;
    for (const char of line) {
      const size = byteLength(char);
      if (octets + size > 75) {
        folded += '\r\n ';
        octets = 1;
      }
      folded += char;
      octets += size;
    }
    return folded;
  }

  const compactDate = value => value.replace(/-/g, '');

  function webAddress(value) {
    if (typeof value !== 'string' || !value) return '';
    try {
      const url = new URL(value);
      return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : '';
    } catch {
      return '';
    }
  }

  // One all-day event per scheduled milestone. The UID depends only on the plan
  // and milestone keys, so importing a newer file moves events instead of
  // adding copies. Pass planId when a person can export more than one plan.
  function toICS({ name = 'Learning plan', planId = '', items, url, now = new Date() }) {
    if (!Array.isArray(items)) throw new TypeError('items must be a list.');
    const time = new Date(now);
    if (!Number.isFinite(time.getTime())) throw new RangeError('now must be a valid date.');
    const stamp = time.toISOString().slice(0, 19).replace(/[-:]/g, '') + 'Z';
    // Calendars keep the event with the higher sequence, so let it grow by the minute.
    const sequence = Math.max(0, Math.floor((time.getTime() - Date.UTC(2020, 0, 1)) / 60000));
    const link = webAddress(url);
    const uids = new Set();
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//SkillBridge//Learning plan//EN', 'CALSCALE:GREGORIAN',
      'NAME:' + escapeText(name), 'X-WR-CALNAME:' + escapeText(name)];
    for (const { key, title, start, end, description } of items) {
      if (!start || !end) continue;
      const [first, last] = [toDay(start, 'start'), toDay(end, 'end')];
      if (last < first) throw new RangeError('end must not be before start.');
      const uid = [planId, key].filter(part => part !== '').map(part => encodeURIComponent(part)).join('.') + '@skillbridge.invalid';
      if (uids.has(uid)) throw new RangeError('Every item needs its own key.');
      uids.add(uid);
      lines.push('BEGIN:VEVENT', 'UID:' + uid, 'DTSTAMP:' + stamp, 'SEQUENCE:' + sequence,
        'DTSTART;VALUE=DATE:' + compactDate(start),
        // DTEND is the first day after the event.
        'DTEND;VALUE=DATE:' + compactDate(fromDay(last + 1)),
        'SUMMARY:' + escapeText(title), ...(description ? ['DESCRIPTION:' + escapeText(description)] : []),
        ...(link ? ['URL:' + link] : []),
        // Studying should not make someone look busy for whole days.
        'TRANSP:TRANSPARENT', 'END:VEVENT');
    }
    lines.push('END:VCALENDAR');
    return lines.map(line => fold(line) + '\r\n').join('');
  }

  root.SkillBridgeSchedule = Object.freeze({ build, weekPlan, toICS, formatRange, today });
})(typeof window === 'undefined' ? globalThis : window);
