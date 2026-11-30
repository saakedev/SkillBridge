'use strict';

(() => {
  const byId = id => document.getElementById(id);
  const storageKey = 'skillbridge-career-v1';
  const blank = () => ({ profile: null, evidence: {}, progress: {}, selections: {}, nextSteps: {} });
  let state = blank();
  let storageMessage = '';
  let refreshStatus = '';
  let pending;

  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (saved?.profile && Object.hasOwn(careerRoles, saved.profile.role) &&
        (saved.profile.username === '' || githubName.test(saved.profile.username))) {
      state = { ...state, ...saved };
    }
  } catch {
    storageMessage = 'Saved career data could not be read in this browser.';
  }

  function save() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
      storageMessage = '';
    } catch {
      storageMessage = 'This browser could not save changes. They are available until you leave this page.';
    }
    byId('storage-status').textContent = storageMessage;
  }

  function make(tag, value) {
    const node = document.createElement(tag);
    if (value) node.textContent = value;
    return node;
  }

  function link(label, url) {
    const node = make('a', label);
    node.href = url;
    node.target = '_blank';
    node.rel = 'noopener noreferrer';
    return node;
  }

  function action(label, checked, handler) {
    const wrapper = make('label');
    wrapper.className = 'career-check';
    const box = make('input');
    box.type = 'checkbox';
    box.checked = checked;
    box.addEventListener('change', () => handler(box.checked));
    wrapper.append(box, document.createTextNode(label));
    return wrapper;
  }

  const views = {
    career: ['Career plan', 'Use public GitHub evidence to choose what to learn and which projects to show.'],
    showcase: ['Portfolio & résumé', 'Build a project portfolio and résumé from selected public repositories.'],
    interview: ['Interview prep', 'Find a real example for each requirement. Then practice telling the story.'],
  };

  for (const button of document.querySelectorAll('[data-workspace]')) {
    button.addEventListener('click', () => {
      const active = button.dataset.workspace;
      for (const name of Object.keys(views)) {
        byId(name).hidden = active !== name;
        document.querySelector('button[data-workspace="' + name + '"]').setAttribute('aria-pressed', String(active === name));
      }
      byId('interview-nav').hidden = active !== 'interview';
      document.body.dataset.workspace = active;
      byId('workspace-heading').textContent = views[active][0];
      byId('workspace-description').textContent = views[active][1];
      byId('workspace-privacy').textContent = active === 'interview' ? 'Local to this tab' : 'Saved on this device';
    });
  }

  function planKey() {
    const { role, username } = state.profile;
    return role + ':' + username;
  }

  function snapshot() {
    const account = state.profile?.username;
    return account && Object.hasOwn(state.evidence, account) ? state.evidence[account] : null;
  }

  function assessment() {
    const result = snapshot();
    const repos = result?.repos ?? [];
    return careerRoles[state.profile.role].skills.map(key => ({
      key,
      matches: repos.map(repo => ({ repo, signal: evidenceFor(repo, key) })).filter(match => match.signal),
    }));
  }

  function updateProgress() {
    const total = careerRoles[state.profile.role].skills.length;
    const done = (state.progress[planKey()] ?? []).length;
    byId('plan-progress').textContent = done + ' of ' + total + ' milestones completed · self-reported';
    byId('progress-meter').max = total;
    byId('progress-meter').value = done;
  }

  function renderPlan() {
    const { role, username, hours, goal } = state.profile;
    const roleInfo = careerRoles[role];
    const evidence = snapshot();
    const skillList = assessment();
    const planId = planKey();
    const coverage = byId('skill-coverage');
    const milestones = byId('milestones');
    byId('coverage-summary').textContent = evidence
      ? skillList.filter(skill => skill.matches.length).length + ' of ' + skillList.length +
        ' role skills have a signal in the latest public sample. Language and topic labels cannot establish proficiency or authorship.'
      : 'Refresh GitHub evidence to compare public project signals with the role. These are areas to investigate until evidence is available.';
    byId('plan-goal').textContent = goal ? 'Your goal · ' + goal : 'Suggested project · ' + roleInfo.project;
    coverage.replaceChildren();
    milestones.replaceChildren();
    for (const { key, matches } of skillList) {
      const row = make('li');
      const name = careerSkills[key][0];
      row.append(make('h3', name));
      if (matches.length) {
        row.append(sourceList(matches.slice(0, 2), username));
        if (matches.length > 2) {
          const more = make('details');
          more.append(make('summary', 'Show ' + (matches.length - 2) + ' more'),
            sourceList(matches.slice(2), username));
          row.append(more);
        }
      } else {
        row.append(make('p', evidence ? 'Not observed in the imported sample' : 'Evidence unavailable'));
      }
      coverage.append(row);
    }

    const ordered = [...skillList].sort((a, b) => Number(Boolean(a.matches.length)) - Number(Boolean(b.matches.length)));
    for (const { key, matches } of ordered) {
      const [name, , estimate, resourceLabel, resource, task, check] = careerSkills[key];
      const row = make('li');
      const meta = make('p', 'About ' + estimate + ' hours · ' + Math.ceil(estimate / hours) +
        (estimate > hours ? ' weeks' : ' week') + ' at your pace');
      meta.className = 'help';
      const context = make('p');
      if (matches.length) {
        context.append('Extend or document ', link(matches[0].repo.name, repoLink(username, matches[0].repo)), '. ');
      } else {
        context.append('For a ' + roleInfo.project + ', start here. ');
      }
      context.append(task);
      row.append(make('h3', (matches.length ? 'Strengthen ' : 'Build evidence for ') + name),
        meta, context, make('p', 'Done when you can show this. ' + check), link(resourceLabel, resource),
        action('Mark ' + name + ' milestone complete', (state.progress[planId] ?? []).includes(key), checked => {
          const completed = new Set(state.progress[planId]);
          if (checked) completed.add(key);
          else completed.delete(key);
          state.progress[planId] = [...completed];
          save();
          updateProgress();
        }));
      if (!matches.length) {
        const label = make('label', 'Your next step for ' + name);
        label.className = 'career-next';
        const field = make('textarea');
        field.rows = 2;
        field.maxLength = 500;
        field.value = state.nextSteps[planId]?.[key] ?? '';
        field.addEventListener('input', () => {
          state.nextSteps[planId] ??= {};
          state.nextSteps[planId][key] = field.value;
          save();
        });
        label.append(field);
        row.append(label);
      }
      milestones.append(row);
    }
    updateProgress();
  }

  function sourceList(matches, username) {
    const list = make('ul');
    list.className = 'evidence-sources';
    for (const { repo, signal } of matches) {
      const row = make('li');
      row.append(link(repo.name, repoLink(username, repo)), make('span', signal));
      list.append(row);
    }
    return list;
  }

  function rankedRepos(result) {
    const skills = careerRoles[state.profile.role].skills;
    const relevance = repo => skills.filter(skill => evidenceFor(repo, skill)).length;
    return [...result.repos].sort((a, b) => relevance(b) - relevance(a));
  }

  function repoFacts(repo) {
    return [
      repo.language && 'GitHub primary language · ' + repo.language,
      repo.topics.length && 'GitHub topics · ' + repo.topics.join(', '),
    ].filter(Boolean);
  }

  function exportEntries(type) {
    const { role, username, goal, hours } = state.profile;
    const { title } = careerRoles[role];
    if (type === 'plan') {
      const id = planKey();
      const skills = assessment();
      return {
        heading: 'Learning plan',
        subtitle: [title, hours + ' hours per week', goal].filter(Boolean).join(' · '),
        entries: skills.map(({ key, matches }) => {
          const [name, , , resource, resourceUrl, task, check] = careerSkills[key];
          return { title: name, lines: [
            (state.progress[id] ?? []).includes(key) ? 'Complete (self-reported)' : 'Open',
            ...matches.map(({ repo, signal }) => 'Evidence · ' + repoLink(username, repo) + ' (' + signal + ')'),
            !matches.length && (snapshot() ? 'No signal observed in the imported sample' : 'Public evidence unavailable'),
            task, check, resource + ' · ' + resourceUrl,
            state.nextSteps[id]?.[key]?.trim() && 'My next step · ' + state.nextSteps[id][key].trim(),
          ].filter(Boolean) };
        }),
      };
    }
    const result = snapshot();
    const ranked = rankedRepos(result);
    const selection = state.selections[planKey()] ?? ranked.slice(0, 3).map(repo => repo.name);
    return {
      heading: type === 'portfolio' ? 'Project portfolio' : 'Project résumé',
      subtitle: title + ' · GitHub @' + username,
      entries: ranked.filter(repo => selection.includes(repo.name)).map(repo => ({
        title: repo.name,
        url: repoLink(username, repo),
        lines: type === 'portfolio' ? repoFacts(repo) : [
          repo.language && 'Primary language: ' + repo.language + '.',
          ...careerRoles[role].skills.filter(skill => evidenceFor(repo, skill)).filter(skill =>
            evidenceFor(repo, skill).startsWith('GitHub topic')).map(skill =>
            careerSkills[skill][0] + ' is listed in the repository topics.'),
          !repo.language && !repo.topics.length && 'Public repository linked for review.',
        ].filter(Boolean),
      })),
    };
  }

  function renderDocument(documentData, container, showHeading = true) {
    const { heading, subtitle, entries } = documentData;
    container.replaceChildren();
    if (showHeading) container.append(make('h2', heading));
    container.append(make('p', subtitle));
    for (const entry of entries) {
      const section = make('section');
      const title = make('h3');
      title.append(entry.url ? link(entry.title, entry.url) : entry.title);
      section.append(title);
      for (const line of entry.lines) section.append(make('p', line));
      if (entry.url) section.append(make('p', entry.url));
      container.append(section);
    }
  }

  function renderShowcase() {
    const result = snapshot();
    byId('showcase-empty').hidden = Boolean(result?.repos.length);
    byId('showcase-empty').textContent = result
      ? 'This public sample has no eligible repositories to include.'
      : 'Save a GitHub username in Career plan and refresh evidence to build your project portfolio and résumé.';
    byId('showcase-content').hidden = !result?.repos.length;
    if (!result?.repos.length) return;
    const { username } = state.profile;
    const id = planKey();
    const ranked = rankedRepos(result);
    const choices = byId('portfolio-projects');
    const selection = new Set(state.selections[id] ?? ranked.slice(0, 3).map(repo => repo.name));
    const ordered = [...ranked].sort((a, b) => Number(selection.has(b.name)) - Number(selection.has(a.name)));
    const more = byId('portfolio-more');
    const remainder = byId('portfolio-additional');
    choices.replaceChildren();
    remainder.replaceChildren();
    more.hidden = ordered.length <= 3;
    more.open = false;
    more.querySelector('summary').textContent = 'Browse ' + (ordered.length - 3) + ' more repositories';
    for (const [index, repo] of ordered.entries()) {
      const row = make('li');
      const title = make('h3');
      title.append(link(repo.name, repoLink(username, repo)));
      row.append(title, ...repoFacts(repo).map(fact => make('p', fact)),
        action('Include ' + repo.name, selection.has(repo.name), checked => {
          if (checked) selection.add(repo.name);
          else selection.delete(repo.name);
          state.selections[id] = [...selection];
          save();
          renderResume();
        }));
      (index < 3 ? choices : remainder).append(row);
    }
    renderResume();
  }

  function renderResume() {
    const data = exportEntries('resume');
    const output = byId('career-resume');
    if (data.entries.length) renderDocument(data, output, false);
    else output.replaceChildren(make('p', 'Select at least one repository to create a project résumé.'));
    for (const id of ['portfolio-download', 'portfolio-print', 'career-download', 'career-print']) {
      byId(id).disabled = !data.entries.length;
    }
  }

  function renderRefresh() {
    const result = snapshot();
    const username = state.profile?.username;
    byId('refresh-evidence').hidden = !username;
    byId('refresh-evidence').disabled = !username || Boolean(pending);
    const saved = result && username
      ? result.repos.length + ' eligible public repositories from the latest ' + sampleLimit +
        ' account repositories, ordered by last push · @' + username + ' · ' +
        new Date(result.fetchedAt).toLocaleDateString() + '. Forks and templates excluded.'
      : '';
    byId('github-status').textContent = [refreshStatus, saved].filter(Boolean).join(' ');
    if (pending && !result) byId('coverage-summary').textContent = 'Fetching public repositories from GitHub…';
  }

  function render() {
    byId('career-results').hidden = !state.profile;
    byId('clear-career').hidden = !state.profile;
    byId('career-example').hidden = Boolean(state.profile);
    byId('career-onboarding').classList.toggle('has-plan', Boolean(state.profile));
    byId('storage-status').textContent = storageMessage;
    if (state.profile) renderPlan();
    renderRefresh();
    renderShowcase();
  }

  const form = byId('career-form');
  const userField = byId('github-user');
  userField.addEventListener('input', () => userField.setCustomValidity(''));
  form.addEventListener('submit', event => {
    event.preventDefault();
    const username = userField.value.trim().toLowerCase();
    if (username && !githubName.test(username)) {
      userField.setCustomValidity('Enter a GitHub username with letters, digits and single hyphens.');
      userField.reportValidity();
      return;
    }
    if (username !== state.profile?.username) {
      pending = undefined;
      refreshStatus = '';
    }
    userField.value = username;
    state.profile = {
      role: byId('target-role').value,
      hours: byId('weekly-hours').valueAsNumber,
      username,
      goal: byId('career-goal').value.trim(),
    };
    save();
    render();
  });

  async function refreshEvidence() {
    const username = state.profile.username;
    pending = fetchPublicEvidence(username);
    const request = pending;
    refreshStatus = 'Fetching public repositories for @' + username + '…';
    renderRefresh();
    try {
      const evidence = await request;
      if (pending !== request) return;
      state.evidence[username] = evidence;
      refreshStatus = '';
      save();
    } catch (error) {
      if (pending !== request) return;
      refreshStatus = error instanceof SyntaxError ? 'GitHub returned an unexpected response. Try again later.' : error.message;
    } finally {
      if (pending === request) {
        pending = undefined;
        render();
      }
    }
  }

  byId('refresh-evidence').addEventListener('click', refreshEvidence);
  byId('open-example').addEventListener('click', () => {
    if (state.profile) return;
    byId('target-role').value = 'frontend';
    byId('weekly-hours').value = '5';
    userField.value = 'mdn';
    userField.setCustomValidity('');
    byId('career-goal').value = '';
    form.requestSubmit();
    if (!state.profile) return;
    refreshEvidence();
    const title = byId('coverage-title');
    title.focus({ preventScroll: true });
    title.scrollIntoView({ block: 'start' });
  });

  const clearDialog = byId('clear-career-dialog');
  byId('clear-career').addEventListener('click', () => {
    clearDialog.returnValue = '';
    clearDialog.showModal();
  });
  clearDialog.addEventListener('close', () => {
    if (clearDialog.returnValue !== 'clear') return;
    state = blank();
    pending = undefined;
    refreshStatus = '';
    form.reset();
    userField.setCustomValidity('');
    try {
      localStorage.removeItem(storageKey);
      storageMessage = 'Saved career data cleared.';
    } catch {
      storageMessage = 'This browser blocked access to saved career data.';
    }
    render();
    byId('target-role').focus();
  });

  function downloadDocument(type) {
    const { heading, subtitle, entries } = exportEntries(type);
    const text = [heading, subtitle, ...entries.map(entry =>
      [entry.title, ...entry.lines, entry.url].filter(Boolean).join('\n'))].join('\n\n') + '\n';
    const status = byId(type === 'plan' ? 'plan-export-status' : 'career-export-status');
    let url;
    const anchor = make('a');
    try {
      url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
      anchor.href = url;
      anchor.download = 'skillbridge-' + type + '.txt';
      document.body.append(anchor);
      anchor.click();
      status.textContent = '';
    } catch {
      status.textContent = 'The file could not be downloaded. Try again or use Print / save PDF.';
    } finally {
      anchor.remove();
      if (url) setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }

  const printDocument = byId('career-print-document');
  let printType;
  for (const [prefix, type] of [['plan', 'plan'], ['portfolio', 'portfolio'], ['career', 'resume']]) {
    byId(prefix + '-download').addEventListener('click', () => downloadDocument(type));
    byId(prefix + '-print').addEventListener('click', () => {
      printType = type;
      window.print();
    });
  }
  window.addEventListener('beforeprint', () => {
    if (!state.profile || document.body.dataset.workspace === 'interview') return;
    const type = printType || (document.body.dataset.workspace === 'showcase' && snapshot() ? 'resume' : 'plan');
    renderDocument(exportEntries(type), printDocument);
  });
  window.addEventListener('afterprint', () => { printType = undefined; });

  if (state.profile) {
    byId('target-role').value = state.profile.role;
    byId('weekly-hours').value = state.profile.hours;
    byId('career-goal').value = state.profile.goal;
    userField.value = state.profile.username;
  }
  document.body.dataset.workspace = 'career';
  render();
})();
