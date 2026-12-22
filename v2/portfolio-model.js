'use strict';

// What a person put into their portfolio: name, headline, about, links, a note per
// project, the order, and repositories added by hand. Which of the fetched GitHub
// repositories are chosen stays with the career plan (store.js), so a new account
// or role starts from its own suggestions. No DOM access.
//
//   state -> { name, headline, about, links, added: [{ ref, on }], notes: { ref: text }, order: [ref] }
//   repositories() -> every repository that can be chosen, most relevant first
//   chosen() -> the chosen ones in page order       data() -> what goes into the link
//   set(field, value), setNote(ref, text), setChosen(ref, on, position), move(ref, step)
//   add(text) -> { ref } or { error }                remove(ref) -> function that undoes it
// Window event `skillbridge:portfolio-change` follows every change, from any tab. Its
// detail.text is true when only words changed, not the list of projects.
window.SkillBridgePortfolio = (() => {
  const storageKey = 'skillbridge-portfolio-v1';
  const store = window.SkillBridgeStore;
  const { limits, isRepository, safeLink } = window.SkillBridgePortfolioCodec;
  const caps = { added: 40, notes: 200, order: 200 };
  // The characters a link may not hold. They carry no meaning in this text.
  const hidden = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069\ufeff\ufffe\uffff]/g;
  const keyOf = ref => ref.toLowerCase();
  let state = normalise();
  let savedText = null;
  let problem = '';

  function text(value, max) {
    if (typeof value !== 'string') return '';
    const clean = value.replace(hidden, '').replace(/[\ud800-\udfff]/gu, '');
    return clean.length <= max ? clean : clean.slice(0, max).replace(/[\ud800-\udbff]$/, '');
  }

  // Saved data is as untrusted as a link: keep only what this version could have written.
  function normalise(value) {
    const saved = value !== null && typeof value === 'object' ? value : {};
    const list = item => Array.isArray(item) ? item : [];
    const seen = new Set();
    const isNew = ref => isRepository(ref) && !seen.has(keyOf(ref)) && Boolean(seen.add(keyOf(ref)));
    const added = list(saved.added).filter(item => isNew(item?.ref)).slice(-caps.added)
      .map(({ ref, on }) => ({ ref, on: on !== false }));
    seen.clear();
    const notes = saved.notes !== null && typeof saved.notes === 'object' ? Object.entries(saved.notes) : [];
    return {
      version: 1,
      name: text(saved.name, limits.name),
      headline: text(saved.headline, limits.headline),
      about: text(saved.about, limits.about),
      links: list(saved.links).slice(0, limits.links).map(link => text(link, limits.link)),
      added,
      notes: Object.fromEntries(notes.filter(([ref]) => isRepository(ref)).slice(-caps.notes)
        .map(([ref, note]) => [keyOf(ref), text(note, limits.note)]).filter(([, note]) => note)),
      order: list(saved.order).filter(isNew).slice(0, caps.order),
    };
  }

  function decode(raw) {
    try {
      return normalise(JSON.parse(raw));
    } catch {
      problem = 'Your saved portfolio text could not be read in this browser.';
      return normalise();
    }
  }

  // Takes over what another tab saved. Returns whether anything changed.
  function sync() {
    let raw;
    try {
      raw = localStorage.getItem(storageKey);
    } catch {
      return false;
    }
    if (raw === savedText) return false;
    savedText = raw;
    problem = '';
    state = raw === null ? normalise() : decode(raw);
    return true;
  }

  const announce = (text = false) => window.dispatchEvent(new CustomEvent('skillbridge:portfolio-change', { detail: { text } }));

  // Applies `change` to the newest saved text, so two open tabs don't undo each other.
  function save(change, text) {
    const outdated = sync();
    change(state);
    state = normalise(state);
    try {
      const raw = JSON.stringify(state);
      localStorage.setItem(storageKey, raw);
      savedText = raw;
      problem = '';
    } catch {
      problem = 'This browser could not save your portfolio. It stays here until you leave the page.';
    }
    announce(text && !outdated);
  }

  window.addEventListener('storage', event => {
    if (event.storageArea === localStorage && (event.key === storageKey || event.key === null) && sync()) announce();
  });
  window.addEventListener('pageshow', () => { if (sync()) announce(); });

  // ---- Reading ----------------------------------------------------------------

  function fetched() {
    const result = store.snapshot();
    if (!result) return [];
    const { username } = store.state.profile;
    const selected = new Set(store.selectedProjects(result).map(repo => repo.name));
    const proof = store.proofState();
    const { skills } = store.roleOf();
    return store.rankedRepos(result).map(repo => ({
      ref: username + '/' + repo.name, owner: username, name: repo.name, repo, source: 'github',
      chosen: selected.has(repo.name),
      languages: proof?.repos[repo.name]?.languages ?? null,
      skills: skills.filter(key => store.skillSignal(repo, key, proof)),
    }));
  }

  function repositories() {
    const all = new Map(fetched().map(item => [keyOf(item.ref), item]));
    for (const { ref, on } of state.added) {
      const known = all.get(keyOf(ref));
      if (known) known.chosen ||= on;
      else {
        const [owner, name] = ref.split('/');
        all.set(keyOf(ref), { ref, owner, name, repo: null, source: 'added', chosen: on, languages: null, skills: [] });
      }
    }
    return [...all.values()];
  }

  function chosen() {
    const place = new Map(state.order.map((ref, index) => [keyOf(ref), index]));
    const at = item => place.get(keyOf(item.ref)) ?? Infinity;
    const list = repositories().filter(item => item.chosen);
    // Infinity - Infinity is NaN, which keeps repositories without a place in ranked order.
    return list.sort((a, b) => at(a) - at(b) || 0);
  }

  const noteFor = ref => state.notes[keyOf(ref)] ?? '';

  // Links that are not https yet stay in the form and off the page.
  const data = () => ({
    n: state.name, h: state.headline, a: state.about, l: state.links.map(link => safeLink(completeLink(link))).filter(Boolean),
    r: chosen().map(({ ref }) => [ref, noteFor(ref)]),
  });

  // People type "zoe.dev". Anything that names a scheme is left as it is.
  function completeLink(value) {
    const link = value.trim();
    return /^(?:[a-z\d-]+\.)+[a-z]{2,}(?:[/?#:]|$)/i.test(link) ? 'https://' + link : link;
  }

  // ---- Changing ---------------------------------------------------------------

  // position puts a repository back where it was after an undo.
  async function setChosen(ref, on, position) {
    const item = repositories().find(other => keyOf(other.ref) === keyOf(ref));
    if (!item) return false;
    const order = chosen().map(other => other.ref).filter(other => keyOf(other) !== keyOf(ref));
    if (item.source === 'github') {
      const id = store.planKey();
      const written = await store.save(current => {
        if (!current.profile || store.planKey(current.profile) !== id) return false;
        const latest = store.snapshot();
        if (!latest?.repos.some(repo => repo.name === item.name)) return false;
        const names = new Set(store.selectedProjects(latest).map(repo => repo.name));
        if (on) names.add(item.name);
        else names.delete(item.name);
        current.selections[id] = [...names];
      });
      if (!written) return false;
    }
    if (on) order.splice(position ?? order.length, 0, item.ref);
    save(current => {
      current.order = order;
      for (const entry of current.added) if (keyOf(entry.ref) === keyOf(ref)) entry.on = on;
    });
    return true;
  }

  function move(ref, step) {
    const order = chosen().map(item => item.ref);
    const from = order.findIndex(other => keyOf(other) === keyOf(ref));
    const to = from + step;
    if (from < 0 || to < 0 || to >= order.length) return false;
    order.splice(to, 0, ...order.splice(from, 1));
    save(current => { current.order = order; });
    return true;
  }

  // Accepts owner/name or a github.com address of a repository.
  async function add(value) {
    const ref = value.trim().replace(/^(?:https?:\/\/)?(?:www\.)?github\.com\//i, '').replace(/[?#].*$/, '')
      .replace(/^([^/]+\/[^/]+)\/.*$/, '$1').replace(/\.git$/i, '');
    if (!isRepository(ref)) return { error: 'Use the form owner/name, for example mdn/dom-examples.' };
    const known = repositories().find(item => keyOf(item.ref) === keyOf(ref));
    if (known?.chosen) return { error: known.ref + ' is already on your page.' };
    if (chosen().length >= limits.repositories) {
      return { error: 'A page holds up to ' + limits.repositories + ' projects. Remove one first.' };
    }
    if (known) return await setChosen(known.ref, true) ? { ref: known.ref } : { error: 'The plan changed meanwhile. Try again.' };
    const order = [...chosen().map(item => item.ref), ref];
    save(current => {
      current.added.push({ ref, on: true });
      current.order = order;
    });
    return { ref };
  }

  // Returns a function that puts the repository back where it was.
  function remove(ref) {
    let removed;
    let order;
    save(current => {
      ({ order } = current);
      removed = current.added.filter(item => keyOf(item.ref) === keyOf(ref));
      current.added = current.added.filter(item => !removed.includes(item));
    });
    return () => save(current => {
      current.added.push(...removed);
      current.order = order;
    });
  }

  sync();

  return {
    get state() { return state; },
    get problem() { return problem; },
    limits, repositories, chosen, noteFor, data, completeLink, setChosen, move, add, remove,
    set: (field, value) => save(current => { current[field] = value; }, true),
    setNote: (ref, note) => save(current => { current.notes[keyOf(ref)] = note; }, true),
  };
})();
