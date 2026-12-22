'use strict';

// Works out the current plan from the saved state: which milestone is next, how
// far each one is and when it could be finished. Shared by the plan view and the
// exports. No DOM access and nothing saved here.
window.SkillBridgePlan = (() => {
  const store = window.SkillBridgeStore;
  const schedule = window.SkillBridgeSchedule;

  // Labels in the catalogue read 'Source · Title'.
  function resourceOf(label, url, kind) {
    const [source, ...title] = label.split(' · ');
    return title.length ? { title: title.join(' · '), source, url, kind } : { title: source, source: '', url, kind };
  }

  function resourcesFor(key) {
    const [, , , label, url] = careerSkills[key];
    const guide = skillGuides[key]?.resources ?? [];
    return [resourceOf(label, url, 'docs'), ...guide.filter(entry => entry.url !== url)
      .map(entry => resourceOf(entry.label, entry.url, entry.kind))];
  }

  function milestone(key, matches, proof) {
    const { state } = store;
    const id = store.planKey();
    const [name, , hours, , , task, check] = careerSkills[key];
    const guide = skillGuides[key];
    const ticked = new Set(state.steps[id]?.[key]);
    const steps = (guide?.steps ?? []).map(step => ({ id: step.id, text: step.text, hours: step.share * hours, ticked: ticked.has(step.id) }));
    const done = (state.progress[id] ?? []).includes(key);
    const progress = steps.reduce((sum, step) => sum + (step.ticked ? step.hours : 0), 0) / hours;
    return {
      key, name, hours, task, check, why: guide?.why ?? '', steps, matches, done, next: false,
      progress: done ? 1 : Math.min(1, progress),
      // Something is always left until the person says it is finished.
      hoursLeft: done ? 0 : Math.max(0.25, hours * (1 - progress)),
      finishedOn: state.finished[id]?.[key] ?? '',
      proofLink: state.proofs[id]?.[key] ?? '',
      note: state.nextSteps[id]?.[key] ?? '',
      proof: proof && proofFor(key, proof.repos),
      start: '', end: '',
    };
  }

  // Built milestones come first, in the order they were finished. The open ones
  // follow the person's own order. Without one, the role's skills with no public
  // evidence come before those that public work hints at, and added skills go last.
  function inOrder(milestones) {
    const { state } = store;
    const id = store.planKey();
    const finished = state.progress[id] ?? [];
    const chosen = state.order[id] ?? [];
    const place = ({ key }) => chosen.includes(key) ? chosen.indexOf(key) : chosen.length;
    const { role, extraSkills = [] } = state.profile;
    const group = ({ key, matches }) => chosen.length || role === 'custom' ? 0 : extraSkills.includes(key) ? 2 : Number(matches.length > 0);
    const built = milestones.filter(entry => entry.done).sort((a, b) => finished.indexOf(a.key) - finished.indexOf(b.key));
    const open = milestones.filter(entry => !entry.done)
      .sort((a, b) => place(a) - place(b) || group(a) - group(b));
    return { built, open };
  }

  // Everything the page shows about the plan, or null without one.
  function current() {
    const { profile } = store.state;
    if (!profile) return null;
    const proof = store.proofState();
    const { built, open } = inOrder(store.assessment().map(({ key, matches }) => milestone(key, matches, proof)));
    if (open.length) open[0].next = true;
    const today = schedule.today();
    const start = profile.start > today ? profile.start : today;
    const pace = { startDate: start, hoursPerWeek: profile.hours };
    const items = open.map(({ key, name, hoursLeft }) => ({ key, title: name, hours: hoursLeft }));
    const dates = schedule.build({ ...pace, items });
    open.forEach((entry, index) => Object.assign(entry, { start: dates.items[index].start, end: dates.items[index].end }));
    return {
      id: store.planKey(), profile, role: store.roleOf(), built, open, milestones: [...built, ...open],
      next: open[0] ?? null, start, startsLater: start > today, end: dates.end, hoursLeft: dates.remainingHours,
      week: schedule.weekPlan({ ...pace, items }),
    };
  }

  // Skills and dates of a plan that isn't saved yet.
  function preview({ skills, hours, start }) {
    const today = schedule.today();
    const items = skills.map(key => ({ key, title: careerSkills[key][0], hours: careerSkills[key][2] }));
    return schedule.build({ startDate: start > today ? start : today, hoursPerWeek: hours, items });
  }

  // ---- Words for hours and days ---------------------------------------------

  function duration(hours) {
    const minutes = Math.max(5, Math.round(hours * 12) * 5);
    if (minutes < 60) return minutes + ' min';
    const halves = Math.round(minutes / 30) / 2;
    return halves + (halves === 1 ? ' hour' : ' hours');
  }

  const longDay = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const formatDay = day => longDay.format(new Date(day + 'T00:00:00Z'));

  // Leaves the year out while both days are in this one.
  function formatRange(start, end) {
    const text = schedule.formatRange(start, end);
    const year = schedule.today().slice(0, 4);
    return start.startsWith(year) && end.startsWith(year) ? text.replace(' ' + year, '') : text;
  }

  // One all-day event per open milestone. The plan's role names the events, so a
  // later file moves them even after the GitHub username changed.
  function calendar() {
    const plan = current();
    if (!plan?.open.length) return null;
    return {
      count: plan.open.length,
      text: schedule.toICS({
        name: 'SkillBridge: ' + plan.role.title, planId: plan.profile.role,
        items: plan.open.map(({ key, name, start, end, task, check, steps }) => ({
          key, start, end, title: name + ' milestone',
          description: [task, 'Done when you can prove it: ' + check, ...steps.map(step => (step.ticked ? '[x] ' : '[ ] ') + step.text)].join('\n'),
        })),
      }),
    };
  }

  return { current, preview, resourcesFor, duration, formatDay, formatRange, calendar };
})();
