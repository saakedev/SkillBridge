'use strict';

const sample = {
  requirements: 'SQL reporting\nData validation\nStakeholder interviews',
  resume: [
    'Built a SQL reporting dashboard for weekly order reviews.',
    'Maintained SQL reporting queries and documented reconciliation steps.',
    'Wrote data validation checks for nightly inventory imports.',
  ].join('\n\n'),
};

const ui = Object.fromEntries([
  'workbench-tab', 'sources-tab', 'packet-tab', 'workbench', 'sources', 'requirements', 'resume', 'review',
  'load-example', 'clear', 'empty', 'empty-title', 'empty-sources', 'progress', 'sample', 'queue-list',
  'active', 'position', 'active-status', 'active-title', 'next', 'evidence-note', 'candidates', 'gap', 'skip',
  'practice-question', 'follow-up', 'notes', 'gap-next', 'gap-next-panel', 'packet', 'packet-title', 'packet-summary', 'packet-body',
  'download', 'download-error', 'print', 'discard-dialog', 'cancel-discard', 'confirm-discard', 'announcement',
  'draft-status', 'draft-warning',
].map(id => [id, document.getElementById(id)]));

const bullet = /^\s*(?:[-*•▪◦‣·–—]|\d+[.)])\s+/u;
const postingHeadings = new Set([
  'requirements', 'job requirements', 'role requirements', 'qualifications', 'required qualifications',
  'preferred qualifications', 'minimum qualifications', 'responsibilities', 'key responsibilities',
  'what you’ll do', 'what you’ll bring', 'what you do', 'what we’re looking for',
  'about the role', 'about the job', 'about us', 'skills', 'required skills', 'preferred skills',
  'what you’ll need', 'what you need', 'nice to have',
]);
// Keep punctuation inside technical terms such as .NET, Node.js, and C++.
const tokenPattern = /\.?[\p{L}\p{M}\p{N}_]+(?:[.’'\u2010\u2011-][\p{L}\p{M}\p{N}_]+)*(?:(?:\+\+|#)[\p{L}\p{M}\p{N}_]*)?/gu;
const commonWords = new Set('a an and are as at be by for from has have in is it of on or that the to was were will with you your'.split(' '));

let rows = [];
let archive = new Map();
let passages = [];
let previousResume;
let activeId;
let pinned = false;
let serial = 0;
let pendingReset;
const defaultDraftStatus = ui['draft-status'].textContent;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function requirementKey(text) {
  return text.trim().replace(/\s+/gu, ' ').toLowerCase();
}

function parsePosting(value) {
  const criteria = [];
  let current;
  for (const line of value.split('\n')) {
    const text = line.trim();
    if (!text) {
      current = undefined;
      continue;
    }
    const heading = text.replace(/^#{1,6}\s+/u, '').replace(/^\*\*|\*\*$/gu, '')
      .replace(/:$/u, '').replaceAll("'", '’').trim().toLowerCase();
    if (postingHeadings.has(heading)) {
      current = undefined;
      continue;
    }
    const isBullet = bullet.test(line);
    if (!isBullet && current?.isBullet && /^\s/u.test(line)) {
      current.source += '\n' + line;
      current.quote += '\n' + text;
    } else {
      current = { source: line, quote: line.replace(bullet, '').trim(), isBullet };
      criteria.push(current);
    }
  }
  for (const criterion of criteria) criterion.key = requirementKey(criterion.quote);
  return criteria;
}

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

function groupsOf(items) {
  const groups = new Map();
  for (const item of items) {
    if (!groups.has(item.key)) groups.set(item.key, []);
    groups.get(item.key).push(item);
  }
  return groups;
}

function currentRow() {
  return rows.find(row => row.id === activeId);
}

function hasWork(row) {
  return row.notes.trim() || row.nextStep?.trim() || row.attachment !== undefined || row.gap || row.skipped || row.review;
}

function retainDraft(row, ambiguous) {
  if (hasWork(row)) archive.set(row.id, { ...row, ambiguous });
}

function freshDraft() {
  return { id: ++serial, notes: '', gap: false, skipped: false };
}

function updateFromSources() {
  const criteria = parsePosting(ui.requirements.value);
  const before = groupsOf(rows);
  const after = groupsOf(criteria);
  if (previousResume !== ui.resume.value) {
    previousResume = ui.resume.value;
    passages = parsePassages(previousResume);
  }
  const available = new Set(passages.map(passage => passage.quote));
  const carried = new Map();
  let invalidated = 0;

  for (const [key, old] of before) {
    const count = after.get(key)?.length || 0;
    if (old.length !== count) {
      for (const row of old) retainDraft(row, count > 0 || old.length > 1);
    }
  }

  for (const [key, group] of after) {
    const old = before.get(key) || [];
    const changedDuplicates = old.length > 0 && old.length !== group.length;
    const needsReview = changedDuplicates && old.some(hasWork);
    let recoverable;
    if (group.length === 1 && !old.length) {
      recoverable = [...archive.values()].find(row => row.key === key && !row.ambiguous);
      if (recoverable) archive.delete(recoverable.id);
    }

    group.forEach((criterion, index) => {
      const prior = changedDuplicates ? undefined : old[index] || recoverable;
      const row = { ...(prior || freshDraft()), ...criterion };
      if (needsReview) row.review = 'duplicate';
      if (row.attachment !== undefined && !available.has(row.attachment)) {
        row.attachment = undefined;
        row.review = 'passage';
        invalidated += 1;
      }
      carried.set(criterion, row);
    });
  }

  rows = criteria.map(criterion => carried.get(criterion));
  if (!currentRow()) pinned = false;
  if (!pinned) {
    const unskipped = rows.filter(row => !row.skipped);
    activeId = (unskipped.find(row => findPassages(row.quote).suggested.length) || unskipped[0] || rows[0])?.id;
  }
  renderWorkbench();
  scheduleSave();
  if (invalidated) announce('Some attached evidence changed. Your answer notes are still here.');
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

function findPassages(quote) {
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

const approaches = [
  {
    terms: /^(?=.*\b(?:incidents?|outages?|disruptions?)\b)(?=.*\bcustomers?\b)/isu,
    question: 'Walk me through an incident you had to explain to customers. How did you decide what to tell them?',
    follow: 'What did you tell customers while the cause was unclear? What changed once you knew more?',
    byEvidence: [
      [/\b(?:postmortems?|retrospectives?|after(?:wards)?)\b/iu,
        'What would you tell customers while the cause was still unknown? How would your message change once you could confirm it?'],
    ],
  },
  {
    terms: /^(?=.*\b(?:incidents?|outages?|disruptions?)\b)(?=.*\b(?:communication|communicat(?:e|ing)|explain(?:ing)?|stakeholders?|updates?)\b)/isu,
    question: 'Tell me about an incident you had to explain. Who needed to hear from you, and what did they need to know?',
    follow: 'How did you separate what you knew from what was still uncertain?',
    byEvidence: [
      [/\b(?:postmortems?|retrospectives?)\b/iu, 'What did you include in the recap that you could not have said during the incident?'],
    ],
  },
  {
    terms: /\b(report(?:s|ing)?|dashboard|analys[ie]s|analy[sz]e|metrics)\b/iu,
    question: 'Tell me about a time your reporting or analysis helped someone make a decision. What did you do, and what changed?',
    follow: 'How did you check the result, and what would you change next time?',
    byEvidence: [
      [/\b(?:quer(?:y|ies)|reconcil(?:e|ed|iation))\b/iu, 'How did you check that the query matched the source data?'],
      [/\b(?:dashboards?|visuali[sz]ations?)\b/iu, 'How did you choose what to show, and how did you check it was accurate?'],
    ],
  },
  {
    terms: /\b(validation|validate|verify|testing|test|quality|incident|debug|troubleshoot)\b/iu,
    question: 'Walk me through a time you found or prevented a problem. How did you find it, and how did you know your response worked?',
    follow: 'What did you check yourself, and what would have told you the approach was failing?',
  },
  {
    terms: /\b(stakeholder|interviews?|collaborat(?:e|ion)|teamwork|coordinate|communication)\b/iu,
    question: 'Tell me about a time you needed input from other people to move something forward. How did you get it, and what did you do with it?',
    follow: 'What did you do when people had different needs or incomplete information?',
  },
];
const general = {
  question: 'Tell me about a time you did this.',
  follow: 'What did you own, and how did it turn out?',
};

function rehearse(row) {
  const approach = approaches.find(item => item.terms.test(row.quote)) || general;
  const cue = row.attachment && approach.byEvidence?.find(([pattern]) => pattern.test(row.attachment));
  const follow = row.gap
    ? 'What have you done in a similar situation? Where would you need support?'
    : cue?.[1] || approach.follow;
  return { question: approach.question, follow };
}

function attachedResult(row, results) {
  if (row.attachment === undefined) return undefined;
  return [...results.suggested, ...results.other].find(result => result.passage.quote === row.attachment);
}

function statusOf(row) {
  if (row.skipped) return ['skipped', 'Skipped'];
  if (row.review) return ['review', 'Review evidence'];
  if (row.attachment !== undefined) return row.notes.trim() ? ['ready', 'Ready'] : ['notes', 'Needs notes'];
  if (row.gap) return ['gap', 'Gap'];
  return row.notes.trim() ? ['evidence', 'Needs evidence'] : ['new', 'To prep'];
}

function nextUnanswered() {
  if (!rows.length) return undefined;
  const index = rows.findIndex(row => row.id === activeId);
  return rows.slice(index + 1).concat(rows.slice(0, index)).find(row =>
    !row.skipped && (!row.notes.trim() || (row.attachment === undefined && !row.gap))
  );
}

function announce(message) {
  ui.announcement.textContent = message;
}

function setActive(row) {
  activeId = row.id;
  pinned = true;
  renderWorkbench();
  scheduleSave();
  ui['active-title'].focus();
}

function renderQueue() {
  const list = ui['queue-list'];
  const scroll = [list.scrollLeft, list.scrollTop];
  const included = rows.filter(row => !row.skipped);
  const ready = included.filter(row => row.notes.trim() && (row.attachment !== undefined || row.gap)).length;
  ui.progress.textContent = included.length ? ready + ' of ' + included.length + ' prepped' : 'Nothing queued';
  ui.sample.hidden = !(ui.requirements.value === sample.requirements && ui.resume.value === sample.resume);
  ui.next.disabled = !nextUnanswered();

  const items = document.createDocumentFragment();
  rows.forEach((row, index) => {
    const item = element('li');
    const button = element('button', 'queue-item');
    button.type = 'button';
    const num = element('span', 'queue-number', String(index + 1).padStart(2, '0'));
    num.setAttribute('aria-hidden', 'true');
    const title = element('span', 'queue-text', row.quote);
    title.dir = 'auto';
    title.title = row.quote;
    const description = element('span');
    description.append(title, element('span', 'queue-state', statusOf(row)[1]));
    button.append(num, description);
    if (row.id === activeId) button.setAttribute('aria-current', 'true');
    button.addEventListener('click', () => setActive(row));
    item.append(button);
    items.append(item);
  });
  list.replaceChildren(items);
  list.scrollLeft = scroll[0];
  list.scrollTop = scroll[1];
  const active = list.querySelector('[aria-current="true"]');
  if (active && list.clientWidth) {
    const box = list.getBoundingClientRect();
    const item = active.getBoundingClientRect();
    if (item.left < box.left) list.scrollLeft -= box.left - item.left + 5;
    if (item.right > box.right) list.scrollLeft += item.right - box.right + 5;
    if (item.top < box.top) list.scrollTop -= box.top - item.top + 5;
    if (item.bottom > box.bottom && list.scrollHeight > list.clientHeight) list.scrollTop += item.bottom - box.bottom + 5;
  }
}

function showStatus(row) {
  const [state, label] = statusOf(row);
  ui['active-status'].dataset.state = state;
  ui['active-status'].textContent = label;
}

function attach(row, result) {
  row.attachment = result.passage.quote;
  row.gap = false;
  row.review = undefined;
  pinned = true;
  renderWorkbench();
  scheduleSave();
  ui.candidates.querySelector('.attached blockquote')?.focus();
  announce('Passage ' + result.passage.number + ' attached. The follow-up question has updated.');
}

function candidateFor(row, result) {
  const { passage, label, marks } = result;
  const selected = passage.quote === row.attachment;
  const candidate = element('article', 'candidate');
  if (label) candidate.classList.add('suggested');
  if (selected) candidate.classList.add('attached');

  const head = element('div', 'candidate-meta');
  const name = 'Passage ' + passage.number;
  head.append(element('span', '', name));
  if (label) head.append(element('span', 'match', label));
  if (selected) head.append(element('span', 'attached-tag', 'Attached'));

  const quote = element('blockquote');
  quote.dir = 'auto';
  let position = 0;
  for (const mark of marks) {
    quote.append(passage.quote.slice(position, mark.start), element('mark', '', passage.quote.slice(mark.start, mark.end)));
    position = mark.end;
  }
  quote.append(passage.quote.slice(position));
  candidate.append(head, quote);
  if (selected) {
    quote.tabIndex = -1;
  } else {
    const change = row.attachment !== undefined;
    const action = element('button', change ? 'button' : 'button primary', change ? 'Use this passage' : 'Attach passage');
    action.type = 'button';
    action.setAttribute('aria-label', action.textContent + ' · ' + name);
    action.addEventListener('click', () => attach(row, result));
    candidate.append(action);
  }
  return candidate;
}

function renderCandidates(row, results, selected) {
  const wasOpen = ui.candidates.querySelector('details')?.open;
  const sameRow = ui.candidates.dataset.row === String(row.id);
  ui.candidates.dataset.row = row.id;
  ui.candidates.replaceChildren();

  if (!passages.length) {
    const action = element('button', 'button', 'Add résumé excerpts');
    action.type = 'button';
    action.addEventListener('click', () => {
      openView('sources');
      ui.resume.focus();
    });
    ui.candidates.append(action);
    return;
  }

  const lead = (results.suggested.length ? results.suggested : results.other).slice(0, 3);
  const visible = selected ? [selected, ...lead.filter(result => result !== selected)] : lead;
  for (const result of visible) ui.candidates.append(candidateFor(row, result));
  const remaining = [...results.suggested, ...results.other].filter(result => !visible.includes(result));
  if (!remaining.length) return;

  const more = element('details', 'more');
  more.open = sameRow && wasOpen;
  const list = element('div', 'more-end');
  more.append(element('summary', '', 'Browse ' + remaining.length + ' more ' + (remaining.length === 1 ? 'passage' : 'passages')), list);
  function fillMore() {
    if (!more.open || list.firstChild) return;
    for (const result of remaining) list.append(candidateFor(row, result));
  }
  more.addEventListener('toggle', fillMore);
  fillMore();
  ui.candidates.append(more);
}

function renderWorkbench() {
  const row = currentRow();
  renderQueue();
  ui.active.hidden = !row;
  ui.empty.hidden = !!row;
  if (!row) return;

  ui.position.textContent = 'Requirement ' + (rows.indexOf(row) + 1) + ' / ' + rows.length;
  ui['active-title'].textContent = row.quote;
  showStatus(row);

  const results = findPassages(row.quote);
  const selected = attachedResult(row, results);
  const message = row.review === 'duplicate' ? 'This repeat changed. Check the evidence again.' :
    row.review ? 'The attached passage changed or was removed. Choose current evidence.' :
    row.skipped ? 'This line is outside the prep packet until you return it to the queue.' :
    passages.length && !results.suggested.length ? 'No shared words found. You can still attach a passage.' : '';
  ui['evidence-note'].textContent = message;
  ui['evidence-note'].hidden = !message;
  renderCandidates(row, results, selected);
  ui.gap.hidden = row.skipped;
  ui.gap.textContent = selected ? 'Remove attachment' : row.gap ? 'Reopen gap' : 'Mark as gap';
  ui.skip.textContent = row.skipped ? 'Return to queue' : 'Skip this line';

  const prompt = rehearse(row);
  ui['practice-question'].textContent = prompt.question;
  ui['follow-up'].textContent = prompt.follow;
  if (ui.notes.value !== row.notes) ui.notes.value = row.notes;
  ui['gap-next-panel'].hidden = row.skipped || row.attachment !== undefined;
  ui['gap-next'].value = row.nextStep ?? '';
}

function showView(view, focus = false) {
  for (const name of ['workbench', 'sources', 'packet']) {
    ui[name + '-tab'].setAttribute('aria-pressed', String(name === view));
  }
  ui.sources.hidden = view !== 'sources';
  ui.workbench.hidden = view === 'packet';
  ui.packet.hidden = view !== 'packet';
  if (view === 'packet') renderPacket();
  if (!focus) return;
  if (view === 'sources') ui.requirements.focus();
  else if (view === 'packet') ui['packet-title'].focus();
  else (currentRow() ? ui['active-title'] : ui['empty-title']).focus();
}

// User-initiated changes also update the address bar (see shell.js).
function openView(view, focus = false) {
  showView(view, focus);
  window.SkillBridgeShell.tabChanged('interview', view);
}
window.addEventListener('skillbridge:view', ({ detail }) => {
  if (detail.path === 'interview') showView(detail.tab, detail.focus);
});

window.SkillBridgeInterview = { showView };

function packetEntries() {
  return rows.filter(row => !row.skipped).map(row => ({
    row,
    proof: row.attachment,
    status: row.attachment !== undefined ? 'Attached evidence' :
      row.review ? 'Gap · Evidence needs review' : row.gap ? 'Gap · Marked during prep' : 'Gap · Unanswered',
    prompt: rehearse(row),
  }));
}

function removedNotes() {
  return [...archive.values()].filter(row => row.notes.trim() || row.nextStep?.trim());
}

function addPacketField(item, name, value, tag = 'p', className = '') {
  const text = element(tag, className, value);
  text.dir = 'auto';
  item.append(element('p', 'packet-label', name), text);
}

function renderPacket() {
  const entries = packetEntries();
  const archived = removedNotes();
  const proof = entries.filter(entry => entry.proof !== undefined).length;
  ui['packet-summary'].textContent = entries.length
    ? proof + ' with evidence · ' + (entries.length - proof) + ' ' + (entries.length - proof === 1 ? 'gap' : 'gaps')
    : archived.length ? 'Answer notes from removed requirements' : 'Add a requirement to start your packet.';
  ui.download.disabled = ui.print.disabled = !(entries.length || archived.length);
  ui['download-error'].hidden = true;

  const content = document.createDocumentFragment();
  for (const [index, entry] of entries.entries()) {
    const { row, proof, status, prompt } = entry;
    const item = element('article', 'packet-item');
    item.append(element('h3', 'packet-criterion', (index + 1) + '. ' + row.quote));
    if (proof !== undefined) addPacketField(item, status, proof, 'blockquote');
    else item.append(element('p', 'packet-label', status));
    if (proof === undefined && row.nextStep?.trim()) addPacketField(item, 'Next step for this gap', row.nextStep, 'p', 'packet-notes');
    addPacketField(item, 'Practice question', prompt.question);
    addPacketField(item, 'Follow-up', prompt.follow);
    addPacketField(item, 'Your answer notes', row.notes.trim() ? row.notes : 'No notes yet.', 'p', 'packet-notes');
    content.append(item);
  }
  if (archived.length) {
    const section = element('section', 'packet-archive');
    section.append(element('h3', '', 'Notes from removed requirements'));
    for (const row of archived) {
      const item = element('article', 'packet-item');
      item.append(element('h4', 'packet-criterion', row.quote));
      if (row.notes.trim()) addPacketField(item, 'Your answer notes', row.notes, 'p', 'packet-notes');
      if (row.nextStep?.trim()) addPacketField(item, 'Next step for this gap', row.nextStep, 'p', 'packet-notes');
      section.append(item);
    }
    content.append(section);
  }
  ui['packet-body'].replaceChildren(content);
}

function packetText() {
  const sections = ['SkillBridge interview prep'];
  for (const [index, entry] of packetEntries().entries()) {
    const { row, proof, status, prompt } = entry;
    sections.push([
      (index + 1) + '. Requirement\n' + row.source,
      status + (proof === undefined ? '' : '\n' + proof),
      proof === undefined && row.nextStep?.trim() ? 'Next step for this gap\n' + row.nextStep : '',
      'Practice question\n' + prompt.question,
      'Follow-up\n' + prompt.follow,
      'Your answer notes\n' + (row.notes.trim() ? row.notes : 'No notes yet.'),
    ].filter(Boolean).join('\n\n'));
  }
  const archived = removedNotes();
  if (archived.length) {
    sections.push('Notes from removed requirements\n\n' +
      archived.map(row => [row.source, row.notes.trim() && row.notes,
        row.nextStep?.trim() && 'Next step for this gap\n' + row.nextStep].filter(Boolean).join('\n\n')).join('\n\n'));
  }
  return sections.join('\n\n---\n\n') + '\n';
}

function download() {
  let url;
  const link = element('a');
  try {
    url = URL.createObjectURL(new Blob([packetText()], { type: 'text/plain;charset=utf-8' }));
    link.href = url;
    link.download = 'skillbridge-prep-packet.txt';
    document.body.append(link);
    link.click();
    ui['download-error'].hidden = true;
  } catch {
    ui['download-error'].textContent = 'The packet could not be downloaded. Try again or print from this page.';
    ui['download-error'].hidden = false;
  } finally {
    link.remove();
    if (url) setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

// ---- Saved draft ---------------------------------------------------------
// The posting, résumé excerpts and per-requirement work are kept in this
// browser's localStorage so a reload or a later visit continues the prep.
// An untouched sample is never stored; Reload sample or Start blank erase it.
const draftKey = 'skillbridge-interview-v1';
const maxDraftChars = 400000;
let draftTimer;
let savedDraft = null;
let draftBlocked = false;

function isPristineSample() {
  return ui.requirements.value === sample.requirements && ui.resume.value === sample.resume &&
    !archive.size && !rows.some(hasWork);
}

function draftFields(row) {
  return {
    key: row.key, quote: row.quote, source: row.source, notes: row.notes, nextStep: row.nextStep,
    attachment: row.attachment, gap: row.gap, skipped: row.skipped, review: row.review, ambiguous: row.ambiguous,
  };
}

function draftText() {
  return JSON.stringify({
    version: 1,
    requirements: ui.requirements.value,
    resume: ui.resume.value,
    rows: rows.map(draftFields),
    archive: [...archive.values()].map(draftFields),
    active: rows.findIndex(row => row.id === activeId),
  });
}

// The status line sits in the Job & résumé panel; a failure is also shown
// above every interview view so it is seen while working on answers.
function showDraftStatus(message, warning = false) {
  ui['draft-status'].textContent = message;
  ui['draft-warning'].textContent = warning ? message : '';
  ui['draft-warning'].hidden = !warning;
}

function writeDraft() {
  clearTimeout(draftTimer);
  draftTimer = undefined;
  try {
    if (isPristineSample()) {
      localStorage.removeItem(draftKey);
      savedDraft = null;
    } else {
      const raw = draftText();
      if (raw.length > maxDraftChars) throw new RangeError('draft too large');
      if (raw !== savedDraft) localStorage.setItem(draftKey, raw);
      savedDraft = raw;
    }
    if (draftBlocked) showDraftStatus(defaultDraftStatus);
    draftBlocked = false;
  } catch {
    if (!draftBlocked) {
      showDraftStatus('This browser could not save your prep. It stays available until you leave this page.', true);
      announce('This browser could not save your prep.');
    }
    draftBlocked = true;
  }
}

function scheduleSave() {
  clearTimeout(draftTimer);
  draftTimer = setTimeout(writeDraft, 250);
}

function cancelSave() {
  clearTimeout(draftTimer);
  draftTimer = undefined;
}

function flushSave() {
  if (draftTimer !== undefined) writeDraft();
}

const asText = value => typeof value === 'string' ? value : '';

function restoredRow(saved) {
  return {
    notes: asText(saved?.notes).slice(0, 20000),
    nextStep: typeof saved?.nextStep === 'string' ? saved.nextStep.slice(0, 20000) : undefined,
    attachment: typeof saved?.attachment === 'string' ? saved.attachment : undefined,
    gap: saved?.gap === true,
    skipped: saved?.skipped === true,
    review: saved?.review === 'duplicate' || saved?.review === 'passage' ? saved.review : undefined,
  };
}

function readDraft(raw) {
  if (raw === null) return null;
  const saved = JSON.parse(raw);
  if (saved?.version !== 1 || typeof saved.requirements !== 'string' || typeof saved.resume !== 'string') return null;
  return saved;
}

function restoreDraft(saved) {
  rows = [];
  archive = new Map();
  activeId = undefined;
  pinned = false;
  ui.requirements.value = saved.requirements;
  ui.resume.value = saved.resume;
  updateFromSources();
  const available = new Set(passages.map(passage => passage.quote));
  const savedRows = Array.isArray(saved.rows) ? saved.rows : [];
  rows.forEach((row, index) => {
    if (savedRows[index]?.key !== row.key) return;
    Object.assign(row, restoredRow(savedRows[index]));
    if (row.attachment !== undefined && !available.has(row.attachment)) {
      row.attachment = undefined;
      row.review = 'passage';
    }
  });
  for (const item of Array.isArray(saved.archive) ? saved.archive.slice(0, 200) : []) {
    if (typeof item?.key !== 'string' || typeof item.quote !== 'string') continue;
    const row = { ...restoredRow(item), id: ++serial, key: item.key, quote: item.quote,
      source: asText(item.source) || item.quote, ambiguous: item.ambiguous === true };
    archive.set(row.id, row);
  }
  const chosen = rows[saved.active];
  if (Number.isInteger(saved.active) && chosen) {
    activeId = chosen.id;
    pinned = true;
  }
  renderWorkbench();
  if (!ui.packet.hidden) renderPacket();
}

function loadDraft() {
  let saved = null;
  try {
    savedDraft = localStorage.getItem(draftKey);
    saved = readDraft(savedDraft);
  } catch {
    showDraftStatus('Your saved prep could not be read in this browser.', true);
  }
  if (saved) restoreDraft(saved);
  else resetDraft(sample);
  cancelSave();
}

window.addEventListener('storage', event => {
  if (event.storageArea !== localStorage || (event.key !== draftKey && event.key !== null)) return;
  let saved = null;
  try {
    savedDraft = localStorage.getItem(draftKey);
    saved = readDraft(savedDraft);
  } catch {
    return;
  }
  // Keep this tab on the requirement it was showing; only the content syncs.
  const localActive = rows.findIndex(row => row.id === activeId);
  const wasPinned = pinned;
  cancelSave();
  if (saved) restoreDraft(saved);
  else resetDraft(sample);
  cancelSave();
  if (saved && wasPinned && rows[localActive]) {
    activeId = rows[localActive].id;
    renderWorkbench();
  }
  announce('Your prep was updated in another tab.');
});
window.addEventListener('pagehide', flushSave);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flushSave();
});

function resetDraft(source) {
  rows = [];
  archive = new Map();
  activeId = undefined;
  pinned = false;
  ui.notes.value = '';
  ui.requirements.value = source.requirements;
  ui.resume.value = source.resume;
  updateFromSources();
}

function requestReset(source) {
  if (!ui.requirements.value && !ui.resume.value && !archive.size) {
    resetDraft(source);
    ui.requirements.focus();
    return;
  }
  pendingReset = source;
  ui['discard-dialog'].showModal();
}

for (const view of ['workbench', 'sources', 'packet']) {
  ui[view + '-tab'].addEventListener('click', () => openView(view, true));
}
ui.review.addEventListener('click', () => openView('workbench', true));
ui['empty-sources'].addEventListener('click', () => openView('sources', true));
ui.requirements.addEventListener('input', updateFromSources);
ui.resume.addEventListener('input', updateFromSources);
ui.next.addEventListener('click', () => {
  const next = nextUnanswered();
  if (next) setActive(next);
});

ui.gap.addEventListener('click', () => {
  const row = currentRow();
  if (!row) return;
  row.attachment = undefined;
  row.review = undefined;
  row.gap = !row.gap;
  pinned = true;
  renderWorkbench();
  scheduleSave();
  announce(row.gap ? 'Requirement marked as a gap.' : 'Requirement reopened.');
});
ui.skip.addEventListener('click', () => {
  const row = currentRow();
  if (!row) return;
  row.skipped = !row.skipped;
  pinned = true;
  renderWorkbench();
  scheduleSave();
  announce(row.skipped ? 'Line skipped. You can return it to the queue.' : 'Line returned to the queue.');
});
ui.notes.addEventListener('input', () => {
  const row = currentRow();
  if (!row) return;
  row.notes = ui.notes.value;
  pinned = true;
  showStatus(row);
  renderQueue();
  scheduleSave();
});
ui['gap-next'].addEventListener('input', () => {
  const row = currentRow();
  if (!row) return;
  row.nextStep = ui['gap-next'].value;
  pinned = true;
  scheduleSave();
});
ui['load-example'].addEventListener('click', () => requestReset(sample));
ui.clear.addEventListener('click', () => requestReset({ requirements: '', resume: '' }));
ui['cancel-discard'].addEventListener('click', () => ui['discard-dialog'].close());
ui['confirm-discard'].addEventListener('click', () => {
  ui['discard-dialog'].close();
  resetDraft(pendingReset);
  writeDraft();
  openView(pendingReset === sample ? 'workbench' : 'sources', true);
  announce(pendingReset === sample ? 'Sample reloaded.' : 'Draft discarded.');
});
ui.download.addEventListener('click', download);
ui.print.addEventListener('click', () => window.print());
window.addEventListener('beforeprint', renderPacket);

window.SkillBridgeInterview.isSample = isPristineSample;
loadDraft();
