'use strict';

// The "Your public work" panel: fetching public repositories when asked, what
// they show for the plan's skills, proof checks, and every way this can fail.
window.SkillBridgeEvidence = (() => {
  const { byId, make, externalLink } = window.SkillBridgeDom;
  const store = window.SkillBridgeStore;
  const { formatDay } = window.SkillBridgePlan;
  const { joinNames } = window.SkillBridgePlanSetup;
  let pending;
  let proofPending;

  const nameForm = byId('evidence-user');
  const nameField = byId('evidence-name');

  // ---- Fetching -------------------------------------------------------------

  async function refresh() {
    store.sync();
    const username = store.state.profile?.username;
    if (!username || pending) return;
    const epoch = store.generation;
    const startedAt = performance.timeOrigin + performance.now();
    const request = { username };
    pending = request;
    render();
    let result;
    try {
      result = await fetchPublicEvidence(username);
    } catch (error) {
      result = error instanceof SyntaxError
        ? { status: 'failed', message: 'GitHub returned an unexpected response. Try again later.' }
        : { status: 'failed', message: error.message, reason: error.reason, resetAt: error.resetAt };
    }
    if (pending !== request) return;
    await store.save(current => {
      if (pending !== request || current.profile?.username !== username) return false;
      const previous = store.evidenceState(current, username);
      if (result.status === 'not-found') {
        if (previous?.verifiedAt > startedAt || (previous?.status === 'not-found' && previous.startedAt > startedAt)) return false;
        result.message = 'GitHub username not found. Check the spelling of @' + username + ' and try again.';
        for (const role of [...Object.keys(careerRoles), 'custom']) delete current.selections[role + ':' + username];
      } else {
        if (previous?.startedAt > startedAt) return false;
        if (result.status === 'snapshot') {
          result.verifiedAt = startedAt;
        } else if (previous?.status === 'not-found') {
          result = { ...result, status: 'not-found', message: '@' + username + ' was not found last time. ' + result.message };
        } else {
          const cached = store.snapshot();
          if (cached) {
            const { message, reason, resetAt } = result;
            result = { ...cached, status: 'cached', message, reason, resetAt, verifiedAt: previous.verifiedAt };
          }
        }
      }
      if (result.status !== 'not-found' && previous?.proof) result.proof = previous.proof;
      current.evidence[username] = { ...result, startedAt };
    }, epoch);
    if (pending === request) {
      pending = undefined;
      store.changed();
    }
  }

  async function checkProof() {
    store.sync();
    const result = store.snapshot();
    const username = store.state.profile?.username;
    if (!username || !result?.repos.length || proofPending || pending) return;
    const epoch = store.generation;
    const request = { username };
    proofPending = request;
    render();
    const previous = store.proofState()?.repos ?? {};
    const facts = {};
    let message = '';
    let resetAt = '';
    for (const repo of store.rankedRepos(result).slice(0, proofRepoLimit)) {
      const cached = previous[repo.name];
      if (cached && repo.pushedAt && cached.pushedAt === repo.pushedAt) {
        facts[repo.name] = cached;
        continue;
      }
      try {
        const { remaining, ...kept } = await fetchRepositoryFacts(username, repo);
        facts[repo.name] = kept;
        if (remaining <= 3) {
          message = 'Stopped early to stay within GitHub’s public rate limit.';
          break;
        }
      } catch (error) {
        if (cached) facts[repo.name] = cached;
        if (error instanceof GitHubLimitError) {
          message = 'GitHub’s public rate limit was reached, so some repositories were not checked.';
          resetAt = error.resetAt;
        } else {
          message = error instanceof SyntaxError ? 'GitHub returned an unexpected response. Try again later.' : error.message;
        }
        break;
      }
    }
    if (proofPending !== request) return;
    await store.save(current => {
      if (proofPending !== request || current.profile?.username !== username) return false;
      const entry = store.evidenceState(current, username);
      if (!entry || !Array.isArray(entry.repos)) return false;
      entry.proof = { checkedAt: new Date().toISOString(), repos: facts, message, resetAt };
    }, epoch);
    if (proofPending === request) {
      proofPending = undefined;
      store.changed();
    }
  }

  // ---- The panel ------------------------------------------------------------

  function panelState() {
    if (!store.state.profile?.username) return 'no-user';
    const entry = store.evidenceState();
    if (entry?.status === 'not-found') return pending ? 'loading' : 'not-found';
    if (store.snapshot()) return 'ready';
    if (pending) return 'loading';
    return entry?.message ? 'failed' : 'idle';
  }

  function retryTime(resetAt) {
    const time = Date.parse(resetAt);
    if (!Number.isFinite(time) || time <= Date.now()) return '';
    return ' Try again after ' + new Date(time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + '.';
  }

  const plural = (count, one, many) => count + ' ' + (count === 1 ? one : many);

  function statusText(state, skills, result) {
    const { username } = store.state.profile;
    const count = plural(skills.length, 'skill', 'skills');
    if (pending) return 'Fetching public repositories for @' + username + '…';
    if (state === 'no-user') return 'Your public GitHub projects may already show some of these ' + count + '. Only the username goes to GitHub.';
    if (state === 'idle') return 'See which of these ' + count + ' the public repositories of @' + username + ' already show. Only the username goes to GitHub.';
    if (state !== 'ready') return '';
    if (!result.repos.length) return '@' + username + ' has no public repositories to compare yet.';
    return skills.filter(skill => skill.matches.length).length + ' of ' + count + ' show up in the public repositories of @' + username + '.';
  }

  function problemText(state) {
    const entry = store.evidenceState();
    if (pending || !entry?.message) return '';
    const text = entry.message + retryTime(entry.resetAt);
    return state === 'ready' ? 'The last refresh did not work. ' + text : text;
  }

  function coverageRow({ key, matches }) {
    const { username } = store.state.profile;
    const [{ repo }] = matches;
    return make('li', '', make('span', 'coverage-skill', careerSkills[key][0]), make('span', 'coverage-repos',
      externalLink(repo.name, repoLink(username, repo)), matches.length > 1 && make('span', '', 'and ' + (matches.length - 1) + ' more')));
  }

  function renderCoverage(state, skills, result) {
    const shown = state === 'ready' && Boolean(result.repos.length);
    const seen = shown ? skills.filter(skill => skill.matches.length) : [];
    const missing = shown ? skills.filter(skill => !skill.matches.length) : [];
    byId('skill-coverage').replaceChildren(...seen.map(coverageRow));
    byId('skill-coverage').hidden = !seen.length;
    byId('coverage-missing').textContent = missing.length ? 'Not seen yet: ' + joinNames(missing.map(skill => skill.key)) + '.' : '';
    byId('coverage-summary').textContent = state === 'ready'
      ? 'From ' + plural(result.repos.length, 'public repository', 'public repositories') + ', fetched on ' + formatDay(result.fetchedAt.slice(0, 10)) +
        '. Forks and templates are left out. Languages and topics are hints. They can’t show how well you know a skill.'
      : '';
  }

  function proofText(skills) {
    if (proofPending) return 'Reading README, files and languages in your top repositories…';
    const proof = store.proofState();
    if (!proof) return '';
    const met = skills.filter(({ key }) => proofFor(key, proof.repos)?.status === 'met').length;
    return (proof.message ? proof.message + retryTime(proof.resetAt) + ' ' : '') +
      'Checked ' + plural(Object.keys(proof.repos).length, 'repository', 'repositories') + ' on ' + formatDay(proof.checkedAt.slice(0, 10)) + '. ' +
      met + ' of ' + plural(skills.length, 'skill shows', 'skills show') + ' every sign we look for.';
  }

  // Busy buttons stay focusable, so keyboard users don't lose their place.
  function setBusy(button, busy) {
    if (busy) button.setAttribute('aria-disabled', 'true');
    else button.removeAttribute('aria-disabled');
  }

  function render() {
    if (!store.state.profile) return;
    const state = panelState();
    const result = store.snapshot();
    const skills = store.assessment();
    const { username } = store.state.profile;
    byId('evidence-panel').dataset.state = state;
    byId('evidence-panel').setAttribute('aria-busy', String(Boolean(pending || proofPending)));
    byId('github-text').textContent = statusText(state, skills, result);
    const problem = problemText(state);
    byId('github-problem').textContent = problem;
    byId('github-problem').hidden = !problem;
    byId('evidence-loading').hidden = state !== 'loading';

    const askName = state === 'no-user' || state === 'not-found';
    if (askName && nameForm.hidden) nameField.value = username;
    nameForm.hidden = !askName;
    byId('evidence-actions').hidden = askName;
    byId('refresh-evidence').classList.toggle('primary', state === 'idle' || state === 'failed');
    byId('refresh-label').textContent = state === 'failed' ? 'Try again' : 'Refresh GitHub evidence';
    setBusy(byId('refresh-evidence'), pending || proofPending);

    renderCoverage(state, skills, result);
    const canCheck = state === 'ready' && result.repos.length > 0;
    byId('proof-actions').hidden = !canCheck;
    byId('proof-status').textContent = canCheck ? proofText(skills) : '';
    setBusy(byId('check-proof'), pending || proofPending);
  }

  byId('refresh-evidence').addEventListener('click', () => { if (!proofPending) refresh(); });
  byId('check-proof').addEventListener('click', checkProof);
  nameField.addEventListener('input', () => nameField.setCustomValidity(''));
  nameForm.addEventListener('submit', async event => {
    event.preventDefault();
    const username = nameField.value.trim().toLowerCase();
    if (!githubName.test(username)) {
      nameField.setCustomValidity('Enter a GitHub username with letters, digits and single hyphens.');
      nameField.reportValidity();
      return;
    }
    if (!await store.saveProfile({ ...store.state.profile, username })) return;
    store.changed({ profileChanged: true });
    refresh();
    byId('coverage-title').focus({ preventScroll: true });
  });

  store.subscribe(change => {
    const username = store.state.profile?.username;
    // An answer for another account, or for data that was cleared, is not wanted any more.
    if (change.userChanged || pending?.username !== username) pending = undefined;
    if (change.userChanged || proofPending?.username !== username) proofPending = undefined;
    render();
  });
  render();

  return { refresh, checkProof };
})();
