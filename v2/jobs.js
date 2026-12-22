'use strict';

// Jobs: the list, the form that reads a pasted posting, and the page of one job.
// The records and everything worked out from them come from jobs-store.js.
(() => {
  const { byId, make, icon, button, download } = window.SkillBridgeDom;
  const shell = window.SkillBridgeShell;
  const store = window.SkillBridgeJobsStore;
  const plan = window.SkillBridgeStore;
  const posting = window.SkillBridgePosting;
  const { statuses, outcomes, limits } = store;

  // What is on screen: the list, the form or one job.
  let mode = 'list';
  let current = null;
  let shownDay = store.today();
  const filter = { stage: 'open', query: '', sort: 'next', keep: new Set() };
  let allNeeds = false;
  let listScroll = 0;

  // ---- Words for dates ------------------------------------------------------

  const plural = (count, one, many = one + 's') => count + ' ' + (count === 1 ? one : many);
  const dayFormat = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
  const yearFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

  function dayText(day) {
    const format = day.slice(0, 4) === store.today().slice(0, 4) || Math.abs(store.daysBetween(store.today(), day)) < 90 ? dayFormat : yearFormat;
    return format.format(new Date(day + 'T00:00:00Z')).replace(',', '');
  }

  function nearText(day) {
    const days = store.daysBetween(store.today(), day);
    if (days < 0) return plural(-days, 'day') + ' late';
    return ['Today', 'Tomorrow'][days] ?? '';
  }

  function whenText({ date, time }) {
    if (!date) return 'No date';
    return (nearText(date) || dayText(date)) + (time ? ', ' + time : '');
  }

  function agoText(day) {
    const days = store.daysBetween(day, store.today());
    if (days < 1) return 'today';
    if (days === 1) return 'yesterday';
    if (days < 21) return days + ' days ago';
    return days < 60 ? Math.round(days / 7) + ' weeks ago' : 'on ' + dayText(day);
  }

  // ---- Shared pieces ----------------------------------------------------------

  // An empty data attribute, for the stylesheet, when `on` holds.
  const flag = (name, on) => on ? { [name]: '' } : {};

  const stageText = job => job.status === 'closed' ? outcomes[job.outcome] ?? 'Closed' : statuses[job.status];
  const placeText = job => [job.company, job.location].filter(Boolean).join(', ');

  // One native select moves a job on every device. "Closed" asks how it ended.
  function stageSelect(job, attributes) {
    const value = job.status === 'closed' ? 'closed:' + job.outcome : job.status;
    const option = (key, label) => make('option', { value: key, selected: key === value }, label);
    const closed = make('optgroup', { label: 'Closed' },
      job.status === 'closed' && !job.outcome && option('closed:', 'Closed'),
      Object.entries(outcomes).map(([key, label]) => option('closed:' + key, label)));
    const select = make('select', attributes,
      Object.entries(statuses).filter(([key]) => key !== 'closed').map(([key, label]) => option(key, label)), closed);
    select.addEventListener('change', () => moveJob(job.id, select.value));
    return select;
  }

  // Four spans, one for each stage before "closed". The ones already crossed stand.
  const archPath = 'M0 3H24V20H21.5C21.5 11 17.5 7 12 7S2.5 11 2.5 20H0Z';
  function stageBridge(job) {
    const picture = svg('svg', { viewBox: '0 0 96 22', class: 'stage-bridge', 'aria-hidden': 'true' });
    const reached = job.status === 'closed' ? job.log.reduce((most, entry) => Math.max(most, Object.keys(statuses).indexOf(entry.status) % 4), 0)
      : Object.keys(statuses).indexOf(job.status);
    for (let index = 0; index < 4; index++) {
      picture.append(svg('path', { d: archPath, transform: 'translate(' + index * 24 + ')', class: index <= reached ? 'standing' : 'ahead' }));
    }
    if (job.status === 'closed') picture.classList.add('ended');
    return picture;
  }

  function svg(tag, attributes) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
    return node;
  }

  function moveJob(id, value) {
    const before = store.get(id);
    const [status, outcome] = value.split(':');
    filter.keep.add(id);
    if (!before || !store.move(id, status, { outcome })) return;
    const job = store.get(id);
    const message = store.jobName(job) + ': ' + stageText(job) + '.';
    if (mode === 'job') return shell.announce(message);
    if (status === 'applied' && !job.next) {
      return shell.toast(message, { action: 'Follow up in a week',
        onAction: () => store.setNext(id, { text: 'Follow up', date: store.addDays(store.today(), 7) }) });
    }
    if (status === 'interview' && !job.next) {
      return shell.toast(message, { action: 'Set the date', onAction: () => openJob(id, 'job-next-text') });
    }
    shell.toast(message, { action: 'Undo', onAction: () => store.restore([before]) });
  }

  function finishStep(id) {
    const before = store.get(id);
    if (!before?.next) return;
    store.finishNext(id);
    shell.toast(before.next.text + ': done.', { action: 'Undo', onAction: () => store.restore([before]) });
  }

  function deleteJob(id) {
    const removed = store.remove(id);
    if (!removed.length) return;
    shell.toast('Deleted ' + store.jobName(removed[0]) + '.', { action: 'Undo', onAction: () => store.restore(removed) });
    if (mode === 'job') shell.open('jobs', { tab: '' });
  }

  function openJob(id, focusId) {
    shell.open('jobs', { tab: id });
    byId(focusId)?.focus();
  }

  // Runs a redraw and puts the focus back on the same control afterwards.
  function keepingFocus(draw) {
    const active = document.activeElement;
    const key = byId('jobs').contains(active) ? active.dataset.focus || active.id : '';
    draw();
    if (!key || document.activeElement === active && active.isConnected) return;
    const again = byId(key) ?? [...byId('jobs').querySelectorAll('[data-focus]')].find(node => node.dataset.focus === key);
    again?.focus({ preventScroll: true });
  }

  // Saves without a redraw. A field saves when it loses the focus or while a date
  // is typed part by part, and a redraw then would swallow a click or a keystroke.
  let quiet = false;
  function quietly(save) {
    quiet = true;
    save();
    quiet = false;
    renderMessage();
  }

  // ---- The list ---------------------------------------------------------------------

  const shortNeeds = 3;

  function needItem(job, first) {
    const { next } = job;
    const today = store.today();
    return make('li', { dataset: flag('first', first) },
      make('span', 'needs-when', whenText(next)),
      make('div', 'needs-what', make('strong', '', next.text),
        make('a', { href: '#/jobs/' + job.id, dataset: { focus: 'need-' + job.id } }, store.jobName(job))),
      make('div', 'needs-do',
        button('Done', { 'aria-label': 'Done: ' + next.text + ', ' + store.jobName(job), dataset: { focus: 'done-' + job.id }, onClick: () => finishStep(job.id) }),
        button('Tomorrow', { className: 'button later', 'aria-label': 'Move to tomorrow: ' + next.text + ', ' + store.jobName(job),
          onClick: () => store.setNext(job.id, { ...next, date: store.addDays(today, 1) }) })));
  }

  function renderNeeds() {
    const list = store.due();
    byId('needs').hidden = !list.length;
    byId('needs-none').hidden = Boolean(list.length);
    if (!list.length) {
      const job = store.upcoming();
      byId('needs-none').replaceChildren(...job
        ? ['Nothing needs you today. Next: ' + job.next.text + ', ' + whenText(job.next).replace(/^T/, 't') + ', ', make('a', { href: '#/jobs/' + job.id }, store.jobName(job)), '.']
        : ['Nothing needs you today. Open a job to set its next step.']);
      return;
    }
    const shown = allNeeds ? list : list.slice(0, shortNeeds);
    byId('needs-list').replaceChildren(...shown.map((job, index) => needItem(job, index === 0)));
    byId('needs-more').hidden = shown.length === list.length;
    byId('needs-more').textContent = 'Show ' + (list.length - shown.length) + ' more';
  }

  function renderStages() {
    const totals = store.counts();
    const stages = [['open', 'Open'], ...Object.entries(statuses)];
    byId('jobs-stages').replaceChildren(...stages.map(([key, label]) => {
      const node = button('', { className: 'stage', 'aria-pressed': String(filter.stage === key), dataset: { focus: 'stage-' + key, ...flag('empty', !totals[key]) },
        onClick: () => { filter.stage = key; filter.keep.clear(); keepingFocus(renderList); } });
      node.append(make('span', 'stage-name', label), ' ', make('span', 'stage-count', String(totals[key])));
      return node;
    }));
  }

  function rowWhen(job) {
    const cell = make('div', 'job-when');
    if (job.status === 'closed') {
      cell.append(make('span', 'job-step', stageText(job)), make('span', 'job-day', 'Closed ' + agoText(store.since(job))));
    } else if (job.next) {
      const late = job.next.date && job.next.date < store.today();
      cell.append(make('span', 'job-step', job.next.text), make('span', { className: 'job-day', dataset: flag('late', late) }, whenText(job.next)));
    } else {
      cell.append(make('span', 'job-idle', statuses[job.status] + ' ' + agoText(store.since(job))));
    }
    return cell;
  }

  function jobRow(job) {
    const name = store.jobName(job);
    return make('li', { className: 'job-row', dataset: { status: job.status } },
      make('div', 'job-name',
        make('a', { href: '#/jobs/' + job.id, dataset: { focus: 'job-' + job.id } }, job.title),
        make('span', 'job-where', placeText(job) || 'Company not given', job.sample && make('span', 'chip', 'Sample'))),
      rowWhen(job),
      make('div', 'job-stage', stageBridge(job), stageSelect(job, { 'aria-label': 'Stage of ' + name, dataset: { focus: 'move-' + job.id } })));
  }

  function renderList() {
    const all = store.jobs;
    renderNeeds();
    renderStages();
    // Three rows need no search box.
    byId('jobs-tools').hidden = all.length < 6 && !filter.query;
    const shown = store.arrange(filter);
    // By date, the jobs without a next step come last, under their own heading.
    const waiting = filter.sort === 'next' && filter.stage !== 'closed' ? shown.filter(job => !job.next?.date) : [];
    const split = waiting.length && waiting.length < shown.length;
    byId('job-rows').replaceChildren(...(split ? shown.slice(0, -waiting.length) : shown).map(jobRow));
    byId('job-rows-waiting').replaceChildren(...(split ? waiting : []).map(jobRow));
    byId('jobs-waiting').hidden = !split;
    byId('jobs-count').textContent = plural(shown.length, 'job') + ' shown';
    const nothing = byId('jobs-nothing');
    nothing.hidden = Boolean(shown.length);
    if (shown.length) return;
    nothing.replaceChildren(...filter.query
      ? ['No job matches “' + filter.query + '” here. ', button('Clear search', { className: 'text-button', onClick: clearSearch })]
      : [filter.stage === 'open' ? 'Every job on your list is closed. Add the next one, or look back at the closed ones.'
        : filter.stage === 'closed' ? 'Nothing is closed yet. Set a job to Rejected, Withdrew, Accepted or No reply to move it here.'
          : 'No job is at this stage. Change the stage in a job\'s row to move it here.']);
  }

  function clearSearch() {
    byId('jobs-query').value = filter.query = '';
    renderList();
    byId('jobs-query').focus();
  }

  // ---- Fields -------------------------------------------------------------------------

  const fields = {
    title: { label: 'Job title', required: true },
    company: { label: 'Company' },
    location: { label: 'Location' },
    workplace: { label: 'Work mode', options: ['', ...store.workplaces] },
    salary: { label: 'Salary' },
    experience: { label: 'Experience asked for' },
    url: { label: 'Link to the posting', type: 'url', placeholder: 'https://', wide: true },
    contactName: { label: 'Contact name' },
    contactEmail: { label: 'Contact email', type: 'email' },
  };

  // Builds labelled inputs. set() with `guess` marks a value that needs a look.
  function fieldSet(container, prefix, names, values = {}) {
    const items = Object.fromEntries(names.map(name => {
      const { label, options, type = 'text', placeholder, required, wide } = fields[name];
      const id = prefix + '-' + name;
      const mark = make('span', { className: 'guess', hidden: true }, 'Guess, please check');
      const value = values[name] ?? '';
      const choices = options && (options.includes(value) ? options : [...options, value]);
      const input = choices
        ? make('select', { id }, choices.map(choice => make('option', { value: choice, selected: choice === value }, choice || 'Not stated')))
        : make('input', { id, type, value, maxLength: limits[name], required, placeholder, autocomplete: 'off' });
      const error = make('p', { className: 'evidence-note', id: id + '-error', hidden: true });
      const item = { input, mark, error, touched: false };
      input.addEventListener('input', () => {
        item.touched = Boolean(input.value);
        mark.hidden = true;
        fail(item, '');
      });
      const head = make('span', 'field-label', make('span', '', label, required && make('span', 'visually-hidden', ' (required)')), mark);
      item.node = make('div', { className: 'field', dataset: { field: name, ...flag('wide', wide) } }, make('label', { htmlFor: id }, head), input, error);
      return [name, item];
    }));
    container.replaceChildren(...Object.values(items).map(item => item.node));

    function fail(item, message) {
      item.error.textContent = message;
      item.error.hidden = !message;
      if (message) {
        item.input.setAttribute('aria-invalid', 'true');
        item.input.setAttribute('aria-describedby', item.error.id);
      } else {
        item.input.removeAttribute('aria-invalid');
        item.input.removeAttribute('aria-describedby');
      }
    }

    function set(name, value, guess = false) {
      const { input, mark } = items[name];
      if (input.tagName === 'SELECT' && ![...input.options].some(option => option.value === value)) input.append(make('option', { value }, value));
      input.value = value;
      mark.hidden = !guess;
    }

    // Returns the values, or null after showing what to correct.
    function read() {
      const found = Object.fromEntries(names.map(name => [name, items[name].input.value.trim()]));
      const problems = [];
      const check = (name, message) => { if (items[name] && message) { fail(items[name], message); problems.push(items[name].input); } };
      check('title', !found.title && 'Add a job title.');
      if (found.url !== undefined) {
        const { url, error } = store.postingUrl(found.url);
        check('url', error);
        if (!error) found.url = url;
      }
      check('contactEmail', found.contactEmail && !store.isEmail(found.contactEmail) && 'This does not look like an email address.');
      problems[0]?.focus();
      return problems.length ? null : found;
    }

    return { items, set, read };
  }

  // The skills found in a posting as switches, so that a wrong one can be turned off.
  function skillSwitches(container, text, notSkills) {
    const found = posting.skillsIn(text, careerSkills);
    if (!found.length) {
      container.replaceChildren(text.trim() ? make('p', 'help', 'No skill from the SkillBridge guides was found in this text.') : '');
      return found;
    }
    container.replaceChildren(make('fieldset', 'skill-switches',
      make('legend', '', 'Skills it names'),
      make('p', 'help', 'Untick any that were read wrongly.'),
      make('div', 'switches', found.map(({ key, name }) => {
        const box = make('input', { type: 'checkbox', checked: !notSkills.has(key) });
        box.addEventListener('change', () => box.checked ? notSkills.delete(key) : notSkills.add(key));
        return make('label', 'switch', box, name);
      }))));
    return found;
  }

  function lengthNote(text) {
    return text.length > limits.posting
      ? 'This text is long. The first ' + limits.posting.toLocaleString('en-GB') + ' characters are kept.' : '';
  }

  // ---- Adding a job ---------------------------------------------------------------------

  const readable = ['title', 'company', 'location', 'workplace', 'salary', 'experience'];
  let addFields;
  let addNotSkills;
  let addStage;

  function resetAdd() {
    addNotSkills = new Set();
    byId('job-posting').value = '';
    byId('job-posting-note').textContent = '';
    byId('job-skills').replaceChildren();
    byId('job-duplicate').hidden = true;
    byId('job-add-error').textContent = '';
    addFields = fieldSet(byId('job-fields'), 'job', [...readable, 'url']);
    addStage = stageFields();
    byId('job-fields').append(addStage.node);
    showReadFields(false);
  }

  // Someone who already applied can say so, and when.
  function stageFields() {
    const select = make('select', { id: 'job-status' }, ['saved', 'applied', 'interview', 'offer'].map(key => make('option', { value: key }, statuses[key])));
    const day = make('input', { type: 'date', id: 'job-status-date', value: store.today(), max: store.today() });
    const dayLabel = make('span', 'field-label', 'Saved on');
    const dayField = make('div', { className: 'field', hidden: true }, make('label', { htmlFor: 'job-status-date' }, dayLabel), day);
    const words = { saved: 'Saved on', applied: 'Applied on', interview: 'In interviews since', offer: 'Offer received on' };
    select.addEventListener('change', () => {
      dayField.hidden = select.value === 'saved';
      dayLabel.textContent = words[select.value];
    });
    const node = make('div', { className: 'field-pair', dataset: { wide: '' } },
      make('div', 'field', make('label', { htmlFor: 'job-status' }, make('span', 'field-label', 'Where is it now?')), select), dayField);
    return { node, read: () => ({ status: select.value, at: select.value === 'saved' || !day.value ? store.today() : day.value }) };
  }

  // Typing by hand needs a title and a company. The rest appears with a posting.
  function showReadFields(visible) {
    for (const name of ['location', 'workplace', 'salary', 'experience']) addFields.items[name].node.hidden = !visible;
  }

  function readPosting() {
    const text = byId('job-posting').value.slice(0, limits.posting);
    byId('job-posting-note').textContent = lengthNote(byId('job-posting').value);
    const found = text.trim() ? posting.details(text) : {};
    // "Docker, SQL" on a line of its own has the shape of "Leeds, England".
    if (found.location && posting.skillsIn(found.location.value, careerSkills).length) found.location = null;
    let count = 0;
    for (const name of readable) {
      const item = addFields.items[name];
      if (item.touched) continue;
      const guess = found[name];
      if (guess) count += 1;
      addFields.set(name, (guess?.value ?? '').slice(0, limits[name]), guess?.confidence === 'low');
    }
    showReadFields(Boolean(text.trim()) || readable.slice(2).some(name => addFields.items[name].touched));
    const skills = skillSwitches(byId('job-skills'), text, addNotSkills);
    checkDuplicate();
    if (text.trim()) shell.announce('Read the posting: ' + plural(count, 'detail') + ' and ' + plural(skills.length, 'skill') + ' found.');
  }

  function checkDuplicate() {
    const { title, company, url } = addFields.items;
    const same = title.input.value.trim() && store.duplicateOf({
      title: title.input.value, company: company.input.value, url: store.postingUrl(url.input.value).url ?? '',
    });
    byId('job-duplicate').hidden = !same;
    if (same) {
      byId('job-duplicate').replaceChildren('This looks like a job already on your list: ',
        make('a', { href: '#/jobs/' + same.id }, store.jobName(same)), '. You can still save it.');
    }
  }

  function saveNew(event) {
    event.preventDefault();
    const values = addFields.read();
    if (!values) return;
    const text = byId('job-posting').value;
    const { status, at } = addStage.read();
    const { job, error } = store.add({
      ...values, status, posting: text, notSkills: [...addNotSkills],
      sample: text.trim() === store.samplePosting,
    }, { at });
    byId('job-add-error').textContent = error ?? '';
    if (!job) return;
    resetAdd();
    // Back from the new job goes to the list, not to an empty form.
    history.replaceState(null, '', '#/jobs/' + job.id);
    shell.open('jobs', { tab: job.id });
  }

  // ---- One job ------------------------------------------------------------------------------

  // Parts of the page that hold text being typed are left alone when data changes.
  const editing = { next: false, details: false, posting: false, history: false };
  let parts;

  function buildJobPage() {
    const names = ['top', 'next', 'fit', 'notes', 'posting', 'details', 'history', 'end'];
    parts = Object.fromEntries(names.map(name => [name, make('section', { className: 'job-' + name })]));
    for (const name of Object.keys(editing)) editing[name] = false;
    parts.next.classList.add('panel');
    for (const name of ['notes', 'posting', 'details', 'history']) parts[name].classList.add('panel');
    byId('job-page').replaceChildren(parts.top, parts.next, make('div', 'job-columns',
      make('div', 'job-main', parts.fit, parts.notes, parts.posting),
      make('div', 'job-aside', parts.details, parts.history, parts.end)));
    buildNotes();
  }

  function setHeading(job) {
    byId('workspace-heading').textContent = job.title;
    byId('workspace-description').textContent = placeText(job) || 'Company not given';
    document.title = store.jobName(job) + ' · SkillBridge';
  }

  function renderJob() {
    const job = store.get(current);
    if (!job) {
      byId('workspace-heading').textContent = 'Job not found';
      byId('workspace-description').textContent = 'It was deleted, or it is saved in another browser.';
      byId('job-page').replaceChildren();
      parts = null;
      return;
    }
    if (!parts) buildJobPage();
    setHeading(job);
    renderTop(job);
    if (!editing.next) renderNext(job);
    renderFit(job);
    renderNotes(job);
    if (!editing.posting) renderPosting(job);
    if (!editing.details) renderDetails(job);
    renderHistory(job);
    parts.end.replaceChildren(button('Delete this job', { className: 'button quiet delete', icon: 'trash', onClick: () => deleteJob(job.id) }));
  }

  function renderTop(job) {
    parts.top.replaceChildren(
      make('div', 'job-top-stage', make('label', { htmlFor: 'job-move' }, 'Stage'), stageSelect(job, { id: 'job-move' }), stageBridge(job)),
      make('div', 'actions', prepareLink(job)));
    if (job.sample) {
      parts.top.append(make('p', 'notice', 'This is the sample. The posting and the company are invented. ',
        button('Remove the sample', { className: 'text-button', onClick: () => deleteJob(job.id) })));
    }
  }

  // The interview view opens its own prep for this job when it can.
  function prepareLink(job) {
    const link = make('a', { className: 'button' + (job.status === 'interview' && job.next ? ' primary' : ''), href: '#/interview/job' }, 'Prepare for this interview');
    link.addEventListener('click', event => {
      const open = window.SkillBridgeInterview?.openFor;
      if (!open) return;
      event.preventDefault();
      open({ jobId: job.id, title: job.title, posting: job.posting });
    });
    return job.status === 'closed' ? null : link;
  }

  // ---- Next step

  function renderNext(job) {
    const { next } = job;
    parts.next.dataset.state = job.status === 'closed' ? 'closed' : next ? 'set' : 'empty';
    if (job.status === 'closed') {
      parts.next.replaceChildren(make('h2', '', stageText(job)), make('p', 'help', 'Closed ' + agoText(store.since(job)) +
        '. Your notes and the posting stay here. Pick another stage to reopen it.'));
      return;
    }
    if (!next) return nextForm(job);
    const near = next.date && nearText(next.date) && dayText(next.date);
    parts.next.replaceChildren(
      make('h2', '', 'Next step'),
      make('div', 'next-body',
        make('span', { className: 'next-when', dataset: flag('dated', next.date) }, whenText(next)),
        make('div', 'next-what', make('strong', '', next.text), near && make('span', '', near))),
      make('div', 'actions',
        button('Done', { icon: 'check', dataset: { focus: 'next-done' }, onClick: () => { finishStep(job.id); byId('job-next-title')?.focus({ preventScroll: true }); } }),
        button('Change', { dataset: { focus: 'next-change' }, onClick: () => { nextForm(job, true); byId('job-next-text').focus(); } }),
        next.date && button('Add to calendar', { icon: 'calendar', onClick: () => saveCalendar(job) })));
  }

  function saveCalendar(job) {
    const name = store.jobName(job).normalize('NFKD').toLowerCase().replace(/[^a-z\d]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'job';
    const saved = download(name + '.ics', store.toICS(job), 'text/calendar;charset=utf-8');
    shell.toast(saved ? 'Calendar file saved. Open it to add the event.' : 'This browser blocked the download.');
  }

  function nextForm(job, changing = false) {
    editing.next = changing;
    const { next } = job;
    const text = make('input', { type: 'text', id: 'job-next-text', value: next?.text ?? '', maxLength: limits.step, autocomplete: 'off' });
    const date = make('input', { type: 'date', id: 'job-next-date', value: next?.date ?? '' });
    const time = make('input', { type: 'time', id: 'job-next-time', value: next?.time ?? '' });
    const error = make('p', { className: 'evidence-note', id: 'job-next-error', role: 'alert' });
    // A half-typed step must survive a redraw caused by another tab.
    for (const input of [text, date, time]) input.addEventListener('input', () => { editing.next = true; error.textContent = ''; });
    const form = make('form', { className: 'next-form', noValidate: true },
      make('div', 'field', make('label', { htmlFor: 'job-next-text' }, 'What'), text),
      make('div', 'field', make('label', { htmlFor: 'job-next-date' }, 'Day'), date),
      make('div', 'field', make('label', { htmlFor: 'job-next-time' }, 'Time ', make('span', 'help', '(optional)')), time),
      make('div', 'actions', make('button', { type: 'submit', className: 'button primary' }, 'Set next step'),
        changing && button('Cancel', { className: 'button quiet', onClick: () => { editing.next = false; renderJob(); } })));
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (!text.value.trim() || time.value && !date.value) {
        error.textContent = text.value.trim() ? 'Pick a day for this time.' : 'Say what comes next, for example “Follow up”.';
        return (text.value.trim() ? date : text).focus();
      }
      editing.next = false;
      store.setNext(job.id, { text: text.value, date: date.value, time: time.value });
      shell.announce('Next step saved.');
      parts?.next.querySelector('button')?.focus({ preventScroll: true });
    });
    const ideas = store.suggestions(job.status).map(idea => button(idea.text, { className: 'idea', onClick: () => {
      editing.next = true;
      [text.value, date.value] = [idea.text, idea.date];
      (idea.date ? form.querySelector('[type="submit"]') : date).focus();
    } }));
    parts.next.replaceChildren(make('h2', { id: 'job-next-title', tabIndex: -1 }, next ? 'Change the next step' : 'What comes next?'),
      make('div', { className: 'ideas', role: 'group', 'aria-label': 'Suggestions' }, ideas), form, error);
  }

  // ---- Fit

  // What the saved plan and the public repositories say about a skill.
  function person() {
    const profile = plan.state.profile;
    if (!profile) return { plan: [], done: [], reposFor: () => [] };
    const repos = plan.snapshot()?.repos ?? [];
    const proof = plan.proofState();
    return {
      plan: plan.roleOf().skills, done: plan.state.progress[plan.planKey()] ?? [],
      reposFor: key => repos.filter(repo => plan.skillSignal(repo, key, proof)).map(repo => repo.name),
    };
  }

  const spanSolid = 'M0 6H100V64H93C93 37 75 20 50 20S7 37 7 64H0Z';
  const spanLines = 'M0 6H100M7 64C7 37 25 20 50 20S93 37 93 64';

  function fitSpan(skill) {
    const picture = svg('svg', { viewBox: '0 0 100 64', preserveAspectRatio: 'none', 'aria-hidden': 'true' });
    picture.append(svg('path', { d: spanSolid, class: 'fit-span-body' }), svg('path', { d: spanLines, class: 'fit-span-lines', 'vector-effect': 'non-scaling-stroke' }));
    const [repo] = skill.repos;
    // Without a plan or public work there is nothing to compare with.
    const text = plan.state.profile && { done: 'Done in your plan', plan: repo ? 'In your plan, seen in ' + repo : 'In your plan', repo: 'Seen in ' + repo, gap: 'Not covered' }[skill.state];
    return make('li', { className: 'fit-span', dataset: { state: skill.state, ...flag('seen', repo) } }, picture,
      make('strong', '', skill.name), text && make('span', '', text));
  }

  const andList = names => names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names.at(-1) : names[0];

  function fitSummary(fit) {
    const all = fit.required.length ? fit.required : fit.skills;
    const count = state => all.filter(item => item.state === state).length;
    const asks = 'It ' + (fit.required.length ? 'asks for ' : 'names ') + plural(all.length, 'skill') + ' SkillBridge has a guide for';
    if (!plan.state.profile) return asks + '.';
    const facts = [
      [count('done'), 'done'], [count('plan'), 'in your plan'], [count('repo'), 'seen in your public repositories'], [count('gap'), 'not covered'],
    ].filter(([number]) => number);
    return asks + ': ' + (facts.length === 1 && all.length > 1 ? 'all ' + facts[0][1] : andList(facts.map(([number, words]) => number + ' ' + words))) + '.';
  }

  const skillName = key => careerSkills[key][0];

  function renderFit(job) {
    if (!job.posting.trim()) {
      parts.fit.className = 'job-fit empty-state';
      parts.fit.replaceChildren(make('h2', '', 'See how you fit'),
        make('p', '', 'Add the posting text to see which skills it asks for and which of them you already cover.'),
        make('div', 'actions', button('Add the posting text', { onClick: () => { postingForm(job); byId('edit-posting').focus(); } })));
      return;
    }
    const fit = store.fitOf(job, { posting, skills: careerSkills }, person());
    parts.fit.className = 'job-fit fit';
    const group = (title, list) => list.length && [make('h3', '', title), make('ul', { className: 'spans', 'aria-label': title }, list.map(fitSpan))];
    // A posting without "required" or "nice to have" wording has one plain group.
    const sorted = fit.required.length || fit.nice.length;
    parts.fit.replaceChildren(make('h2', '', 'Your bridge to this job'),
      make('p', '', fit.skills.length ? fitSummary(fit) : 'This posting names no skill that SkillBridge has a guide for.'),
      ...[group('Asks for', fit.required), group('Nice to have', fit.nice), group(sorted ? 'Also mentioned' : 'Names', fit.mentioned)].filter(Boolean).flat(),
      fitFoot(job, fit));
  }

  function fitFoot(job, fit) {
    const foot = make('div', 'fit-foot');
    if (!plan.state.profile && fit.skills.length) {
      const [role] = posting.suggestRole(fit.skills.map(skill => skill.key), careerRoles);
      foot.append(make('p', '', 'You have no career plan yet, so there is nothing to compare this with. ' +
        (role ? 'The closest plan is ' + role.title + '. It shares ' + andList(role.matched.map(skillName)) + ' with this posting.' : '')),
      make('a', { className: 'button', href: '#/plan' }, 'Start a career plan'));
    } else if (fit.missing.length && plan.addSkills) {
      foot.append(button('Add ' + (fit.missing.length === 1 ? skillName(fit.missing[0]) : fit.missing.length + ' missing skills') + ' to my plan', {
        dataset: { focus: 'fit-add' }, onClick: () => addToPlan(fit.missing) }));
    }
    if (fit.others.length) {
      foot.append(make('p', '', 'Also named: ' + andList(fit.others.map(item => item.name)) + '. SkillBridge has no guide for ' + (fit.others.length === 1 ? 'this' : 'these') + '.'));
    }
    foot.append(make('p', 'fit-caveat', 'This is read from the wording of the posting. It can miss things, so read the posting too.'));
    return foot;
  }

  async function addToPlan(keys) {
    const before = plan.roleOf().skills;
    try {
      await plan.addSkills(keys);
    } catch {
      // The check below says what did and did not happen.
    }
    const added = keys.filter(key => plan.roleOf().skills.includes(key) && !before.includes(key));
    shell.toast(added.length ? 'Added ' + andList(added.map(skillName)) + ' to your plan.' : 'Your plan could not take these skills. Open it to change its skills.');
    if (mode === 'job') keepingFocus(renderJob);
  }

  // ---- Notes

  let notesTimer;
  const pendingNotes = { id: null, text: '' };

  function saveNotes() {
    clearTimeout(notesTimer);
    if (!pendingNotes.id) return;
    const { id, text } = pendingNotes;
    pendingNotes.id = null;
    quietly(() => store.update(id, { notes: text }));
  }

  function buildNotes() {
    const area = make('textarea', { id: 'job-notes', rows: 5, maxLength: limits.notes, dir: 'auto', placeholder: 'Who you spoke to, what they asked, what to mention next time' });
    area.addEventListener('input', () => {
      Object.assign(pendingNotes, { id: current, text: area.value });
      clearTimeout(notesTimer);
      notesTimer = setTimeout(saveNotes, 400);
    });
    area.addEventListener('blur', saveNotes);
    parts.notes.replaceChildren(make('h2', '', make('label', { htmlFor: 'job-notes' }, 'Notes')), area);
  }

  function renderNotes(job) {
    const area = byId('job-notes');
    if (pendingNotes.id === job.id || area.value === job.notes) return;
    // Another tab's text must not replace the line being typed here.
    if (document.activeElement !== area || !area.value) area.value = job.notes;
  }

  // ---- Posting text

  // Marks the first place each skill is named, so the reading can be checked.
  function markedPosting(job) {
    const ranges = [...posting.skillsIn(job.posting, careerSkills).filter(item => !job.notSkills.includes(item.key)), ...posting.otherTerms(job.posting, careerSkills)]
      .map(item => item.first).sort((a, b) => a.start - b.start);
    const text = make('div', { className: 'posting-text', dir: 'auto' });
    let from = 0;
    for (const { start, end } of ranges) {
      if (start < from) continue;
      text.append(job.posting.slice(from, start), make('mark', '', job.posting.slice(start, end)));
      from = end;
    }
    text.append(job.posting.slice(from));
    return text;
  }

  let postingOpen = false;

  function renderPosting(job) {
    parts.posting.hidden = !job.posting.trim();
    if (parts.posting.hidden) return;
    const details = make('details', { open: postingOpen },
      make('summary', '', make('h2', '', 'Posting text')),
      markedPosting(job),
      button('Edit the text or its skills', { icon: 'edit', onClick: () => { postingForm(job); byId('edit-posting').focus(); } }));
    details.addEventListener('toggle', () => { postingOpen = details.open; });
    parts.posting.replaceChildren(details);
  }

  function postingForm(job) {
    editing.posting = true;
    parts.posting.hidden = false;
    const notSkills = new Set(job.notSkills);
    const area = make('textarea', { id: 'edit-posting', rows: 14, value: job.posting, dir: 'auto', 'aria-describedby': 'edit-posting-note' });
    const note = make('p', { className: 'help', id: 'edit-posting-note', role: 'status' });
    const skills = make('div');
    const read = () => { note.textContent = lengthNote(area.value); skillSwitches(skills, area.value.slice(0, limits.posting), notSkills); };
    let timer;
    area.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(read, 250); });
    const close = () => { clearTimeout(timer); editing.posting = false; };
    const form = make('form', { className: 'posting-form', noValidate: true },
      make('h2', '', make('label', { htmlFor: 'edit-posting' }, 'Posting text')), area, note, skills,
      make('div', 'actions', make('button', { type: 'submit', className: 'button primary' }, 'Save posting'),
        button('Cancel', { className: 'button quiet', onClick: () => { close(); renderJob(); } })));
    form.addEventListener('submit', event => {
      event.preventDefault();
      close();
      store.update(job.id, { posting: area.value, notSkills: [...notSkills] });
      shell.announce('Posting saved.');
    });
    parts.posting.replaceChildren(form);
    read();
  }

  // ---- Details

  function renderDetails(job) {
    const mail = job.contactEmail && make('a', { href: 'mailto:' + encodeURI(job.contactEmail) }, job.contactEmail);
    const rows = [
      ['Work mode', job.workplace], ['Salary', job.salary], ['Experience', job.experience],
      ['Contact', (job.contactName || mail) && make('span', '', job.contactName, job.contactName && mail && make('br'), mail)],
    ].filter(([, value]) => value);
    parts.details.replaceChildren(
      make('div', 'panel-header', make('h2', '', 'Details'), button('Edit', { dataset: { focus: 'details-edit' }, 'aria-label': 'Edit details', onClick: () => detailsForm(job) })),
      make('dl', '', rows.map(([name, value]) => make('div', '', make('dt', '', name), make('dd', '', value)))),
      job.contactName || job.contactEmail ? '' : make('p', 'help', 'No contact yet. Add a name and an email address to have them at hand for a follow-up.'),
      job.url ? make('a', { className: 'button', href: job.url, target: '_blank', rel: 'noopener noreferrer' },
        icon('external'), 'Open the posting', make('span', 'visually-hidden', ' (opens in a new tab)')) : '');
  }

  function detailsForm(job) {
    editing.details = true;
    const holder = make('div', 'job-fields');
    const names = Object.keys(fields);
    const set = fieldSet(holder, 'edit', names, job);
    const form = make('form', { noValidate: true }, make('h2', '', 'Edit details'), holder,
      make('div', 'actions', make('button', { type: 'submit', className: 'button primary' }, 'Save details'),
        button('Cancel', { className: 'button quiet', onClick: () => done() })));
    const done = () => {
      editing.details = false;
      renderJob();
      parts?.details.querySelector('button')?.focus({ preventScroll: true });
    };
    form.addEventListener('submit', event => {
      event.preventDefault();
      const values = set.read();
      if (!values) return;
      // Only what changed here, so another tab's edits to other fields stay.
      const changed = Object.fromEntries(Object.entries(values).filter(([name, value]) => value !== job[name]));
      editing.details = false;
      if (Object.keys(changed).length) store.update(job.id, changed);
      shell.announce('Details saved.');
      done();
    });
    parts.details.replaceChildren(form);
    set.items.title.input.focus();
  }

  // ---- History

  function historyItem(job, entry, index) {
    const label = entry.done ?? (entry.outcome ? outcomes[entry.outcome] : statuses[entry.status]);
    const item = make('li', { dataset: { kind: entry.done ? 'step' : 'stage' } }, make('span', '', label));
    if (!editing.history) {
      item.append(make('time', { dateTime: entry.at }, dayText(entry.at)));
      return item;
    }
    const day = make('input', { type: 'date', value: entry.at, max: store.today(), 'aria-label': 'Day of “' + label + '”', dataset: { focus: 'log-' + index } });
    day.addEventListener('change', () => { if (store.isDay(day.value)) quietly(() => store.setLogDate(job.id, index, day.value)); });
    item.append(day, store.canRemoveLog(job, index) ? make('button', { type: 'button', className: 'icon-button', 'aria-label': 'Remove “' + label + '” from the history' }, icon('close')) : make('span', 'no-remove'));
    item.querySelector('button')?.addEventListener('click', () => {
      const before = store.get(job.id);
      store.removeLog(job.id, index);
      shell.toast('Removed “' + label + '”.', { action: 'Undo', onAction: () => store.restore([before]) });
    });
    return item;
  }

  function renderHistory(job) {
    const items = job.log.map((entry, index) => historyItem(job, entry, index)).reverse();
    if (job.next && job.status !== 'closed') {
      items.unshift(make('li', { dataset: { kind: 'ahead' } }, make('span', '', job.next.text), make('span', 'when', job.next.date ? dayText(job.next.date) : 'No date')));
    }
    parts.history.replaceChildren(
      make('div', 'panel-header', make('h2', '', 'History'), button(editing.history ? 'Finish' : 'Edit', { 'aria-label': editing.history ? 'Finish editing the history' : 'Edit the history',
        dataset: { focus: 'history-edit' }, onClick: () => { editing.history = !editing.history; keepingFocus(renderJob); } })),
      make('ol', { className: 'history', dataset: flag('editing', editing.history) }, items));
  }

  // ---- Spreadsheet files ---------------------------------------------------------------------

  const maxFileBytes = 5000000;

  // Excel may save UTF-16 or an old Windows encoding instead of UTF-8.
  async function readText(file) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      return new TextDecoder('windows-1252').decode(bytes);
    }
  }

  let importing;

  async function chooseFile() {
    const [file] = byId('jobs-file').files;
    byId('jobs-file').value = '';
    if (!file) return;
    let text = null;
    if (file.size <= maxFileBytes) text = await readText(file).catch(() => null);
    importing = { name: file.name, text };
    showImport(text === null ? { error: file.size > maxFileBytes ? 'This file is over 5 MB. Export only the jobs sheet and try again.' : 'This file could not be read.' } : store.readCSV(text));
    byId('jobs-import-dialog').showModal();
  }

  function showImport(result) {
    importing.jobs = result.jobs ?? [];
    const { jobs } = importing;
    const confirm = byId('jobs-import-confirm');
    confirm.hidden = !jobs.length;
    confirm.textContent = 'Import ' + plural(jobs.length, 'job');
    const body = byId('jobs-import-body');
    if (result.error) return body.replaceChildren(make('p', 'evidence-note', result.error));
    const notes = [
      result.duplicates && plural(result.duplicates, 'row') + ' already on your list ' + (result.duplicates === 1 ? 'is' : 'are') + ' left out.',
      result.empty && plural(result.empty, 'row') + ' without a title or company ' + (result.empty === 1 ? 'is' : 'are') + ' left out.',
      result.tooMany && plural(result.tooMany, 'row') + ' would go past the limit of ' + store.maxJobs + ' jobs.',
      result.unknown.length && 'Not a known stage, so saved as “Saved”: ' + result.unknown.join(', ') + '.',
      result.ignored.length && 'Columns that are not imported: ' + result.ignored.join(', ') + '.',
    ].filter(Boolean);
    const preview = jobs.slice(0, 5).map(job => make('li', '', make('span', '', store.jobName(job)), make('span', 'help', stageText(job) + ' ' + dayText(store.since(job)))));
    if (jobs.length > 5) preview.push(make('li', 'help', 'and ' + (jobs.length - 5) + ' more'));
    body.replaceChildren(
      make('p', '', jobs.length ? 'Found ' + plural(jobs.length, 'job') + ' in ' + importing.name + '.' : 'There is nothing new to import from ' + importing.name + '.'),
      jobs.length ? make('ul', 'import-preview', preview) : '',
      result.dates.known ? '' : dateOrder(result.dates.dayFirst),
      notes.length ? make('ul', 'import-notes', notes.map(note => make('li', '', note))) : '');
  }

  function dateOrder(dayFirst) {
    const select = make('select', { id: 'import-dates' }, make('option', { value: 'day', selected: dayFirst }, 'Day first: 3 April'),
      make('option', { value: 'month', selected: !dayFirst }, 'Month first: 4 March'));
    select.addEventListener('change', () => {
      showImport({ ...store.readCSV(importing.text, { dayFirst: select.value === 'day' }) });
      byId('import-dates')?.focus();
    });
    return make('div', 'field', make('label', { htmlFor: 'import-dates' }, 'How should 03/04/2026 be read?'), select);
  }

  function finishImport() {
    const dialog = byId('jobs-import-dialog');
    if (dialog.returnValue === 'import' && importing?.jobs.length) {
      const ids = store.importJobs(importing.jobs);
      shell.toast('Imported ' + plural(ids.length, 'job') + '.', { action: 'Undo', onAction: () => store.remove(ids) });
    }
    dialog.returnValue = '';
    importing = null;
  }

  function exportFile() {
    const saved = download('skillbridge-jobs-' + store.today() + '.csv', store.toCSV(), 'text/csv;charset=utf-8');
    shell.toast(saved ? 'Exported ' + plural(store.jobs.length, 'job') + ' as a CSV file.' : 'This browser blocked the download.');
  }

  // ---- Which part is on screen ------------------------------------------------------------------

  function renderMessage() {
    byId('jobs-message').textContent = store.message;
    byId('jobs-message').hidden = !store.message;
  }

  function render() {
    shownDay = store.today();
    const empty = !store.jobs.length;
    const adding = mode === 'add' || mode === 'list' && empty;
    byId('jobs-list').hidden = mode !== 'list' || empty;
    byId('job-add').hidden = !adding;
    byId('job-page').hidden = mode !== 'job';
    byId('jobs-files').hidden = mode !== 'list';
    byId('jobs-export').hidden = empty;
    byId('jobs-files-note').textContent = empty ? 'Do you keep your applications in a spreadsheet? Bring them along.' : 'Move your list from or to a spreadsheet.';
    byId('jobs-add').hidden = mode !== 'list' || empty;
    byId('jobs-back').hidden = mode === 'list' || empty;
    renderMessage();
    byId('job-add-intro').hidden = mode === 'add' && !empty;
    byId('job-add-cancel').hidden = empty;
    byId('job-sample').hidden = store.jobs.some(job => job.sample);
    if (mode === 'job') renderJob();
    else if (mode === 'list' && !empty) renderList();
  }

  function enter({ tab, focus }) {
    const from = { mode, current };
    if (from.mode === 'list') listScroll = window.scrollY;
    saveNotes();
    mode = tab === 'list' || tab === 'add' ? tab : 'job';
    current = mode === 'job' ? tab : null;
    const moved = mode !== from.mode || current !== from.current;
    if (moved) {
      parts = null;
      postingOpen = false;
      if (mode === 'list') filter.keep.clear();
    }
    if (mode === 'add') {
      byId('workspace-heading').textContent = 'Add a job';
      byId('workspace-description').textContent = 'Paste the posting and check what was read from it. Or type a title and a company and save.';
      document.title = 'Add a job · SkillBridge';
    }
    render();
    if (!focus) return;
    const row = moved && mode === 'list' && from.current && byId('jobs-list').querySelector('[data-focus="job-' + from.current + '"]');
    if (row) {
      // Back from a job: the same place in the list, on the same row.
      window.scrollTo(0, listScroll);
      row.focus({ preventScroll: true });
      return;
    }
    if (moved) window.scrollTo(0, 0);
    byId('workspace-heading').focus({ preventScroll: true });
  }

  let onScreen = false;
  window.addEventListener('skillbridge:view', event => {
    const { path } = event.detail;
    if (path === 'jobs') {
      onScreen = true;
      enter(event.detail);
    } else {
      if (onScreen) saveNotes();
      onScreen = false;
      byId('jobs-back').hidden = byId('jobs-add').hidden = true;
    }
  });
  window.addEventListener('skillbridge:jobs-change', () => { if (onScreen && !quiet) keepingFocus(render); });
  plan.subscribe(() => { if (onScreen && mode === 'job') keepingFocus(render); });
  window.addEventListener('pagehide', saveNotes);
  // "Today" moves on while a tab stays open overnight.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) saveNotes();
    else if (onScreen && shownDay !== store.today()) keepingFocus(render);
  });

  byId('jobs-sort').append(make('option', { value: 'next' }, 'Next step date'), make('option', { value: 'newest' }, 'Newest'));
  resetAdd();
  let readTimer;
  byId('job-posting').addEventListener('input', () => { clearTimeout(readTimer); readTimer = setTimeout(readPosting, 250); });
  byId('job-fields').addEventListener('input', checkDuplicate);
  byId('job-add').addEventListener('submit', event => { clearTimeout(readTimer); saveNew(event); });
  byId('job-sample').addEventListener('click', () => {
    byId('job-posting').value = store.samplePosting;
    readPosting();
    byId('job-title').focus({ preventScroll: true });
    byId('job-fields').scrollIntoView({ block: 'nearest' });
  });
  byId('needs-more').addEventListener('click', () => { allNeeds = true; renderNeeds(); byId('needs-list').children[shortNeeds]?.querySelector('a').focus(); });
  byId('jobs-query').addEventListener('input', event => { filter.query = event.target.value.trim(); renderList(); });
  byId('jobs-sort').addEventListener('change', event => { filter.sort = event.target.value; renderList(); });
  byId('jobs-import').addEventListener('click', () => byId('jobs-file').click());
  byId('jobs-file').addEventListener('change', chooseFile);
  byId('jobs-export').addEventListener('click', exportFile);
  byId('jobs-import-dialog').addEventListener('close', finishImport);
})();
