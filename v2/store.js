'use strict';

// The saved career plan and everything read from it: profile, public evidence,
// proof checks, milestone progress and repository choices. No DOM access. Views
// subscribe and re-render when the data changes, in this tab or another one.
window.SkillBridgeStore = (() => {
  const legacyKey = 'skillbridge-career-v1';
  const storageKey = 'skillbridge-career-v2';
  // A clear switches the active key so an old tab cannot make its snapshot active again.
  const generationKey = storageKey + ':generation';
  const stateKey = value => storageKey + ':' + value;
  const unreadable = 'Saved career data could not be read in this browser.';
  const blank = () => ({ profile: null, evidence: {}, progress: {}, selections: {}, nextSteps: {} });
  let state = blank();
  let generation = 'initial';
  let savedText = null;
  let memoryOnly = false;
  let message = '';
  const listeners = new Set();
  const messageListeners = new Set();
  const pendingWrites = new Set();

  function readStore() {
    const epoch = localStorage.getItem(generationKey) ?? 'initial';
    const raw = localStorage.getItem(stateKey(epoch)) ??
      (epoch === 'initial' ? localStorage.getItem(legacyKey) : null);
    return { epoch, raw };
  }

  // A custom plan lists its own skills; every other role takes them from the catalogue.
  function validRole(profile) {
    if (profile.role !== 'custom') return Object.hasOwn(careerRoles, profile.role);
    return Array.isArray(profile.skills) && profile.skills.length > 0 && profile.skills.length <= 12 &&
      profile.skills.every(key => typeof key === 'string' && Object.hasOwn(careerSkills, key));
  }

  function decode(raw) {
    try {
      const saved = JSON.parse(raw);
      const profile = saved?.profile;
      if (profile && validRole(profile) &&
          typeof profile.username === 'string' && (!profile.username || githubName.test(profile.username))) {
        return { ...blank(), ...saved };
      }
    } catch {
      message = unreadable;
    }
    return blank();
  }

  try {
    const { epoch, raw } = readStore();
    generation = epoch;
    savedText = raw;
    state = decode(raw);
  } catch {
    memoryOnly = true;
    message = unreadable;
  }

  function notify(change) {
    for (const listener of listeners) listener(change);
  }

  function setMessage(text) {
    message = text;
    for (const listener of messageListeners) listener(text);
  }

  function adopt({ epoch, raw }) {
    if (epoch === generation && raw === savedText) return;
    const cleared = epoch !== generation || raw === null;
    const previous = state.profile;
    state = decode(raw);
    generation = epoch;
    savedText = raw;
    if (cleared) message = 'Saved career data cleared.';
    notify({
      cleared,
      userChanged: cleared || previous?.username !== state.profile?.username,
      profileChanged: cleared || JSON.stringify(previous) !== JSON.stringify(state.profile),
    });
  }

  function sync() {
    if (memoryOnly) return;
    try {
      adopt(readStore());
    } catch {
      memoryOnly = true;
    }
  }

  function queueWrite(update) {
    let result;
    function commit() {
      if (pendingWrites.delete(commit)) result = update();
      return result;
    }
    pendingWrites.add(commit);
    return navigator.locks ? navigator.locks.request(storageKey, commit) : commit();
  }

  // A navigation can end the page before its queued lock callback runs.
  window.addEventListener('pagehide', () => {
    for (const commit of pendingWrites) commit();
  });

  // Applies `change` to the newest saved state. Resolves to false when the data was
  // cleared meanwhile or when `change` returns false to call the edit off.
  function save(change, expected = generation) {
    return queueWrite(() => {
      sync();
      if (expected !== generation || change(state) === false) return false;
      try {
        if (memoryOnly) throw new Error();
        const raw = JSON.stringify(state);
        const key = stateKey(generation);
        localStorage.setItem(key, raw);
        if ((localStorage.getItem(generationKey) ?? 'initial') !== expected) {
          localStorage.removeItem(key);
          sync();
          return false;
        }
        savedText = raw;
        if (generation === 'initial') localStorage.removeItem(legacyKey);
        setMessage('');
      } catch {
        setMessage('This browser could not save changes. They are available until you leave this page.');
      }
      return true;
    });
  }

  function reset() {
    return queueWrite(() => {
      try {
        const previous = readStore().epoch;
        const epoch = crypto.randomUUID();
        localStorage.setItem(generationKey, epoch);
        adopt({ epoch, raw: null });
        localStorage.removeItem(stateKey(previous));
        localStorage.removeItem(legacyKey);
        memoryOnly = false;
      } catch {
        state = blank();
        message = 'This browser blocked access to saved career data.';
        notify({ cleared: true, userChanged: true, profileChanged: true });
      }
    });
  }

  window.addEventListener('storage', event => {
    if (event.storageArea === localStorage &&
        (event.key === generationKey || event.key === stateKey(generation) || event.key === null)) sync();
  });
  window.addEventListener('pageshow', sync);

  // ---- Reading the state ---------------------------------------------------

  function roleOf(profile = state.profile) {
    if (!profile) return null;
    if (profile.role !== 'custom') return careerRoles[profile.role];
    const title = typeof profile.customTitle === 'string' ? profile.customTitle.trim().slice(0, 60) : '';
    return { title: title || 'Custom plan', project: 'project of your choice', skills: profile.skills };
  }

  const planKey = (profile = state.profile) => profile.role + ':' + profile.username;

  function evidenceState(current = state, username = current.profile?.username) {
    return username && Object.hasOwn(current.evidence, username) ? current.evidence[username] : null;
  }

  // The last usable public repositories for the saved username, or null.
  function snapshot() {
    const result = evidenceState();
    if (!result || result.status === 'not-found' || !Array.isArray(result.repos) ||
        typeof result.fetchedAt !== 'string' || !Number.isFinite(Date.parse(result.fetchedAt))) return null;
    const username = state.profile.username;
    const repos = result.repos.filter(repo => typeof repo?.name === 'string' &&
      (!Object.hasOwn(repo, 'private') || repo.private === false) &&
      (!Object.hasOwn(repo, 'owner') || repo.owner?.login === username)).map(repo => ({
      ...repo, private: false, fork: repo.fork ?? false, owner: { login: username },
    }));
    return {
      repos: publicRepositories(repos, username),
      status: result.status === 'cached' ? 'cached' : 'snapshot',
      fetchedAt: new Date(result.fetchedAt).toISOString(),
    };
  }

  function snapshotNote() {
    const result = snapshot();
    if (!result) return '';
    const label = result.status === 'cached'
      ? 'Cached GitHub evidence · latest refresh failed · retrieved '
      : 'GitHub evidence snapshot · retrieved ';
    return label + result.fetchedAt.slice(0, 10) + ' (UTC).';
  }

  // Proof-check results saved with the evidence snapshot, if any.
  function proofState() {
    const proof = snapshot() && evidenceState()?.proof;
    if (!proof || typeof proof.checkedAt !== 'string' || !Number.isFinite(Date.parse(proof.checkedAt)) ||
        !proof.repos || typeof proof.repos !== 'object') return null;
    const current = new Set(snapshot().repos.map(repo => repo.name));
    const repos = Object.fromEntries(Object.entries(proof.repos).filter(([name, facts]) =>
      current.has(name) && facts && typeof facts === 'object'));
    return { ...proof, repos, message: typeof proof.message === 'string' ? proof.message : '' };
  }

  // Secondary languages from a proof check also count as a signal.
  function skillSignal(repo, key, proof = proofState()) {
    const direct = evidenceFor(repo, key);
    if (direct) return direct;
    const facts = proof?.repos[repo.name];
    if (!facts) return '';
    const languages = facts.languages ?? {};
    const name = Object.keys(languages).find(language => careerSkills[key][1].includes(language.toLowerCase()));
    if (name) return 'GitHub languages · ' + name;
    const signals = proofSignals(key, facts);
    return signals.length && signals.every(signal => signal.found) ? 'Proof check · all signals found' : '';
  }

  // Each skill of the plan with the public repositories that show a signal for it.
  function assessment() {
    const repos = snapshot()?.repos ?? [];
    const proof = proofState();
    return roleOf().skills.map(key => ({
      key,
      matches: repos.map(repo => ({ repo, signal: skillSignal(repo, key, proof) })).filter(match => match.signal),
    }));
  }

  function rankedRepos(result) {
    const { skills } = roleOf();
    const relevance = repo => skills.filter(skill => evidenceFor(repo, skill)).length;
    return [...result.repos].sort((a, b) => relevance(b) - relevance(a));
  }

  function selectedProjects(result) {
    const ranked = rankedRepos(result);
    const selection = state.selections[planKey()] ?? ranked.slice(0, 3).map(repo => repo.name);
    return ranked.filter(repo => selection.includes(repo.name));
  }

  window.getSkillBridgePortfolio = () => {
    sync();
    const result = snapshot();
    if (!result) return null;
    const { username } = state.profile;
    const projects = selectedProjects(result).map(repo => ({ name: repo.name, url: repoLink(username, repo) }));
    return projects.length ? { username, projects, evidence: {
      status: result.status, fetchedAt: result.fetchedAt,
    } } : null;
  };

  return {
    get state() { return state; },
    get generation() { return generation; },
    get message() { return message; },
    // listener({ cleared, userChanged, profileChanged }) after the data is replaced
    // from storage. A save in this tab does not notify: the caller re-renders.
    subscribe: listener => { listeners.add(listener); },
    onMessage: listener => { messageListeners.add(listener); },
    // Tells every view to re-render after a change made in this tab. Pass
    // { userChanged, profileChanged } when the plan itself was edited outside its form.
    changed: change => notify({ cleared: false, userChanged: false, profileChanged: false, ...change }),
    sync, save, reset, roleOf, planKey, evidenceState, snapshot, snapshotNote, proofState,
    skillSignal, assessment, rankedRepos, selectedProjects,
  };
})();
