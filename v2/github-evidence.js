'use strict';

// Fetches a person's public repositories from GitHub into the saved plan. Nothing
// here runs on its own: every request follows a click.
//
//   useAccount(username, role) -> promise of true when the plan now uses that
//     account. Without a plan it starts one for `role`.
//   refresh() -> promise, resolved once the answer is saved
//   pending -> the username being fetched, or ''
//   onChange(listener) -> called when a request starts
//
// store.changed() announces the result, so views only need to subscribe to the store.
window.SkillBridgeEvidence = (() => {
  const store = window.SkillBridgeStore;
  const listeners = new Set();
  let pending;

  // Progress, notes and choices are kept per role and account. A plan that gets its
  // first account keeps what was saved while it had none.
  function carryOver(current, from, to) {
    for (const part of [current.progress, current.nextSteps, current.selections]) {
      if (part && Object.hasOwn(part, from) && !Object.hasOwn(part, to)) part[to] = part[from];
    }
  }

  async function useAccount(username, role) {
    const name = username.trim().toLowerCase();
    if (!githubName.test(name)) return false;
    const saved = await store.save(current => {
      const profile = current.profile ?? (Object.hasOwn(careerRoles, role ?? '') ? { role, hours: 5, goal: '' } : null);
      if (!profile) return false;
      const next = { ...profile, username: name };
      if (current.profile?.username === '') carryOver(current, store.planKey(profile), store.planKey(next));
      current.profile = next;
    });
    if (saved) store.changed({ userChanged: true, profileChanged: true });
    return saved;
  }

  async function ask(username) {
    try {
      return await fetchPublicEvidence(username);
    } catch (error) {
      return { status: 'failed',
        message: error instanceof SyntaxError ? 'GitHub returned an unexpected response. Try again later.' : error.message };
    }
  }

  // The entry to save, or null when a newer answer is already there.
  function merged(current, username, answer, startedAt) {
    const previous = store.evidenceState(current, username);
    if (answer.status === 'not-found') {
      if (previous?.verifiedAt > startedAt || (previous?.status === 'not-found' && previous.startedAt > startedAt)) return null;
      return { status: 'not-found', startedAt,
        message: 'GitHub username not found. Previous evidence was removed. Check the username and refresh.' };
    }
    if (previous?.startedAt > startedAt) return null;
    let entry = answer;
    if (answer.status === 'snapshot') entry = { ...answer, verifiedAt: startedAt };
    else if (previous?.status === 'not-found') return { status: 'not-found', message: 'Account still unverified. ' + answer.message, startedAt };
    else {
      const cached = store.snapshot();
      if (cached) entry = { ...cached, status: 'cached', message: answer.message, verifiedAt: previous.verifiedAt };
    }
    return { ...entry, ...(previous?.proof && { proof: previous.proof }), startedAt };
  }

  async function refresh() {
    store.sync();
    const username = store.state.profile?.username;
    if (!username || pending) return;
    const epoch = store.generation;
    const startedAt = performance.timeOrigin + performance.now();
    const request = { username };
    pending = request;
    for (const listener of listeners) listener();
    const answer = await ask(username);
    if (pending !== request) return;
    await store.save(current => {
      if (pending !== request || current.profile?.username !== username) return false;
      const entry = merged(current, username, answer, startedAt);
      if (!entry) return false;
      if (answer.status === 'not-found') {
        for (const role of [...Object.keys(careerRoles), 'custom']) delete current.selections[role + ':' + username];
      }
      current.evidence[username] = entry;
    }, epoch);
    if (pending === request) {
      pending = undefined;
      store.changed();
    }
  }

  store.subscribe(change => {
    if (change.userChanged) pending = undefined;
  });

  return {
    useAccount, refresh,
    get pending() { return pending?.username ?? ''; },
    onChange: listener => { listeners.add(listener); },
  };
})();
