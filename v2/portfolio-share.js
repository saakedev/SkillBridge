(() => {
  'use strict';

  const maxRepositories = 12;
  const ownerPattern = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
  const repoPattern = /^[A-Za-z0-9_.-]{1,100}$/;
  const maxFragment = 1720;
  const githubOrigin = 'https://github.com';
  const githubApi = 'https://api.github.com/repos/';
  const version = 'v1';
  const fragmentPrefix = 'portfolio-';

  // The legacy site redirects the stable entry to a versioned index without a
  // fragment of its own. Move to the sibling visitor document before mounting.
  if (/^\/lab\/skillbridge\/r-[a-f0-9]{12}\/(?:index\.html)?$/.test(location.pathname) &&
      /^#portfolio-v\d/.test(location.hash)) {
    const visitor = new URL('portfolio.html', location.href);
    visitor.hash = location.hash;
    document.documentElement.hidden = true;
    location.replace(visitor.href);
    return;
  }

  function isRepository(ref) {
    const parts = ref.split('/');
    if (parts.length !== 2) return false;
    const [owner, repo] = parts;
    return ownerPattern.test(owner) && repoPattern.test(repo) && repo !== '.' && repo !== '..';
  }

  function decode(hash) {
    if (!hash) return { error: 'This portfolio link is missing its project list.' };
    if (hash.length > maxFragment) return { error: 'This portfolio link is invalid or incomplete.' };
    const match = /^#portfolio-(v\d+)=(.*)$/.exec(hash);
    if (match && match[1] !== version) return { error: 'This portfolio link uses an unsupported version.' };
    const refs = match?.[2].split(',') ?? [];
    if (!refs.length || refs.length > maxRepositories || !refs.every(isRepository) ||
        new Set(refs.map(ref => ref.toLowerCase())).size !== refs.length) {
      return { error: 'This portfolio link is invalid or incomplete.' };
    }
    return { refs };
  }

  function publicUrl(refs) {
    const legacy = location.hostname === 'saake.dev' || location.hostname === 'www.saake.dev';
    const url = legacy
      ? new URL('https://saake.dev/lab/skillbridge/')
      : new URL('portfolio.html', location.href);
    url.hash = fragmentPrefix + version + '=' + refs.join(',');
    return url.href;
  }

  function readSelection() {
    const snapshot = window.getSkillBridgePortfolio?.();
    if (typeof snapshot?.username !== 'string' || !ownerPattern.test(snapshot.username) ||
        !Array.isArray(snapshot.projects)) return null;
    const { status, fetchedAt } = snapshot.evidence ?? {};
    const date = typeof fetchedAt === 'string' ? new Date(fetchedAt) : null;
    if ((status !== 'snapshot' && status !== 'cached') || !date || !Number.isFinite(date.getTime())) return null;

    const refs = new Map();
    for (const project of snapshot.projects) {
      if (typeof project?.name !== 'string' || typeof project.url !== 'string') return null;
      const ref = snapshot.username + '/' + project.name;
      if (!isRepository(ref) || project.url.toLowerCase() !== (githubOrigin + '/' + ref).toLowerCase()) return null;
      refs.set(ref.toLowerCase(), ref);
    }
    return { refs: [...refs.values()].sort((a, b) => a.localeCompare(b, 'en')), status, date };
  }

  function mountPublisher(root) {
    const find = id => root.querySelector('#share-' + id);
    const create = find('create');
    const selection = find('selection');
    const status = find('status');
    const result = find('result');
    const field = find('url');
    const preview = find('preview');
    const feedback = find('feedback');
    let currentKey;
    let published = '';

    function resetLink() {
      published = '';
      result.hidden = true;
      field.value = '';
      preview.removeAttribute('href');
      feedback.textContent = '';
    }

    function sync() {
      const selected = readSelection();
      const refs = selected?.refs ?? [];
      const eligible = refs.length > 0 && refs.length <= maxRepositories;
      const key = selected ? [selected.status, selected.date.toISOString(), ...refs].join('|') : '';
      create.disabled = !eligible;
      if (key !== currentKey) {
        currentKey = key;
        resetLink();
        selection.replaceChildren(...refs.map(ref => {
          const row = document.createElement('li');
          row.textContent = ref;
          return row;
        }));
        selection.hidden = refs.length === 0;
        const selectionStatus = !refs.length ? 'Select a public repository to create a link.'
          : !eligible ? 'Select up to ' + maxRepositories + ' repositories to create a link.'
          : refs.length + (refs.length === 1 ? ' repository selected.' : ' repositories selected.');
        const cachedStatus = selected?.status === 'cached'
          ? ' Cached public evidence retrieved ' + selected.date.toISOString().slice(0, 10) + '.'
          : '';
        status.textContent = selectionStatus + cachedStatus;
      }
      return eligible ? refs : null;
    }

    create.addEventListener('click', () => {
      const refs = sync();
      if (!refs) return;
      published = publicUrl(refs);
      field.value = published;
      preview.href = published;
      result.hidden = false;
      feedback.textContent = 'Public link ready to share.';
    });

    find('copy').addEventListener('click', async () => {
      if (!sync() || !published) return;
      const link = published;
      try {
        await navigator.clipboard.writeText(link);
        if (published === link) feedback.textContent = 'Public link copied.';
      } catch {
        if (published !== link) return;
        field.focus();
        field.select();
        feedback.textContent = 'Link selected. Use your device’s Copy command.';
      }
    });

    preview.addEventListener('click', event => {
      if (!sync() || !published) event.preventDefault();
    });
    window.addEventListener('skillbridge:portfolio-change', sync);
    sync();
  }

  const approvedLanguages = new Set([
    'Assembly', 'Astro', 'Batchfile', 'C', 'C#', 'C++', 'CMake', 'CSS', 'Clojure', 'Dart',
    'Dockerfile', 'Elixir', 'Go', 'Haskell', 'HTML', 'Java', 'JavaScript', 'JSON', 'Julia',
    'Jupyter Notebook', 'Kotlin', 'Lua', 'Makefile', 'Markdown', 'Nix', 'Objective-C',
    'Perl', 'PHP', 'PowerShell', 'Python', 'R', 'Ruby', 'Rust', 'Scala', 'SCSS', 'Shell',
    'SQL', 'Svelte', 'Swift', 'TeX', 'TypeScript', 'Vue', 'WebAssembly', 'YAML', 'Zig',
  ]);
  const licenseLabels = new Map([
    ['0BSD', '0BSD'], ['AGPL-3.0', 'AGPL 3.0'], ['Apache-2.0', 'Apache 2.0'],
    ['BSD-2-Clause', 'BSD 2-Clause'], ['BSD-3-Clause', 'BSD 3-Clause'],
    ['CC0-1.0', 'CC0 1.0'], ['CC-BY-4.0', 'CC BY 4.0'], ['CC-BY-SA-4.0', 'CC BY-SA 4.0'],
    ['EPL-2.0', 'EPL 2.0'], ['GPL-2.0', 'GPL 2.0'], ['GPL-3.0', 'GPL 3.0'],
    ['LGPL-2.1', 'LGPL 2.1'], ['LGPL-3.0', 'LGPL 3.0'], ['MIT', 'MIT'],
    ['MPL-2.0', 'MPL 2.0'], ['Unlicense', 'Unlicense'], ['ISC', 'ISC'], ['Zlib', 'zlib'],
  ]);
  const formatDate = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' });
  const formatShare = new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 1 });

  function element(tag, className, value) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (value) node.textContent = value;
    return node;
  }

  function repositoryRow(ref) {
    const [owner, name] = ref.split('/');
    const row = element('li', 'public-project');
    const header = element('div', 'public-project-header');
    const identity = element('div', 'public-project-identity');
    identity.append(element('h2', '', name), element('p', 'public-project-owner', 'GitHub · ' + owner));
    const source = element('a', 'public-project-source', 'View source');
    source.href = githubOrigin + '/' + ref;
    source.rel = 'noreferrer';
    source.setAttribute('aria-label', 'View source on GitHub for ' + ref);
    header.append(identity, source);
    const state = element('p', 'public-project-state', 'Loading GitHub details…');
    row.append(header, state);
    return { ref, row, state };
  }

  function renderMetadata(card, data) {
    const facts = element('dl', 'public-project-facts');
    const push = typeof data.pushed_at === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(data.pushed_at)
      ? new Date(data.pushed_at) : null;
    let date = 'Not reported';
    if (push && Number.isFinite(push.getTime()) && push.toISOString().slice(0, 10) === data.pushed_at.slice(0, 10)) {
      date = element('time', '', formatDate.format(push));
      date.dateTime = data.pushed_at.slice(0, 10);
    }
    const license = licenseLabels.get(data.license?.spdx_id) ?? 'License not identified';
    for (const [label, value] of [['Last push', date], ['License', license]]) {
      const fact = element('div');
      const description = element('dd');
      description.append(value);
      fact.append(element('dt', '', label), description);
      facts.append(fact);
    }
    card.state.before(facts);
    return facts;
  }

  function renderLanguages(card, data) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
    const bytes = Object.entries(data).filter(([, size]) => Number.isSafeInteger(size) && size > 0);
    const total = bytes.reduce((sum, [, size]) => sum + size, 0);
    if (!Number.isSafeInteger(total) || total === 0) return false;
    const named = bytes.filter(([name]) => approvedLanguages.has(name))
      .sort((a, b) => b[1] - a[1]).slice(0, 4);
    const other = total - named.reduce((sum, [, size]) => sum + size, 0);
    const entries = other ? [...named, ['Other', other]] : named;
    const section = element('section', 'public-language');
    const bar = element('div', 'public-language-bar');
    bar.setAttribute('aria-hidden', 'true');
    const legend = element('ul', 'public-language-legend');
    entries.forEach(([language, size], index) => {
      const share = size / total;
      const series = language === 'Other' ? 'other' : String(index);
      const segment = element('span', 'public-language-color');
      segment.dataset.series = series;
      segment.style.flexGrow = String(share);
      const swatch = element('span', 'public-language-color');
      swatch.dataset.series = series;
      swatch.setAttribute('aria-hidden', 'true');
      const label = element('li');
      label.append(swatch, element('span', '', language + ' ' + (share < .001 ? '<0.1%' : formatShare.format(share))));
      bar.append(segment);
      legend.append(label);
    });
    section.append(element('h3', '', 'Languages by code bytes'), bar, legend);
    card.state.before(section);
    return true;
  }

  function mountVisitor(root) {
    const list = root.querySelector('#public-projects');
    const message = root.querySelector('#public-portfolio-status');
    const availability = root.querySelector('#public-portfolio-availability');
    const limitedMessage = 'GitHub is limiting requests. Try again later.';
    const missingMessage = 'This repository is no longer available at this public address.';
    let pending;
    let limited = false;

    async function request(ref, signal) {
      if (limited) return { state: 'limited' };
      try {
        const response = await fetch(githubApi + ref, {
          credentials: 'omit', redirect: 'manual', referrerPolicy: 'no-referrer',
          headers: { Accept: 'application/vnd.github+json' },
          signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
        });
        if (signal.aborted) return { state: 'unavailable' };
        if (response.status === 403 || response.status === 429) {
          limited = true;
          return { state: 'limited' };
        }
        if (response.type === 'opaqueredirect' || response.status === 404 || response.status === 410) {
          return { state: 'missing' };
        }
        if (response.ok) return { state: 'ok', data: await response.json() };
      } catch {
        // Source links remain available if an API request fails or times out.
      }
      return { state: 'unavailable' };
    }

    async function loadCard(card, signal) {
      const repo = await request(card.ref, signal);
      if (signal.aborted) return;
      if (repo.state !== 'ok') {
        card.state.textContent = repo.state === 'limited' ? limitedMessage
          : repo.state === 'missing' ? missingMessage : 'GitHub details unavailable.';
        return;
      }
      const data = repo.data;
      if (data?.private !== false || data.visibility !== 'public' ||
          typeof data.full_name !== 'string' || data.full_name.toLowerCase() !== card.ref.toLowerCase()) {
        card.state.textContent = missingMessage;
        return;
      }
      const facts = renderMetadata(card, data);
      const languages = await request(card.ref + '/languages', signal);
      if (signal.aborted) return;
      if (languages.state === 'missing') {
        facts.remove();
        card.state.textContent = missingMessage;
      } else if (languages.state === 'ok' && renderLanguages(card, languages.data)) {
        card.state.hidden = true;
      } else {
        card.state.textContent = languages.state === 'limited' ? limitedMessage : 'Language breakdown unavailable.';
      }
    }

    function loadEvidence(cards, signal) {
      let next = 0;
      async function worker() {
        while (next < cards.length && !signal.aborted) {
          await loadCard(cards[next++], signal);
        }
      }
      // Two workers, each making one request at a time, only for shared references.
      void worker();
      if (cards.length > 1) void worker();
    }

    function render() {
      pending?.abort();
      const { refs, error } = decode(location.hash);
      list.replaceChildren();
      list.hidden = !refs;
      availability.hidden = !refs;
      message.hidden = !error;
      message.textContent = error ? error + ' Ask the sender for a new link.' : '';
      if (!refs) return;
      const cards = refs.map(repositoryRow);
      list.append(...cards.map(card => card.row));
      pending = new AbortController();
      loadEvidence(cards, pending.signal);
    }

    window.addEventListener('hashchange', render);
    render();
  }

  function mount() {
    const publisher = document.getElementById('portfolio-share');
    if (publisher) mountPublisher(publisher);
    const visitor = document.getElementById('public-portfolio');
    if (visitor) mountVisitor(visitor);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount, { once: true });
  else mount();
})();
