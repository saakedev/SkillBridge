const assert = require('node:assert/strict');
const { suite, until } = require('./lib/harness.js');

const { scenario } = suite();
const heading = page => page.locator('#workspace-heading');
const hash = page => page.evaluate(() => location.hash);
const workspace = (page, name) => page.getByRole('button', { name, exact: true });

scenario('each workspace view has its own URL and back/forward move between them', async (page, host) => {
  await page.goto(host.url);
  assert.equal(await heading(page).innerText(), 'Career plan');
  assert.equal(await hash(page), '');

  await workspace(page, 'Portfolio & résumé').click();
  assert.equal(await hash(page), '#/portfolio');
  assert.equal(await heading(page).innerText(), 'Portfolio & résumé');
  assert.equal(await page.title(), 'Portfolio & résumé · SkillBridge');

  await workspace(page, 'Interview prep').click();
  assert.equal(await hash(page), '#/interview');
  await page.getByRole('button', { name: 'Job & résumé' }).click();
  assert.equal(await hash(page), '#/interview/job');
  assert.equal(await page.locator('#sources').isVisible(), true);
  await page.getByRole('button', { name: 'Prep packet' }).click();
  assert.equal(await hash(page), '#/interview/packet');

  await page.goBack();
  await until(page, () => location.hash === '#/interview/job');
  await page.locator('#sources').waitFor();
  assert.equal(await page.locator('#packet').isVisible(), false);
  await page.goBack();
  await until(page, () => location.hash === '#/interview');
  await page.locator('#sources').waitFor({ state: 'hidden' });
  await page.goBack();
  await until(page, () => location.hash === '#/portfolio');
  await page.locator('#showcase').waitFor();
  assert.equal(await heading(page).innerText(), 'Portfolio & résumé');
  assert.equal(await workspace(page, 'Portfolio & résumé').getAttribute('aria-pressed'), 'true');
  await page.goBack();
  await page.locator('#career').waitFor();
  assert.equal(await heading(page).innerText(), 'Career plan');
  await page.goForward();
  await page.locator('#showcase').waitFor();
  assert.equal(await heading(page).innerText(), 'Portfolio & résumé');
});

scenario('a shared view URL opens that view directly and survives reload', async (page, host) => {
  await page.goto(host.url + '#/interview/packet');
  await page.locator('#packet').waitFor();
  assert.equal(await heading(page).innerText(), 'Interview prep');
  assert.equal(await page.getByRole('button', { name: 'Prep packet' }).getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('#career').isVisible(), false);
  await page.reload();
  await page.locator('#packet').waitFor();
  assert.equal(await page.title(), 'Interview prep · SkillBridge');

  await page.goto(host.url + '#/portfolio');
  await page.locator('#showcase').waitFor();
  assert.equal(await heading(page).innerText(), 'Portfolio & résumé');

  // Typing a route into the address bar switches view without a reload.
  await page.evaluate(() => { location.hash = '#/plan'; });
  await page.locator('#career').waitFor();
  assert.equal(await heading(page).innerText(), 'Career plan');
});

scenario('unknown routes fall back to the career plan and in-page links keep the route', async (page, host) => {
  await page.goto(host.url + '#/does-not-exist');
  assert.equal(await heading(page).innerText(), 'Career plan');
  await page.goto(host.url + '#/interview');
  await page.locator('#workbench').waitFor();
  await page.getByRole('link', { name: 'Rehearse', exact: true }).click();
  assert.equal(await page.locator('#rehearse-title').evaluate(node => document.activeElement === node), true);
  assert.equal(await hash(page), '#/interview');
  await page.goto(host.url + '#/plan');
  await page.locator('#career').waitFor();
  await page.getByRole('link', { name: 'Skip to workspace' }).press('Enter');
  assert.equal(await page.locator('#main').evaluate(node => document.activeElement === node), true);
  assert.equal(await hash(page), '#/plan');
}, { viewport: { width: 390, height: 844 } }); // the Rehearse jump link only shows on narrow screens
