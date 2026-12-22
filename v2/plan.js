'use strict';

// The saved career plan: the bridge with the next step, the milestones and the
// calendar file. Setup lives in plan-setup.js, GitHub evidence in plan-evidence.js.
(() => {
  const { byId, make, externalLink, icon, button, download } = window.SkillBridgeDom;
  const store = window.SkillBridgeStore;
  const model = window.SkillBridgePlan;
  const setup = window.SkillBridgePlanSetup;
  const bridge = window.SkillBridgeBridge;
  const shell = window.SkillBridgeShell;
  const { duration, formatDay, formatRange } = model;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const kinds = [['docs', 'Read'], ['course', 'Take a course'], ['practice', 'Practise']];

  const items = new Map();
  // Milestones the person opened or closed. Until then the next one is open.
  let opened = null;
  let arranging = false;
  let plan = null;

  const plural = (count, one, many = one + 's') => count + ' ' + (count === 1 ? one : many);
  const spanOf = entry => ({ state: entry.done ? 'built' : entry.matches.length ? 'evidence' : 'gap', progress: entry.progress, next: entry.next });
  const isOpen = key => opened ? opened.has(key) : plan.next?.key === key;

  function setOpen(key, open) {
    opened ??= new Set(plan.next ? [plan.next.key] : []);
    if (open) opened.add(key);
    else opened.delete(key);
  }

  // ---- One milestone --------------------------------------------------------

  function stepRow(key, step) {
    const box = make('input', { type: 'checkbox', id: 'step-' + key + '-' + step.id });
    box.addEventListener('change', async () => {
      const { checked } = box;
      await store.savePlan((current, id) => {
        const steps = current.steps[id] ??= {};
        const ticked = new Set(steps[key]);
        if (checked) ticked.add(step.id);
        else ticked.delete(step.id);
        steps[key] = [...ticked];
      });
      store.changed();
    });
    return { box, node: make('label', 'step', box, make('span', '', step.text), make('span', 'step-time', duration(step.hours))) };
  }

  function resourceGroups(key) {
    const resources = model.resourcesFor(key);
    return kinds.map(([kind, title]) => [title, resources.filter(entry => entry.kind === kind)]).filter(([, list]) => list.length)
      .map(([title, list]) => make('div', '', make('h4', '', title), make('ul', '', list.map(({ title: name, source, url }) =>
        make('li', '', externalLink(name, url), source && make('span', '', source))))));
  }

  function proofField(key, name) {
    const id = 'proof-' + key;
    const input = make('input', { type: 'url', id, inputMode: 'url', maxLength: 500, autocomplete: 'off', placeholder: 'https://github.com/…',
      'aria-describedby': id + '-note' });
    input.setAttribute('list', 'proof-options');
    const note = make('p', { className: 'help', id: id + '-note' });
    const help = 'A repository, pull request, live page or write-up.';
    note.textContent = help;
    input.addEventListener('input', () => {
      input.removeAttribute('aria-invalid');
      note.className = 'help';
      note.textContent = help;
    });
    input.addEventListener('change', async () => {
      const typed = input.value.trim();
      // People paste addresses without the scheme.
      const link = typed && store.cleanLink(/^[a-z][a-z\d+.-]*:/i.test(typed) ? typed : 'https://' + typed);
      if (typed && (!link || !/^[^/]+\.[^/]+$/.test(new URL(link).host))) {
        input.setAttribute('aria-invalid', 'true');
        note.className = 'field-error';
        note.textContent = 'This is not saved. Use a web address that starts with https://.';
        return;
      }
      input.value = link;
      await store.savePlan((current, planId) => {
        const proofs = current.proofs[planId] ??= {};
        if (link) proofs[key] = link;
        else delete proofs[key];
      });
      store.changed();
      shell.announce(link ? 'Proof link saved for ' + name : 'Proof link removed for ' + name);
    });
    const open = make('div', 'proof-open');
    return { input, open, node: make('div', 'proof-field', make('label', { htmlFor: id }, 'Link to my proof'), input, note, open) };
  }

  function notesField(key, name) {
    const input = make('textarea', { rows: 3, maxLength: store.maxNote, id: 'notes-' + key });
    input.addEventListener('input', () => {
      const { value } = input;
      store.savePlan((current, id) => {
        const notes = current.nextSteps[id] ??= {};
        if (value) notes[key] = value;
        else delete notes[key];
      });
    });
    return { input, node: make('div', '', make('label', { htmlFor: input.id }, 'Notes for ' + name), input) };
  }

  function proofSource(repo, signal, facts) {
    const base = 'https://github.com/' + store.state.profile.username + '/' + encodeURIComponent(repo);
    const encodePath = value => value.split('/').map(encodeURIComponent).join('/');
    if (signal.kind === 'file') return externalLink(signal.detail, base + (signal.type === 'dir' ? '/tree/HEAD/' : '/blob/HEAD/') + encodePath(signal.path));
    if (signal.kind === 'readme' && facts.readmePath) {
      return externalLink('README mentions “' + signal.detail + '”', base + '/blob/HEAD/' + encodePath(facts.readmePath));
    }
    if (signal.kind === 'language') return externalLink(signal.detail + ' files', base);
    return document.createTextNode(signal.detail ?? '');
  }

  // What public repositories show for this skill. Says nothing until GitHub was asked.
  function evidenceNodes({ key, matches, proof }) {
    if (!store.snapshot()) return [];
    const { username } = store.state.profile;
    const nodes = [make('h4', '', 'In your public repositories')];
    if (matches.length) {
      nodes.push(make('ul', 'evidence-sources', matches.slice(0, 4).map(({ repo, signal }) =>
        make('li', '', externalLink(repo.name, repoLink(username, repo)), make('span', '', signal.replace(' · ', ': '))))));
      if (matches.length > 4) nodes.push(make('p', 'help', 'And ' + (matches.length - 4) + ' more.'));
    } else nodes.push(make('p', '', 'Nothing seen for this skill yet.'));
    const checks = store.proofState();
    if (!checks) return nodes;
    const signals = proof?.signals ?? (proofChecks[key] ?? []).map(([label]) => ({ label, found: false }));
    nodes.push(make('div', { className: 'proof-check', dataset: { status: proof?.status ?? 'none' } },
      make('p', '', window.SkillBridgeExports.proofSummary(proof, checks)),
      make('ul', '', signals.map(signal => make('li', { dataset: { found: String(signal.found) } }, icon(signal.found ? 'check' : 'close'),
        make('span', '', make('span', 'visually-hidden', signal.found ? 'Found: ' : 'Missing: '), signal.label,
          signal.found && make('span', 'proof-source', proofSource(proof.repo, signal, proof.facts))))))));
    return nodes;
  }

  function createItem(entry) {
    const { key, name } = entry;
    const mark = bridge.arch(spanOf(entry));
    const toggle = make('button', { type: 'button', className: 'span-toggle', id: 'toggle-' + key, 'aria-expanded': 'false', 'aria-controls': 'body-' + key }, name);
    toggle.addEventListener('click', () => {
      setOpen(key, !isOpen(key));
      paint();
    });
    const meta = make('p', 'span-meta');
    const up = button('', { icon: 'up', className: 'icon-button', 'aria-label': 'Move ' + name + ' up', onClick: () => move(key, -1) });
    const down = button('', { icon: 'down', className: 'icon-button', 'aria-label': 'Move ' + name + ' down', onClick: () => move(key, 1) });
    const remove = button('', { icon: 'trash', className: 'icon-button', 'aria-label': 'Remove ' + name + ' from this plan', onClick: () => removeSkill(key) });
    const tools = make('div', 'span-tools', up, down, remove);
    const steps = entry.steps.map(step => stepRow(key, step));
    const evidence = make('div', 'span-evidence');
    const proof = proofField(key, name);
    const notes = notesField(key, name);
    const complete = button('', { onClick: () => setDone(key, !store.state.progress[store.planKey()]?.includes(key)) });
    const ready = make('p', 'help');
    const body = make('div', { className: 'span-body', id: 'body-' + key, hidden: true },
      make('p', 'span-why', entry.why),
      steps.length && make('fieldset', 'steps', make('legend', '', 'Steps'), steps.map(step => step.node)),
      make('div', 'span-goal', make('div', '', make('h4', '', 'Build this'), make('p', '', entry.task)),
        make('div', '', make('h4', '', 'Done when you can prove it'), make('p', '', entry.check))),
      make('div', 'span-resources', resourceGroups(key)),
      evidence,
      make('div', 'span-fields', proof.node, notes.node),
      make('div', 'span-actions', complete, ready));
    const node = make('li', { className: 'span', id: 'milestone-' + key },
      make('div', 'span-head', mark, make('div', 'span-title', make('h3', '', toggle), meta), tools, icon('chevron', 'span-chevron')), body);
    let seen = '';

    function update(current) {
      const open = !arranging && isOpen(key);
      node.dataset.state = current.done ? 'built' : 'open';
      node.toggleAttribute('data-next', current.next);
      bridge.paint(mark, spanOf(current));
      toggle.setAttribute('aria-expanded', String(open));
      body.hidden = !open;
      const ticked = current.steps.filter(step => step.ticked).length;
      meta.replaceChildren(...(current.done
        ? [current.finishedOn ? 'Built on ' + formatDay(current.finishedOn) : 'Built', current.proofLink && 'Proof linked']
        : [current.next && 'Next up', formatRange(current.start, current.end), duration(current.hoursLeft) + (ticked ? ' left' : ''),
          ticked && ticked + ' of ' + current.steps.length + ' steps done'])
        .filter(Boolean).map(text => make('span', '', text)));
      const place = plan.open.findIndex(other => other.key === key);
      tools.hidden = !arranging;
      up.hidden = down.hidden = current.done;
      up.disabled = place < 1;
      down.disabled = place < 0 || place === plan.open.length - 1;
      remove.disabled = plan.milestones.length < 2;
      steps.forEach((step, index) => { step.box.checked = current.steps[index].ticked; });
      // Never overwrite a field while someone is typing in it.
      if (document.activeElement !== proof.input && !proof.input.hasAttribute('aria-invalid')) proof.input.value = current.proofLink;
      if (document.activeElement !== notes.input) notes.input.value = current.note;
      proof.open.replaceChildren(...(current.proofLink ? [externalLink('Open the proof for ' + name, current.proofLink)] : []));
      complete.textContent = (current.done ? 'Reopen ' : 'Mark ') + name + (current.done ? '' : ' complete');
      const allTicked = ticked === current.steps.length;
      complete.classList.toggle('primary', !current.done && allTicked);
      ready.textContent = !current.done && allTicked && ticked ? 'Every step is ticked. Can you show the proof?' : '';
      const signature = JSON.stringify([current.matches, current.proof?.signals, current.proof?.repo, store.proofState()?.checkedAt]) + Boolean(store.snapshot());
      if (signature !== seen) evidence.replaceChildren(...evidenceNodes(current));
      seen = signature;
    }
    return { node, toggle, update, tools: { up, down, remove } };
  }

  // Keeps the nodes that are already right where they are, so focus and typed
  // text survive a change made in another tab.
  function place(list, entries) {
    entries.forEach(({ key }, index) => {
      const { node } = items.get(key);
      if (list.children[index] !== node) list.insertBefore(node, list.children[index] ?? null);
    });
    while (list.children.length > entries.length) list.lastChild.remove();
  }

  // ---- The list -------------------------------------------------------------

  async function setDone(key, done) {
    const { name } = plan.milestones.find(entry => entry.key === key);
    const before = opened && new Set(opened);
    const written = await store.savePlan((current, id) => {
      const finished = (current.progress[id] ?? []).filter(entry => entry !== key);
      const days = current.finished[id] ??= {};
      current.progress[id] = done ? [...finished, key] : finished;
      if (done) days[key] = window.SkillBridgeSchedule.today();
      else delete days[key];
    });
    if (!written) return;
    opened = done ? null : new Set([key]);
    store.changed();
    if (!done) {
      focusMilestone(key);
      return;
    }
    const target = plan.next ? items.get(plan.next.key).toggle : byId('bridge-title');
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'nearest' });
    shell.toast(name + ' is built', { action: 'Undo', onAction: async () => {
      await setDone(key, false);
      opened = before;
      paint();
    } });
  }

  async function move(key, step) {
    const keys = plan.open.map(entry => entry.key);
    const from = keys.indexOf(key);
    const to = from + step;
    if (from < 0 || to < 0 || to >= keys.length) return;
    keys.splice(to, 0, ...keys.splice(from, 1));
    await store.savePlan((current, id) => { current.order[id] = keys; });
    store.changed();
    const { up, down } = items.get(key).tools;
    const used = step < 0 ? up : down;
    (used.disabled ? (step < 0 ? down : up) : used).focus();
    shell.announce(careerSkills[key][0] + ' is now ' + (to + 1) + ' of ' + keys.length);
  }

  async function removeSkill(key) {
    const keys = plan.milestones.map(entry => entry.key);
    if (!await store.removeSkill(key)) return;
    const near = keys[keys.indexOf(key) + 1] ?? keys[keys.indexOf(key) - 1];
    items.get(near)?.tools.remove.focus();
    shell.toast(careerSkills[key][0] + ' removed from this plan', { action: 'Undo', onAction: () => store.addSkills([key]) });
  }

  function focusMilestone(key) {
    const { node, toggle } = items.get(key);
    node.scrollIntoView({ block: 'start', behavior: calm.matches ? 'auto' : 'smooth' });
    toggle.focus({ preventScroll: true });
  }

  function openMilestone(key) {
    arranging = false;
    setOpen(key, true);
    paint();
    focusMilestone(key);
  }

  byId('arrange').addEventListener('click', () => {
    arranging = !arranging;
    paint();
  });

  const addDialog = byId('add-skill-dialog');
  let picker;
  byId('add-skill').addEventListener('click', () => {
    const room = store.maxSkills - plan.milestones.length;
    byId('add-skill-text').textContent = room > 0
      ? 'They go to the end of the list. A plan holds up to ' + store.maxSkills + ' skills.'
      : 'This plan already holds ' + store.maxSkills + ' skills. Remove one to make room.';
    byId('add-skill-options').hidden = room <= 0;
    byId('add-skill-confirm').disabled = true;
    picker = setup.skillPicker(byId('add-skill-options'), {
      omit: plan.milestones.map(entry => entry.key), max: Math.max(0, room),
      onChange: keys => { byId('add-skill-confirm').disabled = !keys.length; },
    });
    addDialog.returnValue = '';
    addDialog.showModal();
    if (room > 0) picker.focus();
  });
  addDialog.addEventListener('close', async () => {
    if (addDialog.returnValue !== 'add') return;
    const added = await store.addSkills(picker.value);
    if (!added.length) return;
    shell.toast(setup.joinNames(added) + ' added');
    items.get(added[0])?.node.scrollIntoView({ block: 'nearest' });
  });

  // ---- The bridge and what to do now -----------------------------------------

  function nextAction() {
    const { next } = plan;
    if (!next) {
      return { title: 'What to do with a finished bridge', text: 'Put the projects behind these skills in your portfolio, then practise talking about them.',
        actions: [make('a', { className: 'button signal', href: '#/portfolio' }, 'Open your portfolio'),
          make('a', { className: 'button on-deep', href: '#/interview' }, 'Practise interview answers')] };
    }
    const index = next.steps.findIndex(step => !step.ticked);
    const started = next.steps.some(step => step.ticked);
    const go = (label, id) => button(label, { className: 'button signal', id: 'continue-plan', onClick: () => {
      openMilestone(next.key);
      byId(id)?.focus({ preventScroll: true });
    } });
    if (index < 0) {
      return { title: 'Next: finish ' + next.name, text: 'Every step is ticked. ' + next.check, actions: [go('Finish ' + next.name, 'proof-' + next.key)] };
    }
    return { title: 'Next: ' + next.name + ', step ' + (index + 1) + ' of ' + next.steps.length, text: next.steps[index].text,
      actions: [go((started ? 'Continue ' : 'Start ') + next.name, 'step-' + next.key + '-' + next.steps[index].id)] };
  }

  function renderBridge() {
    const { role, milestones, built, next, week, profile } = plan;
    byId('bridge-title').textContent = next ? 'Your bridge to ' + role.title : 'Your bridge to ' + role.title + ' stands';
    byId('plan-progress').textContent = built.length + ' of ' + plural(milestones.length, 'milestone') + ' built.';
    byId('plan-finish').textContent = next
      ? 'At ' + plural(profile.hours, 'hour') + ' a week you would finish around ' + formatDay(plan.end) + '.'
      : 'You marked every one of them complete.';
    bridge.render(byId('bridge'), milestones.map(entry => ({ key: entry.key, label: entry.name, ...spanOf(entry) })),
      { label: 'Skills for ' + role.title, onSelect: openMilestone });

    // The button stays the same element, and keeps the focus, until the step changes.
    const { title, text, actions } = nextAction();
    const wording = JSON.stringify([title, text, actions[0].textContent]);
    if (byId('next-actions').dataset.wording !== wording) {
      byId('next-actions').dataset.wording = wording;
      byId('next-title').textContent = title;
      byId('next-text').textContent = text;
      byId('next-actions').replaceChildren(...actions);
    }
    byId('bridge-week').hidden = !next;
    byId('week-title').textContent = plan.startsLater ? 'Your first week' : 'This week';
    byId('week-range').textContent = formatRange(week.start, week.end);
    byId('week-list').replaceChildren(...week.items.map(item => make('li', '', make('span', '', item.title), make('span', '', duration(item.hours)))));
  }

  function renderFacts() {
    const { profile } = plan;
    const facts = [
      [profile.goal && 'Goal: ' + profile.goal, 'plan-goal'],
      [plural(profile.hours, 'hour') + ' a week'],
      [profile.start && (plan.startsLater ? 'Starts ' : 'Started ') + formatDay(profile.start)],
      [profile.username && '@' + profile.username],
    ];
    const example = profile.username === 'mdn';
    byId('plan-facts').replaceChildren(...facts.filter(([text]) => text).map(([text, id]) => make('li', { id }, text)));
    byId('edit-plan').hidden = example;
    if (!example) byId('make-own')?.remove();
    else if (!byId('make-own')) byId('edit-plan').after(button('Make this plan mine', { id: 'make-own', onClick: () => setup.edit({ own: true }) }));
  }

  // On a phone the panels stack. What to do on GitHub comes before the milestones
  // while it is still open, and after them once the evidence is in. The panel that
  // holds the focus stays put.
  function stackPanels() {
    const evidence = byId('evidence-panel');
    const list = byId('milestone-panel');
    const [first, second] = evidence.dataset.state === 'ready' ? [list, evidence] : [evidence, list];
    if (first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING) return;
    if (second.contains(document.activeElement)) second.before(first);
    else first.after(second);
  }

  // Updates everything on screen from the saved state.
  function paint() {
    plan = model.current();
    if (!plan) {
      items.clear();
      for (const id of ['bridge', 'milestones', 'milestones-built', 'plan-facts']) byId(id).replaceChildren();
      opened = null;
      arranging = false;
      return;
    }
    for (const entry of plan.milestones) if (!items.has(entry.key)) items.set(entry.key, createItem(entry));
    renderFacts();
    renderBridge();
    place(byId('milestones'), plan.open);
    place(byId('milestones-built'), plan.built);
    for (const entry of plan.milestones) items.get(entry.key).update(entry);
    byId('milestones').hidden = !plan.open.length;
    byId('built').hidden = !plan.built.length;
    if (arranging || !plan.open.length || plan.built.some(entry => opened?.has(entry.key))) byId('built').open = true;
    byId('built-summary').textContent = plural(plan.built.length, 'milestone') + ' built';
    byId('arrange').textContent = arranging ? 'Done' : 'Edit list';
    byId('plan-calendar').disabled = !plan.open.length;
    const repos = store.snapshot()?.repos ?? [];
    stackPanels();
    byId('proof-options').replaceChildren(...repos.map(repo => make('option', { value: repoLink(plan.profile.username, repo) })));
  }

  byId('plan-calendar').addEventListener('click', () => {
    store.sync();
    const file = model.calendar();
    if (!file) return;
    const saved = download('skillbridge-plan.ics', file.text, 'text/calendar;charset=utf-8');
    byId('plan-export-status').textContent = saved
      ? 'Open skillbridge-plan.ics to put ' + plural(file.count, 'milestone') + ' in your calendar. Open a newer file later to move them.'
      : 'The calendar file could not be downloaded. Try again.';
  });

  let planId = '';
  function render(change = {}) {
    const id = store.state.profile ? store.planKey() : '';
    if (change.cleared || id !== planId) {
      opened = null;
      arranging = false;
    }
    planId = id;
    paint();
  }

  // The dates start from today, which moves on while a tab stays open.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) paint(); });
  store.onMessage(text => { byId('storage-status').textContent = text; });
  store.subscribe(change => {
    byId('storage-status').textContent = store.message;
    render(change);
  });
  byId('storage-status').textContent = store.message;
  render();
})();
