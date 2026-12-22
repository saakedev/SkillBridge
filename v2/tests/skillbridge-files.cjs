// Chrome checks for the résumé and backup modules against the real app: a
// restore reaches tabs that are already open, and the app's own importer can
// read the Word file it writes.
const assert = require('node:assert/strict');
const path = require('node:path');
const { suite, until } = require('./lib/harness.js');

const { scenario } = suite();
const generationKey = 'skillbridge-career-v2:generation';

// Loads a module from disk under the app's own origin, unless the page already has it.
async function addModule(page, host, name) {
  if (await page.locator('script[src$="' + name + '"]').count()) return;
  await page.route('**/' + name, route => route.fulfill({ path: path.resolve(__dirname, '..', name), contentType: 'text/javascript; charset=utf-8' }));
  await page.addScriptTag({ url: host.root + name });
}

async function savePlan(page, role, goal) {
  await page.getByLabel('Target role').selectOption(role);
  await page.locator('#career-goal').fill(goal);
  await page.locator('#career-form button[type="submit"]').click();
  await page.locator('#plan-goal', { hasText: goal }).waitFor();
}

async function complete(page, name) {
  const toggle = page.getByRole('heading', { name, exact: true }).getByRole('button', { expanded: false });
  if (await toggle.count()) await toggle.click();
  await page.getByRole('button', { name: 'Mark ' + name + ' complete' }).click();
}

scenario('a restored backup replaces the plan and prep in tabs that are already open', async (page, host) => {
  await page.goto(host.url);
  await addModule(page, host, 'backup.js');
  await savePlan(page, 'frontend', 'Goal from the backup');
  await complete(page, 'React');
  await until(page, () => /1 of 5/.test(document.getElementById('plan-progress').textContent));
  await page.evaluate(() => localStorage.setItem('skillbridge-interview-v1',
    JSON.stringify({ version: 1, requirements: 'From the backup', resume: 'Built it', rows: [], archive: [], active: 0 })));
  const file = await page.evaluate(() => JSON.stringify(window.SkillBridgeBackup.collect()));
  const { summary } = await page.evaluate(text => window.SkillBridgeBackup.inspect(text), file);
  assert.equal(summary[0], 'Career plan: Frontend developer, 1 milestone complete');

  // Start over with other data, then open a second tab that shows it.
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await addModule(page, host, 'backup.js');
  await savePlan(page, 'backend', 'A different goal');
  const other = await page.context().newPage();
  await other.goto(host.url);
  await other.locator('#plan-goal', { hasText: 'A different goal' }).waitFor();
  const before = await page.evaluate(key => localStorage.getItem(key), generationKey);

  const result = await page.evaluate(text => window.SkillBridgeBackup.restore(text, { mode: 'replace' }), file);
  assert.equal(result.ok, true);
  await other.locator('#plan-goal', { hasText: 'Goal from the backup' }).waitFor();
  await until(other, () => document.getElementById('requirements').value === 'From the backup');
  assert.notEqual(await page.evaluate(key => localStorage.getItem(key), generationKey), before);

  // The other tab goes on saving into the restored plan.
  await complete(other, 'CSS');
  await other.locator('#plan-progress', { hasText: /2 of 5/ }).waitFor();
  await page.reload();
  await until(page, () => /2 of 5/.test(document.getElementById('plan-progress').textContent));
  assert.match(await page.locator('#plan-goal').innerText(), /Goal from the backup/);
});

scenario('the résumé importer reads the Word file the builder writes', async (page, host) => {
  await page.goto(host.url);
  await addModule(page, host, 'resume-model.js');
  const text = await page.evaluate(async () => {
    const bytes = window.SkillBridgeResume.toDocx({
      basics: { name: 'Zoë <Tester>', email: 'zoe@example.com' },
      experience: [{ title: 'Developer', company: 'Acme & Co', start: '2020', end: '2021', bullets: ['Built "x" & <y>', 'Ran 3 releases'] }],
    });
    const file = new File([bytes], 'resume.docx', { type: window.SkillBridgeResume.docxType });
    return window.SkillBridgeResumeImport.extract(file);
  });
  assert.equal(text, 'Zoë <Tester>\n\nzoe@example.com\n\nDeveloper\n\nAcme & Co 2020 – 2021\n\nBuilt "x" & <y>\n\nRan 3 releases'
    .replace('Built', '- Built').replace('Ran', '- Ran'));
});
