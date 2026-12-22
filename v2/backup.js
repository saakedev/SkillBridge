'use strict';

// Backs up everything SkillBridge keeps in this browser to one JSON object,
// and puts such a file back. Data is found by its `skillbridge-` key, so new
// features are included without changes here.
//
//   collect() -> { format, version, exportedAt, data, skipped? }, or null when
//     the browser blocks access to saved data
//   filename(date) -> 'skillbridge-backup-2026-12-22.json'
//   inspect(text) -> { ok, exportedAt, summary: [], keys: [] } or { ok: false, error }
//   restore(text, { mode: 'replace' }) -> promise of { ok, summary, removed: [] }
//     or { ok: false, error, unchanged }, where unchanged says the old data is intact
//
// A restore does not update the tab it runs in, only other open tabs. Reload
// the page after a successful one, before anything else is typed.
(() => {
  const format = 'skillbridge-backup';
  const version = 1;
  const prefix = 'skillbridge-';
  // localStorage holds about 5 million characters and quoting can double them.
  const maxChars = 12000000;
  const maxKeys = 200;
  const keyShape = /^skillbridge-[a-z\d][a-z\d:._-]{0,99}$/i;
  // store.js keeps the plan under a generation so that a cleared plan cannot
  // come back from an old tab. A backup holds only the current one, under the
  // plain key.
  const careerKey = 'skillbridge-career-v2';
  const generationKey = careerKey + ':generation';
  const legacyCareerKey = 'skillbridge-career-v1';
  const isCareerKey = key => key === careerKey || key === legacyCareerKey || key.startsWith(careerKey + ':');

  const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const isText = value => typeof value === 'string';
  const optional = (value, test) => value === undefined || value === null || test(value);
  const every = (value, test) => isObject(value) && Object.values(value).every(test);
  const plural = (count, one, many = one + 's') => count + ' ' + (count === 1 ? one : many);
  const label = value => value.replace(/[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
  const listLength = value => Array.isArray(value) ? value.length : 0;

  // ---- What each known item must look like ---------------------------------

  // Facts that career-data.js reads without checking them again.
  function validProof(proof) {
    return isObject(proof) && optional(proof.repos, repos => every(repos, facts => isObject(facts) &&
      optional(facts.pushedAt, isText) && optional(facts.readmePath, isText) && optional(facts.languages, isObject) &&
      optional(facts.files, files => Array.isArray(files) && files.every(file => isObject(file) && isText(file.name)))));
  }

  // Kept per plan: lists of names, and one text per skill. Ticked steps are a
  // list per skill.
  const skillLists = ['progress', 'selections', 'order'];
  const skillTexts = ['nextSteps', 'proofs', 'finished'];

  function validCareer(plan) {
    const texts = value => Array.isArray(value) && value.every(isText);
    return isObject(plan) &&
      optional(plan.profile, profile => isObject(profile) && isText(profile.role) && isText(profile.username) &&
        optional(profile.hours, Number.isFinite) && ['goal', 'start', 'customTitle'].every(key => optional(profile[key], isText)) &&
        ['skills', 'extraSkills', 'hiddenSkills'].every(key => optional(profile[key], texts))) &&
      ['evidence', ...skillLists, ...skillTexts, 'steps'].every(key => plan[key] === undefined || isObject(plan[key])) &&
      skillLists.every(name => every(plan[name] ?? {}, texts)) &&
      skillTexts.every(name => every(plan[name] ?? {}, entries => every(entries, isText))) &&
      every(plan.steps ?? {}, entries => every(entries, texts)) &&
      every(plan.evidence ?? {}, entry => isObject(entry) && optional(entry.repos, Array.isArray) &&
        optional(entry.message, isText) && optional(entry.proof, validProof));
  }

  function describeCareer({ profile, progress = {} }) {
    if (!profile) return 'Career plan: not started';
    const titles = typeof careerRoles === 'undefined' ? {} : careerRoles;
    const title = Object.hasOwn(titles, profile.role) ? titles[profile.role].title
      : label(profile.role === 'custom' && profile.customTitle || profile.role.replace(/-/g, ' '));
    const done = progress[profile.role + ':' + profile.username] ?? [];
    return 'Career plan: ' + title + ', ' + plural(new Set(done).size, 'milestone') + ' complete';
  }

  function describeInterview(draft) {
    const count = isText(draft.requirements) ? draft.requirements.split('\n').filter(row => row.trim()).length : 0;
    const answered = (Array.isArray(draft.rows) ? draft.rows : []).filter(row => isText(row?.notes) && row.notes.trim()).length;
    return 'Interview prep: ' + plural(count, 'line') + ' from a job posting, ' + plural(answered, 'answer') + ' with notes';
  }

  // One prep for each job, and the practice sessions. Answers are kept by question.
  function describePreps({ preps, sessions }) {
    const rows = Object.values(preps).flatMap(prep => Array.isArray(prep.rows) ? prep.rows : []);
    const written = answer => isObject(answer) && [answer.notes, ...Object.values(isObject(answer.parts) ? answer.parts : {})].some(text => isText(text) && text.trim());
    const answered = rows.flatMap(row => isObject(row?.answers) ? Object.values(row.answers) : []).filter(written).length;
    return 'Interview prep: ' + [plural(Object.keys(preps).length, 'job'), plural(answered, 'answer') + ' with notes',
      listLength(sessions) && plural(listLength(sessions), 'practice session')].filter(Boolean).join(', ');
  }

  function describeResume(resume) {
    const name = isText(resume.basics?.name) ? label(resume.basics.name) : '';
    return 'Résumé: ' + [name, plural(listLength(resume.experience), 'role'), plural(listLength(resume.projects), 'project')]
      .filter(Boolean).join(', ');
  }

  // `version: 1` is checked in full. A later version is left to the feature
  // that wrote it, which already ignores data it cannot read.
  const versioned = test => value => isObject(value) && Number.isInteger(value.version) && (value.version !== 1 || test(value));
  const known = new Map([
    [careerKey, { name: 'career plan', json: true, valid: validCareer, describe: describeCareer }],
    ['skillbridge-interview-v1', { name: 'interview prep', json: true, describe: describeInterview,
      valid: versioned(draft => isText(draft.requirements) && isText(draft.resume)) }],
    ['skillbridge-interview-v2', { name: 'interview prep', json: true, describe: describePreps,
      valid: value => isObject(value) && value.version === 2 && optional(value.sessions, Array.isArray) &&
        every(value.preps, prep => isObject(prep) && isText(prep.requirements) && isText(prep.resume)) }],
    ['skillbridge-resume-v1', { name: 'résumé', json: true, describe: describeResume,
      valid: versioned(resume => optional(resume.basics, isObject)) }],
    ['skillbridge-theme', { name: 'theme', valid: value => value === 'light' || value === 'dark',
      describe: value => 'Theme: ' + value }],
  ]);

  const nameOf = key => known.get(key)?.name ?? label(key.slice(prefix.length).replace(/-v\d+$/, '').replace(/[-_:.]+/g, ' '));

  function parsed(key, raw) {
    const item = known.get(key);
    if (!item) return { ok: true, value: raw };
    try {
      const value = item.json ? JSON.parse(raw) : raw;
      return { ok: item.valid(value) === true, value };
    } catch {
      return { ok: false };
    }
  }

  // ---- Saving ---------------------------------------------------------------

  function ownKeys() {
    const keys = [];
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index);
      if (key?.startsWith(prefix)) keys.push(key);
    }
    return keys.sort();
  }

  function currentCareer() {
    const epoch = localStorage.getItem(generationKey) ?? 'initial';
    return localStorage.getItem(careerKey + ':' + epoch) ?? (epoch === 'initial' ? localStorage.getItem(legacyCareerKey) : null);
  }

  function collect() {
    try {
      const data = {};
      const skipped = [];
      // Damaged data is named rather than saved, because it would stop the
      // whole file from being restored.
      const include = (key, raw) => {
        if (raw === null) return;
        if (keyShape.test(key) && parsed(key, raw).ok) data[key] = raw;
        else skipped.push(nameOf(key));
      };
      include(careerKey, currentCareer());
      for (const key of ownKeys()) {
        if (!isCareerKey(key)) include(key, localStorage.getItem(key));
      }
      return { format, version, exportedAt: new Date().toISOString(), data, ...(skipped.length && { skipped }) };
    } catch {
      return null;
    }
  }

  function filename(date = new Date()) {
    const part = value => String(value).padStart(2, '0');
    return 'skillbridge-backup-' + date.getFullYear() + '-' + part(date.getMonth() + 1) + '-' + part(date.getDate()) + '.json';
  }

  // ---- Reading a file ---------------------------------------------------------

  function read(text) {
    const fail = error => ({ ok: false, error });
    if (!isText(text) || !text.trim()) return fail('This file is empty.');
    if (text.length > maxChars) return fail('This file is too large to be a SkillBridge backup.');
    let file;
    try {
      file = JSON.parse(text);
    } catch {
      return fail('This file is not a SkillBridge backup.');
    }
    if (!isObject(file) || file.format !== format) return fail('This file is not a SkillBridge backup.');
    if (!Number.isInteger(file.version) || file.version < 1) return fail('This backup is damaged or incomplete.');
    if (file.version > version) return fail('This backup was made by a newer version of SkillBridge. Reload the page and try again.');
    if (!isObject(file.data) || !isText(file.exportedAt) || !Number.isFinite(Date.parse(file.exportedAt))) {
      return fail('This backup is damaged or incomplete.');
    }
    const entries = Object.entries(file.data);
    if (!entries.length) return fail('This backup has no saved data in it.');
    if (entries.length > maxKeys) return fail('This backup is damaged or incomplete.');
    const values = new Map();
    for (const [key, raw] of entries) {
      if (!keyShape.test(key) || (isCareerKey(key) && key !== careerKey) || !isText(raw)) {
        return fail('This backup contains data that does not belong to SkillBridge.');
      }
      const item = parsed(key, raw);
      if (!item.ok) return fail('The ' + nameOf(key) + ' in this backup is damaged.');
      values.set(key, item.value);
    }
    return { ok: true, file, values, entries };
  }

  function inspect(text) {
    const result = read(text);
    if (!result.ok) return result;
    const { file, values } = result;
    const summary = [...known].filter(([key]) => values.has(key)).map(([key, item]) => item.describe(values.get(key)));
    const others = [...values.keys()].filter(key => !known.has(key)).map(nameOf);
    if (others.length) summary.push('Also saved: ' + others.slice(0, 8).join(', ') + (others.length > 8 ? ' and ' + (others.length - 8) + ' more' : ''));
    return { ok: true, exportedAt: new Date(file.exportedAt).toISOString(), summary, keys: [...values.keys()] };
  }

  // ---- Restoring --------------------------------------------------------------

  function newGeneration() {
    return globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
  }

  function writeAll(entries) {
    const before = new Map(ownKeys().map(key => [key, localStorage.getItem(key)]));
    const next = new Map(entries.filter(([key]) => key !== careerKey));
    const career = entries.find(([key]) => key === careerKey)?.[1];
    const generation = newGeneration();
    try {
      // Removing first leaves the most room for what is about to be written.
      for (const key of before.keys()) {
        if (!isCareerKey(key) && !next.has(key)) localStorage.removeItem(key);
      }
      for (const [key, raw] of next) {
        if (before.get(key) !== raw) localStorage.setItem(key, raw);
      }
      // The plan is written under a new generation and then switched on, so
      // other tabs see either the old plan or the whole new one.
      if (career !== undefined) localStorage.setItem(careerKey + ':' + generation, career);
      localStorage.setItem(generationKey, generation);
      for (const key of before.keys()) {
        if (isCareerKey(key) && key !== generationKey) localStorage.removeItem(key);
      }
    } catch {
      return { ok: false, unchanged: putBack(before) };
    }
    return { ok: true, removed: [...before.keys()].filter(key => !isCareerKey(key) && !next.has(key)).map(nameOf) };
  }

  function putBack(before) {
    try {
      for (const key of ownKeys()) {
        if (!before.has(key)) localStorage.removeItem(key);
      }
      // Shrink replaced values before growing others, or the old data may not fit.
      const changed = [...before].filter(([key, raw]) => localStorage.getItem(key) !== raw);
      for (const [key] of changed) {
        if (key !== generationKey) localStorage.removeItem(key);
      }
      for (const [key, raw] of changed) localStorage.setItem(key, raw);
      return true;
    } catch {
      return false;
    }
  }

  async function restore(text, { mode = 'replace' } = {}) {
    if (mode !== 'replace') return { ok: false, error: 'This way of restoring is not supported.', unchanged: true };
    const checked = inspect(text);
    if (!checked.ok) return { ...checked, unchanged: true };
    const { entries } = read(text);
    const commit = () => {
      let result;
      try {
        result = writeAll(entries);
      } catch {
        result = { ok: false, unchanged: true };
      }
      if (result.ok) return { ok: true, summary: checked.summary, removed: result.removed };
      return { ...result, error: result.unchanged
        ? 'This browser could not save the backup. Your current data has not been changed.'
        : 'This browser could not save the backup, and some of your current data may be missing. Keep the backup file.' };
    };
    // store.js saves under the same lock, so neither write lands inside the other.
    const locks = globalThis.navigator?.locks;
    return locks ? locks.request(careerKey, commit) : commit();
  }

  window.SkillBridgeBackup = { format, version, maxChars, collect, filename, inspect, restore };
})();
