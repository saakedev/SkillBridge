'use strict';

// The jobs a person is applying to: what each record looks like, how it is saved
// in this browser, and everything worked out from it (what is due, the skills a
// posting asks for, the calendar and spreadsheet files). No DOM access.
//
// Other views use window.SkillBridgeJobs:
//   list()  -> [{ id, title, company, status, posting }], newest first
//   get(id) -> a copy of one job, or null
// and listen for `skillbridge:jobs-change` on window (this tab or another one).
(() => {
  const key = 'skillbridge-jobs-v1';
  const maxJobs = 500;
  const statuses = { saved: 'Saved', applied: 'Applied', interview: 'Interview', offer: 'Offer', closed: 'Closed' };
  const outcomes = { rejected: 'Rejected', withdrew: 'Withdrew', accepted: 'Accepted', silent: 'No reply' };
  const workplaces = ['Remote', 'Hybrid', 'Remote or hybrid', 'On-site'];
  const stageOrder = Object.keys(statuses);
  const limits = {
    title: 120, company: 100, location: 100, workplace: 40, salary: 100, experience: 60, url: 500,
    contactName: 100, contactEmail: 200, notes: 8000, posting: 12000, step: 120, log: 60,
  };

  // ---- Values -------------------------------------------------------------

  const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const isId = value => typeof value === 'string' && /^[a-z]{10}$/.test(value);

  function line(value, limit) {
    return typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\s]+/g, ' ').trim().slice(0, limit).trim() : '';
  }

  function longText(value, limit) {
    return typeof value === 'string'
      ? value.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, '').slice(0, limit) : '';
  }

  // Ids are letters only, so they can be the second part of a route.
  function newId() {
    return Array.from(crypto.getRandomValues(new Uint8Array(10)), byte => String.fromCharCode(97 + byte % 26)).join('');
  }

  // The local calendar day. toISOString() would give yesterday or tomorrow near midnight.
  function today(now = new Date()) {
    const pad = (value, size = 2) => String(value).padStart(size, '0');
    return [pad(now.getFullYear(), 4), pad(now.getMonth() + 1), pad(now.getDate())].join('-');
  }

  const dayMs = 86400000;
  function dayNumber(value) {
    const match = typeof value === 'string' && /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!match || match[1] < '1970') return null;
    const time = Date.UTC(match[1], match[2] - 1, match[3]);
    // Date.UTC rolls 30 February over to March, so check the day survives the trip.
    return new Date(time).toISOString().slice(0, 10) === value ? time / dayMs : null;
  }
  const isDay = value => dayNumber(value) !== null;
  const isTime = value => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
  const addDays = (day, count) => new Date((dayNumber(day) + count) * dayMs).toISOString().slice(0, 10);
  const daysBetween = (from, to) => dayNumber(to) - dayNumber(from);

  // Returns { url } or { error }. The address is stored and linked, never fetched.
  function postingUrl(value) {
    const text = typeof value === 'string' ? value.trim() : '';
    if (!text) return { url: '' };
    const error = 'Use a full web address that starts with https://.';
    const typed = /^[a-z][a-z\d+.-]*:/i.test(text) ? text : 'https://' + text;
    try {
      const url = new URL(typed);
      if (url.protocol !== 'https:' || !url.hostname.includes('.') || url.username || url.password) return { error };
      return url.href.length > limits.url ? { error: 'This address is too long to save.' } : { url: url.href };
    } catch {
      return { error };
    }
  }

  const isEmail = value => /^[^\s@<>"',;:?&]+@[^\s@<>"',;:?&]+\.[^\s@<>"',;:?&]+$/.test(value);

  // ---- One job --------------------------------------------------------------

  function cleanNext(next) {
    const text = line(next?.text, limits.step);
    if (!text) return null;
    const date = isDay(next.date) ? next.date : '';
    // The id keeps a calendar event the same event when its date changes.
    return { id: isId(next.id) ? next.id : newId(), text, date, time: date && isTime(next.time) ? next.time : '' };
  }

  function cleanLog(log) {
    if (!Array.isArray(log)) return [];
    return log.flatMap(entry => {
      if (!isDay(entry?.at)) return [];
      const done = line(entry.done, limits.step);
      if (done) return [{ at: entry.at, done }];
      if (!Object.hasOwn(statuses, entry.status)) return [];
      return [{ at: entry.at, status: entry.status,
        ...(entry.status === 'closed' && Object.hasOwn(outcomes, entry.outcome) && { outcome: entry.outcome }) }];
    }).slice(-limits.log);
  }

  // Turns anything into a valid job, or null when it has neither a title nor a company.
  function clean(raw) {
    if (!isObject(raw)) return null;
    const company = line(raw.company, limits.company);
    const title = line(raw.title, limits.title) || (company && 'Untitled role');
    if (!title) return null;
    const status = Object.hasOwn(statuses, raw.status) ? raw.status : 'saved';
    const createdAt = Number.isFinite(Date.parse(raw.createdAt)) ? new Date(raw.createdAt).toISOString() : new Date(0).toISOString();
    const email = line(raw.contactEmail, limits.contactEmail);
    const log = cleanLog(raw.log);
    const outcome = status === 'closed' && Object.hasOwn(outcomes, raw.outcome) ? raw.outcome : '';
    if (log.findLast(entry => entry.status)?.status !== status) {
      log.push({ at: today(new Date(createdAt)), status, ...(outcome && { outcome }) });
    }
    return {
      id: isId(raw.id) ? raw.id : newId(),
      title, company,
      location: line(raw.location, limits.location),
      workplace: line(raw.workplace, limits.workplace),
      salary: line(raw.salary, limits.salary),
      experience: line(raw.experience, limits.experience),
      url: postingUrl(raw.url).url ?? '',
      contactName: line(raw.contactName, limits.contactName),
      contactEmail: isEmail(email) ? email : '',
      notes: longText(raw.notes, limits.notes),
      posting: longText(raw.posting, limits.posting),
      // Catalogue skills the person says the posting does not really ask for.
      notSkills: Array.isArray(raw.notSkills) ? [...new Set(raw.notSkills.filter(item => typeof item === 'string' && /^[a-z\d-]{1,40}$/.test(item)))].slice(0, 60) : [],
      status, outcome, log,
      next: cleanNext(raw.next),
      createdAt,
      movedAt: Number.isFinite(raw.movedAt) ? raw.movedAt : 0,
      ...(raw.sample === true && { sample: true }),
    };
  }

  // Arrow keys on a closed select step through every stage on the way, so a move
  // that quickly follows another one replaces it instead of filling the history.
  const correctionMs = 8000;
  function moved(job, status, { outcome = '', at = today(), now = Date.now() } = {}) {
    if (!Object.hasOwn(statuses, status)) return job;
    const result = status === 'closed' && Object.hasOwn(outcomes, outcome) ? outcome : '';
    const log = [...job.log];
    const last = log.at(-1);
    const extra = result && { outcome: result };
    if (job.status === status) {
      const index = log.findLastIndex(entry => entry.status);
      log[index] = { at: log[index].at, status, ...extra };
    } else {
      if (last?.status && log.length > 1 && now - job.movedAt < correctionMs && now >= job.movedAt) log.pop();
      if (log.findLast(entry => entry.status)?.status !== status) log.push({ at, status, ...extra });
    }
    return { ...job, status, outcome: result, log: log.slice(-limits.log), movedAt: now };
  }

  // ---- Saving -----------------------------------------------------------------

  const cannotRead = 'Saved jobs could not be read in this browser.';
  const cannotSave = 'This browser could not save your jobs. They stay until you leave this page. Export a CSV file to keep them.';
  let jobs = [];
  let savedText = null;
  let unread = '';
  let blocked = false;
  let message = '';

  function decode(raw) {
    unread = '';
    if (raw === null) return [];
    try {
      const saved = JSON.parse(raw);
      if (saved?.version !== 1 || !Array.isArray(saved.jobs)) throw new Error();
      const seen = new Set();
      return saved.jobs.map(clean).filter(job => job && !seen.has(job.id) && seen.add(job.id)).slice(0, maxJobs);
    } catch {
      unread = raw;
      return [];
    }
  }

  function announce(external) {
    window.dispatchEvent(new CustomEvent('skillbridge:jobs-change', { detail: { external } }));
  }

  // Takes over what another tab saved. Returns true when something changed.
  function adopt() {
    if (blocked) return false;
    try {
      const raw = localStorage.getItem(key);
      if (raw === savedText) return false;
      savedText = raw;
      jobs = decode(raw);
      message = unread ? cannotRead : '';
      return true;
    } catch {
      blocked = true;
      message = cannotSave;
      return true;
    }
  }

  function sync() {
    if (adopt()) announce(true);
  }

  // Every change starts from the newest saved list, so two open tabs add up.
  function change(edit) {
    adopt();
    const result = edit(jobs);
    if (!result) return null;
    jobs = result;
    if (!blocked) {
      try {
        // Keep text this version cannot read instead of writing over it.
        if (unread) localStorage.setItem(key + ':unread', unread);
        const raw = JSON.stringify({ version: 1, jobs });
        localStorage.setItem(key, raw);
        savedText = raw;
        unread = '';
        message = '';
      } catch {
        message = cannotSave;
      }
    }
    announce(false);
    return jobs;
  }

  const copy = job => JSON.parse(JSON.stringify(job));
  const find = id => jobs.find(job => job.id === id);
  const byNewest = (a, b) => b.createdAt.localeCompare(a.createdAt);

  function add(fields, { at = today(), now = new Date() } = {}) {
    const status = Object.hasOwn(statuses, fields?.status) ? fields.status : 'saved';
    const outcome = status === 'closed' && Object.hasOwn(outcomes, fields.outcome) ? fields.outcome : '';
    const job = clean({
      log: [{ at: isDay(at) ? at : today(now), status, ...(outcome && { outcome }) }],
      ...fields, id: newId(), createdAt: now.toISOString(), movedAt: 0,
    });
    if (!job) return { error: 'Add a job title.' };
    let full = false;
    change(list => {
      full = list.length >= maxJobs;
      return full ? null : [job, ...list];
    });
    return full ? { error: 'The list holds ' + maxJobs + ' jobs. Delete some closed ones to add more.' } : { job: copy(job) };
  }

  function edit(id, update) {
    return Boolean(change(list => list.some(job => job.id === id)
      ? list.map(job => job.id === id ? clean({ ...update(job), id }) ?? job : job) : null));
  }

  const update = (id, patch) => edit(id, job => ({ ...job, ...patch }));
  const move = (id, status, options) => edit(id, job => moved(job, status, options));
  const setNext = (id, next) => edit(id, job => ({ ...job, next: next && { id: job.next?.id, ...next } }));
  const finishNext = (id, at = today()) => edit(id, job => job.next
    ? { ...job, next: null, log: [...job.log, { at, done: job.next.text }] } : job);
  // Changes the day of one history entry. Entries before it can't be later than it
  // and entries after it can't be earlier, so those move along.
  const setLogDate = (id, index, at) => edit(id, job => isDay(at) && job.log[index]
    ? { ...job, log: job.log.map((entry, place) =>
      place === index || (place < index ? entry.at > at : entry.at < at) ? { ...entry, at } : entry) }
    : job);
  // The entry for the current stage stays: a job is always at some stage.
  const canRemoveLog = (job, index) => index !== job.log.findLastIndex(entry => entry.status);
  const removeLog = (id, index) => edit(id, job => canRemoveLog(job, index)
    ? { ...job, log: job.log.filter((entry, place) => place !== index) } : job);

  // Returns the removed jobs, for restore() when the person changes their mind.
  function remove(ids) {
    const gone = new Set([].concat(ids));
    const removed = [];
    change(list => {
      removed.push(...list.filter(job => gone.has(job.id)));
      return removed.length ? list.filter(job => !gone.has(job.id)) : null;
    });
    return removed.map(copy);
  }

  // Puts copies of whole jobs back as they were (undo), or adds them when they are gone.
  function restore(copies) {
    const back = new Map(copies.map(clean).filter(Boolean).map(job => [job.id, job]));
    change(list => [...list.map(job => {
      const earlier = back.get(job.id);
      back.delete(job.id);
      return earlier ?? job;
    }), ...back.values()].sort(byNewest).slice(0, maxJobs));
  }

  // ---- Reading the list ---------------------------------------------------------

  const plainText = value => value.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  const sameName = value => plainText(value).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

  function duplicateOf({ title, company = '', url = '' }, list = jobs) {
    return list.find(job => url && job.url ? job.url === url
      : company && sameName(job.title) === sameName(title) && sameName(job.company) === sameName(company));
  }

  const isOpen = job => job.status !== 'closed';
  const stepKey = job => job.next?.date ? job.next.date + (job.next.time || '99') : '';

  // Open jobs whose next step is due today or earlier, most overdue first.
  function due(day = today(), list = jobs) {
    return list.filter(job => isOpen(job) && job.next?.date && job.next.date <= day)
      .sort((a, b) => stepKey(a).localeCompare(stepKey(b)));
  }

  // The first dated step after today.
  function upcoming(day = today(), list = jobs) {
    return list.filter(job => isOpen(job) && job.next?.date > day).sort((a, b) => stepKey(a).localeCompare(stepKey(b)))[0] ?? null;
  }

  // stage: 'open' (everything not closed) or one status. sort: 'next' or 'newest'.
  function arrange({ stage = 'open', query = '', sort = 'next', keep = new Set() } = {}, list = jobs) {
    const words = plainText(query).split(/\s+/).filter(Boolean);
    const found = list.filter(job => {
      if (!(stage === 'open' ? isOpen(job) : job.status === stage) && !keep.has(job.id)) return false;
      if (!words.length) return true;
      const text = plainText([job.title, job.company, job.location, job.workplace, job.contactName, job.notes, job.next?.text ?? ''].join(' '));
      return words.every(word => text.includes(word));
    }).sort(byNewest);
    if (stage === 'closed') return found.sort((a, b) => since(b).localeCompare(since(a)));
    if (sort !== 'next') return found;
    // Jobs with a dated step come first; the rest keep the newest-first order.
    return found.sort((a, b) => (stepKey(a) || 'z').localeCompare(stepKey(b) || 'z'));
  }

  function counts(list = jobs) {
    const totals = Object.fromEntries(stageOrder.map(status => [status, 0]));
    for (const job of list) totals[job.status] += 1;
    return { ...totals, open: list.length - totals.closed };
  }

  // The day a job last changed stage.
  const since = job => job.log.findLast(entry => entry.status)?.at ?? '';

  // Steps worth offering at each stage, with a sensible day.
  function suggestions(status, day = today()) {
    return {
      saved: [{ text: 'Send the application', date: addDays(day, 1) }, { text: 'Adapt my résumé', date: day }],
      applied: [{ text: 'Follow up', date: addDays(day, 7) }, { text: 'Send portfolio', date: addDays(day, 1) }],
      interview: [{ text: 'Interview', date: '' }, { text: 'Send a thank-you note', date: addDays(day, 1) }],
      offer: [{ text: 'Reply to the offer', date: addDays(day, 2) }, { text: 'Ask about the contract', date: addDays(day, 1) }],
    }[status] ?? [];
  }

  // ---- Fit --------------------------------------------------------------------------

  // tools: { posting: SkillBridgePosting, skills: careerSkills }
  // person: { plan: [keys], done: [keys], reposFor(key): [names] }
  // state per skill: done, plan, repo (seen in public work, not in the plan) or gap.
  function fitOf(job, { posting, skills }, { plan = [], done = [], reposFor = () => [] } = {}) {
    const describe = ({ key: skill, name, required }) => {
      const repos = reposFor(skill);
      const state = plan.includes(skill) ? done.includes(skill) ? 'done' : 'plan' : repos.length ? 'repo' : 'gap';
      return { key: skill, name, required, state, repos };
    };
    const found = posting.skillsIn(job.posting, skills).filter(item => !job.notSkills.includes(item.key)).map(describe);
    return {
      skills: found,
      required: found.filter(item => item.required === true),
      nice: found.filter(item => item.required === false),
      mentioned: found.filter(item => item.required === null),
      others: posting.otherTerms(job.posting, skills).map(({ name, required }) => ({ name, required })),
      missing: found.filter(item => item.state === 'gap').map(item => item.key),
    };
  }

  // ---- Calendar file (RFC 5545) --------------------------------------------------------

  const calendarText = value => String(value).replace(/[\\;,]/g, '\\$&').replace(/\n/g, '\\n');

  // A line may hold 75 octets of UTF-8. Longer ones go on after a line break and a space.
  function fold(text) {
    let folded = '';
    let octets = 0;
    for (const char of text) {
      const code = char.codePointAt(0);
      const size = code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
      if (octets + size > 75) {
        folded += '\r\n ';
        octets = 1;
      }
      folded += char;
      octets += size;
    }
    return folded;
  }

  const jobName = job => job.title + (job.company ? ' at ' + job.company : '');

  // One event for the next step: an hour when it has a time, else the whole day.
  // Times carry no zone, so a calendar shows them as the clock time that was typed.
  function toICS(job, now = new Date()) {
    const { next } = job;
    if (!next?.date) return '';
    const compact = value => value.replace(/-/g, '');
    const [hour, minute] = next.time.split(':');
    const [start, end] = next.time
      ? [':' + compact(next.date) + 'T' + hour + minute + '00',
        ':' + compact(hour === '23' ? addDays(next.date, 1) : next.date) + 'T' + String((Number(hour) + 1) % 24).padStart(2, '0') + minute + '00']
      : [';VALUE=DATE:' + compact(next.date), ';VALUE=DATE:' + compact(addDays(next.date, 1))];
    const contact = [job.contactName, job.contactEmail].filter(Boolean).join(', ');
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//SkillBridge//Jobs//EN', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT',
      'UID:' + job.id + '.' + next.id + '@skillbridge.invalid',
      'DTSTAMP:' + now.toISOString().slice(0, 19).replace(/[-:]/g, '') + 'Z',
      // Calendars keep the event with the higher sequence, so a new export moves the old event.
      'SEQUENCE:' + Math.max(0, Math.floor((now.getTime() - Date.UTC(2020, 0, 1)) / 60000)),
      'DTSTART' + start, 'DTEND' + end,
      'SUMMARY:' + calendarText(next.text + ': ' + jobName(job)),
      ...(contact ? ['DESCRIPTION:' + calendarText('Contact: ' + contact)] : []),
      ...(job.url ? ['URL:' + job.url] : []),
      ...(next.time ? [] : ['TRANSP:TRANSPARENT']),
      'END:VEVENT', 'END:VCALENDAR'].map(row => fold(row) + '\r\n').join('');
  }

  // ---- Spreadsheet file (RFC 4180) -------------------------------------------------------

  const historyText = log => log.map(entry => entry.at + ' ' + (entry.done
    ? 'Done: ' + entry.done.replace(/;/g, ',')
    : statuses[entry.status] + (entry.outcome ? ' (' + outcomes[entry.outcome] + ')' : ''))).join('; ');

  const exported = [
    ['Title', job => job.title], ['Company', job => job.company], ['Status', job => statuses[job.status]],
    ['Outcome', job => outcomes[job.outcome] ?? ''], ['Next step', job => job.next?.text ?? ''], ['Next step date', job => job.next?.date ?? ''],
    ['Next step time', job => job.next?.time ?? ''], ['Applied on', job => job.log.find(entry => entry.status === 'applied')?.at ?? ''],
    ['Location', job => job.location], ['Work mode', job => job.workplace], ['Salary', job => job.salary], ['Experience', job => job.experience],
    ['Link', job => job.url], ['Contact', job => job.contactName], ['Contact email', job => job.contactEmail],
    ['Notes', job => job.notes], ['Added on', job => today(new Date(job.createdAt))], ['History', job => historyText(job.log)], ['Posting', job => job.posting],
  ];

  // A spreadsheet runs a cell that starts with one of these as a formula. A leading
  // apostrophe stops that, and an import takes exactly one off again.
  const formulaStart = /^'*[=+\-@\t\r\uff1d\uff0b\uff0d\uff20]/;
  const guard = text => formulaStart.test(text) ? "'" + text : text;
  const unguard = text => text.startsWith("'") && formulaStart.test(text) ? text.slice(1) : text;
  const cell = text => /[",\r\n]|^\s|\s$/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;

  // The byte order mark makes Excel read the file as UTF-8.
  function toCSV(list = jobs) {
    const rows = [exported.map(([name]) => name), ...list.map(job => exported.map(([, read]) => cell(guard(read(job)))))];
    return '\ufeff' + rows.map(row => row.join(',') + '\r\n').join('');
  }

  function parseRows(text, separator) {
    const rows = [];
    let row = [];
    let value = '';
    let quoted = false;
    let wasQuoted = false;
    const endCell = () => { row.push(value); value = ''; wasQuoted = false; };
    const endRow = () => { endCell(); if (row.some(item => item.trim())) rows.push(row); row = []; };
    for (let index = 0; index < text.length; index++) {
      const char = text[index];
      if (quoted) {
        if (char !== '"') value += char;
        else if (text[index + 1] === '"') { value += '"'; index += 1; } else quoted = false;
      } else if (char === '"' && !value.trim() && !wasQuoted) { value = ''; quoted = true; wasQuoted = true; }
      else if (char === separator) endCell();
      else if (char === '\n' || char === '\r') {
        if (char === '\r' && text[index + 1] === '\n') index += 1;
        endRow();
      } else value += char;
    }
    if (value || row.length) endRow();
    return rows;
  }

  // Column names people use in their own trackers, compared without case or signs.
  const columnNames = {
    title: 'title|job title|role|role title|position|position title|job|job name|vacancy',
    company: 'company|company name|employer|organisation|organization|firm|client',
    status: 'status|stage|state|application status|current status|progress',
    outcome: 'outcome|result|decision',
    nextText: 'next step|next action|next steps|todo|to do|action|task',
    nextDate: 'next step date|next action date|follow up date|followup date|follow up on|follow up|followup|due|due date|reminder|reminder date',
    nextTime: 'next step time|next action time|time|interview time',
    savedOn: 'added on|saved on|date added|date saved|added|created|created at',
    plainDate: 'date',
    appliedOn: 'applied on|date applied|applied date|application date|applied|date of application|submitted|submitted on',
    interviewOn: 'interview on|interview date|date of interview|interview',
    offerOn: 'offer on|offer date|offer',
    closedOn: 'closed on|closed date|rejection date|response date',
    location: 'location|city|place|office|job location',
    workplace: 'work mode|workplace|remote|work type|working model|arrangement|remote hybrid',
    salary: 'salary|pay|compensation|salary range|pay range|rate|ctc',
    experience: 'experience|years of experience|seniority|level',
    url: 'link|url|job link|job url|posting link|posting url|website|application link|job posting link',
    contactName: 'contact|contact name|recruiter|recruiter name|hiring manager|contact person',
    contactEmail: 'contact email|email|e mail|recruiter email|email address',
    notes: 'notes|note|comments|comment|remarks',
    history: 'history',
    posting: 'posting|job posting|description|job description|posting text|requirements',
  };
  const fieldByColumn = new Map(Object.entries(columnNames).flatMap(([field, names]) => names.split('|').map(name => [name, field])));
  const columnKey = name => plainText(name).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

  const statusWords = [
    ['applied', '', /(?:no|not) .*yet/],
    ['closed', 'withdrew', /offer declined|declined (?:the )?offer|i declined/],
    ['closed', 'rejected', /reject|declin|not selected|unsuccessful|turned down|^no$/],
    ['closed', 'withdrew', /withdr|cancell?ed|not interested|dropped/],
    ['closed', 'accepted', /accepted|hired|signed|joined/],
    ['closed', 'silent', /ghost|no (?:reply|response|answer)|expired/],
    ['closed', '', /closed|archived|done|finished/],
    ['offer', '', /offer/],
    ['interview', '', /interview|screen|assessment|technical|take ?home|coding|on ?site|round|test/],
    ['applied', '', /appl(?:ied|ication)|submitted|sent|waiting|pending|review|progress|follow/],
    ['saved', '', /saved|wish|bookmark|interested|to apply|not applied|todo|to do|draft|plan|new|open/],
  ];

  function readStatus(value) {
    const text = columnKey(value);
    if (!text) return null;
    if (/not applied|to apply|not yet/.test(text)) return { status: 'saved', outcome: '' };
    const match = statusWords.find(([, , pattern]) => pattern.test(text));
    return match ? { status: match[0], outcome: match[1] } : undefined;
  }

  const monthNames = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const slashed = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?:[ ,T].*)?$/;

  function readDate(value, dayFirst) {
    const text = value.trim();
    const build = (year, month, day) => {
      const full = [String(year).length === 2 ? '20' + year : String(year), String(month).padStart(2, '0'), String(day).padStart(2, '0')].join('-');
      return isDay(full) ? full : '';
    };
    const iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T].*)?$/.exec(text);
    if (iso) return build(iso[1], iso[2], iso[3]);
    const parts = slashed.exec(text);
    if (parts) return dayFirst ? build(parts[3], parts[2], parts[1]) : build(parts[3], parts[1], parts[2]);
    const month = name => monthNames.indexOf(name.slice(0, 3).toLowerCase()) + 1;
    const dayMonth = /^(?:\p{L}+,? )?(\d{1,2})(?:st|nd|rd|th)?[ -](\p{L}{3,9})\.?,?[ -](\d{4}|\d{2})$/u.exec(text);
    if (dayMonth) return build(dayMonth[3], month(dayMonth[2]), dayMonth[1]);
    const monthDay = /^(?:\p{L}+,? )?(\p{L}{3,9})\.? (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})$/u.exec(text);
    return monthDay ? build(monthDay[3], month(monthDay[1]), monthDay[2]) : '';
  }

  function readTime(value) {
    const match = /^(\d{1,2})[:.](\d{2})(?::\d{2})?\s*([ap]m)?$/i.exec(value.trim());
    if (!match) return '';
    const hour = match[3] ? Number(match[1]) % 12 + (/pm/i.test(match[3]) ? 12 : 0) : Number(match[1]);
    const time = String(hour).padStart(2, '0') + ':' + match[2];
    return isTime(time) ? time : '';
  }

  function readHistory(value) {
    const labels = names => new Map(Object.entries(names).map(([name, text]) => [text.toLowerCase(), name]));
    const [stages, results] = [labels(statuses), labels(outcomes)];
    return cleanLog(value.split(/;\s*/).map(part => {
      const match = /^(\d{4}-\d{2}-\d{2}) (?:Done: (.+)|(\p{L}+)(?: \(([^)]+)\))?)$/u.exec(part.trim());
      return match && { at: match[1], done: match[2], status: stages.get(match[3]?.toLowerCase()), outcome: results.get(match[4]?.toLowerCase()) };
    }));
  }

  // 03/04/2026 is March or April. One day above 12 anywhere settles it for the file.
  function dayOrder(values) {
    const parts = values.map(value => slashed.exec(value.trim())).filter(Boolean);
    if (!parts.length) return { known: true, dayFirst: true };
    const [first, second] = [1, 2].map(index => parts.some(match => Number(match[index]) > 12));
    return first === second ? { known: false, dayFirst: true } : { known: true, dayFirst: first };
  }

  function noon(day) {
    const [year, month, date] = day.split('-').map(Number);
    return new Date(year, month - 1, date, 12).toISOString();
  }

  function jobFromRow(row, { dayFirst, day, unknown }) {
    const read = field => (row[field] ?? '').trim();
    const date = field => readDate(read(field), dayFirst);
    const stage = readStatus(read('status'));
    if (stage === undefined) unknown.add(line(read('status'), 40));
    const dates = { saved: date('savedOn'), applied: date('appliedOn'), interview: date('interviewOn'), offer: date('offerOn'), closed: date('closedOn') };
    let status = stage?.status ?? (dates.applied && dates.applied <= day ? 'applied' : 'saved');
    let outcome = stage?.outcome ?? '';
    const result = readStatus(read('outcome'));
    if (result?.status === 'closed') {
      status = 'closed';
      outcome = result.outcome || outcome;
    }
    // A column that is only called "Date" is the day of applying once that happened.
    dates[status === 'saved' ? 'saved' : 'applied'] ||= date('plainDate');
    let log = readHistory(read('history'));
    if (!log.length) {
      const reached = stageOrder.indexOf(status);
      log = stageOrder.filter((name, index) => index <= reached && dates[name] && dates[name] <= day)
        .map(name => ({ at: dates[name], status: name, ...(name === 'closed' && outcome && { outcome }) }));
    }
    if (log.findLast(entry => entry.status)?.status !== status) {
      log.push({ at: log.at(-1)?.at ?? day, status, ...(outcome && { outcome }) });
    }
    // "Follow up" may hold a day or the words of the step.
    let text = read('nextText');
    let nextDate = date('nextDate');
    if (!nextDate && !text) text = read('nextDate');
    if (!text && nextDate) text = 'Follow up';
    if (!text && dates.interview > day) [text, nextDate] = ['Interview', dates.interview];
    if (!nextDate && readDate(text, dayFirst)) [text, nextDate] = ['Follow up', readDate(text, dayFirst)];
    // A column called "Job posting" may hold the address or the words.
    const posting = read('posting');
    const url = postingUrl(read('url')).url || (/^https:\/\/\S+$/.test(posting) ? postingUrl(posting).url : '');
    const remote = read('workplace');
    return {
      title: read('title'), company: read('company'), location: read('location'), salary: read('salary'), experience: read('experience'),
      workplace: /^(?:yes|y|true|x)$/i.test(remote) ? 'Remote' : /^(?:no|n|false)$/i.test(remote) ? '' : remote,
      url: url ?? '', contactName: isEmail(read('contactName')) ? '' : read('contactName'),
      contactEmail: read('contactEmail') || read('contactName'),
      notes: row.notes ?? '', posting: posting && !/^https?:\/\/\S+$/.test(posting) ? row.posting : '',
      status, outcome, log, next: text ? { text, date: nextDate, time: readTime(read('nextTime')) } : null,
      createdAt: noon(dates.saved || log[0].at),
    };
  }

  // Reads a spreadsheet export for a preview. Nothing is saved until importJobs().
  // -> { jobs, columns: [{ name, field }], ignored: [names], duplicates, empty,
  //      trimmed, unknown: [status words], dates: { known, dayFirst } } or { error }
  function readCSV(source, { dayFirst, day = today() } = {}) {
    let text = String(source).replace(/^\ufeff/, '');
    const declared = /^sep=(.)\r?\n/i.exec(text);
    if (declared) text = text.slice(declared[0].length);
    const header = text.slice(0, text.search(/[\r\n]|$/));
    const separator = declared?.[1] ?? [',', ';', '\t'].map(mark => [mark, header.split(mark).length]).sort((a, b) => b[1] - a[1])[0][0];
    const [names, ...rows] = parseRows(text, separator);
    if (!names) return { error: 'This file is empty.' };
    const used = new Set();
    const columns = names.map(name => {
      const field = fieldByColumn.get(columnKey(unguard(name)));
      if (!field || used.has(field)) return { name: line(name, 60), field: null };
      used.add(field);
      return { name: line(name, 60), field };
    });
    if (!used.has('title') && !used.has('company')) {
      return { error: 'No column for the job title or the company was found. Name one column Title or Company in the first row and try again.' };
    }
    const records = rows.map(row => Object.fromEntries(columns.flatMap(({ field }, index) => field ? [[field, unguard(row[index] ?? '')]] : [])));
    const order = dayOrder(records.flatMap(row => Object.entries(row).filter(([field]) => /On$|Date$/.test(field)).map(([, value]) => value)));
    const unknown = new Set();
    const settings = { dayFirst: dayFirst ?? order.dayFirst, day, unknown };
    const result = { jobs: [], columns: columns.filter(item => item.field), ignored: columns.filter(item => !item.field && item.name).map(item => item.name),
      duplicates: 0, empty: 0, tooMany: 0, dates: { ...order, dayFirst: settings.dayFirst } };
    for (const record of records) {
      const job = clean(jobFromRow(record, settings));
      if (!job) result.empty += 1;
      else if (duplicateOf(job) || duplicateOf(job, result.jobs)) result.duplicates += 1;
      else if (jobs.length + result.jobs.length >= maxJobs) result.tooMany += 1;
      else result.jobs.push(job);
    }
    return { ...result, unknown: [...unknown].slice(0, 5) };
  }

  // Adds jobs from readCSV(). Returns their ids, so that the import can be undone.
  function importJobs(list) {
    const added = [];
    change(current => {
      added.push(...list.map(clean).filter(job => job && !duplicateOf(job, current)).slice(0, Math.max(0, maxJobs - current.length)));
      return added.length ? [...added, ...current].sort(byNewest) : null;
    });
    return added.map(job => job.id);
  }

  // ---- A posting to try the page with ---------------------------------------------------------

  const samplePosting = `Frontend Engineer at Tarnside Ferries

This posting and the company are invented, so you can try the page.

Location: Lancaster, United Kingdom (Hybrid)
Employment type: Full-time
Salary: £38,000 to £46,000 per year

What you'll do
- Look after the timetable and booking pages that passengers use on the quay
- Work with a designer and two backend developers

Requirements
- 2+ years of experience building websites
- Strong HTML, CSS and JavaScript
- React and TypeScript in production
- You check accessibility with a keyboard and a screen reader

Nice to have
- Node.js or another backend language
- Automated tests with Playwright
- GraphQL`;

  adopt();
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) sync();
  });
  window.addEventListener('pageshow', sync);

  const summary = ({ id, title, company, status, posting }) => ({ id, title, company, status, posting });
  window.SkillBridgeJobs = Object.freeze({
    list: () => [...jobs].sort(byNewest).map(summary),
    get: id => { const job = find(id); return job ? copy(job) : null; },
  });
  window.SkillBridgeJobsStore = Object.freeze({
    key, maxJobs, limits, statuses, outcomes, workplaces, samplePosting,
    get jobs() { return jobs; },
    get message() { return message; },
    get: window.SkillBridgeJobs.get,
    add, update, move, setNext, finishNext, setLogDate, canRemoveLog, removeLog, remove, restore, importJobs,
    due, upcoming, arrange, counts, since, suggestions, duplicateOf, fitOf, jobName,
    today, addDays, daysBetween, isDay, isTime, isEmail, postingUrl, toICS, toCSV, readCSV,
  });
})();
