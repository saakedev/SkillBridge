'use strict';

const example = {
  requirements: 'SQL reporting\nData validation\nStakeholder interviews',
  resume: [
    'Built a SQL reporting dashboard for weekly order reviews.',
    'Maintained SQL reporting queries and documented reconciliation steps.',
    'Wrote data validation checks for nightly inventory imports.',
  ].join('\n\n'),
};

const ui = {
  requirements: document.getElementById('requirements'),
  resume: document.getElementById('resume'),
  load: document.getElementById('load-example'),
  clear: document.getElementById('clear-inputs'),
  example: document.getElementById('example-label'),
  tally: document.getElementById('tally'),
  list: document.getElementById('requirements-list'),
  footer: document.getElementById('sheet-foot'),
  download: document.getElementById('download'),
  downloadError: document.getElementById('download-error'),
  announcement: document.getElementById('announcement'),
};

// Punctuation inside terms such as Node.js and C++ is part of the token.
const tokenPattern = /\.?[\p{L}\p{M}\p{N}_]+(?:[.’'\u2010\u2011-][\p{L}\p{M}\p{N}_]+)*(?:(?:\+\+|#)[\p{L}\p{M}\p{N}_]*)?/gu;
const commonWords = new Set('a an and are as at be by for from has have in is it of on or that the to was were will with you your'.split(' '));
let rows = [];
let passages = [];
let previousResume;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function tokensIn(text) {
  return Array.from(text.matchAll(tokenPattern), match => ({
    start: match.index,
    end: match.index + match[0].length,
    key: match[0].toLowerCase(),
  }));
}

function parsePassages(value) {
  const paragraphs = value.split(/\n[^\S\n]*\n(?:[^\S\n]*\n)*/);
  const distinct = new Map();
  let number = 0;
  for (const paragraph of paragraphs) {
    const quote = paragraph.replace(/^(?:[^\S\n]*\n)+|\n[^\S\n]*$/g, '');
    if (!quote.trim()) continue;
    number += 1;
    if (!distinct.has(quote)) distinct.set(quote, { quote, number, tokens: tokensIn(quote) });
  }
  return [...distinct.values()];
}

function groupByRequirement(items) {
  const groups = new Map();
  for (const item of items) {
    const key = item.quote.trim();
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return groups;
}

function updateSheet() {
  const previous = groupByRequirement(rows);
  const next = ui.requirements.value.split('\n').filter(line => line.trim()).map(quote => ({ quote }));
  const upcoming = groupByRequirement(next);
  let newlyStale = 0;

  if (previousResume !== ui.resume.value) {
    previousResume = ui.resume.value;
    passages = parsePassages(previousResume);
  }
  const available = new Set(passages.map(passage => passage.quote));

  for (const [key, group] of upcoming) {
    const old = previous.get(key) || [];
    const ambiguous = old.length > 0 && old.length !== group.length;
    const hadAttachment = old.some(row => row.attachment !== undefined || row.review);
    group.forEach((row, index) => {
      if (ambiguous) {
        if (hadAttachment) {
          row.review = 'duplicate';
          newlyStale += 1;
        }
        return;
      }
      const prior = old[index];
      if (!prior) return;
      row.open = prior.node.open;
      row.browse = prior.node.querySelector('.browse')?.open || false;
      row.gap = prior.gap;
      row.review = prior.review;
      if (available.has(prior.attachment)) {
        row.attachment = prior.attachment;
      } else if (prior.attachment !== undefined) {
        row.review = 'passage';
        newlyStale += 1;
      }
    });
  }

  if (!rows.length && next.length) next[0].open = true;
  rows = next;
  renderSheet();
  if (newlyStale) announce('Review needed for ' + newlyStale + (newlyStale === 1 ? ' requirement.' : ' requirements.'));
}

function phrasePattern(quote) {
  const phrase = quote.trim().replace(/^(?:[-*•]\s+|\d+[.)]\s+)/u, '');
  const expression = phrase.split(/\s+/u).map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+');
  return expression ? new RegExp(expression, 'giu') : null;
}

function withinToken(tokens, position) {
  let left = 0;
  let right = tokens.length;
  while (left < right) {
    const middle = (left + right) >>> 1;
    const token = tokens[middle];
    if (position <= token.start) right = middle;
    else if (position >= token.end) left = middle + 1;
    else return true;
  }
  return false;
}

function suggestionsFor(quote) {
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
      exact.push({ passage, marks: phrases, hint: 'Exact phrase' });
      continue;
    }
    const matches = passage.tokens.filter(token => words.has(token.key));
    if (matches.length) shared.push({ passage, marks: matches, hint: 'Whole words' });
    else other.push({ passage, marks: [] });
  }
  return { suggested: exact.concat(shared), other };
}

function announce(message) {
  ui.announcement.textContent = message;
}

function updateTally() {
  const attached = rows.filter(row => row.attachment !== undefined).length;
  ui.tally.textContent = rows.length
    ? attached + ' attached · ' + (rows.length - attached) + ' unanswered'
    : 'No requirements yet';
}

function setStatus(row) {
  const state = row.attachment !== undefined ? 'attached' : row.review ? 'stale' : row.gap ? 'gap' : 'unanswered';
  const labels = { attached: 'Attached', stale: 'Review needed', gap: 'Gap', unanswered: 'Unanswered' };
  row.status.dataset.state = state;
  row.status.textContent = labels[state];
}

function setDecision(row, decision, number) {
  row.browse = row.node.querySelector('.browse')?.open || false;
  row.attachment = decision;
  row.review = undefined;
  row.gap = decision === undefined;
  setStatus(row);
  renderBody(row);
  updateTally();

  if (decision !== undefined) {
    row.body.querySelector('.current-quote')?.focus();
    announce('Passage ' + number + ' attached.');
  } else {
    row.node.firstElementChild.focus();
    announce('Requirement marked as a gap.');
  }
}

function candidateFor(row, result) {
  const { passage, marks, hint } = result;
  const selected = passage.quote === row.attachment;
  const candidate = element('div', 'candidate');
  const head = element('div', 'candidate-head');
  const label = 'Passage ' + passage.number;
  head.append(element('span', 'passage-label', label));
  if (hint) head.append(element('span', 'hint', hint));
  if (selected) head.append(element('span', 'hint current', 'Attached'));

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
    quote.classList.add('current-quote');
    quote.tabIndex = -1;
  } else {
    const action = element('button', 'attach', row.attachment !== undefined ? 'Use this instead' : 'Attach');
    action.type = 'button';
    action.setAttribute('aria-label', action.textContent + ' · ' + label);
    action.addEventListener('click', () => setDecision(row, passage.quote, passage.number));
    candidate.append(action);
  }
  return candidate;
}

function renderBody(row) {
  const { suggested, other } = suggestionsFor(row.quote);
  const body = row.body;
  body.replaceChildren();

  if (row.review) {
    const message = row.review === 'duplicate'
      ? 'Identical requirements were added or removed. Check the attachment again.'
      : 'The previous passage changed or was removed. Choose a current passage or leave a gap.';
    body.append(element('p', 'row-note review', message));
  }

  if (suggested.length) {
    const list = element('div', 'candidate-list suggestions');
    for (const result of suggested) list.append(candidateFor(row, result));
    body.append(list);
  } else {
    const message = passages.length ? 'No shared wording found.' : 'Paste résumé excerpts to see possible passages.';
    body.append(element('p', 'row-note', message));
  }

  const selectedOther = other.find(result => result.passage.quote === row.attachment);
  if (selectedOther) body.append(candidateFor(row, selectedOther));
  const remaining = other.filter(result => result !== selectedOther);
  if (remaining.length) {
    const browse = element('details', 'browse');
    browse.open = row.browse;
    const summary = element('summary');
    const arrow = element('span', 'chevron');
    arrow.setAttribute('aria-hidden', 'true');
    const label = suggested.length || selectedOther ? 'Browse other passages' : 'Browse all passages';
    summary.append(arrow, label + ' (' + remaining.length + ')');
    const list = element('div', 'candidate-list');
    browse.append(summary, list);
    function showPassages() {
      if (!browse.open || list.firstChild) return;
      for (const result of remaining) list.append(candidateFor(row, result));
    }
    browse.addEventListener('toggle', showPassages);
    showPassages();
    body.append(browse);
  }

  if (!row.gap) {
    const actions = element('div', 'row-actions');
    const remove = element('button', 'text-button', row.attachment !== undefined ? 'Remove attachment' : 'Leave a gap');
    remove.type = 'button';
    remove.addEventListener('click', () => setDecision(row));
    actions.append(remove);
    body.append(actions);
  }
}

function renderRow(row, index) {
  const details = element('details', 'evidence-row');
  const summary = element('summary');
  const number = element('span', 'line-number', String(index + 1).padStart(2, '0'));
  const requirement = element('span', 'requirement', row.quote);
  const status = element('span', 'row-status');
  const arrow = element('span', 'chevron');
  arrow.setAttribute('aria-hidden', 'true');
  number.setAttribute('aria-hidden', 'true');
  requirement.dir = 'auto';
  summary.append(number, requirement, status, arrow);
  row.node = details;
  row.status = status;
  row.body = element('div', 'row-body');
  details.open = row.open;
  details.append(summary, row.body);
  setStatus(row);

  function showBody() {
    if (details.open && !row.body.firstChild) renderBody(row);
  }
  details.addEventListener('toggle', showBody);
  showBody();
  return details;
}

function renderSheet() {
  ui.example.hidden = !(ui.requirements.value === example.requirements && ui.resume.value === example.resume);
  ui.load.disabled = !ui.example.hidden;
  ui.download.disabled = !rows.length;
  ui.footer.hidden = !rows.length;
  ui.downloadError.hidden = true;
  updateTally();

  const content = document.createDocumentFragment();
  if (!rows.length) content.append(element('p', 'empty', 'Paste job requirements to start the sheet.'));
  rows.forEach((row, index) => content.append(renderRow(row, index)));
  ui.list.replaceChildren(content);
}

function replaceInputs(requirements, resume, message) {
  rows = [];
  ui.requirements.value = requirements;
  ui.resume.value = resume;
  updateSheet();
  if (message) {
    ui.requirements.focus();
    announce(message);
  }
}

function download() {
  const attached = [];
  const unanswered = [];
  for (const [index, row] of rows.entries()) {
    const heading = (index + 1) + '. Requirement\n' + row.quote;
    if (row.attachment === undefined) unanswered.push(heading);
    else attached.push(heading + '\n\nRésumé excerpt\n' + row.attachment);
  }

  const text = [
    'SkillBridge prep sheet',
    'Attached evidence\n\n' + (attached.join('\n\n---\n\n') || 'No passages attached.'),
    'Unanswered requirements\n\n' + (unanswered.join('\n\n') || 'All requirements have an attached passage.'),
  ].join('\n\n') + '\n';

  let url;
  const link = element('a');
  try {
    url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    link.href = url;
    link.download = 'skillbridge-prep-sheet.txt';
    document.body.append(link);
    link.click();
    ui.downloadError.hidden = true;
  } catch {
    ui.downloadError.textContent = 'The prep sheet could not be downloaded. Try the download again.';
    ui.downloadError.hidden = false;
  } finally {
    link.remove();
    if (url) setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

ui.requirements.addEventListener('input', updateSheet);
ui.resume.addEventListener('input', updateSheet);
ui.load.addEventListener('click', () => replaceInputs(example.requirements, example.resume, 'Synthetic example loaded.'));
ui.clear.addEventListener('click', () => replaceInputs('', '', 'Inputs and decisions cleared.'));
ui.download.addEventListener('click', download);
replaceInputs(example.requirements, example.resume);
