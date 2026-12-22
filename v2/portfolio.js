'use strict';

// Portfolio & résumé: choose repositories, preview the project résumé.
(() => {
  const { byId, make, externalLink } = window.SkillBridgeDom;
  const store = window.SkillBridgeStore;
  const { entriesFor, renderDocument, repoFacts } = window.SkillBridgeExports;

  function publishChange() {
    window.dispatchEvent(new Event('skillbridge:portfolio-change'));
  }

  const provenance = make('p', 'help');
  byId('portfolio-title').after(provenance);

  function includeBox(repo, id, checked) {
    const box = make('input', { type: 'checkbox', checked });
    box.addEventListener('change', async () => {
      const written = await store.save(current => {
        if (!current.profile || store.planKey(current.profile) !== id) return false;
        const latest = store.snapshot();
        if (!latest?.repos.some(project => project.name === repo.name)) return false;
        const chosen = new Set(store.selectedProjects(latest).map(project => project.name));
        if (box.checked) chosen.add(repo.name);
        else chosen.delete(repo.name);
        current.selections[id] = [...chosen];
      });
      if (written) {
        renderResume();
        publishChange();
      }
    });
    return make('label', 'career-check', box, 'Include ' + repo.name);
  }

  function render() {
    const result = store.snapshot();
    const unavailable = store.evidenceState()?.status === 'not-found';
    provenance.textContent = store.snapshotNote();
    byId('showcase-empty').hidden = Boolean(result?.repos.length);
    byId('showcase-empty-text').textContent = unavailable
      ? 'GitHub username not found. The previous snapshot was removed. Check the username in Career plan and refresh.'
      : result ? 'This public sample has no eligible repositories to include.'
        : 'Save a GitHub username in Career plan and refresh evidence to build your project portfolio and résumé.';
    byId('showcase-content').hidden = !result?.repos.length;
    const choices = byId('portfolio-projects');
    const more = byId('portfolio-more');
    const remainder = byId('portfolio-additional');
    choices.replaceChildren();
    remainder.replaceChildren();
    if (result?.repos.length) {
      const { username } = store.state.profile;
      const id = store.planKey();
      const selection = new Set(store.selectedProjects(result).map(repo => repo.name));
      const ordered = store.rankedRepos(result)
        .sort((a, b) => Number(selection.has(b.name)) - Number(selection.has(a.name)));
      more.hidden = ordered.length <= 3;
      more.open = false;
      more.querySelector('summary').textContent = 'Browse ' + (ordered.length - 3) + ' more repositories';
      for (const [index, repo] of ordered.entries()) {
        const row = make('li', '', make('h3', '', externalLink(repo.name, repoLink(username, repo))),
          repoFacts(repo).map(fact => make('p', '', fact)), includeBox(repo, id, selection.has(repo.name)));
        (index < 3 ? choices : remainder).append(row);
      }
    }
    renderResume();
    publishChange();
  }

  function renderResume() {
    const data = entriesFor('resume');
    const output = byId('career-resume');
    if (data?.entries.length) renderDocument(data, output, false);
    else output.replaceChildren(make('p', '', 'Select at least one repository to create a project résumé.'));
    for (const id of ['portfolio-download', 'portfolio-print', 'career-download', 'career-print']) {
      byId(id).disabled = !data?.entries.length;
    }
  }

  store.subscribe(render);
  render();
})();
