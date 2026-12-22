// Interview prep in Chrome: one prep for each job, the setup step, questions and
// notes on the workbench, and the packet.
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { suite, until } = require('./lib/harness.js');

const { scenario } = suite();
const key = 'skillbridge-interview-v2';
const saved = page => page.evaluate(name => JSON.parse(localStorage.getItem(name)), key);
const button = (page, name) => page.getByRole('button', { name, exact: true });
const tab = (page, name) => page.locator('#interview-nav').getByRole('button', { name }).click();
const notes = page => page.getByLabel('Your answer notes');
const fits = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const posting = 'Frontend Developer\nCompany: Brightwell\n\nAbout us\nWe make booking software.\n\nRequirements\n- React and TypeScript\n- SQL reporting\n- Work with designers\n\nBenefits\n- 28 days of holiday';
const experience = '- Built a React component library\n- Wrote SQL reporting queries';

async function addJob(page, text = posting, excerpts) {
  await button(page, 'New job').click();
  await page.getByLabel('Job posting').fill(text);
  if (excerpts !== undefined) await page.getByLabel('Résumé excerpts').fill(excerpts);
  await until(page, ([name, words]) => Object.values(JSON.parse(localStorage.getItem(name))?.preps ?? {}).some(prep => prep.requirements === words), [key, text]);
}

scenario('each job has its own prep, with switching, renaming and a delete that can be undone', async (page, host) => {
  await page.goto(host.url + '#/interview');
  await button(page, 'Prepare for your own job').click();
  assert.equal(await page.evaluate(() => location.hash), '#/interview/job');
  assert.equal(await page.getByLabel('Job title', { exact: true }).evaluate(node => document.activeElement === node), true);
  await page.getByLabel('Job posting').fill(posting);
  await page.getByLabel('Résumé excerpts').fill(experience);
  // The title and company come from the posting until people type their own.
  await until(page, () => document.getElementById('prep-job-title').value === 'Frontend Developer');
  assert.equal(await page.locator('#prep-job-company').inputValue(), 'Brightwell');
  assert.match(await page.locator('#prep-switch').innerText(), /Frontend Developer\s+Brightwell/);
  await page.getByLabel('Job title', { exact: true }).fill('UI developer');
  await page.getByLabel('Job posting').fill(posting.replace('Frontend', 'Senior'));
  await page.waitForTimeout(300);
  assert.equal(await page.getByLabel('Job title', { exact: true }).inputValue(), 'UI developer');
  await button(page, 'Review evidence').click();
  await notes(page).fill('Notes for the first job');
  await page.waitForTimeout(300);

  // A second job starts with the same experience and an empty posting.
  await button(page, 'New job').click();
  assert.equal(await page.getByLabel('Résumé excerpts').inputValue(), experience);
  assert.equal(await page.getByLabel('Job posting').inputValue(), '');
  // Pressing it again reuses the empty one.
  await button(page, 'New job').click();
  await page.getByLabel('Job posting').fill('Requirements\n- SQL reporting');
  await page.getByLabel('Job title', { exact: true }).fill('Data analyst');
  await page.waitForTimeout(300);
  assert.equal(Object.keys((await saved(page)).preps).length, 2);

  const open = () => page.locator('#prep-switch').click();
  await open();
  assert.deepEqual(await page.locator('.prep-open-name').allInnerTexts(), ['Data analyst', 'UI developer']);
  assert.match(await page.locator('.prep-open').nth(1).innerText(), /Brightwell[\s\S]*0 of 3 ready/);
  // A save that lands while the list is open redraws it and keeps the focus.
  await page.locator('#requirements').evaluate(node => node.dispatchEvent(new Event('input')));
  await page.waitForTimeout(500);
  assert.equal(await page.locator('.prep-open[aria-current="true"]').evaluate(node => document.activeElement === node), true);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#prep-menu').isVisible(), false);
  assert.equal(await page.locator('#prep-switch').evaluate(node => document.activeElement === node), true);
  await open();
  await page.locator('.prep-open', { hasText: 'UI developer' }).click();
  await tab(page, 'Workbench');
  assert.equal(await notes(page).inputValue(), 'Notes for the first job');

  await open();
  await page.getByRole('button', { name: 'Rename Data analyst' }).click();
  await page.getByRole('dialog').getByLabel('Title').fill('Data engineer');
  await button(page, 'Save name').click();
  assert.ok((await page.locator('.prep-open-name').allInnerTexts()).includes('Data engineer'));

  await page.getByRole('button', { name: 'Delete UI developer' }).click();
  assert.match(await page.locator('#prep-switch').innerText(), /Data engineer/);
  assert.equal(Object.keys((await saved(page)).preps).length, 1);
  await button(page, 'Undo').click();
  assert.match(await page.locator('#prep-switch').innerText(), /UI developer/);
  assert.equal(await notes(page).inputValue(), 'Notes for the first job');
  await page.reload();
  assert.equal(await notes(page).inputValue(), 'Notes for the first job');
});

scenario('a job from the tracker opens its own prep, or starts one with the posting filled in', async (page, host) => {
  await page.goto(host.url + '#/plan');
  await page.evaluate(text => {
    window.SkillBridgeResume.save({ version: 1, basics: { name: 'Zoë', email: 'zoe@example.com' }, experience: [{ title: 'Developer', bullets: ['Built a React dashboard'] }] });
    window.SkillBridgeInterview.openFor({ jobId: 'job-1', title: 'Frontend developer', company: 'Brightwell', posting: text });
  }, posting);
  assert.equal(await page.evaluate(() => location.hash), '#/interview');
  assert.match(await page.locator('#prep-switch').innerText(), /Frontend developer\s+Brightwell/);
  assert.deepEqual(await page.locator('#queue-list > li .queue-text').allTextContents().then(list => list.slice(0, 3)), ['React and TypeScript', 'SQL reporting', 'Work with designers']);
  // Nothing was entered here yet, so the résumé builder's text is the evidence.
  assert.match(await page.locator('#candidates').innerText(), /Built a React dashboard/);
  assert.doesNotMatch(await page.getByLabel('Résumé excerpts').inputValue(), /zoe@/);
  await notes(page).fill('About the dashboard');
  await page.evaluate(() => window.SkillBridgeInterview.openFor({ jobId: 'job-2', title: 'No posting yet', posting: '' }));
  assert.equal(await page.evaluate(() => location.hash), '#/interview/job');
  assert.deepEqual(await page.evaluate(() => [window.SkillBridgeInterview.prepFor('job-1')?.total, window.SkillBridgeInterview.prepFor('nope')]), [3, null]);
  await page.evaluate(() => window.SkillBridgeInterview.openFor({ jobId: 'job-1', title: 'Another title', posting: 'Changed' }));
  assert.match(await page.locator('#prep-switch').innerText(), /Frontend developer/);
  assert.equal(await notes(page).inputValue(), 'About the dashboard');
  assert.equal(Object.keys((await saved(page)).preps).length, 2);
});

scenario('typing in one job survives a save for another job in a second tab', async (page, host) => {
  await page.goto(host.url + '#/interview');
  await addJob(page, posting, experience);
  await addJob(page, 'Requirements\n- Excel');
  const other = await page.context().newPage();
  await other.goto(host.url + '#/interview');
  await other.locator('#prep-switch').click();
  await other.locator('.prep-open', { hasText: 'Frontend Developer' }).click();
  await notes(other).fill('In the second tab');
  await tab(page, 'Workbench');
  await notes(page).fill('In the first tab');
  await page.waitForTimeout(400);
  await other.waitForTimeout(400);
  const written = Object.values((await saved(page)).preps).map(prep => Object.values(prep.rows.find(row => row.answers)?.answers ?? {})[0]?.notes).sort();
  assert.deepEqual(written, ['In the first tab', 'In the second tab']);
  assert.equal(await notes(page).inputValue(), 'In the first tab');
  assert.equal(await notes(other).inputValue(), 'In the second tab');
  // A prep deleted in one tab is gone from the other, which moves to what is left.
  await page.locator('#prep-switch').click();
  await page.getByRole('button', { name: 'Delete Frontend Developer' }).click();
  await until(other, () => document.getElementById('notes').value === 'In the first tab');
});

scenario('an older copy saved by another tab does not replace newer work', async (page, host) => {
  await page.goto(host.url + '#/interview');
  await addJob(page, posting, experience);
  const early = await page.evaluate(name => localStorage.getItem(name), key);
  await tab(page, 'Workbench');
  await notes(page).fill('Written after that copy was read');
  await until(page, name => localStorage.getItem(name).includes('Written after'), key);
  const other = await page.context().newPage();
  await other.goto(host.url + '#/interview');
  await other.evaluate(([name, value]) => localStorage.setItem(name, value), [key, early]);
  await until(other, name => localStorage.getItem(name).includes('Written after'), key);
  assert.equal(await notes(page).inputValue(), 'Written after that copy was read');
});

scenario('another new job can be started straight after pasting one', async (page, host) => {
  await page.goto(host.url + '#/interview');
  await button(page, 'New job').click();
  await page.getByLabel('Job posting').fill(posting);
  await page.evaluate(() => document.getElementById('prep-new').click());
  assert.equal(await page.getByLabel('Job posting').inputValue(), '');
  await until(page, name => Object.keys(JSON.parse(localStorage.getItem(name)).preps).length === 2, key);
});

scenario('setup sets the introduction and benefits aside and compares skills', async (page, host) => {
  await page.goto(host.url + '#/interview');
  await addJob(page, posting, experience);
  assert.equal(await page.locator('#posting-count').innerText(), '3 requirements found');
  assert.match(await page.locator('#posting-skipped').innerText(), /^4 lines set aside because they read like an introduction or benefits/);
  await page.locator('#posting-skills .chip').first().waitFor();
  assert.deepEqual(await page.locator('#posting-skills .chip[data-tone="built"]').allInnerTexts().then(list => list.map(text => text.split(',')[0].trim())), ['React', 'SQL']);
  await tab(page, 'Workbench');
  assert.equal(await page.locator('#queue-list > li > .queue-item').count(), 3);
  await page.getByText('Skipped lines (4)').click();
  await page.locator('.queue-skipped button', { hasText: '28 days' }).click();
  await button(page, 'Return to queue').click();
  assert.equal(await page.locator('#queue-list > li > .queue-item').count(), 4);
  await tab(page, 'Job & résumé');
  await page.getByLabel('Job posting').fill(posting + '\n- Pension');
  assert.equal(await page.locator('#posting-count').innerText(), '4 requirements found');
});

scenario('the SkillBridge résumé can be added once, with an undo', async (page, host) => {
  await page.goto(host.url + '#/interview');
  await button(page, 'New job').click();
  assert.equal(await page.locator('#use-resume').isVisible(), false);
  await page.evaluate(() => {
    window.SkillBridgeResume.save({ version: 1, basics: { name: 'Zoë' }, experience: [{ title: 'Developer', bullets: ['Built it', 'Ran it'] }] });
    window.dispatchEvent(new Event('skillbridge:resume-change'));
  });
  await page.getByLabel('Résumé excerpts').fill('- Built it');
  await button(page, 'Use my SkillBridge résumé').click();
  assert.equal(await page.getByLabel('Résumé excerpts').inputValue(), '- Built it\n\nDeveloper\n\n- Ran it');
  await button(page, 'Undo').click();
  assert.equal(await page.getByLabel('Résumé excerpts').inputValue(), '- Built it');
  await button(page, 'Use my SkillBridge résumé').click();
  await button(page, 'Use my SkillBridge résumé').click();
  await page.locator('.toast', { hasText: 'already here' }).waitFor();
});

scenario('a résumé file can be dropped on the page', async (page, host) => {
  await page.goto(host.url + '#/interview/job');
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.items.add(new File(['not a zip'], 'broken.docx'));
    const zone = document.getElementById('drop-zone');
    zone.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: data }));
    window.wasOver = 'over' in zone.dataset;
    zone.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }));
  });
  assert.equal(await page.evaluate(() => window.wasOver), true);
  await page.locator('#resume-import-status', { hasText: /not a valid Word document/ }).waitFor();
});

scenario('every question keeps its own answer, in free notes or in STAR parts', async (page, host) => {
  await page.goto(host.url + '#/interview');
  const first = await page.locator('#practice-question').innerText();
  await notes(page).fill('We built a report.');
  // What a good answer needs stays closed until people ask.
  assert.equal(await page.locator('#covers-list li').first().isVisible(), false);
  await page.getByText('Show what a strong answer covers').click();
  assert.ok(await page.locator('#covers-list li').first().isVisible());

  await page.getByText(/Quick checks: \d of 4 look good/).click();
  assert.match(await page.locator('#checks-list').innerText(), /These notes only say “we”/);
  assert.match(await page.locator('#checks-note').innerText(), /rules of thumb/);

  await button(page, 'STAR').click();
  assert.equal(await notes(page).isVisible(), false);
  assert.equal(await page.locator('#other-notes-label').innerText(), 'Your free notes');
  await page.getByLabel('Action', { exact: true }).fill('I wrote the query in SQL.');
  await page.getByLabel('Result').fill('It cut the report from 40 minutes to 2 minutes.');
  assert.match(await page.locator('#checks-summary').innerText(), /3 of 4/);

  await page.getByText('Choose from 5 questions').click();
  const options = page.locator('.question-option');
  assert.equal(await options.count(), 5);
  await options.nth(1).click();
  assert.notEqual(await page.locator('#practice-question').innerText(), first);
  assert.equal(await notes(page).inputValue(), '');
  await notes(page).fill('Another answer');
  assert.match(await options.nth(0).innerText(), /has notes/);
  await page.locator('#desk-rating').getByRole('radio', { name: 'Ready' }).check({ force: true });
  assert.equal(await page.locator('#active-status').innerText(), 'Ready');
  assert.equal(await page.locator('#progress').innerText(), '1 of 3 ready');
  await page.getByRole('button', { name: 'Clear rating' }).click();
  assert.equal(await page.locator('#active-status').innerText(), 'Needs evidence');
  await page.waitForTimeout(300);
  await page.reload();
  assert.equal(await notes(page).inputValue(), 'Another answer');
  await page.locator('#question-choice summary').click();
  await page.locator('.question-option').nth(0).click();
  assert.equal(await page.getByLabel('Action', { exact: true }).inputValue(), 'I wrote the query in SQL.');
  await button(page, 'Free notes').click();
  assert.equal(await notes(page).inputValue(), 'We built a report.');
  assert.match(await page.locator('#other-notes-text').textContent(), /^Action\nI wrote the query in SQL\.\n\nResult\n/);
});

scenario('on a phone the requirements open as a sheet and arrows step through them', async (page, host) => {
  await page.goto(host.url + '#/interview');
  assert.equal(await page.locator('#queue-list').isVisible(), false);
  assert.equal(await page.locator('#queue-open').innerText().then(text => text.split('.')[0].trim()), '1 of 3');
  assert.equal(await page.getByRole('button', { name: 'Previous requirement' }).isDisabled(), true);
  await page.getByRole('button', { name: 'Next requirement' }).click();
  assert.equal(await page.locator('#active-title').innerText(), 'Data validation');
  await page.locator('#queue-open').click();
  const sheet = page.getByRole('dialog', { name: 'Requirements' });
  assert.equal(await sheet.locator('[aria-current="true"] .queue-text').innerText(), 'Data validation');
  await sheet.getByRole('button', { name: 'Stakeholder interviews' }).click();
  assert.equal(await sheet.isVisible(), false);
  assert.equal(await page.locator('#active-title').innerText(), 'Stakeholder interviews');
  assert.equal(await page.locator('#active-title').evaluate(node => document.activeElement === node), true);
  for (const name of ['Job & résumé', 'Workbench', 'Practice', 'Prep packet']) {
    await tab(page, name);
    assert.equal(await fits(page), true, name);
  }
  await tab(page, 'Workbench');
  await button(page, 'STAR').click();
  assert.equal(await fits(page), true);
  await page.locator('#prep-switch').click();
  assert.equal(await fits(page), true);
}, { viewport: { width: 320, height: 640 } });

scenario('the packet brings evidence, answers and questions to ask together on screen, paper and in text', async (page, host) => {
  await page.goto(host.url + '#/interview');
  await addJob(page, posting, experience);
  await tab(page, 'Prep packet');
  assert.match(await page.locator('#packet-summary').innerText(), /0 requirements with evidence, 3 still open\./);
  await tab(page, 'Workbench');
  await page.locator('#candidates button').first().click();
  await button(page, 'STAR').click();
  await page.getByLabel('Situation').fill('Four teams, four button styles.');
  await page.getByLabel('Result').fill('One library, used by 80% of screens.');
  await page.locator('#desk-rating').getByRole('radio', { name: 'Ready' }).check({ force: true });
  await tab(page, 'Prep packet');
  assert.match(await page.locator('.packet-cover').innerText(), /Frontend Developer\s+Brightwell/);
  assert.match(await page.locator('.packet-glance tbody tr').first().innerText(), /React and TypeScript\s+Built a React component library\s+Ready/);
  assert.doesNotMatch(await page.locator('#packet-body').innerText(), /28 days/);

  await page.getByLabel('Why is this role open now?').check();
  await page.getByLabel('Add your own question').fill('  How do clinics   give feedback? ');
  await page.getByLabel('Add your own question').press('Enter');
  assert.deepEqual(await page.locator('.packet-ask li').allInnerTexts(), ['Why is this role open now?', 'How do clinics give feedback?']);
  await page.getByRole('button', { name: 'Remove: How do clinics give feedback?' }).click();
  assert.equal(await page.locator('.packet-ask li').count(), 1);
  await button(page, 'Undo').click();
  await page.waitForTimeout(300);
  await page.reload();
  assert.equal(await page.locator('.packet-ask li').count(), 2);

  const pending = page.waitForEvent('download');
  await button(page, 'Download text').click();
  const text = await readFile(await (await pending).path(), 'utf8');
  assert.match(text, /^SkillBridge interview prep\nFrontend Developer, Brightwell\n/);
  assert.match(text, /At a glance\n\n1\. React and TypeScript: evidence attached, ready\n2\. SQL reporting: No evidence attached yet, to prep/);
  assert.match(text, /Questions to ask them\n\n- Why is this role open now\?\n- How do clinics give feedback\?/);
  assert.match(text, /Your answer notes\nSituation: Four teams, four button styles\.\nResult: One library, used by 80% of screens\./);

  await page.emulateMedia({ media: 'print' });
  for (const hidden of ['.packet-side', '.packet-head', '#prep-bar', '#interview-nav', '.packet-items .packet-empty >> nth=0']) assert.equal(await page.locator(hidden).isVisible(), false, hidden);
  assert.equal(await page.locator('.packet-ask').isVisible(), true);
  // Requirements without notes get lines to write on.
  assert.equal(await page.locator('.packet-lines').first().isVisible(), true);
});

scenario('empty states lead to the posting', async (page, host) => {
  await page.goto(host.url + '#/interview');
  await button(page, 'New job').click();
  await tab(page, 'Prep packet');
  assert.match(await page.locator('#packet-body').innerText(), /Nothing to pack yet/);
  assert.equal(await page.locator('#packet-side').isVisible(), false);
  await tab(page, 'Practice');
  assert.equal(await page.getByRole('radio', { name: 'This job' }).isDisabled(), true);
  await button(page, 'Start practice').click();
  assert.equal(await page.getByText('Question 1 of 5', { exact: true }).isVisible(), true);
  await button(page, 'End practice').click();
  await tab(page, 'Workbench');
  await button(page, 'Add the job posting').click();
  assert.equal(await page.evaluate(() => location.hash), '#/interview/job');
  assert.equal(await page.getByLabel('Job posting').evaluate(node => document.activeElement === node), true);
});
