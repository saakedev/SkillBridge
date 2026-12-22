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
  // Everything but `evidence` (by GitHub username) is kept per plan, see planKey():
  // progress: done skills in the order they were finished; finished: when;
  // steps: ticked step ids; proofs: a link per skill; nextSteps: notes per skill;
  // order: the open milestones in the order the person chose; selections: repositories.
  const blank = () => ({
    profile: null, evidence: {}, progress: {}, finished: {}, steps: {}, proofs: {}, nextSteps: {}, order: {}, selections: {},
  });
  const maxSkills = 12;
  const maxNote = 2000;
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

  // ---- Checking saved data --------------------------------------------------

  const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const isSkill = key => typeof key === 'string' && Object.hasOwn(careerSkills, key);
  const skillList = value => Array.isArray(value) ? [...new Set(value.filter(isSkill))] : [];
  const textOf = (value, limit) => typeof value === 'string' ? value.slice(0, limit) : '';
  const isDay = value => typeof value === 'string' && /^20\d{2}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value);

  // A web address people can open safely: https only, no name or password in it.
  function cleanLink(value) {
    if (typeof value !== 'string' || value.length > 500) return '';
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
    } catch {
      return '';
    }
  }

  // The profile with every field checked and in a fixed order, or null when it
  // can't be used. A custom plan lists its own skills; every other role takes them
  // from the catalogue, plus extraSkills and minus hiddenSkills.
  function cleanProfile(profile) {
    if (!isRecord(profile) || typeof profile.role !== 'string' || typeof profile.username !== 'string' ||
        (profile.username && !githubName.test(profile.username))) return null;
    const { role, username, hours } = profile;
    const clean = { role, hours: Number.isFinite(hours) && hours >= 1 && hours <= 40 ? hours : 5, username, goal: textOf(profile.goal, 160) };
    if (isDay(profile.start)) clean.start = profile.start;
    if (role === 'custom') {
      clean.customTitle = textOf(profile.customTitle, 60).trim();
      clean.skills = skillList(profile.skills).slice(0, maxSkills);
      return clean.skills.length ? clean : null;
    }
    if (!Object.hasOwn(careerRoles, role)) return null;
    const base = careerRoles[role].skills;
    const hidden = skillList(profile.hiddenSkills).filter(key => base.includes(key));
    const extra = skillList(profile.extraSkills).filter(key => !base.includes(key)).slice(0, maxSkills - base.length + hidden.length);
    if (extra.length) clean.extraSkills = extra;
    if (hidden.length && hidden.length < base.length + extra.length) clean.hiddenSkills = hidden;
    return clean;
  }

  const perPlan = (saved, read) => isRecord(saved)
    ? Object.fromEntries(Object.entries(saved).map(([plan, value]) => [plan, read(value)])) : {};
  const perSkill = read => value => isRecord(value)
    ? Object.fromEntries(Object.entries(value).filter(([key]) => isSkill(key)).map(([key, entry]) => [key, read(entry)])
      .filter(([, entry]) => entry?.length)) : {};
  const stringList = value => Array.isArray(value) ? value.filter(entry => typeof entry === 'string') : [];

  function decode(raw) {
    try {
      const saved = JSON.parse(raw);
      const profile = cleanProfile(saved?.profile);
      if (profile) {
        return {
          ...blank(), ...saved, profile,
          evidence: isRecord(saved.evidence) ? saved.evidence : {},
          progress: perPlan(saved.progress, skillList),
          finished: perPlan(saved.finished, perSkill(day => isDay(day) ? day : '')),
          steps: perPlan(saved.steps, perSkill(ids => stringList(ids).slice(0, 20))),
          proofs: perPlan(saved.proofs, perSkill(cleanLink)),
          nextSteps: perPlan(saved.nextSteps, perSkill(note => textOf(note, maxNote))),
          order: perPlan(saved.order, skillList),
          selections: perPlan(saved.selections, stringList),
        };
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

  // ---- Changing the plan ---------------------------------------------------

  const planKey = (profile = state.profile) => profile.role + ':' + profile.username;

  // Milestones belong to the person and the role. Adding, fixing or removing the
  // GitHub username must not lose them, unless that name already has its own.
  function carryOver(current, from, to) {
    const kept = ['progress', 'finished', 'steps', 'proofs', 'nextSteps', 'order'].map(name => current[name]);
    if (from === to || kept.some(plans => plans[to] && Object.keys(plans[to]).length)) return;
    for (const plans of kept) {
      if (!plans[from]) continue;
      plans[to] = plans[from];
      delete plans[from];
    }
  }

  // Saves a new or edited profile. Skills added or removed by hand stay while the role does.
  function saveProfile(values) {
    if (!cleanProfile(values)) return Promise.resolve(false);
    return save(current => {
      const before = current.profile;
      const same = before?.role === values.role;
      current.profile = cleanProfile(same && values.role !== 'custom'
        ? { ...values, extraSkills: before.extraSkills, hiddenSkills: before.hiddenSkills } : values);
      if (same) carryOver(current, planKey(before), planKey(current.profile));
    });
  }

  // Changes the current plan's own data. Calls the edit off when another tab has
  // switched to a different plan meanwhile.
  function savePlan(change) {
    if (!state.profile) return Promise.resolve(false);
    const id = planKey();
    return save(current => current.profile && planKey(current.profile) === id ? change(current, id) : false);
  }

  function withSkills(profile, skills) {
    if (profile.role === 'custom') return cleanProfile({ ...profile, skills });
    const base = careerRoles[profile.role].skills;
    return cleanProfile({ ...profile, extraSkills: skills.filter(key => !base.includes(key)), hiddenSkills: base.filter(key => !skills.includes(key)) });
  }

  // Adds skills to the current plan. Resolves to the keys that were added, which
  // is empty when there is no plan, all are in it already or it holds maxSkills.
  async function addSkills(keys) {
    let added = [];
    const written = await save(current => {
      if (!current.profile) return false;
      const { skills } = roleOf(current.profile);
      added = skillList(keys).filter(key => !skills.includes(key)).slice(0, Math.max(0, maxSkills - skills.length));
      if (!added.length) return false;
      current.profile = withSkills(current.profile, [...skills, ...added]);
    });
    if (!written) return [];
    notify({ cleared: false, userChanged: false, profileChanged: true });
    return added;
  }

  // Takes a skill out of the current plan. Its steps, notes and proof stay saved in
  // case it comes back. A plan keeps at least one skill.
  async function removeSkill(key) {
    const written = await save(current => {
      const skills = current.profile ? roleOf(current.profile).skills : [];
      if (skills.length < 2 || !skills.includes(key)) return false;
      current.profile = withSkills(current.profile, skills.filter(skill => skill !== key));
    });
    if (written) notify({ cleared: false, userChanged: false, profileChanged: true });
    return written;
  }

  // ---- Reading the state ---------------------------------------------------

  function roleOf(profile = state.profile) {
    if (!profile) return null;
    if (profile.role === 'custom') {
      return { title: profile.customTitle || 'Custom plan', project: 'project of your choice', skills: profile.skills };
    }
    const role = careerRoles[profile.role];
    const { extraSkills = [], hiddenSkills = [] } = profile;
    if (!extraSkills.length && !hiddenSkills.length) return role;
    return { ...role, skills: [...role.skills.filter(key => !hiddenSkills.includes(key)), ...extraSkills] };
  }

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
    return signals.length && signals.every(signal => signal.found) ? 'Proof check · every sign found' : '';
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
    maxSkills, maxNote, cleanLink,
    sync, save, saveProfile, savePlan, addSkills, removeSkill, reset, roleOf, planKey, evidenceState, snapshot, snapshotNote, proofState,
    skillSignal, assessment, rankedRepos, selectedProjects,
  };
})();
