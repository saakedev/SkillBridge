'use strict';

// Text files and print layouts for the plan and the portfolio. The portfolio view
// supplies its own document: provide('portfolio', () => ({ text, render }) or null).
window.SkillBridgeExports = (() => {
  const { byId, make, download } = window.SkillBridgeDom;
  const store = window.SkillBridgeStore;
  const printDocument = byId('career-print-document');
  let printType;

  const providers = {};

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

  // { text, render(container) } for a type, or null when there is nothing to export.
  function documentFor(type) {
    if (providers[type]) return providers[type]();
    const data = type === 'plan' && store.state.profile ? planEntries() : null;
    return data?.entries.length ? { text: textOf(data), render: container => renderDocument(data, container) } : null;
  }

  function renderDocument({ heading, subtitle, provenance, entries }, container) {
    container.replaceChildren(...[make('h2', '', heading), make('p', '', subtitle), provenance && make('p', '', provenance),
      ...entries.map(({ title, lines }) => make('section', '', make('h3', '', title), lines.map(line => make('p', '', line)))),
    ].filter(Boolean));
  }

  function textOf({ heading, subtitle, provenance, entries }) {
    return [heading, subtitle, provenance, ...entries.map(entry =>
      [entry.title, ...entry.lines].join('\n'))].join('\n\n') + '\n';
  }

  function downloadText(type) {
    store.sync();
    const output = documentFor(type);
    if (!output) return;
    byId(type + '-export-status').textContent = download('skillbridge-' + type + '.txt', output.text) ? ''
      : 'The file could not be downloaded. Try again or print the page instead.';
  }

  for (const type of ['plan', 'portfolio']) {
    byId(type + '-download').addEventListener('click', () => downloadText(type));
    byId(type + '-print').addEventListener('click', () => {
      store.sync();
      if (!documentFor(type)) return;
      printType = type;
      window.print();
    });
  }
  window.addEventListener('beforeprint', () => {
    const { view } = document.body.dataset;
    if (view !== 'plan' && view !== 'portfolio') return;
    store.sync();
    printDocument.replaceChildren();
    documentFor(printType || view)?.render(printDocument);
  });
  window.addEventListener('afterprint', () => { printType = undefined; });
  store.subscribe(() => printDocument.replaceChildren());

  return { provide: (type, provider) => { providers[type] = provider; }, proofSummary };
})();
