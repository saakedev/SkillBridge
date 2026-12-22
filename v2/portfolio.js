'use strict';

// The portfolio composer: choose and arrange projects, write about them, watch the
// page take shape and share it as a link. portfolio-model.js keeps the text,
// portfolio-page.js draws the page, github-evidence.js fetches repositories.
(() => {
  const { byId, make, externalLink, button } = window.SkillBridgeDom;
  const { shortest, decode, safeLink } = window.SkillBridgePortfolioCodec;
  const { create, load, fromSnapshot, formatDay } = window.SkillBridgePortfolioPage;
  const store = window.SkillBridgeStore;
  const model = window.SkillBridgePortfolio;
  const evidence = window.SkillBridgeEvidence;
  const { limits } = model;
  const view = byId('showcase');
  const firstRows = 6;
  const formatCount = new Intl.NumberFormat('en-GB');
  const toast = (...args) => window.SkillBridgeShell.toast(...args);
  const announce = text => window.SkillBridgeShell.announce(text);
  const label = item => item.source === 'github' ? item.name : item.ref;
  // Status lines are read out when they change, so leave them alone when they don't.
  const say = (id, text) => { if (byId(id).textContent !== text) byId(id).textContent = text; };
  const fetchedDay = () => formatDay(store.snapshot().fetchedAt.slice(0, 10));

  // ---- Chosen projects ------------------------------------------------------------

  let shownList;
  const meta = item => [
    item.repo?.language && make('span', '', item.repo.language),
    item.repo?.pushedAt && make('span', '', 'Pushed ' + formatDay(item.repo.pushedAt.slice(0, 10))),
    item.source === 'added' && make('span', '', 'Added by hand'),
  ].filter(Boolean);

  function counter(node, text, max) {
    node.textContent = text.length + ' of ' + max;
  }

  async function takeOff(item) {
    const position = model.chosen().findIndex(other => other.ref === item.ref);
    if (!await model.setChosen(item.ref, false)) return;
    byId(model.chosen().length ? 'portfolio-title' : 'repos-title').focus({ preventScroll: true });
    toast(label(item) + ' is off your page.', { action: 'Undo', onAction: () => model.setChosen(item.ref, true, position) });
  }

  function moveBy(item, step) {
    if (!model.move(item.ref, step)) return;
    const order = model.chosen();
    const place = order.findIndex(other => other.ref === item.ref);
    // The list was drawn again: put focus back on the same arrow, or the other one at an end.
    const row = byId('portfolio-projects').children[place];
    const [up, down] = row.querySelectorAll('[data-move]');
    const same = step < 0 ? up : down;
    (same.disabled ? (step < 0 ? down : up) : same).focus();
    announce(label(item) + ' is now ' + (place + 1) + ' of ' + order.length + '.');
  }

  function chosenRow(item, index, total) {
    const id = 'portfolio-note-' + index;
    const name = label(item);
    const count = make('span', { className: 'help pf-counter', id: id + '-count' });
    const note = make('textarea', { id, rows: 2, maxLength: limits.note, value: model.noteFor(item.ref), autocomplete: 'off',
      'aria-describedby': 'portfolio-example ' + id + '-count' });
    counter(count, note.value, limits.note);
    note.addEventListener('input', () => {
      counter(count, note.value, limits.note);
      model.setNote(item.ref, note.value);
    });
    note.addEventListener('change', renderNext);
    const arrow = (step, glyph, text, disabled) => {
      const node = button('', { className: 'icon-button', icon: glyph, title: text, 'aria-label': 'Move ' + name + ' ' + text.toLowerCase(),
        disabled, onClick: () => moveBy(item, step) });
      node.dataset.move = step;
      return node;
    };
    return make('li', { className: 'pf-chosen-item', dataset: { ref: item.ref } },
      make('div', 'pf-chosen-head',
        make('div', '', make('h3', '', externalLink(name, 'https://github.com/' + item.ref)), make('p', 'pf-meta', meta(item))),
        make('div', 'pf-chosen-actions', arrow(-1, 'up', 'Up', index === 0), arrow(1, 'down', 'Down', index === total - 1),
          button('', { className: 'icon-button', icon: 'close', title: 'Take off the page', 'aria-label': 'Take ' + name + ' off the page',
            onClick: () => takeOff(item) }))),
      make('div', 'pf-label-row',
        make('label', { htmlFor: id }, 'What you did and why it matters', make('span', 'visually-hidden', ' in ' + name)), count),
      note);
  }

  function renderChosen(chosen) {
    const list = byId('portfolio-projects');
    byId('portfolio-title').closest('section').hidden = !chosen.length;
    byId('portfolio-count').textContent = chosen.length + ' of ' + limits.repositories;
    // Drawing the list again would interrupt typing, so only do it when its rows changed.
    const key = JSON.stringify(chosen.map(({ ref, source, repo }) => [ref, source, repo?.language, repo?.pushedAt]));
    if (key !== shownList) {
      shownList = key;
      list.replaceChildren(...chosen.map((item, index) => chosenRow(item, index, chosen.length)));
      return;
    }
    chosen.forEach((item, index) => syncField(byId('portfolio-note-' + index), model.noteFor(item.ref), byId('portfolio-note-' + index + '-count')));
  }

  function syncField(field, value, count) {
    if (field.value === value || document.activeElement === field) return;
    field.value = value;
    if (count) counter(count, value, field.maxLength);
  }

  // ---- Choosing -------------------------------------------------------------------

  const filters = { query: '', language: '', sort: 'relevance', all: false };
  let changingAccount = false;

  function accountStatus(result, entry, pending) {
    const name = '@' + store.state.profile?.username;
    if (pending) return 'Fetching public repositories for @' + pending + '…';
    if (entry?.status === 'not-found') {
      return entry.message?.startsWith(name + ' was not found last time') ? entry.message
        : 'GitHub username not found: ' + name + '. Check the spelling and fetch again.';
    }
    if (entry?.status === 'failed' || entry?.status === 'cached') return entry.message ?? '';
    return result && !result.repos.length ? name + ' has no public repositories to choose from. Forks and templates are left out.' : '';
  }

  function renderAccount() {
    const { profile } = store.state;
    const result = store.snapshot();
    const entry = store.evidenceState();
    const { pending } = evidence;
    const form = byId('repos-account');
    form.hidden = Boolean(result) && !changingAccount;
    byId('repos-source').hidden = !result;
    byId('repos-change').setAttribute('aria-expanded', String(changingAccount));
    byId('repos-intro').textContent = changingAccount ? '' : 'Start with the public repositories of your GitHub account.';
    byId('repos-role-field').hidden = Boolean(profile);
    byId('repos-role').disabled = Boolean(profile);
    byId('repos-help').textContent = 'Only the username is sent to GitHub. ' + (!profile
      ? 'The role puts fitting projects first and starts your career plan.' : 'It is also the account in your career plan.');
    byId('repos-fetch').disabled = byId('repos-refresh').disabled = Boolean(pending);
    if (result) {
      byId('repos-note').textContent = result.status === 'cached'
        ? 'Cached GitHub evidence for @' + profile.username + ', retrieved ' + fetchedDay() + '. The latest refresh failed.'
        : 'Public repositories of @' + profile.username + ', fetched ' + fetchedDay() + '.';
    }
    say('repos-status', accountStatus(result, entry, pending));
  }

  function matching(items) {
    const words = filters.query.toLowerCase().split(/\s+/).filter(Boolean);
    const found = items.filter(({ ref, repo }) => {
      const text = [ref, repo?.language, repo?.description, ...repo?.topics ?? []].join(' ').toLowerCase();
      return words.every(word => text.includes(word)) && (!filters.language || repo?.language === filters.language);
    });
    if (filters.sort === 'name') return found.sort((a, b) => a.name.localeCompare(b.name, 'en'));
    if (filters.sort === 'pushed') return found.sort((a, b) => (b.repo?.pushedAt ?? '').localeCompare(a.repo?.pushedAt ?? ''));
    return found;
  }

  function libraryRow(item, full) {
    const box = make('input', { type: 'checkbox', checked: item.chosen, disabled: full && !item.chosen, 'aria-label': 'Include ' + label(item) });
    box.addEventListener('change', async () => {
      if (!await model.setChosen(item.ref, box.checked)) render();
    });
    return make('li', '', make('label', 'repos-item', box, make('span', 'repos-name', label(item)),
      make('span', 'pf-meta', meta(item), item.skills.length > 0 &&
        make('span', 'repos-fit', 'Fits your plan: ' + item.skills.map(key => careerSkills[key][0]).join(', ')))),
    item.source === 'added' && button('', { className: 'icon-button', icon: 'trash', title: 'Delete', 'aria-label': 'Delete ' + item.ref,
      onClick: () => forget(item) }));
  }

  function forget(item) {
    const restore = model.remove(item.ref);
    byId('repos-ref').focus();
    toast(item.ref + ' deleted.', { action: 'Undo', onAction: restore });
  }

  function renderLibrary(items, chosen) {
    const languages = new Map();
    for (const { repo } of items) if (repo?.language) languages.set(repo.language, (languages.get(repo.language) ?? 0) + 1);
    if (!languages.has(filters.language)) filters.language = '';
    byId('repos-filters').hidden = items.length < firstRows;
    byId('repos-language').replaceChildren(make('option', { value: '' }, 'All'),
      ...[...languages].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'en'))
        .map(([name, count]) => make('option', { value: name }, name + ' (' + count + ')')));
    byId('repos-language').value = filters.language;

    const full = chosen.length >= limits.repositories;
    const found = matching(items);
    const shown = filters.all ? found : found.slice(0, firstRows);
    const focused = document.activeElement?.closest?.('#repos-list li')?.dataset.ref;
    byId('repos-list').replaceChildren(...shown.map(item => {
      const row = libraryRow(item, full);
      row.dataset.ref = item.ref;
      return row;
    }));
    if (focused) [...byId('repos-list').children].find(row => row.dataset.ref === focused)?.querySelector('input').focus();
    byId('repos-more').hidden = shown.length === found.length;
    byId('repos-more').textContent = 'Show all ' + found.length;
    const empty = byId('repos-empty');
    empty.textContent = items.length && !found.length ? 'No repository matches. Try another word or language.'
      : full ? 'Your page is full at ' + limits.repositories + ' projects. Take one off to add another.' : '';
    empty.hidden = !empty.textContent;
  }

  // ---- About you --------------------------------------------------------------------

  const aboutFields = [['portfolio-name', 'name', limits.name], ['portfolio-headline', 'headline', limits.headline], ['portfolio-about', 'about', limits.about]];
  for (const [id, field, max] of aboutFields) {
    const input = byId(id);
    input.maxLength = max;
    input.addEventListener('input', () => {
      if (id === 'portfolio-about') counter(byId('portfolio-about-count'), input.value, max);
      model.set(field, input.value);
    });
    input.addEventListener('change', renderNext);
  }

  const linkRows = Array.from({ length: limits.links }, (_, index) => {
    const error = make('p', { className: 'pf-error', id: 'portfolio-link-error-' + index });
    const input = make('input', { type: 'text', inputMode: 'url', maxLength: limits.link, autocomplete: 'off', autocapitalize: 'off', spellcheck: false,
      placeholder: 'https://', 'aria-label': 'Link ' + (index + 1), 'aria-describedby': error.id });
    const save = () => model.set('links', linkRows.map(row => row.input.value));
    input.addEventListener('input', save);
    input.addEventListener('change', () => {
      input.value = model.completeLink(input.value);
      save();
      renderLinkErrors();
    });
    const row = make('div', '', input, error);
    byId('portfolio-links').append(row);
    return { row, input, error };
  });

  function renderLinkErrors() {
    for (const { input, error } of linkRows) {
      const wrong = Boolean(input.value.trim()) && !safeLink(model.completeLink(input.value));
      input.setAttribute('aria-invalid', String(wrong));
      error.textContent = wrong ? 'This link is left off the page until it is a full address that starts with https://.' : '';
    }
  }

  function savedResume() {
    const saved = window.SkillBridgeResume?.load?.();
    const basics = saved?.found ? saved.model?.basics : null;
    if (!basics) return null;
    const links = (Array.isArray(basics.links) ? basics.links : []).map(link => safeLink(link?.url)).filter(Boolean);
    return basics.name || basics.headline ? { name: basics.name, headline: basics.headline, links: links.slice(0, limits.links) } : null;
  }

  function renderAbout() {
    const { state } = model;
    for (const [id, field] of aboutFields) syncField(byId(id), state[field]);
    counter(byId('portfolio-about-count'), byId('portfolio-about').value, limits.about);
    linkRows.forEach(({ row, input }, index) => {
      syncField(input, state.links[index] ?? '');
      row.hidden = index > 0 && !input.value && !linkRows[index - 1].input.value;
    });
    if (!linkRows.some(({ input }) => input === document.activeElement)) renderLinkErrors();
    byId('portfolio-from-resume').hidden = Boolean(state.name || state.headline) || !savedResume();
  }

  byId('portfolio-from-resume').addEventListener('click', () => {
    const basics = savedResume();
    if (!basics) return;
    model.set('name', basics.name);
    model.set('headline', basics.headline);
    if (!model.state.links.some(Boolean)) model.set('links', basics.links);
    renderNext();
    byId('portfolio-name').focus();
  });

  // ---- One next step -----------------------------------------------------------------

  function nextStep() {
    const chosen = model.chosen();
    if (!chosen.length) return null;
    const bare = chosen.findIndex(item => !model.noteFor(item.ref).trim());
    if (bare >= 0) {
      return ['Say what you did in ' + label(chosen[bare]) + '. The note is the first thing people read.', 'Write the note', 'portfolio-note-' + bare];
    }
    if (!model.state.name.trim()) return ['Put your name on the page, so people know whose work this is.', 'Add your name', 'portfolio-name'];
    if (!model.state.headline.trim()) return ['Say what you do in one line under your name.', 'Add a headline', 'portfolio-headline'];
    return null;
  }

  // Runs when a field is left rather than on every key, so it does not flicker.
  function renderNext() {
    const step = nextStep();
    byId('portfolio-next').hidden = !step;
    if (!step) return;
    const [text, action, target] = step;
    byId('portfolio-next-text').textContent = text;
    byId('portfolio-next-action').textContent = action;
    byId('portfolio-next-action').onclick = () => {
      const field = byId(target);
      field.scrollIntoView({ block: 'center' });
      field.focus({ preventScroll: true });
    };
  }

  // ---- Preview -----------------------------------------------------------------------

  // Details read for this preview, kept in memory until the saved evidence is renewed.
  const live = new Map();
  let liveSince;
  let preview;
  let loading = false;

  function detailsOf(items) {
    const since = store.snapshot()?.fetchedAt;
    if (since !== liveSince) live.clear();
    liveSince = since;
    const byRef = new Map(items.map(item => [item.ref, item]));
    return ref => {
      const item = byRef.get(ref);
      return live.get(ref) ?? (item?.repo ? fromSnapshot(item.repo, item.languages) : { state: 'later' });
    };
  }

  // Exactly what the link holds, or the text as typed while there is no valid link.
  function pageData() {
    const data = model.data();
    const link = shortest(data);
    return { link, data: link.hash ? decode(link.hash).data : data };
  }

  function renderPreview(data, chosen) {
    const ghost = !data.r.length;
    const shown = ghost ? { ...data, n: data.n || 'Your name', h: data.h || 'What you do, in one line' } : data;
    preview = create({ data: shown, level: 3, details: detailsOf(chosen), ghost });
    byId('portfolio-preview').replaceChildren(preview.root);
    byId('portfolio-preview-load').hidden = ghost;
    byId('portfolio-preview-load').disabled = loading;
    if (loading) return;
    const lost = chosen.filter(item => live.get(item.ref)?.state === 'missing');
    say('portfolio-preview-note', ghost ? 'This is where your page takes shape.'
      : lost.length ? 'Not found on GitHub as a public repository: ' + lost.map(item => item.ref).join(', ') + '. Check the address.'
        : chosen.every(item => live.has(item.ref)) ? 'This is what visitors see now.'
          : store.snapshot() ? 'Details are from ' + fetchedDay() + '. Visitors get fresh ones from GitHub.' : 'Visitors get the details from GitHub.');
  }

  byId('portfolio-preview-load').addEventListener('click', async () => {
    const refs = model.chosen().map(item => item.ref);
    loading = true;
    byId('portfolio-preview-load').disabled = true;
    say('portfolio-preview-note', 'Reading ' + refs.length + (refs.length === 1 ? ' repository' : ' repositories') + ' from GitHub…');
    let limited = false;
    await load(refs, { onDetails(ref, details) {
      limited ||= details.state === 'limited' || details.problem === 'limited';
      // A failed read must not replace details that are already here.
      if (details.state === 'ok' || details.state === 'missing') live.set(ref, details);
      preview.show(ref, live.get(ref) ?? details);
    } });
    loading = false;
    render();
    if (limited) say('portfolio-preview-note', 'GitHub is limiting requests from this network. Try again in an hour.');
  });

  // ---- Sharing ----------------------------------------------------------------------

  let published = '';
  let currentKey = '';

  // saake.dev/lab/skillbridge/ is the lasting address there; it redirects to a release.
  function publicUrl(hash) {
    const legacy = location.hostname === 'saake.dev' || location.hostname === 'www.saake.dev';
    const url = legacy ? new URL('https://saake.dev/lab/skillbridge/') : new URL('portfolio.html', location.href);
    url.hash = hash;
    return url.href;
  }

  function renderShare({ hash, version, error }, chosen) {
    const result = store.snapshot();
    const cached = result?.status === 'cached' && chosen.some(item => item.source === 'github');
    const key = [hash ?? error, cached && result.fetchedAt].join('|');
    byId('share-terms').textContent = version !== 'v1'
      ? 'Everything you typed is inside the link. Anyone who has the link can read it, so leave out anything private.'
      : 'The link holds only the addresses of the projects you chose. Anyone who has it can open the page.';
    byId('portfolio-share').hidden = !chosen.length;
    say('share-status', [error, cached && 'Cached public evidence retrieved ' + fetchedDay() + '.'].filter(Boolean).join(' '));
    byId('share-status').dataset.tone = error ? 'warn' : '';
    byId('share-create').disabled = !hash;
    byId('share-room').hidden = version !== 'v2';
    if (version === 'v2') {
      byId('share-meter').max = limits.hash;
      byId('share-meter').value = hash.length;
      byId('share-room-text').textContent = formatCount.format(limits.hash - hash.length) + ' characters left in the link.' +
        (hash.length > 2000 ? ' Some chat apps cut long links, so open it once after you send it.' : '');
    }
    if (key === currentKey) return;
    currentKey = key;
    if (!published) return;
    published = '';
    byId('share-result').hidden = true;
    byId('share-url').value = '';
    byId('share-preview').removeAttribute('href');
    byId('share-feedback').textContent = hash ? 'The page has changed. Create a new link for this version. Links you already sent keep the old one.' : '';
  }

  byId('share-create').addEventListener('click', () => {
    store.sync();
    render();
    const { link } = pageData();
    if (!link.hash) return;
    published = publicUrl(link.hash);
    byId('share-url').value = published;
    byId('share-preview').href = published;
    byId('share-result').hidden = false;
    byId('share-feedback').textContent = 'Public link ready to share.';
  });

  byId('share-copy').addEventListener('click', async () => {
    const link = published;
    const feedback = byId('share-feedback');
    try {
      await navigator.clipboard.writeText(link);
      if (published === link) feedback.textContent = 'Public link copied.';
    } catch {
      if (published !== link) return;
      byId('share-url').focus();
      byId('share-url').select();
      feedback.textContent = 'Link selected. Use your device’s Copy command.';
    }
  });

  // ---- Files --------------------------------------------------------------------------

  function evidenceNote(chosen) {
    const result = store.snapshot();
    if (!result || !chosen.some(item => item.source === 'github')) return '';
    return result.status === 'cached' ? 'Cached GitHub evidence, retrieved ' + fetchedDay() + '. The latest refresh failed.'
      : 'GitHub details retrieved ' + fetchedDay() + '.';
  }

  function textOf(data, details, source) {
    const intro = [data.n || 'Project portfolio', data.h, data.a, ...data.l].filter(Boolean).join('\n');
    const projects = data.r.map(([ref, text]) => {
      const { repo, primary, languages } = details(ref);
      const language = primary || languages?.[0]?.[0];
      return [ref.split('/')[1], text, repo?.description,
        [language && 'Main language: ' + language + '.', repo?.pushed && 'Last push: ' + formatDay(repo.pushed) + '.',
          repo?.licence && 'Licence: ' + repo.licence + '.'].filter(Boolean).join(' '),
        'https://github.com/' + ref, repo?.homepage].filter(Boolean).join('\n');
    });
    return [intro, ...projects, source].filter(Boolean).join('\n\n') + '\n';
  }

  window.SkillBridgeExports.provide('portfolio', () => {
    const chosen = model.chosen();
    if (!chosen.length) return null;
    const { data } = pageData();
    const details = detailsOf(chosen);
    const source = evidenceNote(chosen);
    return {
      text: textOf(data, details, source),
      render: container => container.replaceChildren(create({ data, level: 2, details, source }).root),
    };
  });

  // ---- Everything together --------------------------------------------------------------

  function renderText(chosen = model.chosen()) {
    const { link, data } = pageData();
    byId('portfolio-problem').textContent = model.problem;
    byId('portfolio-problem').hidden = !model.problem;
    renderChosen(chosen);
    renderAbout();
    renderPreview(data, chosen);
    renderShare(link, chosen);
  }

  function render() {
    const chosen = model.chosen();
    renderAccount();
    renderLibrary(model.repositories(), chosen);
    renderText(chosen);
    for (const id of ['portfolio-download', 'portfolio-print']) byId(id).disabled = !chosen.length;
    // While someone types, the step they are on stays put. It moves when they leave the field.
    if (!document.activeElement?.matches('.composer-edit :is(textarea, [type="text"])')) renderNext();
  }

  byId('repos-role').append(make('option', { value: '' }, 'Choose a role'),
    ...Object.entries(careerRoles).map(([key, role]) => make('option', { value: key }, role.title)));
  byId('repos-sort').append(...[['relevance', 'Best fit'], ['pushed', 'Last push'], ['name', 'Name']]
    .map(([value, text]) => make('option', { value }, text)));
  byId('repos-user').addEventListener('input', event => event.target.setCustomValidity(''));

  byId('repos-account').addEventListener('submit', async event => {
    event.preventDefault();
    const field = byId('repos-user');
    const username = field.value.trim().toLowerCase();
    if (!githubName.test(username)) {
      field.setCustomValidity('Enter a GitHub username with letters, digits and single hyphens.');
      field.reportValidity();
      return;
    }
    if (username !== store.state.profile?.username && !await evidence.useAccount(username, byId('repos-role').value)) return;
    changingAccount = false;
    await evidence.refresh();
    if (byId('repos-account').hidden) byId('repos-title').focus({ preventScroll: true });
  });
  byId('repos-refresh').addEventListener('click', evidence.refresh);
  byId('repos-change').addEventListener('click', () => {
    changingAccount = !changingAccount;
    renderAccount();
    if (changingAccount) byId('repos-user').focus();
  });

  byId('repos-query').addEventListener('input', event => {
    filters.query = event.target.value;
    render();
  });
  for (const key of ['language', 'sort']) {
    byId('repos-' + key).addEventListener('change', event => {
      filters[key] = event.target.value;
      render();
    });
  }
  byId('repos-more').addEventListener('click', () => {
    filters.all = true;
    render();
    byId('repos-list').children[firstRows]?.querySelector('input').focus();
  });

  byId('repos-ref').addEventListener('input', () => { byId('repos-add-error').textContent = ''; });
  byId('repos-add').addEventListener('submit', async event => {
    event.preventDefault();
    const field = byId('repos-ref');
    const { ref, error } = await model.add(field.value);
    byId('repos-add-error').textContent = error ?? '';
    field.setAttribute('aria-invalid', String(Boolean(error)));
    if (error) return field.focus();
    field.value = '';
    announce(ref + ' is on your page.');
    toast(ref + ' is on your page.');
  });

  // Phones show one side at a time.
  for (const tab of view.querySelectorAll('[data-pane-button]')) {
    tab.addEventListener('click', () => {
      view.dataset.pane = tab.dataset.paneButton;
      for (const other of view.querySelectorAll('[data-pane-button]')) other.setAttribute('aria-pressed', String(other === tab));
      window.scrollTo(0, 0);
    });
  }

  function fillAccount() {
    byId('repos-user').value = store.state.profile?.username ?? '';
  }

  store.subscribe(change => {
    if (change.userChanged) {
      changingAccount = false;
      fillAccount();
    }
    render();
  });
  evidence.onChange(renderAccount);
  window.addEventListener('skillbridge:portfolio-change', event => event.detail.text ? renderText() : render());
  window.addEventListener('skillbridge:resume-change', renderAbout);
  window.addEventListener('skillbridge:view', event => { if (event.detail.path === 'portfolio') renderAbout(); });
  fillAccount();
  render();
})();
