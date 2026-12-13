'use strict';

(() => {
  const byId = id => document.getElementById(id);
  const legacyKey = 'skillbridge-career-v1';
  const storageKey = 'skillbridge-career-v2';
  // A clear switches the active key so an old tab cannot make its snapshot active again.
  const generationKey = storageKey + ':generation';
  const stateKey = value => storageKey + ':' + value;
  const blank = () => ({ profile: null, evidence: {}, progress: {}, selections: {}, nextSteps: {} });
  let state = blank();
  let generation = 'initial';
  let savedText = null;
  let memoryOnly = false;
  let storageMessage = '';
  let pending;
  let proofPending;
  const pendingWrites = new Set();

  function readStore() {
    const epoch = localStorage.getItem(generationKey) ?? 'initial';
    const raw = localStorage.getItem(stateKey(epoch)) ??
      (epoch === 'initial' ? localStorage.getItem(legacyKey) : null);
    return { epoch, raw };
  }

  function decode(raw) {
    try {
      const saved = JSON.parse(raw);
      const profile = saved?.profile;
      if (profile && Object.hasOwn(careerRoles, profile.role) &&
          typeof profile.username === 'string' && (!profile.username || githubName.test(profile.username))) {
        return { ...blank(), ...saved };
      }
    } catch {
      storageMessage = 'Saved career data could not be read in this browser.';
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
    storageMessage = 'Saved career data could not be read in this browser.';
  }

  function adopt({ epoch, raw }) {
    if (epoch === generation && raw === savedText) return;
    const didClear = epoch !== generation || raw === null;
    const previous = state.profile;
    state = decode(raw);
    generation = epoch;
    savedText = raw;
    if (didClear || previous?.username !== state.profile?.username) {
      pending = undefined;
      proofPending = undefined;
    }
    if (didClear) storageMessage = 'Saved career data cleared.';
    if (didClear || JSON.stringify(previous) !== JSON.stringify(state.profile)) fillForm();
    printDocument.replaceChildren();
    render();
  }

  function syncStore() {
    if (memoryOnly) return;
    try {
      adopt(readStore());
    } catch {
      memoryOnly = true;
    }
  }

  function queueStoreWrite(update) {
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

  function save(change, expected = generation) {
    return queueStoreWrite(() => {
      syncStore();
      if (expected !== generation || change(state) === false) return false;
      try {
        if (memoryOnly) throw new Error();
        const raw = JSON.stringify(state);
        const key = stateKey(generation);
        localStorage.setItem(key, raw);
        if ((localStorage.getItem(generationKey) ?? 'initial') !== expected) {
          localStorage.removeItem(key);
          syncStore();
          return false;
        }
        savedText = raw;
        if (generation === 'initial') localStorage.removeItem(legacyKey);
        storageMessage = '';
      } catch {
        storageMessage = 'This browser could not save changes. They are available until you leave this page.';
      }
      byId('storage-status').textContent = storageMessage;
      return true;
    });
  }

  function resetStore() {
    return queueStoreWrite(() => {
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
        pending = undefined;
        proofPending = undefined;
        fillForm();
        printDocument.replaceChildren();
        storageMessage = 'This browser blocked access to saved career data.';
        render();
      }
    });
  }

  window.addEventListener('storage', event => {
    if (event.storageArea === localStorage &&
        (event.key === generationKey || event.key === stateKey(generation) || event.key === null)) syncStore();
  });
  window.addEventListener('pageshow', syncStore);

  function publishPortfolioChange() {
    window.dispatchEvent(new Event('skillbridge:portfolio-change'));
  }

  function snapshotNote() {
    const result = snapshot();
    if (!result) return '';
    const label = result.status === 'cached'
      ? 'Cached GitHub evidence · latest refresh failed · retrieved '
      : 'GitHub evidence snapshot · retrieved ';
    return label + result.fetchedAt.slice(0, 10) + ' (UTC).';
  }

  function evidenceState(current = state, username = current.profile?.username) {
    return username && Object.hasOwn(current.evidence, username) ? current.evidence[username] : null;
  }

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

  function selectedProjects(result) {
    const ranked = rankedRepos(result);
    const selection = state.selections[planKey()] ?? ranked.slice(0, 3).map(repo => repo.name);
    return ranked.filter(repo => selection.includes(repo.name));
  }

  window.getSkillBridgePortfolio = () => {
    syncStore();
    const result = snapshot();
    if (!result) return null;
    const { username } = state.profile;
    const projects = selectedProjects(result).map(repo => ({ name: repo.name, url: repoLink(username, repo) }));
    return projects.length ? { username, projects, evidence: {
      status: result.status, fetchedAt: result.fetchedAt,
    } } : null;
  };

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

  // Each view has its own fragment route (#/plan, #/portfolio, #/interview,
  // #/interview/job, #/interview/packet) so it can be linked, reloaded and
  // reached with the browser's back and forward buttons. Fragments survive the
  // legacy saake.dev 307 and need no server rewrites.
  const routes = { plan: 'career', portfolio: 'showcase', interview: 'interview' };
  const routePaths = { career: '#/plan', showcase: '#/portfolio', interview: '#/interview' };
  const interviewPaths = { workbench: '', sources: '/job', packet: '/packet' };
  const interviewTabs = { '': 'workbench', job: 'sources', packet: 'packet' };
  let activeWorkspace;
  let interviewTab = 'workbench';

  function parseRoute(hash) {
    if (hash === '' || hash === '#' || hash === '#/') return { workspace: 'career' };
    const match = /^#\/(plan|portfolio|interview)(?:\/(job|packet))?\/?$/.exec(hash);
    if (!match || (match[2] && match[1] !== 'interview')) return null;
    return { workspace: routes[match[1]], tab: match[1] === 'interview' ? interviewTabs[match[2] ?? ''] : undefined };
  }

  function routeFor(workspace) {
    return routePaths[workspace] + (workspace === 'interview' ? interviewPaths[interviewTab] : '');
  }

  function showWorkspace(active, focus = false) {
    activeWorkspace = active;
    for (const name of Object.keys(views)) {
      byId(name).hidden = active !== name;
      document.querySelector('button[data-workspace="' + name + '"]').setAttribute('aria-pressed', String(active === name));
    }
    byId('interview-nav').hidden = active !== 'interview';
    document.body.dataset.workspace = active;
    byId('workspace-heading').textContent = views[active][0];
    byId('workspace-description').textContent = views[active][1];
    byId('workspace-privacy').textContent = active === 'interview' ? 'Local to this tab' : 'Saved on this device';
    document.title = views[active][0] + ' · SkillBridge';
    if (active === 'interview') window.SkillBridgeInterview?.showView(interviewTab, focus);
    else if (focus) byId('workspace-heading').focus();
  }

  function navigate(workspace, tab) {
    if (tab) interviewTab = tab;
    const path = routeFor(workspace);
    if (location.hash !== path) history.pushState(null, '', path);
  }

  window.SkillBridgeRouter = {
    // Called by the interview workspace when its own tabs change.
    interviewView(tab) {
      if (!Object.hasOwn(interviewPaths, tab)) return;
      interviewTab = tab;
      if (activeWorkspace === 'interview') navigate('interview');
    },
    path: routeFor,
  };

  function followLocation() {
    const route = parseRoute(location.hash);
    if (!route) return;
    const tabChanged = route.tab && route.tab !== interviewTab;
    if (route.workspace === activeWorkspace && !tabChanged) return;
    if (route.tab) interviewTab = route.tab;
    showWorkspace(route.workspace, true);
  }
  window.addEventListener('popstate', followLocation);
  window.addEventListener('hashchange', followLocation);

  for (const button of document.querySelectorAll('[data-workspace]')) {
    button.addEventListener('click', () => {
      const active = button.dataset.workspace;
      navigate(active);
      showWorkspace(active);
    });
  }

  // In-page links (skip link, "View résumé", "Rehearse") move focus without
  // replacing the view's route in the address bar.
  document.addEventListener('click', event => {
    const anchor = event.target.closest?.('a[href^="#"]');
    const href = anchor?.getAttribute('href');
    if (!href || href.startsWith('#/') || event.defaultPrevented || event.button !== 0 ||
        event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    let target;
    try {
      target = document.getElementById(decodeURIComponent(href.slice(1)));
    } catch {
      return;
    }
    if (!target) return;
    event.preventDefault();
    if (!target.hasAttribute('tabindex')) target.tabIndex = -1;
    target.scrollIntoView({ block: 'start' });
    target.focus({ preventScroll: true });
  });

  function planKey(profile = state.profile) {
    const { role, username } = profile;
    return role + ':' + username;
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

  function assessment() {
    const result = snapshot();
    const repos = result?.repos ?? [];
    const proof = proofState();
    return careerRoles[state.profile.role].skills.map(key => ({
      key,
      matches: repos.map(repo => ({ repo, signal: skillSignal(repo, key, proof) })).filter(match => match.signal),
    }));
  }

  function proofLink(username, repo, signal, facts) {
    const base = 'https://github.com/' + username + '/' + encodeURIComponent(repo);
    const encodePath = value => value.split('/').map(encodeURIComponent).join('/');
    if (signal.kind === 'file') {
      return link(signal.detail, base + (signal.type === 'dir' ? '/tree/HEAD/' : '/blob/HEAD/') + encodePath(signal.path));
    }
    if (signal.kind === 'readme' && facts.readmePath) {
      return link('README mentions “' + signal.detail + '”', base + '/blob/HEAD/' + encodePath(facts.readmePath));
    }
    if (signal.kind === 'language') return link('Languages · ' + signal.detail, base);
    return document.createTextNode(signal.detail ?? '');
  }

  function proofSummary(result, proof) {
    const checked = Object.keys(proof.repos).length;
    if (!result || result.status === 'none') {
      return 'Proof check · no signals in the ' + checked + (checked === 1 ? ' checked repository' : ' checked repositories');
    }
    const pushed = result.facts.pushedAt ? ' (last push ' + result.facts.pushedAt.slice(0, 10) + ')' : '';
    return 'Proof check · ' + (result.status === 'met' ? 'all ' + result.total + ' signals'
      : result.found + ' of ' + result.total + ' signals') + ' in ' + result.repo + pushed;
  }

  function proofBlock(key, username) {
    const proof = proofState();
    if (!proof) return null;
    const result = proofFor(key, proof.repos);
    const box = make('div');
    box.className = 'proof-check';
    box.dataset.status = result?.status ?? 'none';
    box.append(make('p', proofSummary(result, proof)));
    const list = make('ul');
    const signals = result?.signals ?? (proofChecks[key] ?? []).map(([label]) => ({ label, found: false }));
    for (const signal of signals) {
      const row = make('li', (signal.found ? 'Found · ' : 'Missing · ') + signal.label);
      row.dataset.found = String(signal.found);
      if (signal.found) row.append(' · ', proofLink(username, result.repo, signal, result.facts));
      list.append(row);
    }
    box.append(list);
    return box;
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
        meta, context, make('p', 'Done when you can show this. ' + check), ...[proofBlock(key, username)].filter(Boolean),
        link(resourceLabel, resource),
        action('Mark ' + name + ' milestone complete', (state.progress[planId] ?? []).includes(key), async checked => {
          const written = await save(current => {
            if (!current.profile || planKey(current.profile) !== planId) return false;
            const completed = new Set(current.progress[planId]);
            if (checked) completed.add(key);
            else completed.delete(key);
            current.progress[planId] = [...completed];
          });
          if (written && state.profile) updateProgress();
        }));
      if (!matches.length) {
        const label = make('label', 'Your next step for ' + name);
        label.className = 'career-next';
        const field = make('textarea');
        field.rows = 2;
        field.maxLength = 500;
        field.value = state.nextSteps[planId]?.[key] ?? '';
        field.addEventListener('input', () => {
          const value = field.value;
          save(current => {
            if (!current.profile || planKey(current.profile) !== planId) return false;
            current.nextSteps[planId] ??= {};
            current.nextSteps[planId][key] = value;
          });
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

  function proofLine(key) {
    const proof = proofState();
    if (!proof) return '';
    const result = proofFor(key, proof.repos);
    const found = result?.signals.filter(signal => signal.found).map(signal => signal.label) ?? [];
    return proofSummary(result, proof) + (found.length ? ' · found: ' + found.join('; ') : '') +
      ' · automated check of public files, README and languages';
  }

  function exportEntries(type) {
    if (!state.profile) return null;
    const { role, username, goal, hours } = state.profile;
    const { title } = careerRoles[role];
    const result = snapshot();
    const provenance = snapshotNote();
    if (type === 'plan') {
      const id = planKey();
      const skills = assessment();
      return {
        heading: 'Learning plan',
        subtitle: [title, hours + ' hours per week', goal].filter(Boolean).join(' · '),
        provenance: provenance || 'Public GitHub evidence unavailable.',
        entries: skills.map(({ key, matches }) => {
          const [name, , , resource, resourceUrl, task, check] = careerSkills[key];
          return { title: name, lines: [
            (state.progress[id] ?? []).includes(key) ? 'Complete (self-reported)' : 'Open',
            ...matches.map(({ repo, signal }) => 'Evidence · ' + repoLink(username, repo) + ' (' + signal + ')'),
            !matches.length && (result ? 'No signal observed in the imported sample' : 'Public evidence unavailable'),
            task, check, proofLine(key),
            resource + ' · ' + resourceUrl,
            state.nextSteps[id]?.[key]?.trim() && 'My next step · ' + state.nextSteps[id][key].trim(),
          ].filter(Boolean) };
        }),
      };
    }
    if (!result) return null;
    return {
      heading: type === 'portfolio' ? 'Project portfolio' : 'Project résumé',
      subtitle: title + ' · GitHub @' + username,
      provenance,
      entries: selectedProjects(result).map(repo => ({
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
    const { heading, subtitle, provenance, entries } = documentData;
    container.replaceChildren();
    if (showHeading) container.append(make('h2', heading));
    container.append(make('p', subtitle));
    if (showHeading && provenance) container.append(make('p', provenance));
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

  const showcaseProvenance = make('p');
  showcaseProvenance.className = 'help';
  byId('portfolio-title').after(showcaseProvenance);

  function renderShowcase() {
    const result = snapshot();
    const unavailable = evidenceState()?.status === 'not-found';
    showcaseProvenance.textContent = snapshotNote();
    byId('showcase-empty').hidden = Boolean(result?.repos.length);
    byId('showcase-empty').textContent = unavailable
      ? 'GitHub username not found. The previous snapshot was removed. Check the username in Career plan and refresh.'
      : result ? 'This public sample has no eligible repositories to include.'
        : 'Save a GitHub username in Career plan and refresh evidence to build your project portfolio and résumé.';
    byId('showcase-content').hidden = !result?.repos.length;
    const choices = byId('portfolio-projects');
    const more = byId('portfolio-more');
    const remainder = byId('portfolio-additional');
    choices.replaceChildren();
    remainder.replaceChildren();
    if (!result?.repos.length) {
      renderResume();
      return;
    }
    const { username } = state.profile;
    const id = planKey();
    const ranked = rankedRepos(result);
    const selection = new Set(selectedProjects(result).map(repo => repo.name));
    const ordered = [...ranked].sort((a, b) => Number(selection.has(b.name)) - Number(selection.has(a.name)));
    more.hidden = ordered.length <= 3;
    more.open = false;
    more.querySelector('summary').textContent = 'Browse ' + (ordered.length - 3) + ' more repositories';
    for (const [index, repo] of ordered.entries()) {
      const row = make('li');
      const title = make('h3');
      title.append(link(repo.name, repoLink(username, repo)));
      row.append(title, ...repoFacts(repo).map(fact => make('p', fact)),
        action('Include ' + repo.name, selection.has(repo.name), async checked => {
          const written = await save(current => {
            if (!current.profile || planKey(current.profile) !== id) return false;
            const latest = snapshot();
            if (!latest?.repos.some(project => project.name === repo.name)) return false;
            const chosen = new Set(selectedProjects(latest).map(project => project.name));
            if (checked) chosen.add(repo.name);
            else chosen.delete(repo.name);
            current.selections[id] = [...chosen];
          });
          if (written) {
            renderResume();
            publishPortfolioChange();
          }
        }));
      (index < 3 ? choices : remainder).append(row);
    }
    renderResume();
  }

  function renderResume() {
    const data = exportEntries('resume');
    const output = byId('career-resume');
    if (data?.entries.length) renderDocument(data, output, false);
    else output.replaceChildren(make('p', 'Select at least one repository to create a project résumé.'));
    for (const id of ['portfolio-download', 'portfolio-print', 'career-download', 'career-print']) {
      byId(id).disabled = !data?.entries.length;
    }
  }

  function renderRefresh() {
    const result = snapshot();
    const username = state.profile?.username;
    byId('refresh-evidence').hidden = !username;
    byId('refresh-evidence').disabled = !username || Boolean(pending);
    const evidence = evidenceState();
    const status = pending ? 'Fetching public repositories for @' + username + '…' : evidence?.message;
    const saved = result && username
      ? result.repos.length + ' eligible public repositories from the latest ' + sampleLimit +
        ' account repositories, ordered by last push · @' + username + '. Forks and templates excluded.'
      : '';
    byId('github-status').textContent = [status, snapshotNote(), saved].filter(Boolean).join(' ');
    if (pending && !result) byId('coverage-summary').textContent = 'Fetching public repositories from GitHub…';
  }

  function render() {
    byId('career-results').hidden = !state.profile;
    byId('clear-career').hidden = !state.profile;
    byId('career-example').hidden = Boolean(state.profile);
    byId('career-onboarding').classList.toggle('has-plan', Boolean(state.profile));
    byId('storage-status').textContent = storageMessage;
    if (state.profile) renderPlan();
    else {
      byId('skill-coverage').replaceChildren();
      byId('milestones').replaceChildren();
      byId('plan-goal').textContent = '';
    }
    renderRefresh();
    renderProofControls();
    renderShowcase();
    publishPortfolioChange();
  }

  const form = byId('career-form');
  const userField = byId('github-user');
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
    if (await save(current => { current.profile = profile; })) {
      if (pending?.username !== username) pending = undefined;
      if (proofPending?.username !== username) proofPending = undefined;
      fillForm();
      render();
      form.dispatchEvent(new Event('skillbridge:plan-saved'));
    }
  });

  async function refreshEvidence() {
    syncStore();
    const username = state.profile?.username;
    if (!username || pending) return;
    const epoch = generation;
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
    await save(current => {
      if (pending !== request || current.profile?.username !== username) return false;
      const previous = evidenceState(current, username);
      if (result.status === 'not-found') {
        if (previous?.verifiedAt > startedAt || (previous?.status === 'not-found' && previous.startedAt > startedAt)) return false;
        result.message = 'GitHub username not found. Previous evidence was removed. Check the username and refresh.';
        for (const role of Object.keys(careerRoles)) delete current.selections[role + ':' + username];
      } else {
        if (previous?.startedAt > startedAt) return false;
        if (result.status === 'snapshot') {
          result.verifiedAt = startedAt;
        } else if (previous?.status === 'not-found') {
          result = { status: 'not-found', message: 'Account still unverified. ' + result.message };
        } else {
          const cached = snapshot();
          if (cached) result = { ...cached, status: 'cached', message: result.message, verifiedAt: previous.verifiedAt };
        }
      }
      if (result.status !== 'not-found' && previous?.proof) result.proof = previous.proof;
      current.evidence[username] = { ...result, startedAt };
    }, epoch);
    if (pending === request) {
      pending = undefined;
      render();
    }
  }

  byId('refresh-evidence').addEventListener('click', refreshEvidence);

  function renderProofControls() {
    const result = snapshot();
    const proof = proofState();
    const ready = Boolean(state.profile && result?.repos.length);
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
    const skills = careerRoles[state.profile.role].skills;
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
    syncStore();
    const result = snapshot();
    const username = state.profile?.username;
    if (!username || !result?.repos.length || proofPending || pending) return;
    const epoch = generation;
    const request = { username };
    proofPending = request;
    renderProofControls();
    const previous = proofState()?.repos ?? {};
    const facts = {};
    let message = '';
    let resetAt = '';
    for (const repo of rankedRepos(result).slice(0, proofRepoLimit)) {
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
    await save(current => {
      if (proofPending !== request || current.profile?.username !== username) return false;
      const entry = evidenceState(current, username);
      if (!entry || !Array.isArray(entry.repos)) return false;
      entry.proof = { checkedAt: new Date().toISOString(), repos: facts, message, resetAt };
    }, epoch);
    if (proofPending === request) {
      proofPending = undefined;
      render();
    }
  }
  byId('check-proof').addEventListener('click', checkProof);
  byId('open-example').addEventListener('click', () => {
    if (state.profile) return;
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
    await resetStore();
    if (!state.profile) byId('target-role').focus();
  });

  function downloadDocument(type) {
    syncStore();
    const data = exportEntries(type);
    if (!data?.entries.length) return;
    const { heading, subtitle, provenance, entries } = data;
    const text = [heading, subtitle, provenance, ...entries.map(entry =>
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
      syncStore();
      if (!exportEntries(type)?.entries.length) return;
      printType = type;
      window.print();
    });
  }
  window.addEventListener('beforeprint', () => {
    if (document.body.dataset.workspace === 'interview') return;
    syncStore();
    printDocument.replaceChildren();
    const type = printType || (document.body.dataset.workspace === 'showcase' ? 'resume' : 'plan');
    const data = exportEntries(type);
    if (data?.entries.length) renderDocument(data, printDocument);
  });
  window.addEventListener('afterprint', () => { printType = undefined; });

  function fillForm() {
    form.reset();
    userField.setCustomValidity('');
    if (!state.profile) return;
    byId('target-role').value = state.profile.role;
    byId('weekly-hours').value = state.profile.hours;
    byId('career-goal').value = state.profile.goal;
    userField.value = state.profile.username;
  }
  fillForm();
  const initialRoute = parseRoute(location.hash);
  if (initialRoute?.tab) interviewTab = initialRoute.tab;
  showWorkspace(initialRoute?.workspace ?? 'career');
  render();
})();
