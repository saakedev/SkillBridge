(() => {
  'use strict';

  const maxRepositories = 12;
  const ownerPattern = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
  const repoPattern = /^[A-Za-z0-9_.-]{1,100}$/;
  const maxFragment = 1720;
  const githubOrigin = 'https://github.com';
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

  function mountVisitor(root) {
    const list = root.querySelector('#public-projects');
    const message = root.querySelector('#public-portfolio-status');
    const availability = root.querySelector('#public-portfolio-availability');

    function render() {
      const { refs, error } = decode(location.hash);
      list.replaceChildren();
      list.hidden = !refs;
      availability.hidden = !refs;
      message.hidden = !error;
      message.textContent = error ? error + ' Ask the sender for a new link.' : '';
      if (!refs) return;
      for (const ref of refs) {
        const row = document.createElement('li');
        const link = document.createElement('a');
        link.href = githubOrigin + '/' + ref;
        link.rel = 'noreferrer';
        link.textContent = ref;
        row.append(link);
        list.append(row);
      }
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
