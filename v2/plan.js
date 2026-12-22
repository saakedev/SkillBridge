'use strict';

// Career plan: the setup form, public GitHub evidence, proof checks and milestones.
(() => {
  const { byId, make, externalLink } = window.SkillBridgeDom;
  const store = window.SkillBridgeStore;
  const { proofSummary } = window.SkillBridgeExports;
  let pending;
  let proofPending;

  const form = byId('career-form');
  const userField = byId('github-user');

  function proofLink(username, repo, signal, facts) {
    const base = 'https://github.com/' + username + '/' + encodeURIComponent(repo);
    const encodePath = value => value.split('/').map(encodeURIComponent).join('/');
    if (signal.kind === 'file') {
      return externalLink(signal.detail, base + (signal.type === 'dir' ? '/tree/HEAD/' : '/blob/HEAD/') + encodePath(signal.path));
    }
    if (signal.kind === 'readme' && facts.readmePath) {
      return externalLink('README mentions “' + signal.detail + '”', base + '/blob/HEAD/' + encodePath(facts.readmePath));
    }
    if (signal.kind === 'language') return externalLink('Languages · ' + signal.detail, base);
    return document.createTextNode(signal.detail ?? '');
  }

  function proofBlock(key, username) {
    const proof = store.proofState();
    if (!proof) return null;
    const result = proofFor(key, proof.repos);
    const signals = result?.signals ?? (proofChecks[key] ?? []).map(([label]) => ({ label, found: false }));
    return make('div', { className: 'proof-check', dataset: { status: result?.status ?? 'none' } },
      make('p', '', proofSummary(result, proof)),
      make('ul', '', signals.map(signal => make('li', { dataset: { found: String(signal.found) } },
        (signal.found ? 'Found · ' : 'Missing · ') + signal.label,
        signal.found && ' · ', signal.found && proofLink(username, result.repo, signal, result.facts)))));
  }

  const doneKeys = () => store.state.progress[store.planKey()] ?? [];

  // Gaps come first; the first open one is what to do next.
  function orderedSkills() {
    return store.assessment().sort((a, b) => Number(Boolean(a.matches.length)) - Number(Boolean(b.matches.length)));
  }

  function renderBridge() {
    const done = doneKeys();
    const ordered = orderedSkills();
    const next = ordered.find(({ key }) => !done.includes(key))?.key;
    const standing = ordered.filter(({ key }) => done.includes(key)).length;
    const role = store.roleOf();
    byId('bridge-title').textContent = next ? 'Your bridge to ' + role.title : 'Every span to ' + role.title + ' is built';
    byId('bridge-summary').textContent = next
      ? standing + ' of ' + ordered.length + ' spans built. Next up: ' + careerSkills[next][0] + ', about ' + careerSkills[next][2] + ' hours.'
      : 'Keep the proof up to date and use it in your portfolio and interview answers.';
    window.SkillBridgeBridge.render(byId('bridge'), ordered.map(({ key, matches }) => ({
      key, label: careerSkills[key][0], next: key === next,
      state: done.includes(key) ? 'built' : matches.length ? 'evidence' : 'gap',
    })), {
      label: 'Skills for ' + role.title,
      onSelect: key => {
        const target = byId('milestone-' + key);
        target.scrollIntoView({ block: 'start', behavior: 'smooth' });
        target.focus({ preventScroll: true });
      },
    });
  }

  function updateProgress() {
    const total = store.roleOf().skills.length;
    const done = doneKeys().length;
    byId('plan-progress').textContent = done + ' of ' + total + ' milestones completed · self-reported';
    byId('progress-meter').max = total;
    byId('progress-meter').value = done;
    renderBridge();
  }

  function sourceList(matches, username) {
    return make('ul', 'evidence-sources', matches.map(({ repo, signal }) =>
      make('li', '', externalLink(repo.name, repoLink(username, repo)), make('span', '', signal))));
  }

  function coverageRow({ key, matches }, username, hasEvidence) {
    const row = make('li', '', make('h3', '', careerSkills[key][0]));
    if (!matches.length) {
      row.append(make('p', 'help', hasEvidence ? 'Not observed in the imported sample' : 'Evidence unavailable'));
      return row;
    }
    row.append(sourceList(matches.slice(0, 2), username));
    if (matches.length > 2) {
      row.append(make('details', '', make('summary', '', 'Show ' + (matches.length - 2) + ' more'),
        sourceList(matches.slice(2), username)));
    }
    return row;
  }

  function completeBox(key, planId) {
    const name = careerSkills[key][0];
    const box = make('input', { type: 'checkbox', checked: (store.state.progress[planId] ?? []).includes(key) });
    box.addEventListener('change', async () => {
      const written = await store.save(current => {
        if (!current.profile || store.planKey(current.profile) !== planId) return false;
        const completed = new Set(current.progress[planId]);
        if (box.checked) completed.add(key);
        else completed.delete(key);
        current.progress[planId] = [...completed];
      });
      if (written && store.state.profile) updateProgress();
    });
    return make('label', 'career-check', box, 'Mark ' + name + ' milestone complete');
  }

  function nextStepField(key, planId) {
    const field = make('textarea', { rows: 2, maxLength: 500, value: store.state.nextSteps[planId]?.[key] ?? '' });
    field.addEventListener('input', () => {
      const { value } = field;
      store.save(current => {
        if (!current.profile || store.planKey(current.profile) !== planId) return false;
        current.nextSteps[planId] ??= {};
        current.nextSteps[planId][key] = value;
      });
    });
    return make('label', 'career-next', 'Your next step for ' + careerSkills[key][0], field);
  }

  function milestoneRow({ key, matches }) {
    const { username, hours } = store.state.profile;
    const planId = store.planKey();
    const [name, , estimate, resourceLabel, resource, task, check] = careerSkills[key];
    const context = make('p', '', matches.length
      ? ['Extend or document ', externalLink(matches[0].repo.name, repoLink(username, matches[0].repo)), '. ']
      : ['For a ' + store.roleOf().project + ', start here. '], task);
    return make('li', { id: 'milestone-' + key, tabIndex: -1 },
      make('h3', '', (matches.length ? 'Strengthen ' : 'Build evidence for ') + name),
      make('p', 'help', 'About ' + estimate + ' hours · ' + Math.ceil(estimate / hours) +
        (estimate > hours ? ' weeks' : ' week') + ' at your pace'),
      context, make('p', '', 'Done when you can show this. ' + check), proofBlock(key, username),
      externalLink(resourceLabel, resource), completeBox(key, planId),
      !matches.length && nextStepField(key, planId));
  }

  function renderPlan() {
    const { username, goal } = store.state.profile;
    const evidence = store.snapshot();
    const skills = store.assessment();
    byId('coverage-summary').textContent = evidence
      ? skills.filter(skill => skill.matches.length).length + ' of ' + skills.length +
        ' role skills have a signal in the latest public sample. Language and topic labels cannot establish proficiency or authorship.'
      : 'Refresh GitHub evidence to compare public project signals with the role. These are areas to investigate until evidence is available.';
    byId('plan-goal').textContent = goal ? 'Your goal · ' + goal : 'Suggested project · ' + store.roleOf().project;
    byId('skill-coverage').replaceChildren(...skills.map(skill => coverageRow(skill, username, Boolean(evidence))));
    byId('milestones').replaceChildren(...orderedSkills().map(milestoneRow));
    updateProgress();
  }

  function renderRefresh() {
    const result = store.snapshot();
    const username = store.state.profile?.username;
    byId('refresh-evidence').hidden = !username;
    byId('refresh-evidence').disabled = !username || Boolean(pending);
    const status = pending ? 'Fetching public repositories for @' + username + '…' : store.evidenceState()?.message;
    const saved = result && username
      ? result.repos.length + ' eligible public repositories from the latest ' + sampleLimit +
        ' account repositories, ordered by last push · @' + username + '. Forks and templates excluded.'
      : '';
    byId('github-status').textContent = [status, store.snapshotNote(), saved].filter(Boolean).join(' ');
    if (pending && !result) byId('coverage-summary').textContent = 'Fetching public repositories from GitHub…';
  }

  function render() {
    const { profile } = store.state;
    byId('career-results').hidden = !profile;
    byId('clear-career').hidden = !profile;
    byId('career-example').hidden = Boolean(profile);
    byId('career-onboarding').classList.toggle('has-plan', Boolean(profile));
    byId('storage-status').textContent = store.message;
    if (profile) renderPlan();
    else {
      byId('bridge').replaceChildren();
      byId('skill-coverage').replaceChildren();
      byId('milestones').replaceChildren();
      byId('plan-goal').textContent = '';
    }
    renderRefresh();
    renderProofControls();
  }

  function fillForm() {
    form.reset();
    userField.setCustomValidity('');
    const { profile } = store.state;
    if (!profile) return;
    byId('target-role').value = profile.role;
    byId('weekly-hours').value = profile.hours;
    byId('career-goal').value = profile.goal;
    userField.value = profile.username;
  }

  userField.addEventListener('input', () => userField.setCustomValidity(''));
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const username = userField.value.trim().toLowerCase();
    if (username && !githubName.test(username)) {
      userField.setCustomValidity('Enter a GitHub username with letters, digits and single hyphens.');
      userField.reportValidity();
      return;
    }
    const profile = {
      role: byId('target-role').value,
      hours: byId('weekly-hours').valueAsNumber,
      username,
      goal: byId('career-goal').value.trim(),
    };
    if (await store.save(current => { current.profile = profile; })) {
      if (pending?.username !== username) pending = undefined;
      if (proofPending?.username !== username) proofPending = undefined;
      fillForm();
      store.changed();
      form.dispatchEvent(new Event('skillbridge:plan-saved'));
    }
  });

  async function refreshEvidence() {
    store.sync();
    const username = store.state.profile?.username;
    if (!username || pending) return;
    const epoch = store.generation;
    const startedAt = performance.timeOrigin + performance.now();
    const request = { username };
    pending = request;
    renderRefresh();
    let result;
    try {
      result = await fetchPublicEvidence(username);
    } catch (error) {
      result = {
        status: 'failed',
        message: error instanceof SyntaxError ? 'GitHub returned an unexpected response. Try again later.' : error.message,
      };
    }
    if (pending !== request) return;
    await store.save(current => {
      if (pending !== request || current.profile?.username !== username) return false;
      const previous = store.evidenceState(current, username);
      if (result.status === 'not-found') {
        if (previous?.verifiedAt > startedAt || (previous?.status === 'not-found' && previous.startedAt > startedAt)) return false;
        result.message = 'GitHub username not found. Previous evidence was removed. Check the username and refresh.';
        for (const role of [...Object.keys(careerRoles), 'custom']) delete current.selections[role + ':' + username];
      } else {
        if (previous?.startedAt > startedAt) return false;
        if (result.status === 'snapshot') {
          result.verifiedAt = startedAt;
        } else if (previous?.status === 'not-found') {
          result = { status: 'not-found', message: 'Account still unverified. ' + result.message };
        } else {
          const cached = store.snapshot();
          if (cached) result = { ...cached, status: 'cached', message: result.message, verifiedAt: previous.verifiedAt };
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
  byId('refresh-evidence').addEventListener('click', refreshEvidence);

  function renderProofControls() {
    const result = store.snapshot();
    const proof = store.proofState();
    const ready = Boolean(store.state.profile && result?.repos.length);
    byId('proof-actions').hidden = !ready;
    byId('check-proof').disabled = !ready || Boolean(proofPending) || Boolean(pending);
    if (!ready) {
      byId('proof-status').textContent = '';
      return;
    }
    if (proofPending) {
      byId('proof-status').textContent = 'Checking README, files and languages in your top repositories…';
      return;
    }
    if (!proof) {
      byId('proof-status').textContent = '';
      return;
    }
    const skills = store.roleOf().skills;
    const met = skills.filter(key => proofFor(key, proof.repos)?.status === 'met').length;
    const checked = Object.keys(proof.repos).length;
    const reset = proof.resetAt && Number.isFinite(Date.parse(proof.resetAt))
      ? ' Try again after ' + new Date(proof.resetAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + '.' : '';
    byId('proof-status').textContent = [
      proof.message && proof.message + reset,
      'Checked ' + checked + (checked === 1 ? ' repository' : ' repositories') + ' · ' + met + ' of ' + skills.length +
        ' proof criteria fully met · retrieved ' + proof.checkedAt.slice(0, 10) + ' (UTC).',
    ].filter(Boolean).join(' ');
  }

  async function checkProof() {
    store.sync();
    const result = store.snapshot();
    const username = store.state.profile?.username;
    if (!username || !result?.repos.length || proofPending || pending) return;
    const epoch = store.generation;
    const request = { username };
    proofPending = request;
    renderProofControls();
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
  byId('check-proof').addEventListener('click', checkProof);
  byId('open-example').addEventListener('click', () => {
    if (store.state.profile) return;
    byId('target-role').value = 'frontend';
    byId('weekly-hours').value = '5';
    userField.value = 'mdn';
    userField.setCustomValidity('');
    byId('career-goal').value = '';
    form.addEventListener('skillbridge:plan-saved', () => {
      refreshEvidence();
      const title = byId('coverage-title');
      title.focus({ preventScroll: true });
      title.scrollIntoView({ block: 'start' });
    }, { once: true });
    form.requestSubmit();
  });

  const clearDialog = byId('clear-career-dialog');
  byId('clear-career').addEventListener('click', () => {
    clearDialog.returnValue = '';
    clearDialog.showModal();
  });
  clearDialog.addEventListener('close', async () => {
    if (clearDialog.returnValue !== 'clear') return;
    await store.reset();
    if (!store.state.profile) byId('target-role').focus();
  });

  store.onMessage(text => { byId('storage-status').textContent = text; });
  store.subscribe(change => {
    if (change.userChanged) {
      pending = undefined;
      proofPending = undefined;
    }
    if (change.profileChanged) fillForm();
    render();
  });
  fillForm();
  render();
})();
