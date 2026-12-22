'use strict';

// Text files and print layouts for the plan, portfolio and project résumé.
window.SkillBridgeExports = (() => {
  const { byId, make, externalLink, download } = window.SkillBridgeDom;
  const store = window.SkillBridgeStore;
  const printDocument = byId('career-print-document');
  let printType;

  function repoFacts(repo) {
    return [
      repo.language && 'GitHub primary language · ' + repo.language,
      repo.topics.length && 'GitHub topics · ' + repo.topics.join(', '),
    ].filter(Boolean);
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

  function proofLine(key) {
    const proof = store.proofState();
    if (!proof) return '';
    const result = proofFor(key, proof.repos);
    const found = result?.signals.filter(signal => signal.found).map(signal => signal.label) ?? [];
    return proofSummary(result, proof) + (found.length ? ' · found: ' + found.join('; ') : '') +
      ' · automated check of public files, README and languages';
  }

  function planEntries() {
    const { state } = store;
    const { username, goal, hours } = state.profile;
    const result = store.snapshot();
    const id = store.planKey();
    return {
      heading: 'Learning plan',
      subtitle: [store.roleOf().title, hours + ' hours per week', goal].filter(Boolean).join(' · '),
      provenance: store.snapshotNote() || 'Public GitHub evidence unavailable.',
      entries: store.assessment().map(({ key, matches }) => {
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

  function projectEntries(type) {
    const result = store.snapshot();
    if (!result) return null;
    const { username } = store.state.profile;
    const { title, skills } = store.roleOf();
    return {
      heading: type === 'portfolio' ? 'Project portfolio' : 'Project résumé',
      subtitle: title + ' · GitHub @' + username,
      provenance: store.snapshotNote(),
      entries: store.selectedProjects(result).map(repo => ({
        title: repo.name,
        url: repoLink(username, repo),
        lines: type === 'portfolio' ? repoFacts(repo) : [
          repo.language && 'Primary language: ' + repo.language + '.',
          ...skills.filter(skill => evidenceFor(repo, skill).startsWith('GitHub topic')).map(skill =>
            careerSkills[skill][0] + ' is listed in the repository topics.'),
          !repo.language && !repo.topics.length && 'Public repository linked for review.',
        ].filter(Boolean),
      })),
    };
  }

  function entriesFor(type) {
    if (!store.state.profile) return null;
    return type === 'plan' ? planEntries() : projectEntries(type);
  }

  function renderDocument({ heading, subtitle, provenance, entries }, container, showHeading = true) {
    container.replaceChildren();
    if (showHeading) container.append(make('h2', '', heading));
    container.append(make('p', '', subtitle));
    if (showHeading && provenance) container.append(make('p', '', provenance));
    for (const entry of entries) {
      const section = make('section', '', make('h3', '', entry.url ? externalLink(entry.title, entry.url) : entry.title));
      for (const line of entry.lines) section.append(make('p', '', line));
      if (entry.url) section.append(make('p', '', entry.url));
      container.append(section);
    }
  }

  function downloadText(type) {
    store.sync();
    const data = entriesFor(type);
    if (!data?.entries.length) return;
    const { heading, subtitle, provenance, entries } = data;
    const text = [heading, subtitle, provenance, ...entries.map(entry =>
      [entry.title, ...entry.lines, entry.url].filter(Boolean).join('\n'))].join('\n\n') + '\n';
    const status = byId(type === 'plan' ? 'plan-export-status' : 'career-export-status');
    status.textContent = download('skillbridge-' + type + '.txt', text) ? ''
      : 'The file could not be downloaded. Try again or use Print / save PDF.';
  }

  for (const [prefix, type] of [['plan', 'plan'], ['portfolio', 'portfolio'], ['career', 'resume']]) {
    byId(prefix + '-download').addEventListener('click', () => downloadText(type));
    byId(prefix + '-print').addEventListener('click', () => {
      store.sync();
      if (!entriesFor(type)?.entries.length) return;
      printType = type;
      window.print();
    });
  }
  window.addEventListener('beforeprint', () => {
    const { view } = document.body.dataset;
    if (view !== 'plan' && view !== 'portfolio') return;
    store.sync();
    printDocument.replaceChildren();
    const data = entriesFor(printType || (view === 'portfolio' ? 'resume' : 'plan'));
    if (data?.entries.length) renderDocument(data, printDocument);
  });
  window.addEventListener('afterprint', () => { printType = undefined; });
  store.subscribe(() => printDocument.replaceChildren());

  return { entriesFor, renderDocument, repoFacts, proofSummary };
})();
