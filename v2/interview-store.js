'use strict';

// Interview preps without the page: reading a posting and résumé excerpts,
// matching the two, answers, progress, and what is saved in this browser. No
// DOM access, so it also loads in Node for tests (after interview-bank.js).
//
// One prep per job. The saved document is
//   { version: 2, active, preps: { [id]: prep }, sessions: [practice session] }
// A prep holds its sources and one row per requirement. A row holds answers by
// question id, because a different question needs a different answer.
//
//   read() -> { doc, error }          commit(change) -> { ok, doc }
//   openPrep(saved) -> prep to work on, with parsed rows and passages
//   setSources(prep, { requirements, resume }) -> how many attachments were lost
//   toSaved(prep) -> plain data       isPristine(prep) -> untouched sample
window.SkillBridgeInterviewStore = (() => {
  const key = 'skillbridge-interview-v2';
  const legacyKey = 'skillbridge-interview-v1';
  const limits = { source: 200000, notes: 20000, title: 120, preps: 60, archive: 200, sessions: 40, own: 30, prepChars: 400000, chars: 2000000 };
  const sample = Object.freeze({
    requirements: 'SQL reporting\nData validation\nStakeholder interviews',
    resume: [
      'Built a SQL reporting dashboard for weekly order reviews.',
      'Maintained SQL reporting queries and documented reconciliation steps.',
      'Wrote data validation checks for nightly inventory imports.',
    ].join('\n\n'),
  });
  const partKeys = ['situation', 'task', 'action', 'result'];
  const ratings = Object.freeze([
    Object.freeze({ key: 'shaky', label: 'Shaky' }),
    Object.freeze({ key: 'getting', label: 'Getting there' }),
    Object.freeze({ key: 'ready', label: 'Ready' }),
  ]);
  const ratingKeys = ratings.map(rating => rating.key);
  const ratingLabel = Object.fromEntries(ratings.map(rating => [rating.key, rating.label]));

  const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const listOf = (value, max) => Array.isArray(value) ? value.slice(0, max) : [];
  const asText = (value, max = Infinity) => typeof value === 'string' ? value.slice(0, max) : '';
  const oneLine = (value, max = limits.title) => asText(value).replace(/\s+/gu, ' ').trim().slice(0, max);
  const isDate = value => typeof value === 'string' && Number.isFinite(Date.parse(value));

  // ---- Reading the posting ----------------------------------------------------

  const bullet = /^\s*(?:[-*•▪◦‣·–—]|\d+[.)])\s+/u;
  // Headings are not requirements. What follows an "aside" heading rarely is one.
  const wantedHeadings = new Set([
    'requirements', 'job requirements', 'role requirements', 'key requirements', 'qualifications', 'required qualifications',
    'preferred qualifications', 'minimum qualifications', 'responsibilities', 'key responsibilities', 'your responsibilities',
    'what you’ll do', 'what you’ll be doing', 'what you will do', 'what you’ll bring', 'what you will bring', 'what you bring', 'what you do',
    'what we’re looking for', 'what we are looking for', 'who we’re looking for', 'who you are', 'about you', 'your profile',
    'skills', 'key skills', 'required skills', 'preferred skills', 'technical skills', 'essential skills', 'desirable skills',
    'skills and experience', 'experience', 'essential', 'desirable', 'must have', 'must haves', 'must-haves',
    'what you’ll need', 'what you will need', 'what you need', 'nice to have', 'nice to haves', 'nice-to-haves', 'bonus points',
    'tech stack', 'our stack', 'our tech stack',
  ]);
  const plainHeadings = new Set(['about the role', 'about the job', 'the role', 'your role', 'job description', 'role overview', 'overview']);
  const asideHeadings = new Set([
    'about us', 'about the company', 'about the team', 'who we are', 'our company', 'our values', 'our culture', 'our mission',
    'benefits', 'our benefits', 'perks', 'perks and benefits', 'benefits and perks', 'what we offer', 'what’s in it for you', 'why join us',
    'what you’ll get', 'compensation', 'compensation and benefits', 'salary', 'salary and benefits', 'location',
    'how to apply', 'interview process', 'hiring process', 'our interview process', 'equal opportunities', 'equal opportunity', 'equal opportunity employer',
    'diversity and inclusion',
  ]);

  const withoutBullet = text => text.replace(bullet, '');
  const requirementKey = text => text.trim().replace(/\s+/gu, ' ').toLowerCase();

  function headingOf(text) {
    const name = text.replace(/^#{1,6}\s+/u, '').replace(/^\*\*|\*\*$/gu, '').replace(/:$/u, '').replace(/\*\*$/u, '')
      .replaceAll("'", '’').replaceAll('&', 'and').trim().toLowerCase();
    if (wantedHeadings.has(name)) return 'wanted';
    if (asideHeadings.has(name)) return 'aside';
    return plainHeadings.has(name) ? 'plain' : '';
  }

  // One criterion per line; an indented line goes on with the bullet above it.
  // `aside` marks lines that read like an introduction or a list of benefits:
  // they start out skipped and can be put back.
  function parsePosting(value) {
    const criteria = [];
    let current;
    let section = 'start';
    for (const line of value.split('\n')) {
      const text = line.trim();
      if (!text) {
        current = undefined;
        continue;
      }
      const heading = headingOf(text);
      if (heading) {
        section = heading;
        current = undefined;
        continue;
      }
      const isBullet = bullet.test(line);
      if (!isBullet && current?.isBullet && /^\s/u.test(line)) {
        current.source += '\n' + line;
        current.quote += '\n' + text;
      } else {
        current = { source: line, quote: withoutBullet(line).trim(), isBullet, section };
        criteria.push(current);
      }
    }
    const listed = criteria.filter(item => item.isBullet && item.section !== 'aside').length >= 3;
    const headed = criteria.some(item => item.section === 'wanted');
    return criteria.map(({ source, quote, isBullet, section: under }) => ({
      source, quote, key: requirementKey(quote),
      aside: under === 'aside' || (!isBullet && (listed || (headed && under !== 'wanted'))),
    }));
  }

  // ---- Matching passages --------------------------------------------------------

  // Keep punctuation inside technical terms such as .NET, Node.js, and C++.
  const tokenPattern = /\.?[\p{L}\p{M}\p{N}_]+(?:[.’'‐‑-][\p{L}\p{M}\p{N}_]+)*(?:(?:\+\+|#)[\p{L}\p{M}\p{N}_]*)?/gu;
  const commonWords = new Set('a an and are as at be by for from has have in is it of on or that the to was were will with you your'.split(' '));

  function tokensIn(text) {
    return Array.from(text.matchAll(tokenPattern), match => ({
      start: match.index,
      end: match.index + match[0].length,
      key: match[0].toLowerCase(),
    }));
  }

  function parsePassages(value) {
    const distinct = new Map();
    let lines = [];
    let number = 0;
    function addPassage() {
      if (!lines.length) return;
      const quote = lines.join('\n');
      lines = [];
      number += 1;
      if (!distinct.has(quote)) distinct.set(quote, { quote, number, tokens: tokensIn(quote) });
    }
    for (const line of value.split('\n')) {
      if (!line.trim() || bullet.test(line)) addPassage();
      if (line.trim()) lines.push(line);
    }
    addPassage();
    return [...distinct.values()];
  }

  function phrasePattern(quote) {
    const expression = quote.trim().split(/\s+/u).map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+');
    return expression ? new RegExp(expression, 'giu') : null;
  }

  function withinToken(tokens, position) {
    let low = 0;
    let high = tokens.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      const token = tokens[middle];
      if (position <= token.start) high = middle;
      else if (position >= token.end) low = middle + 1;
      else return true;
    }
    return false;
  }

  // Passages for one requirement: those with its exact words first, then those
  // that share the most words, then the rest in the order they were written.
  function findPassages(quote, passages) {
    const phrase = phrasePattern(quote);
    const words = new Set(tokensIn(quote).map(token => token.key).filter(word => !commonWords.has(word)));
    const exact = [];
    const shared = [];
    const other = [];
    for (const passage of passages) {
      const phrases = phrase ? Array.from(passage.quote.matchAll(phrase), match => ({
        start: match.index,
        end: match.index + match[0].length,
      })).filter(range => !withinToken(passage.tokens, range.start) && !withinToken(passage.tokens, range.end)) : [];
      if (phrases.length) {
        exact.push({ passage, marks: phrases, label: 'Exact phrase' });
        continue;
      }
      const marks = passage.tokens.filter(token => words.has(token.key));
      if (marks.length) {
        shared.push({ passage, marks, label: 'Shared words', distinct: new Set(marks.map(mark => mark.key)).size });
      } else {
        other.push({ passage, marks: [] });
      }
    }
    shared.sort((a, b) => b.distinct - a.distinct);
    return { suggested: exact.concat(shared), other };
  }

  // ---- Answers -------------------------------------------------------------------

  const blankAnswer = () => ({ notes: '', parts: {}, mode: 'free', rating: null });
  const firstQuestionId = quote => window.SkillBridgeBank.questionsFor({ quote, limit: 1 })[0].id;
  const questionIdOf = row => row.question ?? firstQuestionId(row.quote);

  // The questions to choose from. One chosen earlier stays in the list even when
  // the evidence, and with it the suggestions, changed.
  function questionsOf(row, limit = 5) {
    const bank = window.SkillBridgeBank;
    const list = bank.questionsFor({ quote: row.quote, attachment: row.attachment, gap: row.gap, limit });
    const kept = [row.question, ...Object.keys(row.answers)]
      .filter((id, index, all) => id && all.indexOf(id) === index && !list.some(item => item.id === id));
    return [...list, ...kept.map(id => bank.find(id)).filter(Boolean)];
  }

  function questionOf(row) {
    const id = questionIdOf(row);
    return questionsOf(row).find(item => item.id === id) ?? questionsOf(row)[0];
  }

  const answerOf = (row, id = questionIdOf(row)) => row.answers[id] ?? blankAnswer();

  // The answer to write to; it only becomes part of the row here.
  function editAnswer(row, id = questionIdOf(row)) {
    row.answers[id] ??= blankAnswer();
    return row.answers[id];
  }

  const partsIn = answer => window.SkillBridgeBank.starPrompts
    .filter(part => answer.parts[part.key]?.trim()).map(part => ({ label: part.label, text: answer.parts[part.key] }));

  // What the person wrote, in the form they chose, or in the other form when
  // that one is empty. Null when there is nothing.
  function writtenIn(answer) {
    const parts = partsIn(answer);
    const notes = answer.notes.trim() ? answer.notes : '';
    if (answer.mode === 'star' && parts.length) return { parts, text: parts.map(part => part.text).join('\n') };
    if (notes) return { notes, text: notes };
    return parts.length ? { parts, text: parts.map(part => part.text).join('\n') } : null;
  }

  const hasAnswerText = answer => writtenIn(answer) !== null;
  const hasNotes = row => Object.values(row.answers).some(hasAnswerText);

  // The weakest rating counts, so one shaky answer is not hidden by a good one.
  function ratingOf(row) {
    const given = Object.values(row.answers).map(answer => ratingKeys.indexOf(answer.rating)).filter(index => index >= 0);
    return given.length ? ratingKeys[Math.min(...given)] : null;
  }

  function statusOf(row) {
    if (row.skipped) return ['skipped', 'Skipped'];
    if (row.review) return ['review', 'Review evidence'];
    const rating = ratingOf(row);
    if (rating) return [rating, ratingLabel[rating]];
    if (row.attachment !== undefined) return hasNotes(row) ? ['drafted', 'Drafted'] : ['notes', 'Needs notes'];
    if (row.gap) return ['gap', 'Gap'];
    return hasNotes(row) ? ['evidence', 'Needs evidence'] : ['new', 'To prep'];
  }

  const needsWork = row => !hasNotes(row) || (row.attachment === undefined && !row.gap);

  // The next requirement with something missing; once every one has notes, the
  // next that is not rated ready.
  function nextRow(prep) {
    const index = prep.rows.findIndex(row => row.id === prep.activeId);
    const rest = prep.rows.slice(index + 1).concat(prep.rows.slice(0, Math.max(0, index))).filter(row => !row.skipped);
    const open = rest.find(needsWork);
    if (open) return { row: open, reason: 'unanswered' };
    const weak = rest.find(row => ratingOf(row) !== 'ready');
    return weak ? { row: weak, reason: 'practise' } : null;
  }

  function progressOf(prep) {
    const included = prep.rows.filter(row => !row.skipped);
    const states = included.map(row => statusOf(row)[0]);
    return { total: included.length, ready: states.filter(state => state === 'ready').length, states };
  }

  // ---- A prep to work on ----------------------------------------------------------

  let serial = 0;
  const newId = () => 'prep-' + (globalThis.crypto?.randomUUID?.().slice(0, 13) ?? Date.now().toString(36) + Math.random().toString(36).slice(2, 8));
  const freshRow = () => ({ id: ++serial, answers: {}, gap: false, skipped: false, auto: false });

  function newPrep(fields = {}) {
    return openPrep({ id: newId(), createdAt: new Date().toISOString(), requirements: '', resume: '', ...fields });
  }

  function hasWork(row) {
    return Boolean(hasNotes(row) || ratingOf(row) || row.nextStep?.trim() || row.attachment !== undefined ||
      row.gap || (row.skipped && !row.auto) || row.review);
  }

  function groupsOf(items) {
    const groups = new Map();
    for (const item of items) {
      if (!groups.has(item.key)) groups.set(item.key, []);
      groups.get(item.key).push(item);
    }
    return groups;
  }

  // Takes new source text and carries the work over: rows are matched by their
  // words, removed rows with work go to the archive, and an attachment whose
  // passage is gone is dropped and flagged. Returns how many were dropped.
  function setSources(prep, { requirements = prep.requirements, resume = prep.resume }) {
    prep.requirements = requirements;
    if (prep.parsedResume !== resume) {
      prep.resume = prep.parsedResume = resume;
      prep.passages = parsePassages(resume);
    }
    const criteria = parsePosting(requirements);
    const before = groupsOf(prep.rows);
    const after = groupsOf(criteria);
    const available = new Set(prep.passages.map(passage => passage.quote));
    const carried = new Map();
    let invalidated = 0;

    for (const [rowKey, old] of before) {
      const count = after.get(rowKey)?.length || 0;
      if (old.length === count) continue;
      for (const row of old) {
        if (hasWork(row)) prep.archive.set(row.id, { ...row, ambiguous: count > 0 || old.length > 1 });
      }
    }

    for (const [rowKey, group] of after) {
      const old = before.get(rowKey) || [];
      const changedDuplicates = old.length > 0 && old.length !== group.length;
      const needsReview = changedDuplicates && old.some(hasWork);
      let recoverable;
      if (group.length === 1 && !old.length) {
        recoverable = [...prep.archive.values()].find(row => row.key === rowKey && !row.ambiguous);
        if (recoverable) prep.archive.delete(recoverable.id);
      }

      group.forEach((criterion, index) => {
        const prior = changedDuplicates ? undefined : old[index] || recoverable;
        const { aside, ...text } = criterion;
        const row = { ...(prior || { ...freshRow(), skipped: aside, auto: aside }), ...text };
        // The rest of the posting can change what a line looks like, for example
        // while it is being typed. A choice the person made stays.
        if (prior && row.auto !== aside && (row.auto ? true : !hasWork(row) && !row.kept)) row.skipped = row.auto = aside;
        if (needsReview) row.review = 'duplicate';
        if (row.attachment !== undefined && !available.has(row.attachment)) {
          row.attachment = undefined;
          row.review = 'passage';
          invalidated += 1;
        }
        carried.set(criterion, row);
      });
    }

    prep.rows = criteria.map(criterion => carried.get(criterion));
    if (!prep.rows.some(row => row.id === prep.activeId)) prep.pinned = false;
    if (!prep.pinned) {
      const unskipped = prep.rows.filter(row => !row.skipped);
      prep.activeId = (unskipped.find(row => findPassages(row.quote, prep.passages).suggested.length) || unskipped[0] || prep.rows[0])?.id;
    }
    return invalidated;
  }

  function setSkipped(row, skipped) {
    row.skipped = skipped;
    row.auto = false;
    // Remembers that the person wants this line, whatever it looks like.
    row.kept = !skipped;
  }

  function openPrep(data) {
    const saved = cleanPrep(data, data.id);
    const { id, title, company, jobId, createdAt, updatedAt, guessed, ask } = saved;
    const prep = { id, title, company, jobId, createdAt, updatedAt, guessed, ask,
      requirements: '', resume: '', rows: [], archive: new Map(), passages: [], activeId: undefined, pinned: false };
    setSources(prep, saved);
    const available = new Set(prep.passages.map(passage => passage.quote));
    const left = saved.rows;
    let active;
    prep.rows.forEach((row, index) => {
      const at = left[index]?.key === row.key ? index : left.findIndex(item => item?.key === row.key);
      if (at < 0) return;
      const { quote, source, ambiguous, ...work } = left[at];
      Object.assign(row, work);
      if (row.attachment !== undefined && !available.has(row.attachment)) {
        row.attachment = undefined;
        row.review = 'passage';
      }
      if (at === saved.active) active = row;
      left[at] = null;
    });
    // Lines this version no longer reads as requirements keep their notes.
    for (const item of [...left.filter(item => item && hasWork(item)), ...saved.archive]) {
      const row = { ...item, id: ++serial };
      prep.archive.set(row.id, row);
    }
    if (active) {
      prep.activeId = active.id;
      prep.pinned = true;
    }
    return prep;
  }

  function savedRow({ key: rowKey, quote, source, attachment, gap, nextStep, skipped, auto, kept, review, ambiguous, question, answers }) {
    return { key: rowKey, quote, source, attachment, gap, nextStep, skipped, auto, kept, review, ambiguous, question,
      answers: Object.fromEntries(Object.entries(answers).filter(([, answer]) => hasAnswerText(answer) || answer.rating || answer.mode === 'star')) };
  }

  function toSaved(prep) {
    return JSON.parse(JSON.stringify({
      id: prep.id, title: prep.title, company: prep.company, jobId: prep.jobId, createdAt: prep.createdAt, updatedAt: prep.updatedAt,
      guessed: prep.guessed, requirements: prep.requirements, resume: prep.resume,
      rows: prep.rows.map(savedRow), archive: [...prep.archive.values()].map(savedRow),
      active: prep.rows.findIndex(row => row.id === prep.activeId), ask: prep.ask,
    }));
  }

  const isSampleText = prep => prep.requirements === sample.requirements && prep.resume === sample.resume;

  // An untouched sample is never stored.
  function isPristine(prep) {
    return isSampleText(prep) && !prep.title && !prep.company && !prep.jobId && !prep.archive.size &&
      !prep.ask.picked.length && !prep.ask.own.length && !prep.rows.some(hasWork);
  }

  const nameOf = prep => prep.title || (isSampleText(prep) ? 'Sample job' : 'Untitled job');

  // ---- Checking what was saved ------------------------------------------------------

  function cleanAnswer(value) {
    if (!isObject(value)) return null;
    const parts = {};
    for (const part of partKeys) {
      const text = asText(value.parts?.[part], limits.notes);
      if (text) parts[part] = text;
    }
    return { notes: asText(value.notes, limits.notes), parts, mode: value.mode === 'star' ? 'star' : 'free',
      rating: ratingKeys.includes(value.rating) ? value.rating : null };
  }

  const questionId = value => typeof value === 'string' && /^[a-z\d][a-z\d-]{0,79}$/.test(value);

  function cleanRow(value) {
    if (!isObject(value) || typeof value.key !== 'string' || typeof value.quote !== 'string') return null;
    const answers = {};
    for (const [id, answer] of Object.entries(isObject(value.answers) ? value.answers : {}).slice(0, 40)) {
      const clean = questionId(id) && cleanAnswer(answer);
      if (clean) answers[id] = clean;
    }
    return {
      key: value.key, quote: value.quote, source: asText(value.source) || value.quote, answers,
      attachment: typeof value.attachment === 'string' ? value.attachment : undefined,
      nextStep: typeof value.nextStep === 'string' ? value.nextStep.slice(0, limits.notes) : undefined,
      gap: value.gap === true, skipped: value.skipped === true, auto: value.auto === true, kept: value.kept === true,
      review: value.review === 'duplicate' || value.review === 'passage' ? value.review : undefined,
      ambiguous: value.ambiguous === true, question: questionId(value.question) ? value.question : undefined,
    };
  }

  function cleanPrep(value, id) {
    if (!isObject(value) || typeof value.requirements !== 'string' || typeof value.resume !== 'string') return null;
    const createdAt = isDate(value.createdAt) ? value.createdAt : new Date(0).toISOString();
    return {
      id, title: oneLine(value.title), company: oneLine(value.company),
      jobId: typeof value.jobId === 'string' && value.jobId ? value.jobId.slice(0, 200) : null,
      createdAt, updatedAt: isDate(value.updatedAt) ? value.updatedAt : createdAt,
      guessed: { title: value.guessed?.title === true, company: value.guessed?.company === true },
      requirements: value.requirements.slice(0, limits.source), resume: value.resume.slice(0, limits.source),
      // A damaged row keeps its place so that the others still line up.
      rows: listOf(value.rows, 2000).map(cleanRow), archive: listOf(value.archive, limits.archive).map(cleanRow).filter(Boolean),
      active: Number.isInteger(value.active) ? value.active : -1,
      ask: {
        picked: listOf(value.ask?.picked, 60).filter(questionId),
        own: listOf(value.ask?.own, limits.own).map(item => ({ text: oneLine(item?.text, 300), on: item?.on !== false })).filter(item => item.text),
      },
    };
  }

  function cleanSession(value) {
    if (!isObject(value) || !isDate(value.at)) return null;
    const items = listOf(value.items, 20).filter(isObject).map(item => ({
      question: questionId(item.question) ? item.question : '', rating: ratingKeys.includes(item.rating) ? item.rating : null,
      seconds: Number.isFinite(item.seconds) ? Math.min(7200, Math.max(0, Math.round(item.seconds))) : 0,
    }));
    return items.length ? { at: new Date(value.at).toISOString(), prepId: asText(value.prepId, 80), title: oneLine(value.title),
      focus: ['job', 'technical', 'behavioural'].includes(value.focus) ? value.focus : 'job', items } : null;
  }

  const blankDoc = () => ({ version: 2, active: null, preps: {}, sessions: [] });

  // Null for anything that is not a version 2 document.
  function normalise(value) {
    if (!isObject(value) || value.version !== 2 || !isObject(value.preps)) return null;
    const doc = blankDoc();
    for (const [id, saved] of Object.entries(value.preps).slice(0, limits.preps)) {
      const prep = /^[\w-]{1,80}$/.test(id) && id !== '__proto__' && cleanPrep(saved, id);
      if (prep) doc.preps[id] = prep;
    }
    doc.sessions = listOf(value.sessions, limits.sessions).map(cleanSession).filter(Boolean);
    doc.active = Object.hasOwn(doc.preps, value.active) ? value.active : null;
    return doc;
  }

  // The single draft of version 1. Its notes answered the first question of each
  // requirement, so that is where they go.
  function fromLegacy(value) {
    if (!isObject(value) || value.version !== 1 || typeof value.requirements !== 'string' || typeof value.resume !== 'string') return null;
    const withAnswers = row => {
      if (!isObject(row) || typeof row.quote !== 'string') return row;
      const answers = asText(row.notes).trim() ? { [firstQuestionId(row.quote)]: { notes: row.notes } } : {};
      return { ...row, answers, kept: row.skipped !== true };
    };
    return cleanPrep({ ...value, createdAt: new Date().toISOString(),
      rows: listOf(value.rows, 2000).map(withAnswers), archive: listOf(value.archive, limits.archive).map(withAnswers) }, 'prep-first');
  }

  // ---- Storage --------------------------------------------------------------------

  const unreadable = 'Your saved prep could not be read in this browser.';

  // Older data is converted the first time it is read. The old copy goes away
  // only after the new one is written.
  function read() {
    let doc = null;
    let error = '';
    try {
      const raw = localStorage.getItem(key);
      if (raw !== null) {
        doc = normalise(JSON.parse(raw));
        if (!doc) error = unreadable;
      }
    } catch {
      error = unreadable;
    }
    try {
      const old = error ? null : localStorage.getItem(legacyKey);
      if (old !== null) {
        const prep = fromLegacy(JSON.parse(old));
        if (prep) doc = adoptLegacy(doc, prep);
        else if (!doc) error = unreadable;
      }
    } catch {
      if (!doc) error = unreadable;
    }
    return { doc: doc ?? blankDoc(), error };
  }

  // A tab with the old version open can still write its draft after the change,
  // so it is added next to what is there unless it says nothing new.
  function adoptLegacy(existing, prep) {
    const doc = existing ?? blankDoc();
    const content = item => JSON.stringify([item.requirements, item.resume, item.rows, item.archive]);
    if (!Object.values(doc.preps).some(item => content(item) === content(prep))) {
      const id = Object.hasOwn(doc.preps, prep.id) ? newId() : prep.id;
      doc.preps[id] = { ...prep, id };
      doc.active ??= id;
    }
    try {
      write(doc);
      localStorage.removeItem(legacyKey);
    } catch { /* The old copy stays, and the prep still opens. */ }
    return doc;
  }

  // Most rows hold little, so what reads back the same when missing is left out.
  const sparse = new Set(['gap', 'skipped', 'auto', 'kept', 'ambiguous', 'answers', 'parts', 'notes', 'nextStep', 'mode', 'rating']);
  const isDefault = value => !value || value === 'free' || (isObject(value) && !Object.keys(value).length);
  const compact = (name, value) => sparse.has(name) && isDefault(value) ? undefined : value;

  function write(doc) {
    if (!Object.keys(doc.preps).length && !doc.sessions.length) {
      localStorage.removeItem(key);
      return;
    }
    const raw = JSON.stringify(doc, compact);
    if (raw.length > limits.chars) throw new RangeError('preps too large');
    if (raw !== localStorage.getItem(key)) localStorage.setItem(key, raw);
  }

  // Applies a change to the newest saved document, so that two tabs working on
  // different jobs don't overwrite each other. What could not be written is kept
  // here and tried again with the next change.
  let unsaved = null;
  function commit(change) {
    const doc = unsaved ?? read().doc;
    try {
      change(doc);
      write(doc);
      unsaved = null;
    } catch {
      unsaved = doc;
    }
    return { ok: unsaved === null, doc: normalise(doc) };
  }

  // Puts one prep into the document, or takes an untouched sample out of it.
  function place(doc, prep, now = new Date()) {
    if (isPristine(prep)) {
      delete doc.preps[prep.id];
      doc.active = null;
      return;
    }
    const saved = toSaved(prep);
    if (JSON.stringify(saved).length > limits.prepChars) throw new RangeError('prep too large');
    const work = item => item && JSON.stringify([item.title, item.company, item.jobId, item.requirements, item.resume, item.rows, item.archive, item.ask]);
    if (work(doc.preps[prep.id]) !== work(cleanPrep(saved, prep.id))) prep.updatedAt = saved.updatedAt = now.toISOString();
    doc.preps[prep.id] = saved;
    doc.active = prep.id;
  }

  // Newest work first.
  const listPreps = doc => Object.values(doc.preps).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id));

  // ---- Excerpts from other places -----------------------------------------------------

  // Adds passages that are not there yet. Returns the new text and the count.
  function addPassages(existing, extra) {
    const known = new Set(parsePassages(existing).map(passage => passage.quote.trim()));
    const fresh = parsePassages(extra).filter(passage => !known.has(passage.quote.trim()));
    const text = fresh.map(passage => passage.quote).join('\n\n');
    return { text: existing.trim() && text ? existing.replace(/\s+$/u, '') + '\n\n' + text : text || existing, added: fresh.length };
  }

  // The résumé builder's text without the contact lines, headings and links.
  function excerptsFrom(resume, model) {
    const content = { ...model, basics: {} };
    const headings = new Set(resume.layout(content).sections.map(section => section.heading.toLocaleUpperCase('en')));
    const lines = resume.toText(content).split('\n');
    return lines.filter((line, index) => !(headings.has(line) && (index === 0 || !lines[index - 1])) && !/^https?:\/\/\S+$/u.test(line))
      .join('\n').trim();
  }

  return Object.freeze({
    key, legacyKey, limits, sample, ratings, ratingLabel, ratingKeys,
    parsePosting, parsePassages, findPassages, withoutBullet,
    questionIdOf, questionsOf, questionOf, answerOf, editAnswer, writtenIn, hasNotes, ratingOf, statusOf, needsWork, nextRow, progressOf,
    newPrep, openPrep, setSources, setSkipped, toSaved, hasWork, isPristine, isSampleText, nameOf,
    normalise, fromLegacy, read, commit, place, listPreps, addPassages, excerptsFrom,
  });
})();
