// Chrome checks for the Jobs view: adding from a posting, moving, next steps,
// fit, spreadsheet files, small screens and two open tabs. Companies are invented.
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { suite, until } = require('./lib/harness.js');

const { scenario } = suite();
const key = 'skillbridge-jobs-v1';
const careerKey = 'skillbridge-career-v2:initial';
const heading = page => page.locator('#workspace-heading').innerText();
const saved = page => page.evaluate(name => JSON.parse(localStorage.getItem(name))?.jobs ?? [], key);
const rows = page => page.locator('.job-row .job-name a').allInnerTexts();
const fits = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

// The calendar day `count` days from today, in the browser's own zone.
function day(count) {
  const date = new Date();
  date.setDate(date.getDate() + count);
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

const letters = number => 'job' + String(number).padStart(7, '0').replace(/\d/g, digit => 'abcdefghij'[digit]);
const job = (number, fields) => ({
  id: letters(number), title: 'Role ' + number, company: 'Company ' + number, status: 'saved', log: [],
  createdAt: new Date(Date.UTC(2026, 0, 1, 0, number)).toISOString(), ...fields,
});

async function openWith(page, host, jobs, { plan, route = '#/jobs' } = {}) {
  await page.goto(host.root + 'privacy.html');
  await page.evaluate(([name, list, planKey, saved]) => {
    localStorage.setItem(name, JSON.stringify({ version: 1, jobs: list }));
    if (saved) localStorage.setItem(planKey, JSON.stringify(saved));
  }, [key, jobs, careerKey, plan]);
  await page.goto(host.url + route);
}

const plan = {
  profile: { role: 'frontend', username: 'demo-dev', hours: 5, goal: '' },
  evidence: { 'demo-dev': { status: 'snapshot', fetchedAt: '2026-12-01T00:00:00.000Z', repos: [
    { name: 'skybridge-ui', owner: { login: 'demo-dev' }, private: false, language: 'TypeScript', topics: ['react'] },
    { name: 'api-notes', owner: { login: 'demo-dev' }, private: false, language: 'JavaScript', topics: ['nodejs'] },
  ] } },
  progress: { 'frontend:demo-dev': ['html'] }, selections: {}, nextSteps: {},
};

const posting = `Backend developer

We're looking for someone in Leeds. Harrow & Pike is hiring.

Requirements
- Python and SQL
- Docker

Nice to have
- Kafka`;

scenario('the first visit offers a sample, reads it and opens the saved job', async (page, host) => {
  await page.goto(host.url);
  await page.getByRole('link', { name: 'Jobs', exact: true }).click();
  assert.equal(await heading(page), 'Jobs');
  await page.getByRole('heading', { name: 'Start with a job you found' }).waitFor();
  await page.getByRole('button', { name: 'Try it with a sample posting' }).click();
  assert.equal(await page.locator('#job-title').inputValue(), 'Frontend Engineer');
  assert.equal(await page.locator('#job-company').inputValue(), 'Tarnside Ferries');
  assert.equal(await page.locator('#job-workplace').inputValue(), 'Hybrid');
  assert.equal(await page.locator('#job-salary').inputValue(), '£38,000 to £46,000 per year');
  await page.getByRole('button', { name: 'Save job' }).click();
  assert.equal(await heading(page), 'Frontend Engineer');
  assert.match(await page.evaluate(() => location.hash), /^#\/jobs\/[a-z]{10}$/);
  assert.equal(await page.title(), 'Frontend Engineer at Tarnside Ferries · SkillBridge');
  await page.getByText('This is the sample.').waitFor();
  // Without a plan, the closest role is suggested and nothing is called covered.
  await page.getByText('The closest plan is Frontend developer.').waitFor();
  assert.equal(await page.locator('.fit').getByText('Not covered').count(), 0);
  // Back goes to the list, not to the form that was just sent.
  await page.goBack();
  await until(page, () => ['', '#/jobs'].includes(location.hash));
  await page.getByRole('link', { name: 'Jobs', exact: true }).click();
  assert.deepEqual(await rows(page), ['Frontend Engineer']);
  await page.locator('.job-row a').click();
  await page.getByRole('button', { name: 'Remove the sample' }).click();
  assert.equal(await heading(page), 'Jobs');
  assert.deepEqual(await saved(page), []);
});

scenario('a pasted posting fills the form, marks guesses and keeps what was typed', async (page, host) => {
  await page.goto(host.url + '#/jobs/add');
  assert.equal(await heading(page), 'Add a job');
  await page.locator('#job-company').fill('My own words');
  await page.locator('#job-posting').fill(posting);
  await until(page, () => document.getElementById('job-title').value === 'Backend developer');
  assert.equal(await page.locator('#job-company').inputValue(), 'My own words');
  await page.locator('#job-company').fill('');
  await page.locator('#job-posting').press('End');
  await page.locator('#job-posting').pressSequentially(' ');
  await until(page, () => document.getElementById('job-company').value === 'Harrow & Pike');
  const guess = page.locator('[data-field="company"] .guess');
  assert.equal(await guess.isVisible(), true);
  await page.locator('#job-company').fill('Harrow & Pike Ltd');
  assert.equal(await guess.isVisible(), false);
  // A skill that was read wrongly can be turned off.
  await page.locator('#jobs').getByLabel('Docker', { exact: true }).uncheck();
  await page.locator('#job-url').fill('http://example.com/job');
  await page.getByRole('button', { name: 'Save job' }).click();
  await page.getByText('Use a full web address that starts with https://.').waitFor();
  assert.equal(await page.evaluate(() => document.activeElement.id), 'job-url');
  await page.locator('#job-url').fill('https://example.com/job');
  await page.locator('#jobs').getByLabel('Where is it now?').selectOption('applied');
  await page.locator('#jobs').getByLabel('Applied on').fill(day(-3));
  await page.getByRole('button', { name: 'Save job' }).click();
  await page.locator('.fit').waitFor();
  const [stored] = await saved(page);
  assert.deepEqual([stored.title, stored.company, stored.status, stored.log, stored.notSkills], ['Backend developer', 'Harrow & Pike Ltd', 'applied', [{ at: day(-3), status: 'applied' }], ['docker']]);
  assert.deepEqual(await page.locator('.fit-span strong').allInnerTexts(), ['Python', 'SQL']);
  await page.getByText('Also named: Kafka. SkillBridge has no guide for this.').waitFor();
});

scenario('a title and a company are enough, and a repeat is pointed out', async (page, host) => {
  await openWith(page, host, [job(1, { title: 'Web Developer', company: 'Osier Health' })]);
  await page.getByRole('link', { name: 'Add a job' }).click();
  await page.getByRole('button', { name: 'Save job' }).click();
  await page.getByText('Add a job title.').waitFor();
  await page.locator('#jobs').getByLabel('Job title').fill('Web developer');
  await page.locator('#jobs').getByLabel('Company').fill('Osier Health');
  await page.getByText('This looks like a job already on your list').waitFor();
  await page.locator('#jobs').getByLabel('Job title').fill('Test engineer');
  assert.equal(await page.locator('#job-duplicate').isVisible(), false);
  await page.keyboard.press('Enter');
  await page.getByText('See how you fit').waitFor();
  assert.equal(await heading(page), 'Test engineer');
  await page.getByRole('link', { name: 'All jobs' }).click();
  assert.deepEqual(await rows(page), ['Test engineer', 'Web Developer']);
  // Focus returns to the row that was open.
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Test engineer');
});

scenario('what is due comes first and can be finished, put off and undone', async (page, host) => {
  await openWith(page, host, [
    job(1, { status: 'applied', next: { text: 'Follow up', date: day(-2) } }),
    job(2, { status: 'interview', next: { text: 'Interview', date: day(0), time: '14:00' } }),
    job(3, { status: 'applied', next: { text: 'Call back', date: day(6) } }),
    job(4, { status: 'closed', outcome: 'rejected', next: { text: 'Never', date: day(-9) } }),
  ]);
  const needs = page.locator('#needs-list li');
  assert.equal(await needs.count(), 2);
  assert.match(await needs.first().innerText(), /2 days late[\s\S]*Follow up[\s\S]*Role 1 at Company 1/);
  assert.equal(await page.locator('#needs-list li[data-first]').count(), 1);
  await needs.first().getByRole('button', { name: /^Done/ }).click();
  assert.equal(await needs.count(), 1);
  const log = async number => (await saved(page)).find(item => item.id === letters(number)).log.at(-1);
  assert.deepEqual(await log(1), { at: day(0), done: 'Follow up' });
  await page.getByRole('button', { name: 'Undo' }).click();
  assert.equal(await needs.count(), 2);
  await needs.first().getByRole('button', { name: /^Move to tomorrow/ }).click();
  await needs.first().getByRole('button', { name: /^Done/ }).click();
  await page.locator('#needs-none').getByText('Nothing needs you today. Next: Follow up, tomorrow').waitFor();
  assert.equal(await page.locator('#needs').isVisible(), false);
});

scenario('a job moves with the keyboard, stays in sight and can be put back', async (page, host) => {
  await openWith(page, host, [job(1, { status: 'applied' }), job(2, { status: 'applied' }), job(3)]);
  await page.getByRole('button', { name: /^Applied/ }).click();
  assert.deepEqual(await rows(page), ['Role 2', 'Role 1']);
  const move = page.locator('#jobs').getByLabel('Stage of Role 1 at Company 1');
  await move.focus();
  await move.selectOption('interview');
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Stage of Role 1 at Company 1');
  assert.deepEqual(await rows(page), ['Role 2', 'Role 1']);
  assert.match(await page.getByRole('button', { name: /^Interview/ }).innerText(), /1/);
  // Arrow keys pass through the stages in between without leaving a trail.
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  const moved = (await saved(page)).find(item => item.id === letters(1));
  assert.deepEqual([moved.status, moved.log.length], ['interview', 2]);
  // An interview without a date asks for one.
  await page.getByRole('button', { name: 'Set the date' }).click();
  assert.equal(await page.evaluate(() => document.activeElement.id), 'job-next-text');
  await page.goBack();
  await page.getByRole('button', { name: /^Open/ }).click();
  await page.locator('#jobs').getByLabel('Stage of Role 2 at Company 2').selectOption('closed:silent');
  await page.getByText('Role 2 at Company 2: No reply.').waitFor();
  assert.equal((await saved(page)).find(item => item.id === letters(2)).outcome, 'silent');
  await page.getByRole('button', { name: /^Closed/ }).click();
  assert.deepEqual(await rows(page), ['Role 2']);
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.getByText('Nothing is closed yet.').waitFor();
});

scenario('sixty jobs can be searched, filtered and sorted', async (page, host) => {
  const jobs = Array.from({ length: 60 }, (_, index) => job(index + 1, {
    status: ['saved', 'applied', 'closed'][index % 3], notes: index === 30 ? 'Spoke to Priya' : '',
    next: index === 10 ? { text: 'Follow up', date: day(3) } : null,
  }));
  await openWith(page, host, jobs);
  assert.equal(await page.locator('.job-row').count(), 40);
  assert.equal((await rows(page))[0], 'Role 11');
  await page.getByRole('heading', { name: 'No next step yet' }).waitFor();
  await page.locator('#jobs').getByLabel('Sort by').selectOption('newest');
  assert.equal((await rows(page))[0], 'Role 59');
  assert.equal(await page.getByRole('heading', { name: 'No next step yet' }).isVisible(), false);
  await page.locator('#jobs').getByLabel('Search jobs').fill('priya');
  assert.deepEqual(await rows(page), ['Role 31']);
  await page.locator('#jobs').getByLabel('Search jobs').fill('zzz');
  await page.getByText('No job matches “zzz” here.').waitFor();
  await page.getByRole('button', { name: 'Clear search' }).click();
  await page.getByRole('button', { name: /^Closed/ }).click();
  assert.equal(await page.locator('.job-row').count(), 20);
});

scenario('a job page keeps the next step, notes, details and history', async (page, host) => {
  await openWith(page, host, [job(1, { status: 'applied', log: [{ at: day(-9), status: 'saved' }, { at: day(-5), status: 'applied' }] })], { route: '#/jobs/' + letters(1) });
  await page.getByRole('button', { name: 'Follow up' }).click();
  assert.equal(await page.locator('#job-next-date').inputValue(), day(7));
  await page.getByRole('button', { name: 'Set next step' }).click();
  assert.match(await page.locator('.job-next').innerText(), /Follow up/);
  await page.locator('.job-next').getByRole('button', { name: 'Change' }).click();
  await page.locator('#jobs').getByLabel('What', { exact: true }).fill('Interview; Priya');
  await page.locator('#jobs').getByLabel('Time (optional)').fill('14:30');
  await page.getByRole('button', { name: 'Set next step' }).click();
  const [calendar] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Add to calendar' }).click()]);
  assert.equal(calendar.suggestedFilename(), 'role-1-at-company-1.ics');
  const event = await readFile(await calendar.path(), 'utf8');
  assert.match(event, new RegExp('DTSTART:' + day(7).replaceAll('-', '') + 'T143000\\r\\n'));
  assert.match(event, /SUMMARY:Interview\\; Priya: Role 1 at Company 1/);

  await page.locator('#jobs').getByLabel('Notes', { exact: true }).fill('Two rounds <b>planned</b>');
  await page.getByRole('button', { name: 'Edit details' }).click();
  await page.locator('#edit-contactName').fill('Priya Raman');
  await page.locator('#edit-contactEmail').fill('not an address');
  await page.getByRole('button', { name: 'Save details' }).click();
  await page.getByText('This does not look like an email address.').waitFor();
  await page.locator('#edit-contactEmail').fill('priya@example.com');
  await page.locator('#edit-url').fill('https://jobs.example.com/1');
  await page.getByRole('button', { name: 'Save details' }).click();
  assert.equal(await page.getByRole('link', { name: 'priya@example.com' }).getAttribute('href'), 'mailto:priya@example.com');
  assert.equal(await page.getByRole('link', { name: 'Open the posting' }).getAttribute('href'), 'https://jobs.example.com/1');

  await page.getByRole('button', { name: 'Edit the history' }).click();
  await page.locator('#jobs').getByLabel('Day of “Applied”').fill(day(-3));
  await page.locator('#jobs').getByLabel('Day of “Applied”').press('ArrowDown');
  await page.locator('#jobs').getByLabel('Day of “Applied”').fill(day(-4));
  await page.getByRole('button', { name: 'Remove “Saved” from the history' }).click();
  await page.getByRole('button', { name: 'Finish editing the history' }).click();
  await page.reload();
  const [stored] = await saved(page);
  assert.deepEqual(stored.log, [{ at: day(-4), status: 'applied' }]);
  assert.equal(await page.locator('#jobs').getByLabel('Notes', { exact: true }).inputValue(), 'Two rounds <b>planned</b>');
  assert.equal(stored.next.time, '14:30');
});

scenario('fit compares the posting with the plan and public repositories', async (page, host) => {
  await openWith(page, host, [job(1)], { plan, route: '#/jobs/' + letters(1) });
  await page.getByRole('button', { name: 'Add the posting text' }).click();
  await page.locator('#edit-posting').fill(await page.evaluate(() => SkillBridgeJobsStore.samplePosting));
  await page.getByRole('button', { name: 'Save posting' }).click();
  const spans = async title => Object.fromEntries((await page.getByRole('list', { name: title }).locator('li').allInnerTexts()).map(text => text.split(/\n+/)));
  assert.deepEqual(await spans('Asks for'), {
    HTML: 'Done in your plan', CSS: 'In your plan', JavaScript: 'In your plan, seen in api-notes', React: 'In your plan, seen in skybridge-ui',
    TypeScript: 'In your plan, seen in skybridge-ui', Accessibility: 'Not covered',
  });
  assert.equal((await spans('Nice to have'))['Node.js'], 'Seen in api-notes');
  assert.equal(await page.locator('.fit').getByText('%').count(), 0);
  await page.getByText('It asks for 6 skills SkillBridge has a guide for: 1 done, 4 in your plan and 1 not covered.').waitFor();

  // The button only appears when the plan can take more skills.
  await page.evaluate(() => {
    window.asked = [];
    const { roleOf } = SkillBridgeStore;
    const extra = [];
    SkillBridgeStore.roleOf = profile => ({ ...roleOf(profile), skills: [...roleOf(profile).skills, ...extra] });
    SkillBridgeStore.addSkills = async keys => { window.asked = keys; extra.push(...keys); };
    window.dispatchEvent(new CustomEvent('skillbridge:jobs-change'));
  });
  await page.getByRole('button', { name: /^Add \d+ missing skills to my plan$/ }).click();
  await page.getByText(/^Added Accessibility, .* to your plan\.$/).waitFor();
  assert.ok((await page.evaluate(() => window.asked)).includes('accessibility'));
  assert.equal((await spans('Asks for')).Accessibility, 'In your plan');
  assert.equal(await page.getByRole('button', { name: /missing skills/ }).count(), 0);
});

scenario('interview prep opens for this job when it can, and links to the view otherwise', async (page, host) => {
  await openWith(page, host, [job(1, { status: 'interview', posting })], { route: '#/jobs/' + letters(1) });
  await page.evaluate(() => { window.SkillBridgeInterview = { ...window.SkillBridgeInterview, openFor: details => { window.opened = details; } }; });
  await page.getByRole('link', { name: 'Prepare for this interview' }).click();
  assert.deepEqual(await page.evaluate(() => window.opened), { jobId: letters(1), title: 'Role 1', posting });
  assert.equal(await heading(page), 'Role 1');
  await page.evaluate(() => { delete window.SkillBridgeInterview.openFor; });
  await page.getByRole('link', { name: 'Prepare for this interview' }).click();
  assert.equal(await heading(page), 'Interview prep');
  assert.equal(await page.evaluate(() => location.hash), '#/interview/job');
});

scenario('a deleted job comes back with undo, and an unknown one is explained', async (page, host) => {
  await openWith(page, host, [job(1, { notes: 'Keep' }), job(2)], { route: '#/jobs/' + letters(1) });
  await page.getByRole('button', { name: 'Delete this job' }).click();
  assert.equal(await heading(page), 'Jobs');
  assert.deepEqual(await rows(page), ['Role 2']);
  await page.getByRole('button', { name: 'Undo' }).click();
  assert.deepEqual(await rows(page), ['Role 2', 'Role 1']);
  assert.equal((await saved(page)).find(item => item.id === letters(1)).notes, 'Keep');
  await page.goto(host.url + '#/jobs/' + letters(9));
  assert.equal(await heading(page), 'Job not found');
  await page.getByRole('link', { name: 'All jobs' }).click();
  assert.equal(await heading(page), 'Jobs');
});

scenario('jobs leave as a CSV file and come back from it', async (page, host) => {
  await openWith(page, host, [job(1, { title: '=1+1', status: 'applied', notes: 'Line one\n"two", three', log: [{ at: '2026-12-01', status: 'applied' }] }), job(2)]);
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export CSV' }).click()]);
  assert.match(file.suggestedFilename(), /^skillbridge-jobs-\d{4}-\d{2}-\d{2}\.csv$/);
  const content = await readFile(await file.path());
  assert.deepEqual([...content.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
  assert.ok(content.includes("'=1+1"));

  await page.evaluate(name => localStorage.setItem(name, JSON.stringify({ version: 1, jobs: [] })), key);
  await page.reload();
  await page.locator('#jobs-file').setInputFiles({ name: 'jobs.csv', mimeType: 'text/csv', buffer: content });
  await page.getByText('Found 2 jobs in jobs.csv.').waitFor();
  await page.getByRole('button', { name: 'Import 2 jobs' }).click();
  assert.deepEqual((await rows(page)).sort(), ['=1+1', 'Role 2']);
  const back = (await saved(page)).find(item => item.title === '=1+1');
  assert.deepEqual([back.notes, back.status, back.log], ['Line one\n"two", three', 'applied', [{ at: '2026-12-01', status: 'applied' }]]);
  await page.getByRole('button', { name: 'Undo' }).click();
  assert.deepEqual(await saved(page), []);

  // Dates that can be read two ways are asked about, and a wrong file is explained.
  await page.locator('#jobs-file').setInputFiles({ name: 'mine.csv', mimeType: 'text/csv', buffer: Buffer.from('Company;Role;Applied;Mood\nTidewell;Engineer;03/04/2026;fine') });
  await page.getByText('Columns that are not imported: Mood.').waitFor();
  await page.getByLabel('How should 03/04/2026 be read?').selectOption('month');
  await page.getByText('Applied Wed 4 Mar').waitFor();
  await page.keyboard.press('Escape');
  assert.deepEqual(await saved(page), []);
  await page.locator('#jobs-file').setInputFiles({ name: 'other.csv', mimeType: 'text/csv', buffer: Buffer.from('Name,Colour\nA,B') });
  await page.getByText('No column for the job title or the company was found.').waitFor();
  assert.equal(await page.locator('#jobs-import-confirm').isVisible(), false);
});

scenario('two open tabs keep the same list and leave typed text alone', async (page, host) => {
  await openWith(page, host, [job(1), job(2)]);
  const other = await page.context().newPage();
  await other.goto(host.url + '#/jobs/' + letters(1));
  await other.locator('#jobs').getByLabel('What', { exact: true }).fill('Half typed');
  await page.locator('#jobs').getByLabel('Stage of Role 1 at Company 1').selectOption('applied');
  await until(other, () => document.getElementById('job-move').value === 'applied');
  assert.equal(await other.locator('#jobs').getByLabel('What', { exact: true }).inputValue(), 'Half typed');
  await other.locator('#jobs').getByLabel('Notes', { exact: true }).fill('From the other tab');
  await until(page, name => JSON.parse(localStorage.getItem(name)).jobs.some(item => item.notes === 'From the other tab'), key);
  assert.equal((await saved(page)).find(item => item.id === letters(1)).status, 'applied');
  await page.locator('.job-name a', { hasText: 'Role 1' }).click();
  await page.getByRole('button', { name: 'Delete this job' }).click();
  await until(other, () => document.getElementById('workspace-heading').textContent === 'Job not found');
});

scenario('blocked storage is explained and the view still works', async (page, host) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } });
  });
  await page.goto(host.url + '#/jobs');
  await page.getByText('This browser could not save your jobs.').waitFor();
  await page.locator('#jobs').getByLabel('Job title').fill('Only for now');
  await page.getByRole('button', { name: 'Save job' }).click();
  assert.equal(await heading(page), 'Only for now');
});

scenario('every part fits a 320px screen with thumb-sized controls', async (page, host) => {
  const long = 'Software Engineer, Web Platform and Developer Experience for Everyone';
  await openWith(page, host, [
    job(1, { title: long, company: 'Averyveryverylongcompanynamewithoutspaces', status: 'interview', posting: 'Requirements\n- React, TypeScript, Accessibility and Docker', next: { text: 'Interview with the whole team', date: day(-1), time: '09:00' } }),
    ...Array.from({ length: 7 }, (_, index) => job(index + 2)),
  ], { plan });
  assert.equal(await fits(page), true);
  await page.locator('.job-name a').first().click();
  assert.equal(await fits(page), true);
  await page.getByRole('button', { name: 'Edit details' }).click();
  await page.getByRole('button', { name: 'Edit the history' }).click();
  await page.locator('.job-next').getByRole('button', { name: 'Change' }).click();
  await page.locator('.job-posting summary').click();
  assert.equal(await fits(page), true);
  await page.getByRole('link', { name: 'All jobs' }).click();
  await page.getByRole('link', { name: 'Add a job' }).click();
  await page.getByRole('button', { name: 'Try it with a sample posting' }).click();
  assert.equal(await fits(page), true);
  const small = await page.evaluate(() => [...document.querySelectorAll('#jobs :is(button, select, input:not([type="checkbox"]), textarea, label.switch)')]
    .filter(node => node.offsetParent && node.getBoundingClientRect().height < 44).map(node => node.id || node.textContent));
  assert.deepEqual(small, []);
}, { viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true });
