'use strict';

// Text files and print layouts for the plan and the portfolio. The portfolio view
// supplies its own document: provide('portfolio', () => ({ text, render }) or null).
window.SkillBridgeExports = (() => {
  const { byId, make, download } = window.SkillBridgeDom;
  const store = window.SkillBridgeStore;
  const model = window.SkillBridgePlan;
  const printDocument = byId('career-print-document');
  let printType;

  const providers = {};

  function proofSummary(result, proof) {
    const checked = Object.keys(proof.repos).length;
    if (!result || result.status === 'none') {
      return 'Proof check: no signs in the ' + checked + (checked === 1 ? ' checked repository' : ' checked repositories');
    }
    const pushed = result.facts.pushedAt ? ', last push on ' + model.formatDay(result.facts.pushedAt.slice(0, 10)) : '';
    return 'Proof check: ' + result.found + ' of ' + result.total + ' signs in ' + result.repo + pushed;
  }

  // ---- The plan -------------------------------------------------------------

  function milestoneFacts(entry, username, proof) {
    const found = entry.proof?.signals.filter(signal => signal.found).map(signal => signal.label) ?? [];
    return [
      ...entry.matches.slice(0, 3).map(({ repo, signal }) => 'Public work: ' + repoLink(username, repo) + ' (' + signal.replace(' · ', ': ') + ')'),
      entry.matches.length > 3 && 'Public work: ' + (entry.matches.length - 3) + ' more',
      proof && proofSummary(entry.proof, proof) + (found.length ? '. Found: ' + found.join('; ') : ''),
      entry.proofLink && 'My proof: ' + entry.proofLink,
    ].filter(Boolean);
  }

  function milestoneWhen(entry) {
    if (entry.done) return 'Built' + (entry.finishedOn ? ' on ' + model.formatDay(entry.finishedOn) : '') + ', marked complete by me';
    return model.formatRange(entry.start, entry.end) + ', about ' + model.duration(entry.hoursLeft) + (entry.progress ? ' left' : '');
  }

  function planEntries() {
    const plan = model.current();
    const { profile, role, built, milestones, end } = plan;
    const hours = profile.hours + (profile.hours === 1 ? ' hour' : ' hours');
    const proof = store.proofState();
    const data = {
      heading: 'Learning plan: ' + role.title,
      subtitle: profile.goal ? 'Goal: ' + profile.goal : '',
      summary: built.length + ' of ' + milestones.length + ' milestones built.' +
        (end ? ' At ' + hours + ' a week the rest would take until about ' + model.formatDay(end) + '.' : ''),
      provenance: store.snapshotNote().replace(/ · /g, ', ') +
        (proof ? ' Proof checks are automated and read only public files, README text and languages.' : ''),
      entries: milestones.map(entry => ({
        ...entry, title: entry.name, when: milestoneWhen(entry), facts: milestoneFacts(entry, profile.username, proof),
        resources: model.resourcesFor(entry.key), note: entry.note.trim(),
      })),
    };
    return { ...data, text: planText(data), render: container => renderPlan(data, container) };
  }

  function planText({ heading, subtitle, summary, provenance, entries }) {
    const intro = [heading, subtitle, summary, provenance, 'Made on ' + model.formatDay(window.SkillBridgeSchedule.today())];
    const parts = entries.map(entry => [
      entry.title, '-'.repeat(entry.title.length), entry.when,
      '', 'Steps', ...entry.steps.map(step => (step.ticked ? '[x] ' : '[ ] ') + step.text),
      '', 'Build this: ' + entry.task, 'Done when you can prove it: ' + entry.check, ...entry.facts,
      ...(entry.note ? ['', 'Notes', entry.note] : []),
      '', 'Links', ...entry.resources.map(({ title, source, url }) => title + (source ? ' (' + source + ')' : '') + ': ' + url),
    ].join('\n'));
    return [intro.filter(Boolean).join('\n'), ...parts].join('\n\n\n') + '\n';
  }

  // On paper: an overview table to pin up, then one block per milestone.
  function renderPlan({ heading, subtitle, summary, provenance, entries }, container) {
    const row = (tag, cells) => make('tr', '', cells.map(cell => make(tag, '', cell)));
    container.replaceChildren(make('div', 'print-plan',
      make('h1', '', heading), subtitle && make('p', 'print-goal', subtitle), make('p', '', summary), provenance && make('p', 'print-small', provenance),
      make('table', '', make('thead', '', row('th', ['Milestone', 'When', 'Steps done'])),
        make('tbody', '', entries.map(entry => row('td', [entry.title, entry.when, entry.steps.filter(step => step.ticked).length + ' of ' + entry.steps.length])))),
      entries.map(entry => make('section', { dataset: { done: String(entry.done) } },
        make('h2', '', entry.title), make('p', 'print-small', entry.when),
        make('ul', 'print-steps', entry.steps.map(step => make('li', { dataset: { ticked: String(step.ticked) } },
          make('span', 'visually-hidden', step.ticked ? 'Done: ' : 'To do: '), step.text))),
        make('p', '', make('strong', '', 'Build this. '), entry.task),
        make('p', '', make('strong', '', 'Done when you can prove it. '), entry.check),
        entry.facts.map(fact => make('p', '', fact)),
        entry.note && make('div', 'print-note', make('strong', '', 'Notes'), make('p', '', entry.note)),
        make('ul', 'print-links', entry.resources.map(({ title, source, url }) => make('li', '', title + (source ? ', ' + source + '. ' : '. '), url)))))));
  }

  // { text, render(container) } for a type, or null when there is nothing to export.
  function documentFor(type) {
    if (providers[type]) return providers[type]();
    const data = type === 'plan' && store.state.profile ? planEntries() : null;
    return data?.entries.length ? data : null;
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
