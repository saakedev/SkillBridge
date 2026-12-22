// Chrome checks for the career plan view: setup with a live preview, own skills,
// milestones with steps and proof, dates, reordering, GitHub states and exports.
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { suite, until, settles } = require('./lib/harness.js');

const { scenario } = suite();
const cors = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'x-ratelimit-remaining, x-ratelimit-reset' };
const stateKey = 'skillbridge-career-v2:initial';
const saved = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)), stateKey);
const milestones = page => page.locator('#milestones > li h3').allInnerTexts();
const focused = page => page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.innerText ?? '');
const fits = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

async function start(page, host, { role = 'frontend', username = '' } = {}) {
  await page.goto(host.url);
  await page.getByLabel('Target role').selectOption(role);
  if (username) await page.getByLabel('GitHub username').fill(username);
  await page.getByRole('button', { name: 'Save career plan' }).click();
  await page.locator('#milestones > li').first().waitFor();
}

async function openMilestone(page, name) {
  const toggle = page.locator('#career-results').getByRole('heading', { name, exact: true }).getByRole('button');
  if (await toggle.getAttribute('aria-expanded') === 'false') await toggle.click();
}

const repository = (login, name, language, topics = []) => ({ name, owner: { login }, private: false, fork: false, language, topics, pushed_at: '2026-11-01T00:00:00Z' });

async function text(page, button, expected) {
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: button }).click();
  const file = await pending;
  assert.equal(file.suggestedFilename(), expected);
  return readFile(await file.path(), 'utf8');
}

scenario('choosing a role previews its bridge and dates before anything is saved', async (page, host) => {
  await page.goto(host.url);
  const field = page.getByLabel('Target role');
  assert.equal(await page.evaluate(() => JSON.stringify([...document.querySelectorAll('#target-role option')].map(option => option.value).filter(Boolean).sort()) ===
    JSON.stringify([...Object.keys(careerRoles), 'custom'].sort())), true);
  assert.equal(await page.getByRole('button', { name: 'Save career plan' }).isVisible(), false);
  await page.getByRole('button', { name: /^Data engineer/ }).click();
  assert.equal(await field.inputValue(), 'data-engineer');
  assert.equal(await page.locator('#role-list').isVisible(), false);
  assert.deepEqual(await page.locator('#preview-bridge .bridge-label').allInnerTexts(), ['Python', 'SQL', 'Apache Airflow', 'dbt', 'Apache Spark', 'Docker']);
  assert.match(await page.locator('#preview-text').innerText(), /You build the pipelines/);
  const dates = page.locator('#preview-dates');
  assert.match(await dates.innerText(), /About 26 hours of work. At 5 hours a week you would finish around \d+ \w+ 20\d\d/);
  const slow = await dates.innerText();
  await page.getByLabel('Hours per week').fill('26');
  assert.match(await dates.innerText(), /At 26 hours a week/);
  assert.notEqual((await dates.innerText()).slice(-20), slow.slice(-20));
  await page.getByLabel('Hours per week').fill('');
  assert.match(await dates.innerText(), /Enter 1 to 40 hours/);
  await field.selectOption('ios');
  assert.equal(await page.locator('#preview-bridge .bridge-span').count(), 6);
  await page.getByRole('button', { name: 'Compare all roles' }).click();
  assert.equal(await page.getByRole('button', { name: /^iOS developer/ }).getAttribute('aria-pressed'), 'true');
  assert.equal(await page.evaluate(() => localStorage.length), 0);
});

scenario('a plan made of own skills asks for at least one and keeps its name and order', async (page, host) => {
  await page.goto(host.url);
  await page.getByLabel('Target role').selectOption('custom');
  await page.getByRole('button', { name: 'Save career plan' }).click();
  await page.getByText('Choose at least one skill for this plan.').waitFor();
  assert.equal(await page.getByLabel('Find a skill').evaluate(node => node === document.activeElement), true);
  await page.getByLabel('Name of the role').fill('Support engineer');
  await page.getByLabel('Find a skill').fill('bash');
  assert.equal(await page.locator('#custom-skills .skill-option:visible').count(), 1);
  await page.locator('#custom-skills').getByLabel(/^Shell scripting/).check();
  await page.getByLabel('Find a skill').fill('zzz');
  await page.getByText('No skill matches that.').waitFor();
  await page.getByLabel('Find a skill').fill('');
  await page.locator('#custom-skills').getByLabel(/^API design/).check();
  assert.match(await page.locator('#custom-skills').innerText(), /2 of 12 chosen/);
  await page.getByRole('button', { name: 'Save career plan' }).click();
  await page.getByRole('heading', { name: 'Your bridge to Support engineer' }).waitFor();
  await settles(() => milestones(page), ['Shell scripting', 'API design']);
  await page.reload();
  await settles(() => milestones(page), ['Shell scripting', 'API design']);
  assert.deepEqual((await saved(page)).profile.skills, ['shell', 'api']);
});

scenario('with a plan the setup folds away, can be edited, and cancelling changes nothing', async (page, host) => {
  await start(page, host);
  assert.equal(await page.locator('#career-form').isVisible(), false);
  assert.equal(await page.locator('#bridge-title').evaluate(node => node === document.activeElement), true);
  await page.getByRole('button', { name: 'Edit plan' }).click();
  await page.getByLabel('Hours per week').fill('9');
  await page.getByLabel('Career goal').fill('Never saved');
  await page.getByRole('button', { name: 'Cancel' }).click();
  assert.match(await page.locator('#plan-facts').innerText(), /5 hours a week/);
  await page.getByRole('button', { name: 'Edit plan' }).click();
  assert.equal(await page.getByLabel('Career goal').inputValue(), '');
  await page.getByLabel('Hours per week').fill('9');
  await page.getByLabel('Start date').fill('2090-03-06');
  await page.getByRole('button', { name: 'Save career plan' }).click();
  await page.locator('#plan-facts', { hasText: '9 hours a week' }).waitFor();
  assert.match(await page.locator('#plan-facts').innerText(), /Starts 6 March 2090/);
  assert.match(await page.locator('#bridge-week').innerText(), /Your first week\s+6 to 12 Mar 2090/);
  assert.match(await page.locator('#milestone-html .span-meta').innerText(), /6 to 7 Mar 2090\s+2 hours/);
});

scenario('ticked steps fill the arch, shorten the plan and move the next step on', async (page, host) => {
  await start(page, host);
  assert.equal(await page.locator('#body-html').isVisible(), true);
  assert.equal(await page.locator('#body-css').isVisible(), false);
  assert.match(await page.locator('#next-title').innerText(), /Next: HTML, step 1 of 4/);
  assert.match(await page.locator('#bridge-week').innerText(), /This week[\s\S]*HTML\s*2 hours\s*CSS\s*3 hours/);
  await page.getByRole('button', { name: 'Start HTML' }).click();
  assert.equal(await page.locator('#step-html-outline').evaluate(node => node === document.activeElement), true);
  await page.keyboard.press('Space');
  await page.locator('#next-title', { hasText: 'step 2 of 4' }).waitFor();
  assert.equal(await page.locator('#step-html-outline').evaluate(node => node === document.activeElement), true, 'a tick keeps the focus');
  assert.match(await page.locator('#bridge .bridge-span').first().innerText(), /Next. 25% of steps done/);
  assert.match(await page.locator('#bridge .bridge-fill').first().getAttribute('style'), /inset\(-1px 75%/);
  await page.reload();
  assert.equal(await page.locator('#step-html-outline').isChecked(), true);
  for (const step of ['form', 'check', 'document']) await page.locator('#step-html-' + step).check();
  await page.getByText('Every step is ticked. Can you show the proof?').waitFor();
  assert.match(await page.locator('#plan-progress').innerText(), /0 of 5/, 'ticking steps does not complete a milestone');
  await page.getByRole('button', { name: 'Finish HTML' }).click();
  assert.equal(await page.locator('#proof-html').evaluate(node => node === document.activeElement), true);
  await page.locator('#bridge').getByRole('button', { name: /^React/ }).click();
  assert.equal(await page.locator('#body-react').isVisible(), true);
});

scenario('a completed milestone folds away, opens the next one and can be undone or reopened', async (page, host) => {
  await start(page, host);
  await page.getByRole('button', { name: 'Mark HTML complete' }).click();
  await page.locator('#toasts', { hasText: 'HTML is built' }).waitFor();
  assert.match(await page.locator('#plan-progress').innerText(), /1 of 5/);
  assert.equal(await page.locator('#body-css').isVisible(), true);
  await settles(() => focused(page), 'CSS');
  assert.equal(await page.locator('#milestone-html').isVisible(), false);
  assert.equal(await page.locator('#bridge .bridge-span').first().getAttribute('data-state'), 'built');
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.locator('#plan-progress', { hasText: '0 of 5' }).waitFor();
  assert.equal(await page.locator('#body-html').isVisible(), true);

  await page.getByRole('button', { name: 'Mark HTML complete' }).click();
  await page.locator('#built-summary').click();
  await openMilestone(page, 'HTML');
  await page.getByRole('button', { name: 'Reopen HTML' }).click();
  await page.locator('#plan-progress', { hasText: '0 of 5' }).waitFor();
  assert.deepEqual((await saved(page)).finished['frontend:'], {});
  for (const name of ['HTML', 'CSS', 'JavaScript', 'React', 'TypeScript']) await page.getByRole('button', { name: 'Mark ' + name + ' complete' }).click();
  await page.getByRole('heading', { name: 'Your bridge to Frontend developer stands' }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Add to calendar' }).isDisabled(), true);
  await page.getByRole('link', { name: 'Open your portfolio' }).click();
  await page.locator('#showcase').waitFor();
});

scenario('proof links must be https, and links, notes, steps and dates reach the exports', async (page, host) => {
  await start(page, host);
  const proof = page.getByLabel('Link to my proof').first();
  await proof.fill('http://example.com/page');
  await proof.press('Tab');
  await page.getByText('This is not saved. Use a web address that starts with https://.').waitFor();
  assert.equal(await proof.getAttribute('aria-invalid'), 'true');
  await proof.fill('javascript:alert(1)');
  await proof.press('Tab');
  assert.equal(await proof.getAttribute('aria-invalid'), 'true');
  assert.equal((await saved(page)).proofs['frontend:'], undefined);
  await proof.fill('github.com/ada/site');
  await proof.press('Tab');
  const link = page.getByRole('link', { name: 'Open the proof for HTML' });
  assert.equal(await link.getAttribute('href'), 'https://github.com/ada/site');
  await page.getByLabel('Notes for HTML').fill('Ask <Sam> to test it\nwith a screen reader');
  await page.locator('#step-html-outline').check();

  const file = await text(page, 'Download plan text', 'skillbridge-plan.txt');
  assert.match(file, /^Learning plan: Frontend developer\n0 of 5 milestones built/);
  assert.match(file, /\[x\] Read the structuring[^\n]*\n\[ \] Build the page/);
  assert.match(file, /My proof: https:\/\/github\.com\/ada\/site/);
  assert.match(file, /Notes\nAsk <Sam> to test it\nwith a screen reader/);
  assert.match(file, /Structuring content \(MDN\): https:\/\/developer\.mozilla\.org/);
  assert.doesNotMatch(file, / · /);

  await page.evaluate(() => { window.print = () => window.dispatchEvent(new Event('beforeprint')); });
  await page.getByRole('button', { name: 'Print / save plan PDF' }).click();
  await page.emulateMedia({ media: 'print' });
  const printed = page.locator('#career-print-document');
  assert.equal(await printed.getByRole('heading', { name: 'Learning plan: Frontend developer' }).isVisible(), true);
  assert.equal(await printed.locator('tbody tr').count(), 5);
  assert.equal(await printed.locator('.print-steps li[data-ticked="true"]').count(), 1);
  assert.match(await printed.innerText(), /My proof: https:\/\/github\.com\/ada\/site[\s\S]*Ask <Sam> to test it/);
  await page.emulateMedia({ media: 'screen' });

  const calendar = await text(page, 'Add to calendar', 'skillbridge-plan.ics');
  assert.equal(calendar.match(/BEGIN:VEVENT/g).length, 5);
  assert.match(calendar, /UID:frontend\.html@skillbridge\.invalid/);
  await page.getByText(/put 5 milestones in your calendar/).waitFor();
});

scenario('milestones can be reordered from the keyboard, removed with undo and added', async (page, host) => {
  await start(page, host);
  await page.getByRole('button', { name: 'Edit list' }).click();
  assert.equal(await page.locator('.span-body:visible').count(), 0);
  assert.equal(await page.getByRole('button', { name: 'Move HTML up' }).isDisabled(), true);
  await page.getByRole('button', { name: 'Move TypeScript up' }).focus();
  await page.keyboard.press('Enter');
  await page.locator('#announcement', { hasText: 'TypeScript is now 4 of 5' }).waitFor();
  await settles(() => focused(page), 'Move TypeScript up');
  for (let press = 0; press < 3; press++) {
    await page.keyboard.press('Enter');
    await page.locator('#announcement', { hasText: 'TypeScript is now ' + (3 - press) + ' of 5' }).waitFor();
  }
  await settles(() => focused(page), 'Move TypeScript down', 'focus moves to the button that still works');
  await settles(() => milestones(page), ['TypeScript', 'HTML', 'CSS', 'JavaScript', 'React']);
  assert.match(await page.locator('#next-title').innerText(), /Next: TypeScript/);

  await page.getByRole('button', { name: 'Remove CSS from this plan' }).click();
  await page.locator('#milestone-css').waitFor({ state: 'detached' });
  assert.equal(await page.locator('#bridge .bridge-span').count(), 4);
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.locator('#milestone-css').waitFor();
  await settles(() => milestones(page), ['TypeScript', 'HTML', 'CSS', 'JavaScript', 'React']);
  await page.getByRole('button', { name: 'Done', exact: true }).click();

  await page.getByRole('button', { name: 'Add a skill' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add skills to this plan' });
  assert.equal(await dialog.getByRole('button', { name: 'Add to plan' }).isDisabled(), true);
  assert.equal(await dialog.getByLabel(/^React\b(?! Native)/).count(), 0, 'skills of the plan are not offered');
  await dialog.getByLabel(/^Docker/).check();
  await dialog.getByRole('button', { name: 'Add to plan' }).click();
  await page.locator('#milestone-docker').waitFor();
  // The jobs view adds skills through the store.
  assert.deepEqual(await page.evaluate(() => SkillBridgeStore.addSkills(['git', 'docker', 'nonsense'])), ['git']);
  await page.reload();
  await settles(() => milestones(page), ['TypeScript', 'HTML', 'CSS', 'JavaScript', 'React', 'Docker', 'Git and code review']);
});

scenario('two tabs stay in step without disturbing what is being typed', async (page, host) => {
  await start(page, host);
  const other = await page.context().newPage();
  await other.goto(host.url);
  const notes = other.getByLabel('Notes for HTML');
  await notes.fill('Half a sent');
  await page.locator('#step-html-outline').check();
  await other.locator('#next-title', { hasText: 'step 2 of 4' }).waitFor();
  assert.equal(await other.locator('#step-html-outline').isChecked(), true);
  assert.equal(await notes.evaluate(node => node === document.activeElement), true);
  await other.keyboard.type('ence');
  assert.equal(await notes.inputValue(), 'Half a sentence');
  await until(page, () => document.getElementById('notes-html').value === 'Half a sentence');

  // An edit in progress survives a tick elsewhere; a finished edit reaches the other tab.
  await other.getByRole('button', { name: 'Edit plan' }).click();
  await other.getByLabel('Hours per week').fill('8');
  await page.locator('#step-html-form').check();
  await until(other, () => document.getElementById('step-html-form').checked);
  assert.equal(await other.getByLabel('Hours per week').inputValue(), '8');
  await other.getByRole('button', { name: 'Save career plan' }).click();
  await page.locator('#plan-facts', { hasText: '8 hours a week' }).waitFor();
  assert.equal(await page.locator('#step-html-form').isChecked(), true);
});

scenario('GitHub is asked only on request, and every failure says what to do next', async (page, host) => {
  let mode = 'limited';
  let requests = 0;
  const reset = Math.floor(Date.now() / 1000) + 1800;
  await page.route('https://api.github.com/users/*/repos?*', route => {
    requests += 1;
    const account = new URL(route.request().url()).pathname.split('/')[2];
    if (mode === 'offline') return route.abort('internetdisconnected');
    if (mode === 'limited') return route.fulfill({ status: 403, headers: { ...cors, 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(reset) }, json: {} });
    if (account !== 'fixture-dev') return route.fulfill({ status: 404, headers: cors, json: {} });
    return route.fulfill({ headers: cors, json: mode === 'empty' ? [] : [repository(account, 'site', 'HTML', ['css']), repository(account, 'second', 'HTML')] });
  });
  await start(page, host);
  await page.locator('#step-html-outline').check();
  assert.doesNotMatch(await page.locator('#career-results').innerText(), /unavailable/i);
  assert.equal(await page.locator('.span-evidence:visible').count(), 0);
  const name = page.getByLabel('Username on GitHub');
  await name.fill('not a name');
  await page.getByRole('button', { name: 'Check on GitHub' }).click();
  assert.equal(await name.evaluate(node => node.validationMessage !== ''), true);
  assert.equal(requests, 0);
  await name.fill('fixture-dve');
  await page.getByRole('button', { name: 'Check on GitHub' }).click();
  await page.locator('#github-problem', { hasText: /rate limit is used up.*Try again after \d/ }).waitFor();
  assert.equal(requests, 1);

  mode = 'offline';
  await page.getByRole('button', { name: 'Try again' }).click();
  await page.locator('#github-problem', { hasText: 'Could not reach GitHub' }).waitFor();
  mode = 'ok';
  await page.getByRole('button', { name: 'Try again' }).click();
  await page.locator('#github-problem', { hasText: 'not found' }).waitFor();
  assert.equal(await name.inputValue(), 'fixture-dve');
  await name.fill('fixture-dev');
  await page.getByRole('button', { name: 'Check on GitHub' }).click();
  await page.locator('#github-text', { hasText: '2 of 5 skills show up' }).waitFor();
  assert.equal(await page.locator('#github-problem').isVisible(), false);
  assert.match(await page.locator('#skill-coverage').innerText(), /HTML\s*site\s*and 1 more/);
  assert.equal(await page.locator('#coverage-missing').innerText(), 'Not seen yet: JavaScript, React and TypeScript.');
  assert.equal(await page.locator('#step-html-outline').isChecked(), true, 'progress follows the corrected name');
  assert.equal(await page.locator('#bridge .bridge-span[data-state="evidence"]').count(), 2);

  mode = 'offline';
  await page.getByRole('button', { name: 'Refresh GitHub evidence' }).click();
  await page.locator('#github-problem', { hasText: 'The last refresh did not work' }).waitFor();
  assert.match(await page.locator('#skill-coverage').innerText(), /site/);
  mode = 'empty';
  await page.getByRole('button', { name: 'Refresh GitHub evidence' }).click();
  await page.locator('#github-text', { hasText: 'has no public repositories to compare yet' }).waitFor();
  assert.equal(await page.locator('#proof-actions').isVisible(), false);
});

scenario('the fetch shows that it is running, and the example can become a plan of your own', async (page, host) => {
  let release;
  const held = new Promise(resolve => { release = resolve; });
  await page.route('https://api.github.com/users/mdn/repos?*', async route => {
    await held;
    await route.fulfill({ headers: cors, json: [repository('mdn', 'learning-area', 'HTML')] });
  });
  await page.goto(host.url);
  await page.getByRole('button', { name: 'Explore the frontend example' }).click();
  await page.locator('#github-text', { hasText: 'Fetching public repositories for @mdn' }).waitFor();
  assert.equal(await page.locator('#evidence-panel').getAttribute('aria-busy'), 'true');
  assert.equal(await page.locator('#evidence-loading').isVisible(), true);
  release();
  await page.locator('#skill-coverage').getByRole('link', { name: 'learning-area' }).waitFor();
  assert.equal(await page.locator('#evidence-loading').isVisible(), false);
  await page.getByRole('button', { name: 'Make this plan mine' }).click();
  assert.equal(await page.getByLabel('GitHub username').inputValue(), '');
  assert.equal(await page.getByLabel('Target role').inputValue(), 'frontend');
  await page.getByRole('button', { name: 'Save career plan' }).click();
  await page.getByRole('button', { name: 'Edit plan' }).waitFor();
  assert.doesNotMatch(await page.locator('#career-results').innerText(), /learning-area|@mdn/);
});

scenario('with storage blocked the plan works and says that it is not saved', async (page, host) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Blocked', 'SecurityError'); } });
  });
  await start(page, host);
  await page.locator('#step-html-outline').check();
  await page.locator('#next-title', { hasText: 'step 2 of 4' }).waitFor();
  assert.match(await page.locator('#storage-status').innerText(), /could not save changes/);
  await page.getByRole('button', { name: 'Mark HTML complete' }).click();
  await page.locator('#plan-progress', { hasText: '1 of 5' }).waitFor();
});

scenario('nothing scrolls sideways at 320px and neighbouring arches leave no gap', async (page, host) => {
  await page.goto(host.url);
  await settles(() => fits(page), true);
  await page.getByLabel('Target role').selectOption('custom');
  await settles(() => fits(page), true);
  await page.getByLabel('Target role').selectOption('devops');
  await settles(() => fits(page), true);
  await page.getByRole('button', { name: 'Save career plan' }).click();
  await page.locator('#milestones > li').first().waitFor();
  await settles(() => fits(page), true);
  await page.getByRole('button', { name: 'Edit list' }).click();
  await settles(() => fits(page), true);
  await page.evaluate(() => SkillBridgeStore.addSkills(['git', 'testing', 'python', 'sql', 'api', 'node']));
  await until(page, () => document.querySelectorAll('#bridge .bridge-span').length === 12);
  await settles(() => fits(page), true);
  const gaps = await page.evaluate(() => {
    const boxes = [...document.querySelectorAll('#bridge .bridge-arch')].map(node => node.getBoundingClientRect());
    return boxes.slice(1).filter((box, index) => box.top === boxes[index].top && box.left > boxes[index].right - 0.5).length;
  });
  assert.equal(gaps, 0);
  const small = await page.evaluate(() => [...document.querySelectorAll('#career-results button:not([hidden])')].filter(node => {
    const box = node.getBoundingClientRect();
    return box.width && !node.matches('.bridge-control, .span-toggle') && box.height < 44;
  }).length);
  assert.equal(small, 0, 'buttons are at least 44px high');
}, { viewport: { width: 320, height: 720 } });
