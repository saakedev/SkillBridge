'use strict';

// Interview prep: the switcher between jobs, the setup step and the workbench.
// interview-practice.js and interview-packet.js add the other two tabs and use
// what window.SkillBridgeInterview offers. The logic is in interview-store.js.
window.SkillBridgeInterview = (() => {
  const { byId, make, icon, button } = window.SkillBridgeDom;
  const store = window.SkillBridgeInterviewStore;
  const bank = window.SkillBridgeBank;
  const { announce, toast } = window.SkillBridgeShell;

  const ui = Object.fromEntries([
    'prep-bar', 'prep-switch', 'prep-name', 'prep-company', 'prep-stones', 'progress', 'prep-new', 'prep-menu', 'prep-list',
    'sample', 'sample-start', 'workbench', 'sources', 'practice', 'packet', 'draft-status', 'draft-warning',
    'prep-job-title', 'prep-job-company', 'requirements', 'resume', 'review', 'load-example', 'clear', 'title-hint',
    'posting-count', 'posting-skipped', 'posting-skills', 'resume-count', 'resume-match', 'use-resume', 'drop-zone', 'resume-file',
    'empty', 'empty-title', 'empty-sources', 'queue-list', 'queue-sheet', 'queue-sheet-list', 'queue-open', 'queue-open-text', 'queue-close',
    'active', 'position', 'previous', 'following', 'active-status', 'active-title', 'next', 'next-label', 'evidence-title', 'evidence-help', 'evidence-note',
    'candidates', 'gap', 'skip', 'gap-next', 'gap-next-panel',
    'practice-question', 'question-choice', 'question-count', 'question-list', 'follow-up', 'covers', 'covers-list',
    'notes', 'notes-free', 'notes-star', 'mode-free', 'mode-star', 'other-notes', 'other-notes-label', 'other-notes-text',
    'checks', 'checks-summary', 'checks-list', 'checks-note', 'practise-one', 'desk-rating',
    'discard-dialog', 'cancel-discard', 'confirm-discard', 'rename-dialog', 'rename-form', 'rename-title', 'rename-company',
  ].map(id => [id, byId(id)]));
  const tabs = { workbench: byId('workbench-tab'), sources: byId('sources-tab'), practice: byId('practice-tab'), packet: byId('packet-tab') };
  const plural = (count, one, many = one + 's') => count + ' ' + (count === 1 ? one : many);
  const listeners = new Set();

  let doc;
  let prep;
  let view = 'workbench';

  const currentRow = () => prep.rows.find(row => row.id === prep.activeId);
  const newSample = () => store.newPrep(store.sample);

  function pickPrep(id = doc.active) {
    const saved = doc.preps[id] ?? store.listPreps(doc)[0];
    return saved ? store.openPrep(saved) : newSample();
  }

  // ---- Saving -------------------------------------------------------------------

  const defaultStatus = ui['draft-status'].textContent;
  let saveTimer;
  let blocked = false;

  // The status line sits in the setup step; a failure is also shown above every
  // interview view so it is seen while working on answers.
  function showStatus(message, warning = false) {
    ui['draft-status'].textContent = message;
    ui['draft-warning'].textContent = warning ? message : '';
    ui['draft-warning'].hidden = !warning;
  }

  // Every change to the saved document goes through here.
  function commit(change) {
    const result = store.commit(change);
    doc = result.doc;
    if (result.ok) {
      if (blocked) showStatus(defaultStatus);
    } else if (!blocked) {
      showStatus('This browser could not save your prep. It stays available until you leave this page.', true);
      announce('This browser could not save your prep.');
    }
    blocked = !result.ok;
    return result.ok;
  }

  function writePrep() {
    cancelSave();
    commit(saved => store.place(saved, prep));
    renderBar();
  }

  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(writePrep, 250);
  }

  function cancelSave() {
    clearTimeout(saveTimer);
    saveTimer = undefined;
  }

  const flushSave = () => { if (saveTimer !== undefined) writePrep(); };

  window.addEventListener('pagehide', flushSave);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushSave(); });

  window.addEventListener('storage', event => {
    if (event.storageArea !== localStorage || ![store.key, store.legacyKey, null].includes(event.key)) return;
    let result = store.read();
    if (result.error) return;
    // A tab can save from a copy it read a moment too early and put older work
    // back. The newer version of each prep is still here, so it is stored again.
    const newer = saved => Object.values(doc.preps).filter(({ id, updatedAt }) => saved.preps[id]?.updatedAt < updatedAt);
    if (newer(result.doc).length) {
      result = store.commit(saved => { for (const mine of newer(saved)) saved.preps[mine.id] = mine; });
    }
    const before = JSON.stringify(doc.preps[prep.id]);
    doc = result.doc;
    const saved = doc.preps[prep.id];
    if (saved && JSON.stringify(saved) === before) {
      renderBar();
      notify();
      return;
    }
    cancelSave();
    // Keep this tab on the requirement it was showing; only the content syncs.
    const shown = prep.pinned && currentRow()?.key;
    prep = saved ? store.openPrep(saved) : pickPrep();
    const same = shown && prep.rows.find(row => row.key === shown);
    if (same) prep.activeId = same.id;
    showPrep();
    announce('Your prep was updated in another tab.');
  });

  // Tells the practice and packet tabs that the prep or the history changed.
  function notify() {
    for (const listener of listeners) listener();
  }

  // ---- Switching between preps ---------------------------------------------------

  // One stone per requirement, built up as the answer gets better.
  function stones(states) {
    return states.map(state => make('span', { className: 'stone', dataset: { state } }));
  }

  function progressText({ total, ready }) {
    return total ? ready + ' of ' + total + ' ready' : 'No requirements yet';
  }

  function renderBar() {
    const progress = store.progressOf(prep);
    ui['prep-name'].textContent = store.nameOf(prep);
    ui['prep-company'].textContent = prep.company;
    ui['prep-stones'].replaceChildren(...stones(progress.states));
    ui.progress.textContent = progressText(progress);
    ui.sample.hidden = !store.isSampleText(prep);
    // The sample is only for looking around, never something to put over real work.
    ui['load-example'].hidden = Boolean(prep.jobId) || Object.keys(doc.preps).some(id => id !== prep.id);
    if (!ui['prep-menu'].hidden) renderMenu();
  }

  function menuEntries() {
    const saved = store.listPreps(doc).map(item => item.id === prep.id ? prep : store.openPrep(item));
    return saved.some(item => item.id === prep.id) ? saved : [prep, ...saved];
  }

  function renderMenu() {
    // A save can redraw the list while someone is using it.
    const focused = [...ui['prep-list'].querySelectorAll('button')].indexOf(document.activeElement);
    ui['prep-list'].replaceChildren(...menuEntries().map(item => {
      const name = store.nameOf(item);
      const progress = store.progressOf(item);
      const open = make('button', { type: 'button', className: 'prep-open', 'aria-current': item.id === prep.id ? 'true' : null },
        make('span', 'prep-open-name', name), item.company && make('span', 'help', item.company),
        make('span', 'prep-open-progress', make('span', { className: 'stones', 'aria-hidden': 'true' }, ...stones(progress.states)), progressText(progress)));
      open.addEventListener('click', () => { closeMenu(true); switchTo(item.id); });
      return make('li', 'prep-entry', open,
        make('button', { type: 'button', className: 'icon-button', 'aria-label': 'Rename ' + name, onclick: () => askRename(item.id) }, icon('edit')),
        make('button', { type: 'button', className: 'icon-button', 'aria-label': 'Delete ' + name, onclick: () => deletePrep(item.id) }, icon('trash')));
    }));
    if (focused >= 0) [...ui['prep-list'].querySelectorAll('button')].at(focused)?.focus();
  }

  function openMenu() {
    renderMenu();
    ui['prep-menu'].hidden = false;
    ui['prep-switch'].setAttribute('aria-expanded', 'true');
    ui['prep-list'].querySelector('[aria-current="true"]')?.focus();
  }

  function closeMenu(focus = false) {
    if (ui['prep-menu'].hidden) return;
    ui['prep-menu'].hidden = true;
    ui['prep-switch'].setAttribute('aria-expanded', 'false');
    if (focus) ui['prep-switch'].focus();
  }

  // Shows another prep in place of the current one.
  function adopt(next) {
    flushSave();
    prep = next;
    showPrep();
  }

  function switchTo(id) {
    if (id === prep.id) return;
    adopt(pickPrep(id));
    writePrep();
    announce('Now preparing for ' + store.nameOf(prep) + '.');
  }

  // People have one career, so a new prep starts with the experience they
  // already entered for another job, or with the résumé they built here.
  function knownExcerpts() {
    const other = [prep, ...store.listPreps(doc)].find(item => item.resume.trim() && item.resume !== store.sample.resume);
    return other?.resume ?? savedResumeText();
  }

  function savedResumeText() {
    const resume = window.SkillBridgeResume;
    const saved = resume?.load?.();
    return saved?.found ? store.excerptsFrom(resume, saved.model) : '';
  }

  const isBlank = item => !item.title && !item.company && !item.requirements.trim() && !item.jobId;

  function startPrep() {
    closeMenu();
    // What was typed a moment ago counts when looking for an unused prep.
    flushSave();
    const unused = isBlank(prep) ? prep : store.listPreps(doc).find(isBlank);
    if (unused) switchTo(unused.id);
    else {
      adopt(store.newPrep({ resume: knownExcerpts() }));
      writePrep();
    }
    openView('sources', true);
    ui['prep-job-title'].focus();
  }

  function deletePrep(id) {
    flushSave();
    const saved = doc.preps[id];
    const name = saved ? store.nameOf(saved) : store.nameOf(prep);
    if (!saved) {
      // The untouched sample was never saved, so there is nothing to delete.
      toast('The sample goes away when you add your own job.');
      return;
    }
    commit(next => {
      delete next.preps[id];
      if (next.active === id) next.active = null;
    });
    if (id === prep.id) {
      prep = pickPrep();
      showPrep();
    } else renderBar();
    ui['prep-list'].querySelector('button')?.focus();
    toast('Deleted ' + name + '.', { action: 'Undo', onAction: () => {
      flushSave();
      commit(next => {
        next.preps[id] = saved;
        next.active = id;
      });
      prep = pickPrep(id);
      showPrep();
      announce(name + ' is back.');
    } });
  }

  let renaming;
  function askRename(id) {
    renaming = id;
    const item = id === prep.id ? prep : doc.preps[id];
    ui['rename-title'].value = item.title;
    ui['rename-company'].value = item.company;
    ui['rename-dialog'].showModal();
    ui['rename-title'].select();
  }

  ui['rename-form'].addEventListener('submit', event => {
    if (event.submitter?.value !== 'save') return;
    const fields = { title: ui['rename-title'].value.trim(), company: ui['rename-company'].value.trim(), guessed: { title: false, company: false } };
    if (renaming === prep.id) {
      Object.assign(prep, fields);
      writePrep();
      renderSetup();
    } else {
      commit(next => { if (next.preps[renaming]) Object.assign(next.preps[renaming], fields); });
      renderBar();
    }
    notify();
  });

  // For the jobs tracker: opens the prep of one job, or starts it.
  function openFor({ jobId, title = '', company, posting = '' } = {}) {
    flushSave();
    const text = value => typeof value === 'string' ? value : '';
    const id = typeof jobId === 'string' || typeof jobId === 'number' ? String(jobId) : '';
    const employer = text(company ?? window.SkillBridgeJobs?.get?.(jobId)?.company);
    const linked = id && Object.values(doc.preps).find(item => item.jobId === id);
    if (linked) {
      if (linked.id !== prep.id) adopt(pickPrep(linked.id));
      if (!prep.requirements.trim() && text(posting).trim()) store.setSources(prep, { requirements: text(posting) });
    } else {
      adopt(store.newPrep({ jobId: id || null, title: text(title), company: employer, requirements: text(posting), resume: knownExcerpts() }));
    }
    showPrep();
    writePrep();
    const ready = prep.rows.some(row => !row.skipped);
    window.SkillBridgeShell.open('interview', { tab: ready ? '' : 'job' });
    return prep.id;
  }

  // What a job card can say about its prep, or null.
  function prepFor(jobId) {
    const saved = Object.values(doc.preps).find(item => item.jobId === String(jobId));
    if (!saved) return null;
    const { total, ready } = store.progressOf(saved.id === prep.id ? prep : store.openPrep(saved));
    return { id: saved.id, total, ready };
  }

  ui['prep-switch'].addEventListener('click', () => ui['prep-menu'].hidden ? openMenu() : closeMenu());
  ui['prep-new'].addEventListener('click', startPrep);
  ui['sample-start'].addEventListener('click', startPrep);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !document.querySelector('dialog[open]')) closeMenu(true);
  });
  document.addEventListener('pointerdown', event => {
    if (!ui['prep-menu'].hidden && !ui['prep-bar'].contains(event.target) && !event.target.closest?.('dialog, .toast')) closeMenu();
  });

  // ---- Setup: the posting and the experience -----------------------------------------

  let readingTimer;

  function renderSetup() {
    for (const [id, value] of [['requirements', prep.requirements], ['resume', prep.resume], ['prep-job-title', prep.title], ['prep-job-company', prep.company]]) {
      if (ui[id].value !== value) ui[id].value = value;
    }
    renderCounts();
    renderSkills();
    ui['use-resume'].hidden = !savedResumeText();
  }

  function renderCounts() {
    const included = prep.rows.filter(row => !row.skipped);
    const aside = prep.rows.filter(row => row.auto).length;
    ui['posting-count'].textContent = prep.rows.length ? plural(included.length, 'requirement') + ' found' : 'Requirements show up here as you paste.';
    ui['posting-skipped'].textContent = aside ? plural(aside, 'line') + ' set aside because ' + (aside === 1 ? 'it reads' : 'they read') +
      ' like an introduction or benefits. Bring any back from the workbench.' : '';
    ui['posting-skipped'].hidden = !aside;
    const matched = included.filter(row => store.findPassages(row.quote, prep.passages).suggested.length).length;
    ui['resume-count'].textContent = prep.passages.length ? plural(prep.passages.length, 'passage') + ' to choose from' : 'Each bullet or paragraph becomes a passage you can use as evidence.';
    ui['resume-match'].textContent = included.length && prep.passages.length
      ? matched ? matched + ' of ' + plural(included.length, 'requirement') + ' share words with your experience.' : 'No shared words yet. You can still pick a passage yourself.' : '';
    ui['resume-match'].hidden = !ui['resume-match'].textContent;
  }

  // Heavier reading of the posting waits until typing pauses.
  function renderSkills() {
    const posting = window.SkillBridgePosting;
    const catalogue = typeof careerSkills === 'undefined' ? undefined : careerSkills;
    const found = posting?.skillsIn(prep.requirements, catalogue) ?? [];
    const known = new Set((posting?.skillsIn(prep.resume, catalogue) ?? []).map(skill => skill.key));
    ui['posting-skills'].hidden = !found.length;
    ui['posting-skills'].replaceChildren(...found.length ? [
      make('p', 'help', known.size && found.some(skill => known.has(skill.key))
        ? 'Skills it names. A tick means your experience names it too.' : 'Skills it names. None are in your experience yet.'),
      make('ul', 'chips', ...found.map(skill => make('li', { className: 'chip', dataset: { tone: known.has(skill.key) ? 'built' : 'open' } },
        known.has(skill.key) && icon('check'), skill.name, known.has(skill.key) && make('span', 'visually-hidden', ', in your experience')))),
    ] : []);
  }

  // Fills the title and company from the posting until the person types their own.
  function guessJob() {
    const details = window.SkillBridgePosting?.details(prep.requirements);
    let changed = false;
    for (const field of ['title', 'company']) {
      if (prep[field] && !prep.guessed[field]) continue;
      const value = details?.[field]?.value?.slice(0, 120) ?? '';
      if (value === prep[field]) continue;
      prep[field] = value;
      prep.guessed[field] = Boolean(value);
      ui['prep-job-' + field].value = value;
      changed = true;
    }
    ui['title-hint'].hidden = !(prep.guessed.title || prep.guessed.company);
    if (changed) {
      renderBar();
      scheduleSave();
    }
  }

  function updateFromSources() {
    const invalidated = store.setSources(prep, { requirements: ui.requirements.value, resume: ui.resume.value });
    renderCounts();
    renderWorkbench();
    renderBar();
    scheduleSave();
    clearTimeout(readingTimer);
    readingTimer = setTimeout(() => { guessJob(); renderSkills(); }, 200);
    if (invalidated) announce('Some attached evidence changed. Your answer notes are still here.');
  }

  function useResume() {
    const text = savedResumeText();
    if (!text) return;
    const before = prep.resume;
    const base = before === store.sample.resume ? '' : before;
    const { text: next, added } = store.addPassages(base, text);
    if (!added) {
      toast('Everything in your résumé is already here.');
      return;
    }
    ui.resume.value = next;
    updateFromSources();
    toast('Added ' + plural(added, 'passage') + ' from your résumé.', { action: 'Undo', onAction: () => {
      ui.resume.value = before;
      updateFromSources();
    } });
  }

  for (const field of ['title', 'company']) {
    ui['prep-job-' + field].addEventListener('input', event => {
      prep[field] = event.target.value.trim();
      prep.guessed[field] = false;
      ui['title-hint'].hidden = !(prep.guessed.title || prep.guessed.company);
      renderBar();
      scheduleSave();
    });
  }
  ui.requirements.addEventListener('input', updateFromSources);
  ui.resume.addEventListener('input', updateFromSources);
  ui['use-resume'].addEventListener('click', useResume);
  window.addEventListener('skillbridge:resume-change', () => { ui['use-resume'].hidden = !savedResumeText(); });

  // resume-import.js reads whatever file ends up in the input.
  const carriesFile = event => [...event.dataTransfer?.types ?? []].includes('Files');
  for (const type of ['dragenter', 'dragover']) {
    ui['drop-zone'].addEventListener(type, event => {
      if (!carriesFile(event)) return;
      event.preventDefault();
      ui['drop-zone'].dataset.over = '';
    });
  }
  ui['drop-zone'].addEventListener('dragleave', event => {
    if (!ui['drop-zone'].contains(event.relatedTarget)) delete ui['drop-zone'].dataset.over;
  });
  ui['drop-zone'].addEventListener('drop', event => {
    if (!carriesFile(event)) return;
    event.preventDefault();
    delete ui['drop-zone'].dataset.over;
    if (!event.dataTransfer.files.length || ui['resume-file'].disabled) return;
    ui['resume-file'].files = event.dataTransfer.files;
    ui['resume-file'].dispatchEvent(new Event('change', { bubbles: true }));
  });

  let pendingReset;
  function resetPrep(source) {
    cancelSave();
    prep = store.newPrep({ ...source, id: prep.id });
    writePrep();
    showPrep();
  }

  function requestReset(source) {
    if (!prep.requirements && !prep.resume && !prep.archive.size) {
      resetPrep(source);
      ui.requirements.focus();
      return;
    }
    pendingReset = source;
    ui['discard-dialog'].showModal();
  }

  ui['load-example'].addEventListener('click', () => requestReset(store.sample));
  ui.clear.addEventListener('click', () => requestReset({ requirements: '', resume: '' }));
  ui['cancel-discard'].addEventListener('click', () => ui['discard-dialog'].close());
  ui['confirm-discard'].addEventListener('click', () => {
    ui['discard-dialog'].close();
    resetPrep(pendingReset);
    openView(pendingReset === store.sample ? 'workbench' : 'sources', true);
    announce(pendingReset === store.sample ? 'Sample reloaded.' : 'Draft discarded.');
  });

  // ---- Workbench: the list of requirements ----------------------------------------------

  function queueItem(row) {
    const [state, label] = store.statusOf(row);
    const title = make('span', { className: 'queue-text', dir: 'auto', title: row.quote }, row.quote);
    const item = make('button', { type: 'button', className: 'queue-item', 'aria-current': row.id === prep.activeId ? 'true' : null },
      make('span', { className: 'stone', 'aria-hidden': 'true', dataset: { state } }), title, make('span', 'queue-state', label));
    item.addEventListener('click', () => {
      ui['queue-sheet'].close();
      setActive(row);
    });
    return make('li', '', item);
  }

  function fillQueue(list) {
    const skipped = prep.rows.filter(row => row.skipped);
    const wasOpen = list.querySelector('details')?.open;
    list.replaceChildren(...prep.rows.filter(row => !row.skipped).map(queueItem));
    if (!skipped.length) return;
    list.append(make('li', '', make('details', { className: 'queue-skipped', open: wasOpen || skipped.some(row => row.id === prep.activeId) },
      make('summary', '', 'Skipped lines (' + skipped.length + ')'), make('ol', 'queue-list', ...skipped.map(queueItem)))));
  }

  function renderQueue() {
    const list = ui['queue-list'];
    const top = list.scrollTop;
    fillQueue(list);
    list.scrollTop = top;
    const active = list.querySelector('[aria-current="true"]');
    if (active && list.clientHeight) {
      const box = list.getBoundingClientRect();
      const item = active.getBoundingClientRect();
      if (item.top < box.top) list.scrollTop -= box.top - item.top + 5;
      else if (item.bottom > box.bottom) list.scrollTop += item.bottom - box.bottom + 5;
    }
    const next = store.nextRow(prep);
    ui.next.disabled = !next;
    // One main action at a time: moving on takes over once this one has an answer.
    const row = currentRow();
    ui.next.classList.toggle('primary', Boolean(row) && (row.skipped || !store.needsWork(row)));
    ui['next-label'].textContent = next?.reason === 'practise' ? 'Next to practise' : 'Next unanswered';
  }

  function setActive(row, { focus = true } = {}) {
    prep.activeId = row.id;
    prep.pinned = true;
    ui.covers.open = ui['question-choice'].open = false;
    renderWorkbench();
    scheduleSave();
    if (!focus) return;
    ui['active-title'].focus({ preventScroll: true });
    if (ui.active.getBoundingClientRect().top < 0) ui.active.scrollIntoView({ block: 'start' });
  }

  // Steps through the list in order; skipped lines are left out.
  function step(by) {
    const list = prep.rows.filter(row => !row.skipped || row.id === prep.activeId);
    const target = list[list.findIndex(row => row.id === prep.activeId) + by];
    if (target) setActive(target);
  }

  ui.previous.addEventListener('click', () => step(-1));
  ui.following.addEventListener('click', () => step(1));
  ui.next.addEventListener('click', () => {
    const next = store.nextRow(prep);
    if (next) setActive(next.row);
  });
  ui['queue-open'].addEventListener('click', () => {
    fillQueue(ui['queue-sheet-list']);
    ui['queue-sheet'].showModal();
    const active = ui['queue-sheet-list'].querySelector('[aria-current="true"]');
    active?.scrollIntoView({ block: 'nearest' });
    active?.focus({ preventScroll: true });
  });
  ui['queue-close'].addEventListener('click', () => ui['queue-sheet'].close());
  ui['queue-sheet'].addEventListener('click', event => { if (event.target === ui['queue-sheet']) ui['queue-sheet'].close(); });

  // ---- Workbench: evidence ---------------------------------------------------------------

  // After any change to the current row.
  function rowChanged(message) {
    prep.pinned = true;
    renderWorkbench();
    renderBar();
    scheduleSave();
    if (message) announce(message);
  }

  function attach(row, result) {
    row.attachment = result.passage.quote;
    row.gap = false;
    row.review = undefined;
    rowChanged('Passage ' + result.passage.number + ' attached. The follow-up question has updated.');
    ui.candidates.querySelector('.attached blockquote')?.focus();
  }

  function candidateFor(row, result, lead) {
    const { passage, label, marks } = result;
    const selected = passage.quote === row.attachment;
    const candidate = make('article', 'candidate' + (label ? ' suggested' : '') + (selected ? ' attached' : ''));
    const name = 'Passage ' + passage.number;
    const quote = make('blockquote', { dir: 'auto' });
    let position = passage.quote.length - store.withoutBullet(passage.quote).length;
    for (const mark of marks) {
      quote.append(passage.quote.slice(position, mark.start), make('mark', '', passage.quote.slice(mark.start, mark.end)));
      position = mark.end;
    }
    quote.append(passage.quote.slice(position));
    candidate.append(make('div', 'candidate-meta', selected && make('span', 'attached-tag', icon('check'), 'Attached'),
      make('span', '', name), label && make('span', 'match', label)), quote);
    if (selected) {
      quote.tabIndex = -1;
      return candidate;
    }
    const change = row.attachment !== undefined;
    const text = change ? 'Use this passage' : 'Attach passage';
    candidate.append(button(text, { className: lead && !change && !row.gap ? 'button primary' : 'button', 'aria-label': text + ': ' + name, onClick: () => attach(row, result) }));
    return candidate;
  }

  function renderCandidates(row) {
    const results = store.findPassages(row.quote, prep.passages);
    const wasOpen = ui.candidates.querySelector('details')?.open;
    const sameRow = ui.candidates.dataset.row === String(row.id);
    ui.candidates.dataset.row = row.id;
    ui.candidates.replaceChildren();
    if (!prep.passages.length) {
      ui.candidates.append(make('p', 'help', 'There is nothing to choose from yet.'), button('Add résumé excerpts', { onClick: () => {
        openView('sources');
        ui.resume.focus();
      } }));
      return results;
    }
    const all = [...results.suggested, ...results.other];
    const selected = row.attachment === undefined ? undefined : all.find(result => result.passage.quote === row.attachment);
    const lead = (results.suggested.length ? results.suggested : results.other).slice(0, 3);
    const visible = selected ? [selected, ...lead.filter(result => result !== selected)] : lead;
    ui.candidates.append(...visible.map((result, index) => candidateFor(row, result, index === 0)));
    const remaining = all.filter(result => !visible.includes(result));
    if (!remaining.length) return results;
    const list = make('div', 'more-end');
    const more = make('details', { className: 'more', open: Boolean(sameRow && wasOpen) },
      make('summary', '', 'Browse ' + remaining.length + ' more ' + (remaining.length === 1 ? 'passage' : 'passages')), list);
    const fillMore = () => {
      if (more.open && !list.firstChild) list.append(...remaining.map(result => candidateFor(row, result)));
    };
    more.addEventListener('toggle', fillMore);
    fillMore();
    ui.candidates.append(more);
    return results;
  }

  function renderEvidence(row) {
    const { suggested } = renderCandidates(row);
    const attached = row.attachment !== undefined;
    const message = row.review === 'duplicate' ? 'This repeat changed. Check the evidence again.' :
      row.review ? 'The attached passage changed or was removed. Choose current evidence.' :
      row.skipped ? 'This line is outside the prep packet until you return it to the queue.' :
      prep.passages.length && !suggested.length && !attached && !row.gap ? 'No shared words found. You can still attach a passage.' : '';
    ui['evidence-note'].textContent = message;
    ui['evidence-note'].hidden = !message;
    ui['evidence-note'].dataset.tone = row.review ? 'warn' : '';
    ui['evidence-title'].textContent = attached ? 'Your evidence' : row.gap ? 'No example yet' : 'Choose evidence';
    ui['evidence-help'].textContent = attached ? 'Swap it for another passage at any time.' :
      row.gap ? 'Say so plainly in the interview, then say what you would do about it.' : 'Pick the passage you can talk about. Shared wording is highlighted.';
    ui.gap.hidden = row.skipped;
    ui.gap.textContent = attached ? 'Remove attachment' : row.gap ? 'Reopen gap' : 'Mark as gap';
    ui.skip.textContent = row.skipped ? 'Return to queue' : 'Skip this line';
    ui['gap-next-panel'].hidden = row.skipped || attached || !(row.gap || row.nextStep?.trim());
    if (ui['gap-next'].value !== (row.nextStep ?? '')) ui['gap-next'].value = row.nextStep ?? '';
  }

  ui.gap.addEventListener('click', () => {
    const row = currentRow();
    if (!row) return;
    const removing = row.attachment !== undefined;
    row.attachment = undefined;
    row.review = undefined;
    row.gap = !removing && !row.gap;
    rowChanged(removing ? 'Attachment removed.' : row.gap ? 'Requirement marked as a gap.' : 'Requirement reopened.');
  });
  ui.skip.addEventListener('click', () => {
    const row = currentRow();
    if (!row) return;
    store.setSkipped(row, !row.skipped);
    rowChanged(row.skipped ? 'Line skipped. You can return it to the queue.' : 'Line returned to the queue.');
  });
  ui['gap-next'].addEventListener('input', () => {
    const row = currentRow();
    if (!row) return;
    row.nextStep = ui['gap-next'].value;
    prep.pinned = true;
    scheduleSave();
  });

  // ---- Workbench: rehearse -----------------------------------------------------------------

  const kindLabel = question => question.kind === 'technical' ? bank.skills[question.skill] : 'Your experience';

  function renderQuestions(row, question) {
    const list = store.questionsOf(row);
    ui['question-count'].textContent = 'Choose from ' + list.length + ' questions';
    ui['question-list'].replaceChildren(make('legend', 'visually-hidden', 'Question to rehearse'), ...list.map(item => {
      const input = make('input', { type: 'radio', name: 'desk-question', value: item.id, checked: item.id === question.id });
      input.addEventListener('change', () => {
        row.question = item.id;
        ui.covers.open = false;
        rowChanged();
        ui['question-list'].querySelector('input:checked')?.focus();
      });
      const answer = store.answerOf(row, item.id);
      const facts = [store.writtenIn(answer) && 'has notes', answer.rating && 'rated ' + store.ratingLabel[answer.rating].toLowerCase()].filter(Boolean);
      return make('label', 'question-option', input, make('span', '', item.text,
        make('span', 'question-kind', [kindLabel(item), ...facts].join(', '))));
    }));
  }

  // A row of three choices. onChange gets the key, or null when cleared.
  function ratingControl(container, { name, legend, value, onChange }) {
    const pills = store.ratings.map(rating => {
      const input = make('input', { type: 'radio', name, value: rating.key, checked: rating.key === value });
      input.addEventListener('change', () => onChange(rating.key));
      return make('label', { className: 'rating', dataset: { rating: rating.key } }, input,
        make('span', { className: 'stone', 'aria-hidden': 'true', dataset: { state: rating.key } }), rating.label);
    });
    const clear = value && button('Clear', { className: 'text-button', 'aria-label': 'Clear rating', onClick: () => {
      onChange(null);
      container.querySelector('input')?.focus();
    } });
    container.replaceChildren(make('legend', '', legend), make('div', 'ratings', ...pills, clear));
  }

  function renderRating(row) {
    ratingControl(ui['desk-rating'], { name: 'desk-rating', legend: 'How ready is this answer?', value: store.answerOf(row).rating, onChange: rating => {
      const focused = document.activeElement?.value;
      store.editAnswer(row).rating = rating;
      rowChanged();
      if (rating && focused) ui['desk-rating'].querySelector('input[value="' + rating + '"]')?.focus();
    } });
  }

  const starFields = new Map();
  for (const part of bank.starPrompts) {
    const field = make('textarea', { id: 'star-' + part.key, rows: part.key === 'action' ? 4 : 2, dir: 'auto', autocomplete: 'off', 'aria-describedby': 'star-help-' + part.key });
    field.addEventListener('input', () => {
      const row = currentRow();
      if (!row) return;
      store.editAnswer(row).parts[part.key] = field.value;
      notesChanged(row);
    });
    starFields.set(part.key, field);
    ui['notes-star'].append(make('div', 'star-part', make('label', { htmlFor: 'star-' + part.key }, part.label),
      make('span', 'star-time', 'about ' + part.seconds + ' seconds'),
      make('p', { className: 'help', id: 'star-help-' + part.key }, part.prompt), field));
  }

  function renderNotes(row) {
    const answer = store.answerOf(row);
    const star = answer.mode === 'star';
    ui['mode-free'].setAttribute('aria-pressed', String(!star));
    ui['mode-star'].setAttribute('aria-pressed', String(star));
    ui['notes-free'].hidden = star;
    ui['notes-star'].hidden = !star;
    if (ui.notes.value !== answer.notes) ui.notes.value = answer.notes;
    for (const [part, field] of starFields) if (field.value !== (answer.parts[part] ?? '')) field.value = answer.parts[part] ?? '';
    // The other form keeps its text, so show it instead of hiding what they wrote.
    const other = store.writtenIn({ ...answer, mode: star ? 'free' : 'star', ...(star ? { parts: {} } : { notes: '' }) });
    ui['other-notes'].hidden = !other;
    if (other) {
      ui['other-notes-label'].textContent = star ? 'Your free notes' : 'Your STAR notes';
      ui['other-notes-text'].textContent = other.notes ?? other.parts.map(part => part.label + '\n' + part.text).join('\n\n');
    }
    renderChecks(answer);
  }

  function renderChecks(answer) {
    const written = store.writtenIn(answer);
    ui.checks.hidden = !written;
    if (!written) return;
    const results = bank.answerChecks(written.text);
    const passed = results.filter(result => result.ok).length;
    ui['checks-summary'].textContent = 'Quick checks: ' + passed + ' of ' + results.length + ' look good';
    ui['checks-list'].replaceChildren(...results.map(result => make('li', { dataset: { ok: String(result.ok) } },
      result.ok ? icon('check') : make('span', { className: 'check-open', 'aria-hidden': 'true' }),
      make('div', '', make('p', 'check-label', result.label, make('span', 'visually-hidden', result.ok ? ': yes' : ': not yet')), make('p', 'help', result.hint)))));
  }

  // Typing must not rebuild the fields, so only what depends on the text updates.
  function notesChanged(row) {
    prep.pinned = true;
    showRowStatus(row);
    renderQueue();
    renderChecks(store.answerOf(row));
    renderBar();
    scheduleSave();
  }

  // What is read back is cut at the same length, so nothing typed gets lost.
  for (const field of [ui.notes, ui['gap-next'], ...starFields.values()]) field.maxLength = store.limits.notes;
  for (const field of [ui.requirements, ui.resume]) field.maxLength = store.limits.source;

  ui.notes.addEventListener('input', () => {
    const row = currentRow();
    if (!row) return;
    store.editAnswer(row).notes = ui.notes.value;
    notesChanged(row);
  });
  for (const mode of ['free', 'star']) {
    ui['mode-' + mode].addEventListener('click', () => {
      const row = currentRow();
      if (!row || store.answerOf(row).mode === mode) return;
      store.editAnswer(row).mode = mode;
      rowChanged();
    });
  }
  ui['checks-note'].textContent = bank.answerChecksNote;
  ui['practise-one'].addEventListener('click', () => {
    const row = currentRow();
    if (!row) return;
    openView('practice');
    window.dispatchEvent(new CustomEvent('skillbridge:interview-practise', { detail: { question: store.questionOf(row), key: row.key, requirement: row.quote } }));
  });

  function renderRehearsal(row) {
    const question = store.questionOf(row);
    ui['practice-question'].textContent = question.text;
    ui['follow-up'].replaceChildren(...question.followUps.map(text => make('p', '', text)));
    ui['covers-list'].replaceChildren(...question.covers.map(text => make('li', '', text)));
    renderQuestions(row, question);
    renderNotes(row);
    renderRating(row);
  }

  function showRowStatus(row) {
    const [state, label] = store.statusOf(row);
    ui['active-status'].dataset.state = state;
    ui['active-status'].textContent = label;
  }

  function renderWorkbench() {
    const row = currentRow();
    renderQueue();
    ui.active.hidden = !row;
    ui.empty.hidden = Boolean(row);
    ui.workbench.classList.toggle('is-empty', !row);
    if (!row) return;
    const included = prep.rows.filter(item => !item.skipped);
    const at = included.indexOf(row);
    ui.position.textContent = at < 0 ? 'Skipped line' : 'Requirement ' + (at + 1) + ' of ' + included.length;
    ui['queue-open-text'].textContent = at < 0 ? 'Skipped line' : (at + 1) + ' of ' + included.length;
    const walk = prep.rows.filter(item => !item.skipped || item === row);
    ui.previous.disabled = walk[0] === row;
    ui.following.disabled = walk.at(-1) === row;
    ui['active-title'].textContent = row.quote;
    showRowStatus(row);
    renderEvidence(row);
    renderRehearsal(row);
  }

  ui['empty-sources'].addEventListener('click', () => openView('sources', true));

  // ---- Tabs ------------------------------------------------------------------------------

  function showPrep() {
    renderSetup();
    renderWorkbench();
    renderBar();
    ui['title-hint'].hidden = !(prep.guessed.title || prep.guessed.company);
    notify();
  }

  function showView(name, focus = false) {
    view = name;
    closeMenu();
    for (const [tab, control] of Object.entries(tabs)) {
      control.setAttribute('aria-pressed', String(tab === name));
      ui[tab].hidden = tab !== name;
    }
    tabs[name].scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    if (name === 'workbench') renderQueue();
    if (name === 'sources') ui['use-resume'].hidden = !savedResumeText();
    window.dispatchEvent(new CustomEvent('skillbridge:interview-tab', { detail: { tab: name } }));
    if (!focus) return;
    if (name === 'sources') ui.requirements.focus();
    else if (name === 'workbench') (currentRow() ? ui['active-title'] : ui['empty-title']).focus();
    else ui[name].querySelector('h2')?.focus();
  }

  // User-initiated changes also update the address bar (see shell.js).
  function openView(name, focus = false) {
    showView(name, focus);
    window.SkillBridgeShell.tabChanged('interview', name);
  }

  window.addEventListener('skillbridge:view', ({ detail }) => {
    if (detail.path === 'interview') showView(detail.tab, detail.focus);
    else if (view === 'practice') window.dispatchEvent(new CustomEvent('skillbridge:interview-tab', { detail: { tab: '' } }));
  });
  for (const [name, control] of Object.entries(tabs)) control.addEventListener('click', () => openView(name, true));
  ui.review.addEventListener('click', () => openView('workbench', true));

  // Opens one requirement on the workbench, with the question that was practised.
  function openRow(key, question) {
    const row = prep.rows.find(item => item.key === key);
    if (!row) return;
    if (question) row.question = question;
    openView('workbench');
    setActive(row);
    window.scrollTo(0, 0);
  }

  function start() {
    const result = store.read();
    doc = result.doc;
    if (result.error) showStatus(result.error, true);
    prep = pickPrep();
    renderSetup();
    renderWorkbench();
    renderBar();
    ui['title-hint'].hidden = !(prep.guessed.title || prep.guessed.company);
  }

  start();

  return {
    openFor, prepFor, showView,
    isSample: () => store.isPristine(prep),
    // For the practice and packet tabs.
    get prep() { return prep; },
    get doc() { return doc; },
    commit, openView, openRow, stones, ratingControl,
    changed: () => { renderWorkbench(); renderBar(); scheduleSave(); },
    subscribe: listener => { listeners.add(listener); },
  };
})();
