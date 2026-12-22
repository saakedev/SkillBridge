'use strict';

// The shared portfolio page. portfolio.html shows it to visitors; the workspace
// uses the same code for its preview and its PDF, so what people see while they
// edit is what they send.
//
//   create({ data, level, details, ghost, source }) -> { root, list, show(ref, details) }
//     data: what SkillBridgePortfolioCodec.decode returns. level: heading level of
//     the name. details(ref): what is known about a repository so far. source: one
//     line on where the details come from, for a file the owner makes; without it
//     the page says that the words are the sender's.
//   load(refs, { signal, onDetails }) reads public details from api.github.com
//   fromSnapshot(repo, languages) -> details from evidence saved in the workspace
//
// Details are { state, repo, languages, primary, problem }. state is 'loading',
// 'ok', 'missing', 'limited', 'unavailable' or 'later' (read when the page opens).
// Everything from a link or from GitHub becomes text nodes, never markup.
window.SkillBridgePortfolioPage = (() => {
  const { make } = window.SkillBridgeDom;
  const { safeLink } = window.SkillBridgePortfolioCodec;
  const githubOrigin = 'https://github.com';
  const githubApi = 'https://api.github.com/repos/';
  const maxTopics = 6;
  const messages = {
    loading: 'Loading GitHub details…',
    later: 'Details load from GitHub when the page opens.',
    limited: 'GitHub is limiting requests. Try again later.',
    missing: 'This repository is no longer available at this public address.',
    unavailable: 'GitHub details unavailable.',
    languages: 'Language breakdown unavailable.',
  };

  const knownLanguages = new Set([
    'Assembly', 'Astro', 'Batchfile', 'Blade', 'C', 'C#', 'C++', 'CMake', 'CSS', 'Clojure', 'CoffeeScript', 'Crystal', 'Dart',
    'Dockerfile', 'EJS', 'Elixir', 'Elm', 'Erlang', 'F#', 'Fortran', 'GDScript', 'GLSL', 'Go', 'Groovy', 'HCL', 'Handlebars',
    'Haskell', 'HTML', 'Java', 'JavaScript', 'JSON', 'Julia', 'Jupyter Notebook', 'Kotlin', 'Less', 'Lua', 'MATLAB', 'MDX',
    'Makefile', 'Markdown', 'Nim', 'Nix', 'OCaml', 'Objective-C', 'PLpgSQL', 'Perl', 'PHP', 'PowerShell', 'Python', 'R', 'Ruby',
    'Rust', 'Sass', 'Scala', 'SCSS', 'Shell', 'Solidity', 'SQL', 'Starlark', 'Svelte', 'Swift', 'TeX', 'TSQL', 'Twig', 'TypeScript',
    'Verilog', 'VHDL', 'Vim Script', 'Visual Basic .NET', 'Vue', 'WebAssembly', 'XSLT', 'YAML', 'Zig',
  ]);
  const licenceLabels = new Map([
    ['0BSD', '0BSD'], ['AGPL-3.0', 'AGPL 3.0'], ['Apache-2.0', 'Apache 2.0'],
    ['BSD-2-Clause', 'BSD 2-Clause'], ['BSD-3-Clause', 'BSD 3-Clause'],
    ['CC0-1.0', 'CC0 1.0'], ['CC-BY-4.0', 'CC BY 4.0'], ['CC-BY-SA-4.0', 'CC BY-SA 4.0'],
    ['EPL-2.0', 'EPL 2.0'], ['GPL-2.0', 'GPL 2.0'], ['GPL-3.0', 'GPL 3.0'],
    ['LGPL-2.1', 'LGPL 2.1'], ['LGPL-3.0', 'LGPL 3.0'], ['MIT', 'MIT'],
    ['MPL-2.0', 'MPL 2.0'], ['Unlicense', 'Unlicense'], ['ISC', 'ISC'], ['Zlib', 'zlib'],
  ]);
  const formatDate = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' });
  const formatShare = new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 1 });
  const formatCount = new Intl.NumberFormat('en-GB');

  // ---- What GitHub says about a repository --------------------------------------

  function dayOf(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)) return '';
    const date = new Date(value);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value.slice(0, 10) ? value.slice(0, 10) : '';
  }

  // Descriptions are free text from strangers: one line, no invisible characters.
  function oneLine(value) {
    if (typeof value !== 'string') return '';
    const line = value.replace(/[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069\ufeff]/g, ' ').replace(/\s+/g, ' ').trim();
    return line.length > 350 ? line.slice(0, 349).trimEnd() + '…' : line;
  }

  const facts = ({ pushed, spdx, stars, description, homepage, topics }) => ({
    pushed: dayOf(pushed),
    licence: licenceLabels.get(spdx) ?? '',
    stars: Number.isSafeInteger(stars) && stars > 0 ? stars : 0,
    description: oneLine(description),
    homepage: safeLink(homepage),
    topics: Array.isArray(topics) ? topics.filter(topic => typeof topic === 'string' && /^[a-z\d-]{1,50}$/.test(topic)) : [],
  });

  function fromGitHub(data, ref) {
    if (data?.private !== false || data.visibility !== 'public' ||
        typeof data.full_name !== 'string' || data.full_name.toLowerCase() !== ref.toLowerCase()) return null;
    return facts({ ...data, pushed: data.pushed_at, spdx: data.license?.spdx_id, stars: data.stargazers_count });
  }

  function fromSnapshot(repo, languages) {
    return { state: 'ok', repo: facts({ ...repo, pushed: repo.pushedAt, spdx: repo.licence }),
      languages: shares(languages), primary: knownLanguages.has(repo.language) ? repo.language : '' };
  }

  // Up to four named languages and the rest, as shares of all code bytes, or null.
  function shares(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
    const bytes = Object.entries(data).filter(([, size]) => Number.isSafeInteger(size) && size > 0);
    const total = bytes.reduce((sum, [, size]) => sum + size, 0);
    if (!Number.isSafeInteger(total) || total === 0) return null;
    const named = bytes.filter(([name]) => knownLanguages.has(name)).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const other = total - named.reduce((sum, [, size]) => sum + size, 0);
    return [...named, ...(other ? [['Other', other]] : [])].map(([name, size]) => [name, size / total]);
  }

  function load(refs, { signal = new AbortController().signal, onDetails }) {
    let limited = false;

    async function request(path) {
      if (limited) return { state: 'limited' };
      try {
        const response = await fetch(githubApi + path, {
          credentials: 'omit', redirect: 'manual', referrerPolicy: 'no-referrer',
          headers: { Accept: 'application/vnd.github+json' },
          signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
        });
        if (response.status === 403 || response.status === 429) {
          limited = true;
          return { state: 'limited' };
        }
        if (response.type === 'opaqueredirect' || response.status === 404 || response.status === 410) return { state: 'missing' };
        if (response.ok) return { state: 'ok', data: await response.json() };
      } catch {
        // Notes and source links stay on the page if a request fails or times out.
      }
      return { state: 'unavailable' };
    }

    async function read(ref) {
      const answer = await request(ref);
      if (signal.aborted) return;
      if (answer.state !== 'ok') return onDetails(ref, { state: answer.state });
      const repo = fromGitHub(answer.data, ref);
      if (!repo) return onDetails(ref, { state: 'missing' });
      onDetails(ref, { state: 'ok', repo, problem: 'loading' });
      const second = await request(ref + '/languages');
      if (signal.aborted) return;
      if (second.state === 'missing') return onDetails(ref, { state: 'missing' });
      const languages = second.state === 'ok' ? shares(second.data) : null;
      onDetails(ref, { state: 'ok', repo, languages,
        problem: languages ? '' : second.state === 'limited' ? 'limited' : 'languages' });
    }

    let next = 0;
    async function worker() {
      while (next < refs.length && !signal.aborted) await read(refs[next++]);
    }
    // Two workers, each making one request at a time, only for shared references.
    return Promise.all([worker(), refs.length > 1 && worker()]);
  }

  // ---- Layout -------------------------------------------------------------------

  function newTab(label, url, className, describe = '') {
    return make('a', { className, href: url, target: '_blank', rel: 'noopener noreferrer' }, label,
      make('span', 'visually-hidden', describe + ' (opens in a new tab)'));
  }

  const shortAddress = url => url.replace(/^https:\/\/(?:www\.)?/, '').replace(/\/$/, '');
  const plural = (count, word) => count + ' ' + word + (count === 1 ? '' : 's');

  function languageBlock(entries) {
    const color = (name, index) => make('span', { className: 'public-language-color', 'aria-hidden': 'true',
      dataset: { series: name === 'Other' ? 'other' : String(index) } });
    const bar = make('div', { className: 'public-language-bar', 'aria-hidden': 'true' }, entries.map(([name, share], index) => {
      if (share < .01) return null; // too thin to see; the list below still names it
      const segment = color(name, index);
      segment.style.flexGrow = String(share);
      return segment;
    }));
    return [bar, make('ul', { className: 'public-language-legend', 'aria-label': 'Languages by code bytes' },
      entries.map(([name, share], index) => make('li', '', color(name, index),
        make('span', '', name + ' ' + (share < .001 ? '<0.1%' : formatShare.format(share))))))];
  }

  function factRows(repo, primary) {
    const loading = () => make('span', 'folio-bone');
    const rows = repo ? [
      primary && ['Language', primary],
      ['Last push', repo.pushed
        ? make('time', { dateTime: repo.pushed }, formatDate.format(new Date(repo.pushed))) : 'Not reported'],
      ['Licence', repo.licence || 'Not identified'],
      repo.stars && ['Stars', formatCount.format(repo.stars)],
    ].filter(Boolean) : [['Last push', loading()], ['Licence', loading()]];
    return make('dl', 'folio-facts', rows.map(([label, value]) => make('div', '', make('dt', '', label), make('dd', '', value))));
  }

  function project([ref, note], { level, showOwner }) {
    const [owner, name] = ref.split('/');
    const about = make('div', 'folio-live');
    const evidence = make('div', 'folio-evidence');
    const links = make('p', 'folio-links');
    const source = newTab('View source', githubOrigin + '/' + ref, 'folio-source', ' on GitHub for ' + ref);
    const row = make('li', 'folio-project' + (note ? '' : ' is-brief'),
      make('div', 'folio-case', make('h' + level, '', name), showOwner && make('p', 'folio-owner', owner + ' on GitHub'),
        note && make('p', 'folio-note', note), about),
      make('div', 'folio-rail', evidence, links));

    function show(details) {
      const { state, repo, languages, primary, problem } = details;
      row.dataset.state = state;
      const waiting = state === 'loading';
      about.replaceChildren(...waiting ? [make('p', 'folio-description', make('span', 'folio-bone'))] : [
        repo?.description && make('p', 'folio-description', repo.description),
        repo?.topics.length && make('ul', { className: 'folio-topics', 'aria-label': 'Topics' },
          repo.topics.slice(0, maxTopics).map(topic => make('li', '', topic))),
      ].filter(Boolean));
      const status = waiting || problem === 'loading' ? messages.loading
        : state === 'ok' ? messages[problem] ?? '' : messages[state];
      evidence.replaceChildren(...[
        ...(languages ? languageBlock(languages) : [
          status === messages.loading && make('div', { className: 'folio-bone folio-bone-bar', 'aria-hidden': 'true' }),
          status && make('p', 'public-project-state', status),
        ]),
        (repo || waiting) && factRows(repo, languages ? '' : primary),
      ].filter(Boolean));
      links.replaceChildren(source, ...(repo?.homepage ? [newTab('Visit site', repo.homepage, 'folio-site', ', ' + shortAddress(repo.homepage))] : []));
    }
    return { row, show };
  }

  function summary(refs) {
    const owners = new Set(refs.map(ref => ref.split('/')[0].toLowerCase()));
    const count = plural(refs.length, 'public project');
    return owners.size === 1 ? count + ' from ' + refs[0].split('/')[0] + ' on GitHub' : count + ' on GitHub';
  }

  function ghostProject(title, note, level) {
    return make('li', 'folio-project folio-ghost', make('div', 'folio-case', make('h' + level, '', title), make('p', 'folio-note', note)));
  }

  function create({ data, level = 1, details = () => ({ state: 'loading' }), ghost = false, source }) {
    const { n: name, h: headline, a: about, l: links, r: repositories } = data;
    const refs = repositories.map(([ref]) => ref);
    const showOwner = new Set(refs.map(ref => ref.split('/')[0].toLowerCase())).size > 1;
    const written = name || headline || about || links.length || repositories.some(([, note]) => note);
    const cards = new Map(repositories.map(item => [item[0], project(item, { level: level + 1, showOwner })]));
    for (const [ref, card] of cards) card.show(details(ref));

    const sign = make('header', 'folio-sign', make('h' + level, 'folio-name', name || 'Project portfolio'),
      (headline || !name) && make('p', 'folio-headline', headline || (refs.length ? summary(refs) : '')),
      about && make('p', 'folio-about', about),
      links.length > 0 && make('ul', { className: 'folio-contact', 'aria-label': 'Links' },
        links.map(link => make('li', '', newTab(shortAddress(link), link, '')))));
    const list = make('ol', { className: 'folio-projects', 'aria-label': 'Selected GitHub repositories' },
      [...cards.values()].map(card => card.row));
    if (ghost) {
      list.append(ghostProject('Your first project', 'What you did and why it matters goes here, in large type. It is the first thing people read.', level + 1),
        ghostProject('Your next project', 'Dates, languages and licences come from GitHub, so you only write what GitHub can’t know.', level + 1));
    }
    const origin = make('p', 'folio-origin', [
      (name || headline) && refs.length > 0 && summary(refs) + '.',
      source ?? (written && 'The introduction and project notes are the sender’s own words and SkillBridge has not checked them.'),
    ].filter(Boolean).join(' '));
    const root = make('article', { className: 'folio' + (ghost ? ' is-ghost' : '') },
      sign, !ghost && origin.textContent && origin, list);
    return { root, list, show: (ref, next) => cards.get(ref)?.show(next) };
  }

  return { create, load, fromSnapshot, formatDay: day => formatDate.format(new Date(day)) };
})();
