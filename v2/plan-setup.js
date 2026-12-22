'use strict';

// Career plan setup: choosing a role or your own skills, the pace, and a live
// preview of the bridge and its dates before anything is saved. The same form
// edits a saved plan.
window.SkillBridgePlanSetup = (() => {
  const { byId, make } = window.SkillBridgeDom;
  const store = window.SkillBridgeStore;
  const plan = window.SkillBridgePlan;
  const { today } = window.SkillBridgeSchedule;
  const groups = [
    ['Web', ['frontend', 'fullstack']],
    ['Backend', ['backend', 'java', 'dotnet']],
    ['Mobile', ['mobile', 'android', 'ios']],
    ['Data', ['data-science', 'data-engineer', 'ml-engineer']],
    ['Cloud, quality and security', ['devops', 'qa', 'security']],
  ];
  const customSummary = 'Choose the skills yourself, for a role that isn’t listed or a posting you have in mind.';
  const listNames = new Intl.ListFormat('en-GB', { type: 'conjunction' });
  const joinNames = keys => listNames.format(keys.map(key => careerSkills[key][0]));

  const form = byId('career-form');
  const roleField = byId('target-role');
  const hoursField = byId('weekly-hours');
  const startField = byId('plan-start');
  const userField = byId('github-user');
  const goalField = byId('career-goal');
  let editing = false;

  // ---- Choosing skills ------------------------------------------------------

  // A searchable list of every skill in the catalogue. `omit` leaves skills out,
  // `max` is how many may be chosen here.
  function skillPicker(container, { omit = [], max = store.maxSkills, onChange }) {
    let chosen = [];
    const search = make('input', { type: 'search', autocomplete: 'off', spellcheck: false, placeholder: 'React, testing, Docker' });
    const count = make('p', { className: 'help', role: 'status' });
    const none = make('p', { className: 'help', hidden: true }, 'No skill matches that. Try a shorter word.');
    const options = Object.entries(careerSkills).filter(([key]) => !omit.includes(key))
      .sort(([, a], [, b]) => a[0].localeCompare(b[0], 'en')).map(([key, [name, aliases, hours]]) => {
        const box = make('input', { type: 'checkbox', value: key });
        box.addEventListener('change', () => {
          chosen = box.checked ? [...chosen, key] : chosen.filter(entry => entry !== key);
          update();
          onChange?.(chosen);
        });
        return { key, box, words: [name, ...aliases].join(' ').toLowerCase(),
          node: make('label', 'skill-option', box, make('span', '', name), make('span', 'help', plan.duration(hours))) };
      });

    function update() {
      count.textContent = chosen.length + ' of ' + max + ' chosen';
      for (const { key, box } of options) {
        box.checked = chosen.includes(key);
        box.disabled = !box.checked && chosen.length >= max;
      }
    }

    search.addEventListener('input', () => {
      const words = search.value.trim().toLowerCase();
      for (const option of options) option.node.hidden = !option.words.includes(words);
      none.hidden = options.some(option => !option.node.hidden);
    });
    search.addEventListener('keydown', event => { if (event.key === 'Enter') event.preventDefault(); });
    container.replaceChildren(make('div', 'skill-search', make('label', '', 'Find a skill', search), count),
      make('div', { className: 'skill-options', role: 'group', 'aria-label': 'Skills' }, options.map(option => option.node)), none);
    update();
    return {
      get value() { return chosen; },
      set value(keys) { chosen = keys.filter(key => options.some(option => option.key === key)).slice(0, max); update(); },
      focus: () => search.focus(),
    };
  }

  const customPicker = skillPicker(byId('custom-skills'), { onChange: () => { byId('custom-error').textContent = ''; preview(); } });

  // ---- Choosing a role ------------------------------------------------------

  const roleButtons = new Map();

  function roleOption(role, title, summary, size) {
    const button = make('button', { type: 'button', className: 'role-option', 'aria-pressed': 'false' },
      make('span', 'role-name', title), make('span', 'role-summary', summary), size && make('span', 'role-size', size));
    button.addEventListener('click', () => {
      roleField.value = role;
      roleChanged();
      // The list folds away, so keep the choice and its preview in sight.
      (role === 'custom' ? byId('custom-title') : roleField).focus({ preventScroll: true });
      byId('setup-title').scrollIntoView({ block: 'nearest' });
    });
    roleButtons.set(role, button);
    return make('li', '', button);
  }

  function buildRoles() {
    const listed = groups.flatMap(([, roles]) => roles);
    const rest = Object.keys(careerRoles).filter(role => !listed.includes(role));
    roleField.append(make('option', { value: '' }, 'Choose a role'));
    for (const [label, roles] of rest.length ? [...groups, ['More', rest]] : groups) {
      roleField.append(make('optgroup', { label }, roles.map(role => make('option', { value: role }, careerRoles[role].title))));
      byId('role-list').append(make('section', 'role-group', make('h3', '', label), make('ul', '', roles.map(role => {
        const { title, summary, skills } = careerRoles[role];
        const hours = skills.reduce((sum, key) => sum + careerSkills[key][2], 0);
        return roleOption(role, title, summary, skills.length + ' skills, ' + hours + ' hours');
      }))));
    }
    roleField.append(make('option', { value: 'custom' }, 'My own skills'));
    byId('role-list').append(make('section', 'role-group', make('h3', '', 'Something else'),
      make('ul', '', roleOption('custom', 'My own skills', customSummary, 'Up to ' + store.maxSkills + ' skills'))));
  }

  function foldRoles(folded) {
    byId('role-list').hidden = folded;
    const toggle = byId('toggle-roles');
    toggle.hidden = !roleField.value;
    toggle.setAttribute('aria-expanded', String(!folded));
    toggle.textContent = folded ? 'Compare all roles' : 'Hide the other roles';
  }

  function roleChanged() {
    const role = roleField.value;
    for (const [name, button] of roleButtons) button.setAttribute('aria-pressed', String(name === role));
    byId('custom-setup').hidden = role !== 'custom';
    byId('setup-details').hidden = !role;
    foldRoles(Boolean(role));
    preview();
  }

  // ---- Preview --------------------------------------------------------------

  function chosenSkills() {
    const role = roleField.value;
    if (role === 'custom') return customPicker.value;
    const saved = store.state.profile;
    return (saved?.role === role ? store.roleOf(saved) : careerRoles[role])?.skills ?? [];
  }

  function previewDates(skills) {
    const hours = hoursField.valueAsNumber;
    if (!skills.length) return '';
    if (!(hours >= 1 && hours <= 40)) return 'Enter 1 to 40 hours per week to see when you could finish.';
    const { end, totalHours } = plan.preview({ skills, hours, start: startField.value });
    return 'About ' + totalHours + ' hours of work. At ' + hours + (hours === 1 ? ' hour' : ' hours') +
      ' a week you would finish around ' + plan.formatDay(end) + '.';
  }

  const invitation = 'Every arch is a skill. It stands once you have built something that proves it.';

  function preview() {
    const role = roleField.value;
    const skills = chosenSkills();
    byId('preview-text').textContent = !role ? 'Pick a role to see the skills it asks for and when you could have them.'
      : role === 'custom' ? customSummary : careerRoles[role].summary;
    const spans = skills.length ? skills.map((key, index) => ({
      key, label: careerSkills[key][0], state: 'gap', next: index === 0, detail: plan.duration(careerSkills[key][2]),
    })) : ['a', 'b', 'c', 'd', 'e'].map(key => ({ key, label: '', state: 'gap', detail: '' }));
    window.SkillBridgeBridge.render(byId('preview-bridge'), spans, { label: 'Skills in this plan' });
    if (skills.length) byId('preview-bridge').removeAttribute('aria-hidden');
    else byId('preview-bridge').setAttribute('aria-hidden', 'true');
    byId('preview-skills').textContent = skills.length ? joinNames(skills) : '';
    byId('preview-dates').textContent = skills.length ? previewDates(skills)
      : role === 'custom' ? 'Choose skills below and an arch appears for each one.' : invitation;
  }

  // ---- The form -------------------------------------------------------------

  function fill() {
    form.reset();
    userField.setCustomValidity('');
    byId('custom-error').textContent = '';
    const { profile } = store.state;
    roleField.value = profile?.role ?? '';
    hoursField.value = profile?.hours ?? 5;
    startField.value = profile?.start ?? today();
    goalField.value = profile?.goal ?? '';
    userField.value = profile?.username ?? '';
    byId('custom-title').value = profile?.customTitle ?? '';
    customPicker.value = profile?.role === 'custom' ? profile.skills : [];
    roleChanged();
  }

  // With a plan on screen its own facts say more than the view's description.
  function describe() {
    byId('workspace-description').hidden = document.body.dataset.view === 'plan' && Boolean(store.state.profile);
  }

  function render() {
    const saved = Boolean(store.state.profile);
    if (!saved) editing = false;
    const setup = !saved || editing;
    form.hidden = !setup;
    form.toggleAttribute('data-editing', editing);
    byId('career-results').hidden = setup;
    byId('career-example').hidden = saved;
    byId('clear-row').hidden = !editing;
    byId('cancel-edit').hidden = !editing;
    byId('setup-title').textContent = editing ? 'Edit your plan' : 'Which job are you working towards?';
    describe();
  }

  function leave() {
    editing = false;
    fill();
    render();
    window.scrollTo(0, 0);
  }

  async function submit() {
    const role = roleField.value;
    if (role === 'custom' && !customPicker.value.length) {
      byId('custom-error').textContent = 'Choose at least one skill for this plan.';
      customPicker.focus();
      return false;
    }
    const username = userField.value.trim().toLowerCase();
    if (username && !githubName.test(username)) {
      userField.setCustomValidity('Enter a GitHub username with letters, digits and single hyphens.');
      userField.reportValidity();
      return false;
    }
    const saved = await store.saveProfile({
      role, hours: hoursField.valueAsNumber, username, goal: goalField.value.trim(), start: startField.value || today(),
      customTitle: byId('custom-title').value, skills: customPicker.value,
    });
    if (!saved) return false;
    editing = false;
    fill();
    store.changed();
    window.scrollTo(0, 0);
    byId('bridge-title').focus({ preventScroll: true });
    return true;
  }

  // Opens the form for the saved plan. `own` starts from an example plan with an
  // empty username.
  function edit({ own = false } = {}) {
    editing = true;
    fill();
    if (own) userField.value = '';
    render();
    window.scrollTo(0, 0);
    (own ? userField : byId('setup-title')).focus({ preventScroll: !own });
  }

  buildRoles();
  window.addEventListener('skillbridge:view', describe);
  form.addEventListener('submit', event => {
    event.preventDefault();
    submit();
  });
  form.addEventListener('input', event => {
    if (event.target === userField) userField.setCustomValidity('');
    if ([hoursField, startField, byId('custom-title')].includes(event.target)) preview();
  });
  roleField.addEventListener('change', roleChanged);
  byId('toggle-roles').addEventListener('click', () => foldRoles(!byId('role-list').hidden));
  byId('edit-plan').addEventListener('click', () => edit());
  byId('cancel-edit').addEventListener('click', () => {
    leave();
    byId('edit-plan').focus({ preventScroll: true });
  });
  byId('open-example').addEventListener('click', async () => {
    if (store.state.profile) return;
    fill();
    roleField.value = 'frontend';
    userField.value = 'mdn';
    if (await submit()) window.SkillBridgeEvidence.refresh();
  });

  const clearDialog = byId('clear-career-dialog');
  byId('clear-career').addEventListener('click', () => {
    clearDialog.returnValue = '';
    clearDialog.showModal();
  });
  clearDialog.addEventListener('close', async () => {
    if (clearDialog.returnValue !== 'clear') return;
    await store.reset();
    if (!store.state.profile) roleField.focus();
  });

  store.subscribe(change => {
    // An edit in progress is kept when another tab changes the plan, but not
    // when it clears it.
    if (change.profileChanged && (change.cleared || !editing)) fill();
    render();
  });
  fill();
  render();

  return { edit, skillPicker, joinNames };
})();
