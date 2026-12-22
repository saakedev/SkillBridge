'use strict';

// The résumé builder: editor on one side, the printed page on the other. The
// model, checks and file formats live in resume-model.js, the sheets of paper
// in resume-paper.js.
//
// A place in the résumé is written as "basics", "summary" or "experience:role-1",
// and one field of it as "experience:role-1.bullets.2".
(() => {
  const { byId, make, icon, button, download } = window.SkillBridgeDom;
  const resume = window.SkillBridgeResume;
  const shell = window.SkillBridgeShell;
  const view = byId('resume-view');
  const list = byId('resume-sections');
  const paper = window.SkillBridgeResumePaper.create(byId('resume-paper'), view);
  // The same widths as in resume.css: both sides fit next to each other.
  const wide = window.matchMedia('(min-width: 72rem), (min-width: 54rem) and (max-width: 64rem)');

  const words = {
    basics: { title: 'Contact' },
    summary: { title: 'Summary', add: 'Add a summary' },
    experience: { title: 'Experience', add: 'Add role', one: 'role', many: 'roles', blank: 'New role' },
    projects: { title: 'Projects', add: 'Add project', one: 'project', many: 'projects', blank: 'New project' },
    education: { title: 'Education', add: 'Add education', one: 'education entry', many: 'education entries', blank: 'New education entry' },
    skills: { title: 'Skills', add: 'Add skill group', one: 'skill group', many: 'skill groups', blank: 'New skill group' },
    extras: { title: 'Other sections', add: 'Add section', one: 'section', many: 'other sections', blank: 'New section' },
  };
  // Shown on the sheet while the résumé is empty. It says what goes where.
  const example = {
    basics: { name: 'Your name', headline: 'The role you are applying for', email: 'you@example.com', phone: 'Phone number', location: 'City, country',
      links: [{ label: 'GitHub', url: 'https://github.com/you' }] },
    summary: 'Two or three sentences: what you do, what you do well and what you are looking for next.',
    experience: [{ title: 'Job title', company: 'Company', location: 'City', start: 'Start', end: 'End', bullets: [
      'What you built or ran, and what you used to do it.', 'What changed because of it. Give a number if you know a true one.',
      'Something you did with other people, and your part in it.'] }],
    projects: [{ name: 'Project name', tech: 'Languages and tools', bullets: [
      'What it does and who it is for.', 'The part you built yourself, and one decision you can explain.'] }],
    education: [{ degree: 'Course or degree', school: 'School or university', end: 'Year' }],
    skills: [{ group: 'Languages', items: ['Only what you could answer questions about'] }, { group: 'Tools', items: ['Frameworks, databases and anything else you use'] }],
  };

  let model = resume.blank();
  // What this browser had saved when this tab last looked.
  let base = resume.blank();
  let started = false;
  let place = '';
  let tab = 'edit';
  let arranging = false;
  let picking = false;
  let imported = null;
  // 'ready', 'blocked' (nothing can be saved) or 'unreadable' (don't overwrite it).
  let storage = 'ready';
  let dirty = false;
  let held = null;
  let saveTimer;
  let drawTimer;
  let composing = false;

  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const count = (number, one, many) => number + ' ' + (number === 1 ? one : many);
  const shorten = (text, max = 60) => text.length > max ? text.slice(0, max).trimEnd() + '…' : text;
  const hasLines = section => section === 'experience' || section === 'projects';

  // ---- Reading and writing the model -----------------------------------------

  function itemAt(target) {
    const [section, id] = target.split(':');
    return id ? model[section].find(item => item.id === id) : model[section];
  }

  // "experience:role-1.bullets.2" -> the array and 2.
  function locate(path) {
    const [target, ...keys] = path.split('.');
    if (!keys.length) return [model, target];
    let holder = itemAt(target);
    while (keys.length > 1) holder = holder?.[keys.shift()];
    return holder ? [holder, keys[0]] : null;
  }

  function changed() {
    dirty = true;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 400);
    clearTimeout(drawTimer);
    drawTimer = setTimeout(draw, 60);
  }

  // A larger change: everything on screen is drawn again.
  function restructure() {
    changed();
    render();
  }

  // Undo keeps whatever was typed after the change it takes back.
  function withUndo(message, change) {
    const before = resume.normalise(model);
    change();
    const after = resume.normalise(model);
    restructure();
    shell.toast(message, { action: 'Undo', onAction: () => {
      model = resume.merge(after, model, before);
      started ||= !resume.isEmpty(model);
      restructure();
      shell.announce('Undone.');
    } });
  }

  // ---- Saving, and staying in step with other tabs ------------------------------

  function setSaved(text, tone = '') {
    byId('resume-saved').replaceChildren(...[tone === 'ok' && icon('check'), text].filter(Boolean));
    byId('resume-saved').dataset.tone = tone;
  }

  function save() {
    clearTimeout(saveTimer);
    if (!dirty || storage === 'unreadable') return;
    const current = resume.load();
    // Another tab may have saved a moment ago without this one having heard yet.
    if (current.ok && !same(current.model, base)) {
      adopt(current.model);
      render();
      draw();
    }
    const result = resume.save(model);
    if (result.ok) {
      base = result.model;
      dirty = false;
      if (storage === 'blocked') {
        storage = 'ready';
        showNotice();
      }
      setSaved('Saved', 'ok');
      window.dispatchEvent(new CustomEvent('skillbridge:resume-change', { detail: { source: 'builder' } }));
    } else {
      storage = 'blocked';
      setSaved('Not saved', 'warn');
      showNotice(result.error);
    }
  }

  // Takes over what another tab saved. The field in use is never replaced under
  // someone's hands: its new value waits in `held` until they leave it.
  function adopt(theirs) {
    const before = resume.normalise(model);
    const merged = resume.merge(base, model, theirs);
    base = theirs;
    const [target, key] = document.activeElement?.closest?.('#resume-sections [data-path]')?.dataset.path.split('.') ?? [];
    // Text on screen stays exactly as typed (spaces, empty lines) where nothing changed.
    const keep = (was, now, live, name) => {
      for (const field of Object.keys(now)) {
        const inUse = name === target && field === key;
        if (inUse && !same(was[field], now[field])) held = { path: name + '.' + field, mine: structuredClone(live[field]), theirs: now[field] };
        if (inUse || same(was[field], now[field])) now[field] = live[field];
      }
    };
    keep(before.basics, merged.basics, model.basics, 'basics');
    if (same(before.summary, merged.summary)) merged.summary = model.summary;
    else if (target === 'summary') {
      held = { path: 'summary', mine: model.summary, theirs: merged.summary };
      merged.summary = model.summary;
    }
    for (const section of Object.keys(words).slice(2)) {
      for (const now of merged[section]) {
        const live = model[section].find(item => item.id === now.id);
        const was = before[section].find(item => item.id === now.id);
        if (live && was) keep(was, now, live, section + ':' + now.id);
      }
    }
    // Someone is writing in an entry that the other tab removed: it stays.
    const [section, id] = (target ?? '').split(':');
    if (id && !merged[section].some(item => item.id === id)) {
      merged[section].splice(model[section].findIndex(item => item.id === id), 0, itemAt(target));
    }
    model = merged;
    if (place.includes(':') && !itemAt(place)) place = '';
    started = started && !resume.isEmpty(theirs) || !resume.isEmpty(model);
  }

  function sync() {
    if (composing) {
      setTimeout(sync, 300);
      return;
    }
    const current = resume.load();
    if (!current.ok) return;
    if (storage === 'unreadable') {
      storage = 'ready';
      showNotice();
    }
    if (same(current.model, base)) return;
    adopt(current.model);
    render();
    draw();
  }

  function releaseHeld() {
    if (!held || document.activeElement?.dataset.path?.startsWith(held.path)) return;
    const { path, mine, theirs } = held;
    held = null;
    const spot = locate(path);
    if (!spot || !same(spot[0][spot[1]], mine)) return;
    spot[0][spot[1]] = theirs;
    render();
    draw();
  }

  // ---- Messages -------------------------------------------------------------

  // How reading a file or pasted text is going.
  function say(text = '', tone = '') {
    const message = byId('resume-message');
    message.hidden = !text;
    message.dataset.tone = tone;
    message.textContent = text;
  }

  // Trouble with saving, which stays until it is over.
  function showNotice(text = '') {
    const notice = byId('resume-notice');
    let actions = [];
    if (storage === 'blocked') {
      text ||= 'This browser is not saving your résumé.';
      actions = [button('Download a copy', { onClick: downloadCopy })];
    }
    if (storage === 'unreadable') {
      text = 'The résumé saved in this browser could not be read. Nothing has been deleted, and nothing new is saved until you decide.';
      actions = [button('Download the saved data', { onClick: () => download('skillbridge-resume-unread.txt', localStorage.getItem(resume.storageKey) ?? '') }),
        button('Clear it and start again', { className: 'button danger', onClick: clearUnreadable })];
    }
    notice.hidden = !text;
    notice.dataset.tone = 'warn';
    notice.replaceChildren(make('p', { role: 'alert' }, text), make('div', 'actions', actions));
  }

  async function clearUnreadable() {
    if (await ask('Clear the unreadable résumé?', 'This deletes the saved data that could not be read. Download it first if you may need it.',
      { confirm: 'Clear it' }) !== 'confirm') return;
    const result = resume.clear();
    storage = result.ok ? 'ready' : 'blocked';
    showNotice(result.error);
    if (dirty) save();
  }

  // Resolves to 'confirm', or to '' when the dialog is closed any other way.
  function ask(title, text, { confirm, cancel = 'Cancel', extra } = {}) {
    const dialog = byId('resume-dialog');
    byId('resume-dialog-title').textContent = title;
    byId('resume-dialog-text').textContent = text;
    dialog.returnValue = '';
    byId('resume-dialog-actions').replaceChildren(...[
      extra,
      button(cancel, { autofocus: true, onClick: () => dialog.close('') }),
      button(confirm, { className: 'button danger', onClick: () => dialog.close('confirm') }),
    ].filter(Boolean));
    dialog.showModal();
    return new Promise(resolve => dialog.addEventListener('close', () => resolve(dialog.returnValue), { once: true }));
  }

  // A button with a short list under it.
  function menu(host, { label, glyph, quiet, items }) {
    const panel = make('div', { className: 'resume-menu-list', hidden: true });
    const toggle = make('button', { type: 'button', className: quiet ? 'icon-button' : 'button', 'aria-expanded': 'false', 'aria-label': quiet ? label : null },
      icon(glyph), !quiet && label);
    const close = focus => {
      panel.hidden = true;
      toggle.setAttribute('aria-expanded', 'false');
      if (focus) toggle.focus();
    };
    toggle.addEventListener('click', () => {
      panel.hidden = !panel.hidden;
      toggle.setAttribute('aria-expanded', String(!panel.hidden));
      if (!panel.hidden) panel.querySelector('button').focus();
    });
    host.addEventListener('keydown', event => {
      const all = [...panel.querySelectorAll('button')];
      const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
      if (event.key === 'Escape' && !panel.hidden) close(true);
      else if (step && !panel.hidden) all.at((all.indexOf(document.activeElement) + step) % all.length).focus();
      else return;
      event.preventDefault();
    });
    host.addEventListener('focusout', event => {
      if (!host.contains(event.relatedTarget) && document.hasFocus()) close(false);
    });
    panel.append(...items.map(({ label: text, hint, onClick, tone }) => {
      const item = make('button', { type: 'button', dataset: tone ? { tone } : {} }, make('span', '', text), hint && make('span', 'help', hint));
      item.addEventListener('click', () => {
        close(true);
        onClick();
      });
      return item;
    }));
    host.replaceChildren(toggle, panel);
  }

  // ---- The page ---------------------------------------------------------------

  // Print margins belong to the sheets, so that the pages match the preview.
  const pageRule = new CSSStyleSheet();
  function setPageRule(on) {
    const others = document.adoptedStyleSheets.filter(sheet => sheet !== pageRule);
    pageRule.replaceSync('@page { size: ' + (model.options.paper === 'letter' ? '8.5in 11in' : '210mm 297mm') + '; margin: 0; }');
    document.adoptedStyleSheets = on ? [...others, pageRule] : others;
  }

  function draw() {
    clearTimeout(drawTimer);
    if (view.hidden) return;
    const { options, basics } = model;
    // A profile link filled in from the career plan is not a résumé yet.
    const empty = resume.isEmpty({ ...model, basics: { ...basics, links: [] } });
    paper.draw(resume.layout(empty ? { ...example, options: { template: options.template, paper: options.paper } } : model), { example: empty, editing: place });
    setPageRule(true);
    byId('resume-print').disabled = empty;
    byId('resume-download').querySelector('button').disabled = empty;
    const pages = empty ? 'What goes where' : count(paper.count, 'page', 'pages');
    if (byId('resume-pages').textContent !== pages) byId('resume-pages').textContent = pages;
    const spill = byId('resume-spill');
    spill.hidden = empty || paper.count < 2 || paper.fill > .2;
    spill.textContent = 'Only a few lines reach page ' + paper.count + '. ' +
      (options.template === 'compact' ? 'Trim a bullet or two to lose the extra page.' : 'Trim a bullet or two, or try the Compact template.');
    renderChecks();
    if (tab === 'compare') renderCoverage();
  }

  function setLook() {
    for (const node of byId('resume-templates').children) node.setAttribute('aria-pressed', String(node.dataset.templateName === model.options.template));
    byId('resume-paper-size').value = model.options.paper;
  }

  function showOnPaper(target) {
    paper.mark(target);
    const desk = byId('resume-desk');
    const piece = target && [...desk.querySelectorAll('[data-edit]')].find(node => node.dataset.edit === target);
    if (!piece || desk.scrollHeight <= desk.clientHeight) return;
    const [inner, outer] = [piece.getBoundingClientRect(), desk.getBoundingClientRect()];
    if (inner.top < outer.top || inner.bottom > outer.bottom) desk.scrollTop += inner.top - outer.top - 40;
  }

  // ---- Fields -----------------------------------------------------------------

  const idOf = path => 'resume-' + path.replace(/[^\w-]+/g, '-');

  // Grows with its text, also where field-sizing is not supported yet.
  const growsAlone = CSS.supports('field-sizing', 'content');
  function grow(field) {
    if (growsAlone || field.tagName !== 'TEXTAREA') return;
    field.style.blockSize = 'auto';
    field.style.blockSize = field.scrollHeight + 2 + 'px';
  }

  function field(path, label, { max = 160, half = false, optional = false, rows, help, url, commas, ...attributes } = {}) {
    const [holder, key] = locate(path);
    const id = idOf(path);
    const value = commas ? holder[key].join(', ') : holder[key];
    const input = make(rows ? 'textarea' : 'input', { id, value, maxLength: commas ? undefined : max, autocomplete: 'off', dir: 'auto', ...(rows ? { rows } : { type: 'text' }), ...attributes,
      dataset: { path, ...(url && { url }), ...(commas && { commas: '' }) } });
    const note = make('p', { className: 'help', id: id + '-help', hidden: !help }, help ?? '');
    input.setAttribute('aria-describedby', note.id);
    return make('div', { className: 'resume-field', dataset: half ? { half } : {} },
      make('label', { htmlFor: id }, label, optional && make('span', 'help', ' (optional)')), input, note);
  }

  // An address that is not finished is left out of the résumé, so say that.
  function checkAddress(input) {
    if (!input.dataset.url) return;
    const valid = !input.value.trim() || (input.dataset.url === 'link' ? resume.linkUrl : resume.webUrl)(input.value);
    const note = byId(input.id + '-help');
    note.hidden = Boolean(valid);
    note.classList.toggle('evidence-note', !valid);
    note.textContent = valid ? '' : 'Enter a full address, such as github.com/you. It is left out until then.';
    input.setAttribute('aria-invalid', String(!valid));
  }

  // ---- One line per bullet --------------------------------------------------------

  const linesAt = target => itemAt(target)[target.startsWith('extras') ? 'items' : 'bullets'];
  const maxLines = target => target.startsWith('extras') ? resume.limits.extraItems : resume.limits.bullets;
  const linePath = (target, index) => target + '.' + (target.startsWith('extras') ? 'items' : 'bullets') + '.' + index;

  // The line last worked on. Its tools sit above the list, where they stay put:
  // tools that came and went with each line would move the buttons below.
  let line = null;

  function lineList(target, legend, placeholder) {
    const rows = make('ul', 'resume-lines');
    const tool = (glyph, action) => make('button', { type: 'button', className: 'icon-button', dataset: { lineAction: action } }, icon(glyph));
    const group = make('div', { className: 'resume-field', role: 'group', 'aria-labelledby': idOf(target) + '-lines', dataset: { lines: target } },
      make('div', 'resume-legend', make('span', { id: idOf(target) + '-lines' }, legend), tool('up', 'up'), tool('down', 'down'), tool('close', 'remove')), rows,
      make('p', 'help', 'Enter starts the next line.', make('span', 'resume-keys', ' Alt with the up or down arrow moves a line.')));
    if (!linesAt(target).length) linesAt(target).push('');
    if (line?.target !== target) line = null;
    fillLines(target, group, placeholder);
    return group;
  }

  function fillLines(target, group, placeholder = group.dataset.placeholder) {
    group.dataset.placeholder = placeholder;
    const rows = group.querySelector('.resume-lines');
    rows.replaceChildren(...linesAt(target).map((text, index) => make('li', '',
      make('textarea', { value: text, rows: 1, maxLength: resume.limits.bullet, 'aria-label': 'Line ' + (index + 1), dir: 'auto',
        placeholder: index ? '' : placeholder, dataset: { path: linePath(target, index) } }))));
    rows.querySelectorAll('textarea').forEach(grow);
    setLineTools(group, target);
  }

  function setLineTools(group, target) {
    const lines = linesAt(target);
    const { index } = line ?? {};
    const name = index === undefined ? 'line' : 'line ' + (index + 1);
    const tools = {
      up: ['Move ' + name + ' up', index > 0], down: ['Move ' + name + ' down', index < lines.length - 1],
      remove: ['Remove ' + name, index !== undefined && (lines.length > 1 || lines[0] !== '')],
    };
    for (const node of group.querySelectorAll('[data-line-action]')) {
      const [label, on] = tools[node.dataset.lineAction];
      node.setAttribute('aria-label', label);
      node.title = label;
      node.disabled = !on;
    }
    group.querySelectorAll('.resume-lines li').forEach((row, at) => row.toggleAttribute('data-current', at === index));
  }

  function setLines(target, lines, index, caret = 0) {
    linesAt(target).splice(0, Infinity, ...lines);
    line = { target, index };
    fillLines(target, list.querySelector('[data-lines="' + target + '"]'));
    changed();
    const input = list.querySelector('[data-path="' + linePath(target, index) + '"]');
    input?.focus();
    input?.setSelectionRange(caret, caret);
  }

  function moveLine(target, index, step) {
    const lines = [...linesAt(target)];
    if (!Object.hasOwn(lines, index + step)) return false;
    lines.splice(index + step, 0, ...lines.splice(index, 1));
    setLines(target, lines, index + step, lines[index + step].length);
    shell.announce('Line moved to position ' + (index + step + 1) + ' of ' + lines.length + '.');
    return true;
  }

  function removeLine(target, index) {
    const lines = [...linesAt(target)];
    const [text] = lines.splice(index, 1);
    const next = Math.min(index, Math.max(0, lines.length - 1));
    setLines(target, lines.length ? lines : [''], next, (lines[next] ?? '').length);
    if (!text.trim()) return;
    shell.toast('Line removed.', { action: 'Undo', onAction: () => {
      const entry = itemAt(target);
      if (!entry) return;
      const now = linesAt(target).filter(line => line.trim());
      now.splice(index, 0, text);
      linesAt(target).splice(0, Infinity, ...now);
      restructure();
    } });
  }

  function lineKeys(event, target, index) {
    const { target: input, key } = event;
    if (event.isComposing) return;
    const lines = [...linesAt(target)];
    const { selectionStart: from, selectionEnd: to, value } = input;
    if (event.altKey && (key === 'ArrowUp' || key === 'ArrowDown')) moveLine(target, index, key === 'ArrowUp' ? -1 : 1);
    else if (key === 'Enter' && !event.ctrlKey && !event.metaKey) {
      if (!value.trim()) shell.announce('This line is still empty.');
      else if (lines.length >= maxLines(target)) shell.toast('This entry is full at ' + maxLines(target) + ' lines.');
      else {
        lines.splice(index, 1, value.slice(0, from).trimEnd(), value.slice(to).trimStart());
        setLines(target, lines, index + 1);
      }
    } else if (key === 'Backspace' && from === 0 && to === 0 && index > 0) {
      const joined = lines[index - 1] + value;
      if (joined.length > resume.limits.bullet) return;
      lines.splice(index - 1, 2, joined);
      setLines(target, lines, index - 1, joined.length - value.length);
    } else if ((key === 'Backspace' || key === 'Delete') && !value && lines.length > 1) removeLine(target, index);
    else if (key === 'ArrowUp' && from === 0 && to === 0 && index > 0) setLines(target, lines, index - 1, lines[index - 1].length);
    else if (key === 'ArrowDown' && from === value.length && index < lines.length - 1) setLines(target, lines, index + 1);
    else return;
    event.preventDefault();
  }

  function pasteLines(event, target, index) {
    const { target: input } = event;
    const text = event.clipboardData?.getData('text/plain') ?? '';
    const { selectionStart: from, selectionEnd: to, value } = input;
    const lines = [...linesAt(target)];
    const fits = value.length - (to - from) + text.length <= resume.limits.bullet;
    if (!/[\r\n]/.test(text.trim()) && fits) return;
    event.preventDefault();
    const pasted = text.split(/[\r\n]+/).map(line => line.replace(/^\s*(?:[•▪◦‣●○■□➢►–*-]\s*|\d{1,2}[.)]\s+)/u, '').trim()).filter(Boolean);
    if (!pasted.length) return;
    pasted[0] = value.slice(0, from) + pasted[0];
    pasted[pasted.length - 1] += value.slice(to);
    const added = pasted.flatMap(line => resume.chunks(line.trim(), resume.limits.bullet));
    if (lines.length - 1 + added.length > maxLines(target)) {
      shell.toast('Only ' + maxLines(target) + ' lines fit in one entry. Paste fewer at once.');
      return;
    }
    lines.splice(index, 1, ...added);
    setLines(target, lines, index + added.length - 1, added.at(-1).length - (value.length - to));
  }

  // ---- Entries ----------------------------------------------------------------

  const dates = item => [item.start, item.current ? 'Present' : item.end].map(text => text.trim()).filter(Boolean).join(' – ');
  const written = lines => lines.filter(line => line.trim()).length;

  // What a closed entry shows: enough to know which one it is and what is missing.
  function describe(section, item) {
    const lines = hasLines(section) ? written(item.bullets) : 0;
    const bullets = lines ? count(lines, 'bullet', 'bullets') : 'No bullets yet';
    const join = parts => parts.filter(Boolean).join('. ');
    switch (section) {
      case 'basics': {
        const links = item.links.filter(link => resume.linkUrl(link.url)).length;
        return { title: item.name, note: [item.headline, item.email, item.location, links && count(links, 'link', 'links')].filter(Boolean).join(', ') };
      }
      case 'experience':
        return { title: item.title || item.company, when: dates(item), note: join([item.title && item.company, bullets]) };
      case 'projects':
        return { title: item.name, note: join(lines ? [item.tech, bullets] : [bullets, item.tech]) };
      case 'education':
        return { title: item.degree || item.school, when: dates(item), note: item.degree && item.school };
      case 'skills':
        return { title: item.group || (item.items.length ? 'Skills' : ''), note: item.items.join(', ') };
      default:
        return { title: item.heading, note: item.items.filter(Boolean).join(', ') };
    }
  }

  const forms = {
    basics: () => [
      field('basics.name', 'Name', { max: 120, autocomplete: 'name' }),
      field('basics.headline', 'Headline', { placeholder: 'Frontend developer' }),
      field('basics.email', 'Email', { max: 200, half: 'wide', type: 'email', autocomplete: 'email', spellcheck: false }),
      field('basics.phone', 'Phone', { max: 60, half: 'wide', type: 'tel', autocomplete: 'tel' }),
      field('basics.location', 'City or region', { max: 120, placeholder: 'Leeds, UK, or Remote' }),
      linkList(),
    ],
    summary: () => [field('summary', 'Summary', { max: resume.limits.summary, rows: 4, help: 'Two or three sentences are enough. Leave it out if it only repeats the rest.' })],
    experience: target => [
      field(target + '.title', 'Job title'), field(target + '.company', 'Company', { half: 'wide' }), field(target + '.location', 'Location', { half: 'wide', max: 120, optional: true }),
      field(target + '.start', 'Start', { half: true, max: 40, placeholder: 'Mar 2024' }), field(target + '.end', 'End', { half: true, max: 40, placeholder: 'Jun 2026', disabled: itemAt(target).current }),
      currentBox(target), lineList(target, 'What you did', 'Built, ran or fixed something, and what changed'),
    ],
    projects: target => [
      itemAt(target).repo && !written(itemAt(target).bullets) &&
        make('p', 'resume-from', 'Name, link and technologies came from GitHub. What the project does and what you did are yours to write.'),
      field(target + '.name', 'Project name'), field(target + '.url', 'Link', { max: 500, url: 'web', inputMode: 'url', spellcheck: false, optional: true }),
      field(target + '.tech', 'Technologies', { max: 300, placeholder: 'TypeScript, React' }), lineList(target, 'What you did', 'What it does and who it is for'),
    ],
    education: target => [
      field(target + '.degree', 'Course or degree', { max: 200 }), field(target + '.school', 'School or university'),
      field(target + '.start', 'Start', { half: true, max: 40, optional: true }), field(target + '.end', 'End', { half: true, max: 40, placeholder: '2024' }),
      field(target + '.detail', 'Details', { max: resume.limits.detail, rows: 2, optional: true, help: 'One per line, such as a grade, a module or a thesis.' }),
    ],
    skills: target => [
      field(target + '.group', 'Group name', { max: 80, optional: true, placeholder: 'Languages' }),
      field(target + '.items', 'Skills', { rows: 2, commas: true, spellcheck: false, placeholder: 'TypeScript, SQL, Python', help: 'Separate them with commas.' }),
    ],
    extras: target => [
      field(target + '.heading', 'Heading', { max: 80, placeholder: 'Certificates, languages, volunteering' }), lineList(target, 'Lines', ''),
    ],
  };

  function currentBox(target) {
    const box = make('input', { type: 'checkbox', checked: itemAt(target).current });
    box.addEventListener('change', () => {
      itemAt(target).current = box.checked;
      byId(idOf(target + '.end')).disabled = box.checked;
      changed();
    });
    return make('label', 'resume-check', box, 'I work here now');
  }

  function linkList() {
    const { links } = model.basics;
    const rows = links.map((link, index) => {
      const remove = button('', { icon: 'close', className: 'icon-button', 'aria-label': 'Remove link ' + (index + 1), title: 'Remove link', dataset: { key: 'remove link ' + index }, onClick: () => {
        links.splice(index, 1);
        restructure();
        focusOn('[data-key="add link"]');
      } });
      return make('div', { className: 'resume-link', role: 'group', 'aria-label': 'Link ' + (index + 1) },
        field('basics.links.' + index + '.url', 'Address', { max: 500, url: 'link', inputMode: 'url', spellcheck: false, placeholder: 'github.com/you' }),
        field('basics.links.' + index + '.label', 'Label', { max: 60, placeholder: 'Portfolio' }), remove);
    });
    const add = button('Add link', { icon: 'plus', className: 'button quiet', dataset: { key: 'add link' }, disabled: links.length >= resume.limits.links, onClick: () => {
      links.push({ label: '', url: '' });
      restructure();
      focusField('basics.links.' + (links.length - 1) + '.url');
    } });
    return make('div', { className: 'resume-field', role: 'group', 'aria-labelledby': 'resume-links' },
      make('div', { className: 'resume-legend', id: 'resume-links' }, 'Links'), rows, add);
  }

  function entryNode(target, tag = 'li') {
    const [section, id] = target.split(':');
    const isOpen = place === target;
    const row = make('button', { type: 'button', className: 'resume-row', 'aria-expanded': String(isOpen), dataset: { key: 'row ' + target } });
    row.addEventListener('click', () => openPlace(isOpen ? '' : target));
    const node = make(tag, { className: 'resume-entry', dataset: { entry: target } }, row);
    fillRow(row, target);
    if (!isOpen) return node;
    const siblings = id ? model[section] : [];
    const index = siblings.findIndex(item => item.id === id);
    const move = (glyph, label, step) => make('button', { type: 'button', className: 'icon-button', 'aria-label': label, title: label, disabled: !siblings[index + step],
      dataset: { key: glyph + ' ' + target, move: step } }, icon(glyph));
    node.append(make('div', 'resume-form', forms[section](target),
      make('div', 'resume-form-foot',
        siblings.length > 1 && [move('up', 'Move up', -1), move('down', 'Move down', 1)],
        id && button('Remove', { icon: 'trash', className: 'button quiet', dataset: { tone: 'danger' }, onClick: () => removeEntry(target) }),
        button('Done', { onClick: () => openPlace('', { focus: true }) }))));
    return node;
  }

  function fillRow(row, target) {
    const [section] = target.split(':');
    const { title, when, note } = section === 'summary' ? { title: model.summary, note: '' } : describe(section, itemAt(target));
    row.classList.toggle('resume-row-text', section === 'summary');
    row.replaceChildren(...[
      make('span', { className: 'resume-row-title', dataset: title ? {} : { empty: '' } }, title || words[section].blank || (section === 'basics' ? 'Add your name and contact details' : 'New summary')),
      when && make('span', 'resume-row-when', when),
      note && make('span', 'resume-row-note', note),
      icon('chevron'),
    ].filter(Boolean));
  }

  // Leaving an entry tidies it: empty lines go, and so does an entry with nothing in it.
  function tidy(target) {
    const [section, id] = target.split(':');
    const item = id && itemAt(target);
    if (!item) return;
    for (const key of ['bullets', 'items']) if (item[key]) item[key] = item[key].filter(line => line.trim());
    const untouched = Object.entries(item).every(([key, value]) => key === 'id' || !(Array.isArray(value) ? value.length : value));
    if (!untouched) return;
    model[section] = model[section].filter(other => other !== item);
    changed();
  }

  function openPlace(target, { focus = false } = {}) {
    const previous = place;
    if (previous && previous !== target) tidy(previous);
    if (previous === 'basics') model.basics.links = model.basics.links.filter(link => link.url.trim() || link.label.trim());
    place = target;
    render();
    showOnPaper(target);
    if (focus && previous && !target) {
      focusOn('[data-key="row ' + previous + '"]', '[data-key="add ' + previous.split(':')[0] + '"]');
    }
    reveal(target);
  }

  // Closing the entry above can push the one just opened off the screen.
  function reveal(target) {
    const entry = target && list.querySelector('[data-entry="' + target + '"]');
    if (!entry) return;
    const { top } = entry.getBoundingClientRect();
    if (top < parseFloat(getComputedStyle(entry).scrollMarginTop) || top > innerHeight * .6) entry.scrollIntoView({ block: 'start' });
  }

  function addEntry(section) {
    if (place) tidy(place);
    if (section === 'summary') place = 'summary';
    else {
      const item = resume.newItem(section);
      model[section].push(item);
      place = section + ':' + item.id;
    }
    render();
    const first = list.querySelector('[data-entry="' + place + '"] :is(input, textarea)');
    first?.focus({ preventScroll: true });
    reveal(place);
  }

  function removeEntry(target) {
    const [section, id] = target.split(':');
    const index = model[section].findIndex(item => item.id === id);
    const next = model[section][index + 1] ?? model[section][index - 1];
    withUndo(words[section].one[0].toUpperCase() + words[section].one.slice(1) + ' removed.', () => {
      model[section].splice(index, 1);
      place = '';
    });
    focusOn(...(next ? ['[data-key="row ' + section + ':' + next.id + '"]'] : []), '[data-key="add ' + section + '"]');
  }

  function moveItem(items, index, step, label) {
    if (!Object.hasOwn(items, index + step)) return;
    items.splice(index + step, 0, ...items.splice(index, 1));
    restructure();
    shell.announce(label + ' moved to position ' + (index + step + 1) + ' of ' + items.length + '.');
  }

  // ---- The editor ---------------------------------------------------------------

  function focusOn(...selectors) {
    for (const selector of selectors) {
      const node = view.querySelector(selector);
      if (node && !node.disabled) {
        node.focus();
        return node;
      }
    }
    return null;
  }

  function focusField(path) {
    const input = list.querySelector('[data-path="' + path + '"]');
    input?.focus();
    input?.scrollIntoView({ block: 'center' });
    return input;
  }

  // Drawing the editor again must not throw anyone out of the field they are in.
  function keepingFocus(change) {
    const active = document.activeElement;
    const path = view.contains(active) ? active.dataset.path : undefined;
    const key = view.contains(active) ? active.dataset.key : undefined;
    const range = path && active.type !== 'email' ? [active.selectionStart, active.selectionEnd] : null;
    const text = active?.value;
    change();
    if (path) {
      const input = list.querySelector('[data-path="' + path + '"]');
      if (!input || input === active) return;
      input.focus({ preventScroll: true });
      // "SQL, " would lose its last comma on the way through the model.
      if (input.dataset.commas !== undefined && !held && input.value === resume.splitList(text).join(', ')) input.value = text;
      if (range) input.setSelectionRange(...range);
    } else if (key) {
      const [kind, ...rest] = key.split(' ');
      const other = { up: 'down', down: 'up' }[kind];
      focusOn('[data-key="' + key + '"]', ...(other ? ['[data-key="' + [other, ...rest].join(' ') + '"]'] : []));
    }
  }

  function render() {
    const empty = !started && resume.isEmpty(model);
    view.dataset.stage = empty ? 'start' : 'edit';
    byId('resume-start').hidden = !empty;
    for (const id of ['resume-editor', 'resume-tabs', 'resume-output']) byId(id).hidden = empty;
    byId('resume-arrange').setAttribute('aria-pressed', String(arranging));
    byId('resume-arrange').classList.toggle('quiet', !arranging);
    byId('resume-arrange').querySelector('span').textContent = arranging ? 'Done' : 'Arrange';
    setLook();
    renderImported();
    keepingFocus(() => {
      if (empty) list.replaceChildren();
      else if (arranging) list.replaceChildren(arrangeList());
      else list.replaceChildren(...[sorter(), sectionNode('basics'), ...model.options.order.map(sectionNode)].filter(Boolean));
      list.querySelectorAll('textarea').forEach(grow);
    });
  }

  const isLoose = extra => extra.heading === resume.toSortHeading;

  function sectionNode(section) {
    const { title, add } = words[section];
    const hidden = model.options.hidden.includes(section);
    const single = section === 'basics' || section === 'summary';
    const items = single ? [] : model[section].filter(item => section !== 'extras' || !isLoose(item));
    const isThere = section === 'basics' || (section === 'summary' && (model.summary || place === 'summary'));
    const id = 'resume-section-' + section;
    const full = !single && model[section].length >= resume.limits[section];
    return make('section', { className: 'resume-section', 'aria-labelledby': id, dataset: { section, ...(hidden && { hidden: '' }) } },
      make('div', 'resume-section-head', make('h3', { id, tabIndex: -1 }, title),
        hidden && make('span', { className: 'chip', dataset: { tone: 'open' } }, 'Hidden'),
        hidden && button('Show', { className: 'text-button', 'aria-label': 'Show ' + title + ' in the résumé', onClick: () => toggleHidden(section) })),
      isThere && entryNode(section, 'div'),
      items.length > 0 && make('ul', 'resume-entries', items.map(item => entryNode(section + ':' + item.id))),
      section === 'projects' && picking && repositoryList(),
      add && !(section === 'summary' && isThere) && make('div', 'resume-add',
        button(add, { icon: 'plus', className: 'button quiet', disabled: full, dataset: { key: 'add ' + section }, onClick: () => addEntry(section) }),
        section === 'projects' && !picking && repositoryChoices().length > 0 &&
          button('Add from Portfolio', { className: 'button quiet', dataset: { key: 'add repositories' }, onClick: () => {
            picking = true;
            render();
            focusOn('.resume-repos button');
          } }),
        full && make('p', 'help', 'This is the most a résumé can hold here.')));
  }

  function toggleHidden(section) {
    const { hidden } = model.options;
    model.options.hidden = hidden.includes(section) ? hidden.filter(key => key !== section) : [...hidden, section];
    restructure();
    shell.announce(words[section].title + (hidden.includes(section) ? ' is in the résumé again.' : ' is hidden from the résumé.'));
  }

  // A plain outline with nothing but the controls for order and visibility.
  function arrangeList() {
    const { order, hidden } = model.options;
    const tool = (glyph, label, key, disabled, onClick) => button('', { icon: glyph, className: 'icon-button', 'aria-label': label, title: label, disabled, dataset: { key }, onClick });
    const arrows = (items, index, label, key, name = label) => [
      tool('up', 'Move ' + name + ' up', 'up ' + key, index === 0, () => moveItem(items, index, -1, label)),
      tool('down', 'Move ' + name + ' down', 'down ' + key, index === items.length - 1, () => moveItem(items, index, 1, label)),
    ];
    return make('ol', 'resume-outline', order.map((section, index) => {
      const { title } = words[section];
      const off = hidden.includes(section);
      const items = section === 'summary' ? [] : model[section];
      return make('li', { dataset: off ? { hidden: '' } : {} },
        make('div', 'resume-outline-row', make('span', 'resume-outline-title', title), off && make('span', { className: 'chip', dataset: { tone: 'open' } }, 'Hidden'),
          tool(off ? 'eye-off' : 'eye', (off ? 'Show ' : 'Hide ') + title, 'eye ' + section, false, () => toggleHidden(section)),
          arrows(order, index, title, section)),
        items.length > 1 && make('ol', '', items.map((item, at) => {
          const name = describe(section, item).title || words[section].blank;
          return make('li', 'resume-outline-row', make('span', '', name), arrows(items, at, name, section + ':' + item.id));
        })));
    }));
  }

  // ---- Projects chosen in Portfolio ------------------------------------------------

  function repositoryChoices() {
    const store = window.SkillBridgeStore;
    const snapshot = store?.snapshot?.();
    if (!snapshot || typeof repoLink !== 'function') return [];
    const { username } = store.state.profile;
    return store.selectedProjects(snapshot).map(repo => ({ ...repo, id: username + '/' + repo.name, url: repoLink(username, repo) }));
  }

  // Topics are lower-case slugs. Known ones get their usual spelling.
  function technologiesOf({ language, topics }) {
    const known = typeof careerSkills === 'undefined' ? [] : Object.values(careerSkills);
    const names = topics.map(topic => known.find(([, aliases]) => aliases.includes(topic))?.[0] ?? topic);
    return [...new Set([language, ...names].filter(Boolean))].filter((name, index, all) =>
      all.findIndex(other => other.toLowerCase() === name.toLowerCase()) === index).join(', ');
  }

  const inResume = repo => model.projects.some(project => project.repo.toLowerCase() === repo.id.toLowerCase() || project.url === repo.url);

  function repositoryList() {
    const done = () => {
      picking = false;
      render();
      focusOn('[data-key="add repositories"]', '[data-key="add projects"]');
    };
    return make('div', 'resume-repos', make('p', 'help', 'GitHub supplies the name, link and technologies. You write what each project does and what you did.'),
      make('ul', '', repositoryChoices().map(repo => {
        const added = inResume(repo);
        return make('li', '', make('div', '', make('strong', '', repo.name), make('p', 'help', technologiesOf(repo) || 'No language or topics on GitHub')),
          added ? make('span', { className: 'chip', dataset: { tone: 'built' } }, icon('check'), 'Added')
            : button('Add', { 'aria-label': 'Add ' + repo.name, disabled: model.projects.length >= resume.limits.projects, onClick: () => {
              const { id } = resume.newItem('projects');
              model.projects.push({ id, name: repo.name, url: repo.url, tech: technologiesOf(repo), repo: repo.id, bullets: [] });
              restructure();
              shell.announce(repo.name + ' added to your projects.');
              focusOn('.resume-repos li button', '[data-key="repositories done"]');
            } }));
      })),
      make('div', 'actions', button('Done', { dataset: { key: 'repositories done' }, onClick: done }),
        make('a', { className: 'button quiet', href: '#/portfolio' }, 'Choose others in Portfolio')));
  }

  // ---- Import -----------------------------------------------------------------

  async function readFile(file) {
    const name = file.name.toLowerCase();
    if (/\.(?:json|txt|md)$/.test(name)) {
      if (file.size > 2 * 1024 * 1024) throw new Error('This file is too large to be a résumé.');
      return file.text();
    }
    return window.SkillBridgeResumeImport.extract(file, { headings: true });
  }

  async function importFile(file) {
    say('Reading ' + file.name + '…');
    try {
      await importText(await readFile(file), file.name);
    } catch (error) {
      const { ImportError } = window.SkillBridgeResumeImport;
      const known = error instanceof ImportError || error.constructor === Error;
      say(known ? error.message : 'This file could not be read here. Paste the text instead.', 'warn');
    }
  }

  async function importText(text, source) {
    let next;
    if (/^\s*\{/.test(text)) {
      const result = resume.fromJSONResume(text);
      if (!result.ok) throw new Error(result.error);
      next = result.model;
    } else {
      if (text.length > resume.maxImportChars) throw new Error('This text is longer than a résumé can be here. Paste the part you need instead.');
      next = resume.fromPlainText(text);
      if (resume.isEmpty(next)) throw new Error('No text was found. Paste your résumé as text instead.');
    }
    say();
    if (!resume.isEmpty(model) && await ask('Replace your résumé?', (source ? source + ' replaces' : 'The pasted text replaces') +
      ' what is in the editor now. You can undo it straight after.', { confirm: 'Replace', cancel: 'Keep mine' }) !== 'confirm') return false;
    const before = resume.normalise(model);
    model = { ...next, options: { ...next.options, template: model.options.template, paper: model.options.paper } };
    imported = { source, text, before };
    started = true;
    place = '';
    arranging = false;
    picking = false;
    restructure();
    save();
    draw();
    showTab('edit');
    byId('resume-imported').querySelector('h3').focus();
    return true;
  }

  function foundIn({ basics, summary, ...rest }) {
    const parts = [(basics.name || basics.email) && 'your contact details', summary && 'a summary',
      ...Object.keys(words).slice(2).map(section => {
        const items = rest[section].filter(item => section !== 'extras' || !isLoose(item));
        return items.length && count(items.length, section === 'extras' ? 'other section' : words[section].one, words[section].many);
      })].filter(Boolean);
    return parts.length > 1 ? parts.slice(0, -1).join(', ') + ' and ' + parts.at(-1) : parts[0] ?? 'no sections';
  }

  function renderImported() {
    const host = byId('resume-imported');
    host.hidden = !imported;
    if (!imported) {
      host.replaceChildren();
      return;
    }
    // Stays as it was read, however much is edited since.
    if (imported.shown) return;
    imported.shown = true;
    const finish = () => {
      imported = null;
      render();
      list.querySelector('h3')?.focus();
    };
    host.replaceChildren(make('h3', { tabIndex: -1 }, 'Read from ' + (imported.source || 'your text')),
      make('p', '', 'Found ' + foundIn(resume.normalise(model)) + '. Titles, employers and dates are recognised by their shape, so open each entry once and correct it.'),
      make('details', '', make('summary', '', 'Show the text that was read'), make('pre', { tabIndex: 0 }, imported.text)),
      make('div', 'actions', button('Looks right', { onClick: finish }),
        button('Undo import', { className: 'button quiet', onClick: () => {
          model = imported.before;
          started = !resume.isEmpty(model);
          imported = null;
          place = '';
          restructure();
          focusOn('#resume-source', '[data-key^="row"]');
          shell.announce('Import undone.');
        } })));
  }

  // Lines the import could not place, with one control to move the ticked ones.
  function sorter() {
    const loose = model.extras.find(isLoose);
    if (!loose) return null;
    const boxes = loose.items.map(text => make('input', { type: 'checkbox', value: text }));
    const picked = () => boxes.flatMap((box, index) => box.checked ? [index] : []);
    const select = make('select', { 'aria-label': 'Move ticked lines to' },
      make('option', { value: 'summary' }, 'Summary'),
      ['experience', 'projects', 'education', 'skills'].filter(section => model[section].length).map(section =>
        make('optgroup', { label: words[section].title }, model[section].map(item =>
          make('option', { value: section + ':' + item.id }, shorten(describe(section, item).title || words[section].blank))))),
      make('optgroup', { label: 'Something new' }, ['experience', 'projects', 'education', 'skills', 'extras'].map(section =>
        make('option', { value: section }, words[section].blank))));
    const moveButton = button('Move', { onClick: () => sortLines(loose, picked(), select.value) });
    const drop = button('', { icon: 'trash', className: 'icon-button', 'aria-label': 'Delete ticked lines', title: 'Delete ticked lines', onClick: () => sortLines(loose, picked(), '') });
    const refresh = () => { moveButton.disabled = drop.disabled = !picked().length; };
    boxes.forEach(box => box.addEventListener('change', refresh));
    refresh();
    return make('section', { className: 'resume-sorter', 'aria-labelledby': 'resume-sorter-title' },
      make('h3', { id: 'resume-sorter-title', tabIndex: -1 }, count(loose.items.length, 'line to sort', 'lines to sort')),
      make('p', 'help', 'It was not clear where these belong. Tick the ones that go together and move them.'),
      make('ul', '', loose.items.map((text, index) => make('li', '', make('label', 'resume-check', boxes[index], make('span', '', text))))),
      make('div', 'resume-sorter-move', select, moveButton, drop));
  }

  function sortLines(loose, picked, target) {
    const lines = picked.map(index => loose.items[index]);
    const [section, id] = target.split(':');
    const item = id && itemAt(target);
    const skills = lines.flatMap(line => resume.splitList(line)).flatMap(name => resume.chunks(name, resume.limits.skillItem));
    // Refuse rather than cut anything off.
    const fits = !target || (id
      ? section === 'education' ? item.detail.length + lines.join('\n').length < resume.limits.detail
        : section === 'skills' ? item.items.length + skills.length <= resume.limits.skillItems : item.bullets.length + lines.length <= resume.limits.bullets
      : section === 'summary' ? model.summary.length + lines.join('\n').length < resume.limits.summary
        : model[section].length < resume.limits[section] && (section !== 'skills' || skills.length <= resume.limits.skillItems));
    if (!fits) {
      shell.toast('Those lines do not all fit there. Move fewer, or choose another place.');
      return;
    }
    withUndo(count(lines.length, 'line', 'lines') + (target ? ' moved.' : ' deleted.'), () => {
      loose.items = loose.items.filter((_, index) => !picked.includes(index));
      if (!loose.items.length) model.extras = model.extras.filter(extra => extra !== loose);
      const join = (...parts) => parts.filter(Boolean).join('\n');
      if (section === 'summary') model.summary = join(model.summary, ...lines);
      else if (target) {
        const entry = item || resume.newItem(section);
        const [first, ...rest] = lines;
        if (!item) model[section].push(entry);
        if (section === 'skills') entry.items.push(...skills);
        else if (section === 'extras') entry.items.push(...lines);
        else if (item) {
          if (section === 'education') entry.detail = join(entry.detail, ...lines);
          else entry.bullets.push(...lines);
        } else if (section === 'education') Object.assign(entry, { degree: first.slice(0, 200), detail: join(first.slice(200), ...rest) });
        else {
          entry[section === 'projects' ? 'name' : 'title'] = first.slice(0, 160);
          entry.bullets.push(...[first.slice(160), ...rest].filter(Boolean));
        }
        if (!item) place = section + ':' + entry.id;
      }
    });
    focusOn('#resume-sorter-title', '[data-entry="' + place + '"] input', '[data-key="row basics"]');
  }

  // ---- Downloads and starting over ---------------------------------------------------

  function saveAs(extension, content, type) {
    if (!download(resume.filename(model, extension), content, type)) shell.toast('The file could not be downloaded. Try again or print to PDF.');
  }

  // Every section, hidden ones too: this file is for coming back here.
  function downloadCopy() {
    saveAs('json', JSON.stringify(resume.toJSONResume({ ...model, options: { ...model.options, hidden: [] } }), null, 2), 'application/json');
  }

  async function startOver() {
    const extra = button('Download a copy', { className: 'button quiet', onClick: downloadCopy });
    if (await ask('Start over?', 'This clears the résumé saved in this browser. You can undo it straight after.', { confirm: 'Start over', extra }) !== 'confirm') return;
    withUndo('Résumé cleared.', () => {
      const { template, paper: size } = model.options;
      model = resume.blank();
      Object.assign(model.options, { template, paper: size });
      started = false;
      imported = null;
      place = '';
      arranging = false;
    });
    focusOn('#resume-source');
  }

  // ---- Checks -----------------------------------------------------------------

  const checkFields = {
    'missing-name': 'basics.name', 'missing-email': 'basics.email', 'email-shape': 'basics.email', 'missing-phone': 'basics.phone', 'missing-location': 'basics.location',
  };

  function findings() {
    const found = resume.checks(model).filter(({ id }) => id !== 'length');
    if (paper.count > 2) {
      found.push({ id: 'length', level: 'consider', section: 'document', itemId: null,
        message: 'This is ' + paper.count + ' pages. Two is a common upper limit, so consider trimming older or less relevant entries.' });
    }
    return found;
  }

  function whereIs({ section, itemId }) {
    if (section === 'document') return 'Length';
    const item = itemId && itemAt(section + ':' + itemId);
    return item ? shorten(describe(section, item).title || words[section].blank) : words[section].title;
  }

  function renderChecks() {
    if (view.dataset.stage === 'start') return;
    const found = findings();
    const badge = byId('resume-check-count');
    badge.hidden = !found.length || byId('resume-print').disabled;
    badge.textContent = found.length;
    if (tab !== 'check') return;
    byId('resume-checks-lead').textContent = found.length
      ? 'Rules of thumb, not a verdict. Nothing here can judge how good your work is.'
      : 'Nothing stands out. Read it aloud once, and ask someone who knows your work to read it too.';
    const group = (level, title) => {
      const items = found.filter(item => item.level === level);
      return items.length > 0 && make('div', 'resume-findings', make('h3', '', title), make('ul', '', items.map(item => {
        const row = make('button', { type: 'button', dataset: { key: 'check ' + item.id } }, make('span', 'resume-where', whereIs(item)), make('span', '', item.message));
        row.addEventListener('click', () => jumpTo(item));
        return make('li', '', row);
      })));
    };
    keepingFocus(() => byId('resume-check-list').replaceChildren(...[group('fix', 'Worth fixing'), group('consider', 'Worth a look')].filter(Boolean)));
  }

  function jumpTo({ id, section, itemId, bullet }) {
    const rule = id.split(':')[0];
    if (section === 'document') {
      showTab('preview');
      byId('resume-desk').focus();
      return;
    }
    showTab('edit');
    arranging = false;
    if (rule === 'to-sort') {
      openPlace('');
      focusOn('#resume-sorter-title')?.scrollIntoView({ block: 'nearest' });
      return;
    }
    const target = itemId ? section + ':' + itemId : section;
    openPlace(target);
    const link = /^insecure-link-(\d+)$/.exec(rule);
    const path = checkFields[rule] ?? (link ? 'basics.links.' + (link[1] - 1) + '.url'
      : section === 'summary' ? 'summary'
        : bullet !== undefined ? linePath(target, bullet)
          : rule === 'missing-end' || (rule === 'missing-dates' && section === 'education') ? target + '.end'
            : rule === 'missing-dates' ? target + '.start'
              : rule === 'insecure-link' ? target + '.url' : rule === 'no-number' ? linePath(target, 0) : '');
    if (path) focusField(path);
    else focusOn('[data-key="add link"]')?.scrollIntoView({ block: 'center' });
  }

  // ---- Words from a posting ------------------------------------------------------

  const jobSelect = byId('resume-job');
  const posting = byId('resume-posting');

  function renderJobs() {
    const jobs = (window.SkillBridgeJobs?.list?.() ?? []).filter(job => typeof job?.posting === 'string' && job.posting.trim());
    const chosen = jobSelect.value;
    byId('resume-job-field').hidden = !jobs.length;
    jobSelect.replaceChildren(...jobs.map(({ id, title, company }) => make('option', { value: id }, [title, company].filter(Boolean).join(', ') || 'Untitled job')),
      make('option', { value: '' }, 'Paste another posting'));
    if (jobs.some(({ id }) => id === chosen) || (chosen === '' && posting.value)) jobSelect.value = chosen;
    renderCoverage();
  }

  function renderCoverage() {
    const id = byId('resume-job-field').hidden ? '' : jobSelect.value;
    byId('resume-posting-field').hidden = Boolean(id);
    const text = id ? window.SkillBridgeJobs.list().find(job => job.id === id)?.posting ?? '' : posting.value;
    const host = byId('resume-coverage');
    if (!text.trim()) {
      host.replaceChildren();
      return;
    }
    const { found, missing } = resume.keywordCoverage(model, text);
    if (!found.length && !missing.length) {
      host.replaceChildren(make('p', 'help', 'No skill or tool names stood out in this text. Paste the part that lists what they ask for.'));
      return;
    }
    const chips = (title, terms, tone, none) => make('div', 'resume-terms', make('h3', '', title),
      terms.length ? make('ul', '', terms.map(term => make('li', { className: 'chip', dataset: { tone } }, term))) : make('p', 'help', none));
    host.replaceChildren(chips('In your résumé', found, 'built', 'None of the words from this posting.'), chips('Not in your résumé', missing, 'open', 'Nothing is missing.'),
      make('p', 'notice', 'This only compares spelling, so “Postgres” and “PostgreSQL” count as different words. Add one only if it is true for you.'));
  }

  // ---- Tabs -------------------------------------------------------------------

  function applyTab() {
    // Next to the editor the preview is always there, so its tab means "Edit".
    const shown = wide.matches && tab === 'preview' ? 'edit' : tab;
    view.dataset.tab = shown;
    for (const node of byId('resume-tabs').children) node.setAttribute('aria-pressed', String(node.dataset.tab === shown));
    if (tab === 'check') renderChecks();
    if (tab === 'compare') renderJobs();
  }

  function showTab(name) {
    if (tab === name) return;
    tab = name;
    applyTab();
    shell.tabChanged('resume', name);
  }

  // ---- Events -----------------------------------------------------------------

  list.addEventListener('input', event => {
    const { target: input } = event;
    const { path } = input.dataset;
    const spot = path && locate(path);
    if (!spot) return;
    spot[0][spot[1]] = input.dataset.commas === undefined ? input.value
      : input.value.split('\n').flatMap(resume.splitList).flatMap(name => resume.chunks(name, resume.limits.skillItem)).slice(0, resume.limits.skillItems);
    grow(input);
    const entry = input.closest('.resume-entry');
    fillRow(entry.querySelector('.resume-row'), entry.dataset.entry);
    const lines = input.closest('[data-lines]');
    if (lines) setLineTools(lines, lines.dataset.lines);
    if (input.getAttribute('aria-invalid') === 'true') checkAddress(input);
    changed();
  });
  list.addEventListener('focusin', event => {
    const match = /^(.+)\.(?:bullets|items)\.(\d+)$/.exec(event.target.dataset.path ?? '');
    if (!match) return;
    line = { target: match[1], index: Number(match[2]) };
    setLineTools(event.target.closest('[data-lines]'), line.target);
  });
  list.addEventListener('focusout', event => {
    if (event.target.dataset.url) checkAddress(event.target);
    // The focus has moved on by the time this runs.
    if (held) setTimeout(releaseHeld);
  });
  list.addEventListener('keydown', event => {
    const { path } = event.target.dataset;
    const match = path && /^(.+)\.(?:bullets|items)\.(\d+)$/.exec(path);
    if (match) lineKeys(event, match[1], Number(match[2]));
    if (event.key === 'Escape' && !event.isComposing && !event.defaultPrevented && place && event.target.closest('.resume-form')) {
      event.preventDefault();
      openPlace('', { focus: true });
    }
  });
  list.addEventListener('paste', event => {
    const match = /^(.+)\.(?:bullets|items)\.(\d+)$/.exec(event.target.dataset.path ?? '');
    if (match) pasteLines(event, match[1], Number(match[2]));
  });
  list.addEventListener('click', event => {
    const tool = event.target.closest('[data-line-action], [data-move]');
    if (!tool) return;
    if (tool.dataset.move) {
      const [section, id] = place.split(':');
      const index = model[section].findIndex(item => item.id === id);
      moveItem(model[section], index, Number(tool.dataset.move), describe(section, model[section][index]).title || words[section].blank);
      return;
    }
    if (tool.dataset.lineAction === 'remove') removeLine(line.target, line.index);
    else moveLine(line.target, line.index, tool.dataset.lineAction === 'up' ? -1 : 1);
  });
  list.addEventListener('compositionstart', () => { composing = true; });
  list.addEventListener('compositionend', () => { composing = false; });

  byId('resume-tabs').addEventListener('click', event => {
    const { tab: name } = event.target.closest('[data-tab]')?.dataset ?? {};
    if (name) showTab(name);
  });
  byId('resume-arrange').addEventListener('click', () => {
    if (place) tidy(place);
    place = '';
    arranging = !arranging;
    render();
  });
  byId('resume-templates').addEventListener('click', event => {
    const { templateName } = event.target.closest('[data-template-name]')?.dataset ?? {};
    if (!templateName) return;
    model.options.template = templateName;
    setLook();
    changed();
  });
  byId('resume-paper-size').append(make('option', { value: 'a4' }, 'A4'), make('option', { value: 'letter' }, 'Letter'));
  byId('resume-paper-size').addEventListener('change', event => {
    model.options.paper = event.target.value;
    changed();
  });
  byId('resume-zoom').addEventListener('click', event => {
    const actual = event.currentTarget.getAttribute('aria-pressed') !== 'true';
    event.currentTarget.setAttribute('aria-pressed', String(actual));
    paper.setZoom(actual);
  });
  // The page is a map of the editor: click a part of it to edit that part.
  byId('resume-paper').addEventListener('click', event => {
    const piece = event.target.closest('[data-edit]');
    if (!piece || event.target.closest('a') || String(window.getSelection()) || resume.isEmpty(model)) return;
    showTab('edit');
    arranging = false;
    const { edit } = piece.dataset;
    const target = edit.includes(':') || edit === 'basics' || edit === 'summary' ? edit : '';
    openPlace(target);
    if (!target) byId('resume-section-' + edit)?.scrollIntoView({ block: 'start' });
  });

  const source = byId('resume-source');
  source.addEventListener('change', async () => {
    const [file] = source.files;
    // Cleared first: a file chosen while this one is read must not be lost.
    source.value = '';
    if (file) await importFile(file);
  });
  const drop = byId('resume-drop');
  for (const type of ['dragenter', 'dragover']) {
    drop.addEventListener(type, event => {
      if (!event.dataTransfer.types.includes('Files')) return;
      event.preventDefault();
      drop.dataset.over = '';
    });
  }
  drop.addEventListener('dragleave', () => { delete drop.dataset.over; });
  drop.addEventListener('drop', event => {
    event.preventDefault();
    delete drop.dataset.over;
    const [file] = event.dataTransfer.files;
    if (file) importFile(file);
  });

  const pasteDialog = byId('resume-paste-dialog');
  const openPaste = () => pasteDialog.showModal();
  byId('resume-paste').addEventListener('click', openPaste);
  byId('resume-paste-cancel').addEventListener('click', () => pasteDialog.close());
  byId('resume-paste-use').addEventListener('click', async () => {
    const text = byId('resume-paste-text').value;
    if (!text.trim()) {
      byId('resume-paste-text').focus();
      return;
    }
    pasteDialog.close();
    try {
      // The text stays in the box until it has been taken in.
      if (await importText(text, '')) byId('resume-paste-text').value = '';
    } catch (error) {
      say(error.message, 'warn');
    }
  });
  byId('resume-blank').addEventListener('click', () => {
    started = true;
    const username = window.SkillBridgeStore?.state.profile?.username;
    if (username) model.basics.links.push({ label: 'GitHub', url: 'https://github.com/' + username });
    place = 'basics';
    restructure();
    focusField('basics.name');
  });

  menu(byId('resume-more'), { label: 'More actions', glyph: 'more', quiet: true, items: [
    { label: 'Import a file', hint: 'PDF, Word, JSON Resume or text', onClick: () => source.click() },
    { label: 'Paste text', onClick: openPaste },
    { label: 'Start over', tone: 'danger', onClick: startOver },
  ] });
  menu(byId('resume-download'), { label: 'Download', glyph: 'download', items: [
    { label: 'Word', hint: 'For forms that ask for a .docx file', onClick: () => saveAs('docx', resume.toDocx(model), resume.docxType) },
    { label: 'Plain text', hint: 'To paste into application forms', onClick: () => saveAs('txt', resume.toText(model)) },
    { label: 'Markdown', hint: 'For a README or a website', onClick: () => saveAs('md', resume.toMarkdown(model), 'text/markdown;charset=utf-8') },
    { label: 'JSON Resume', hint: 'An open format you can import here again', onClick: () => saveAs('json', JSON.stringify(resume.toJSONResume(model), null, 2), 'application/json') },
  ] });

  // The browser offers the page title as the name of the PDF.
  let screenTitle;
  byId('resume-print').addEventListener('click', () => window.print());
  window.addEventListener('beforeprint', () => {
    if (view.hidden) return;
    draw();
    screenTitle = document.title;
    document.title = [model.basics.name.trim(), 'résumé'].filter(Boolean).join(' ');
  });
  window.addEventListener('afterprint', () => {
    if (screenTitle) document.title = screenTitle;
    screenTitle = undefined;
  });

  posting.addEventListener('input', renderCoverage);
  jobSelect.addEventListener('change', renderCoverage);
  window.addEventListener('skillbridge:jobs-change', () => { if (tab === 'compare') renderJobs(); });
  window.SkillBridgeStore?.subscribe(() => { if (!view.hidden && !place) render(); });
  window.addEventListener('storage', event => {
    if (event.key === resume.storageKey || event.key === null) sync();
  });
  window.addEventListener('skillbridge:resume-change', event => { if (event.detail?.source !== 'builder') sync(); });
  window.addEventListener('pageshow', sync);
  window.addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') save(); });
  window.addEventListener('beforeunload', event => {
    if (dirty && storage !== 'ready' && !resume.isEmpty(model)) event.preventDefault();
  });
  wide.addEventListener('change', applyTab);
  document.fonts.addEventListener('loadingdone', () => { if (!view.hidden) draw(); });

  window.addEventListener('skillbridge:view', ({ detail }) => {
    if (detail.path !== 'resume') {
      save();
      setPageRule(false);
      return;
    }
    tab = detail.tab;
    sync();
    render();
    applyTab();
    draw();
    if (detail.focus) byId('workspace-heading').focus({ preventScroll: true });
  });

  // ---- Start ------------------------------------------------------------------

  const saved = resume.load();
  if (saved.ok) {
    model = saved.model;
    base = structuredClone(saved.model);
  } else {
    let raw = null;
    try {
      raw = localStorage.getItem(resume.storageKey);
    } catch {
      // Storage is closed to this page.
    }
    storage = raw === null ? 'blocked' : 'unreadable';
    showNotice();
  }
  started = !resume.isEmpty(model);
  setSaved(saved.found ? 'Saved' : 'Saves as you type', saved.found ? 'ok' : '');
  render();

  // For the jobs view: opens the comparison with one saved job chosen.
  window.SkillBridgeResumeBuilder = {
    compareWith(jobId) {
      renderJobs();
      jobSelect.value = jobId;
      shell.open('resume', { tab: 'compare' });
    },
  };
})();
