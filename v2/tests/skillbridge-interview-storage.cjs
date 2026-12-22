const assert = require('node:assert/strict');
const { suite, until } = require('./lib/harness.js');

const { scenario } = suite();
const key = 'skillbridge-interview-v2';
const legacyKey = 'skillbridge-interview-v1';
const active = page => page.locator('#active-title');
const notes = page => page.getByLabel('Your answer notes');
const queue = page => page.locator('#queue-list button');
const first = 'Built a SQL reporting dashboard for weekly order reviews.';

scenario('interview prep survives reload and a later visit, then erases on reset', async (page, host) => {
  await page.goto(host.url + '#/interview');
  assert.equal(await page.locator('#workspace-privacy').innerText(), 'Saved on this device');
  assert.equal(await page.evaluate(k => localStorage.getItem(k), key), null);
  await page.locator('#candidates .candidate', { hasText: first }).getByRole('button', { name: 'Attach passage' }).click();
  await notes(page).fill('I owned the weekly report and checked totals against the ledger.');
  await queue(page).nth(2).click();
  await page.getByRole('button', { name: 'Mark as gap' }).click();
  await page.getByLabel('Next step for this gap').fill('Ask a stakeholder for a mock interview.');
  await page.getByRole('button', { name: 'Job & résumé' }).click();
  await page.getByLabel('Job posting').fill('SQL reporting\nData validation\nStakeholder interviews\nAccessibility reviews');
  await until(page, k => localStorage.getItem(k)?.includes('Accessibility reviews'), key);

  await page.reload();
  assert.equal(await page.getByLabel('Job posting').inputValue(), 'SQL reporting\nData validation\nStakeholder interviews\nAccessibility reviews');
  await page.getByRole('button', { name: 'Workbench' }).click();
  assert.equal(await queue(page).count(), 4);
  await queue(page).first().click();
  assert.equal(await notes(page).inputValue(), 'I owned the weekly report and checked totals against the ledger.');
  assert.equal(await page.locator('#candidates .attached blockquote').innerText(), first);
  assert.equal(await page.locator('#active-status').innerText(), 'Drafted');
  await queue(page).nth(2).click();
  assert.equal(await page.locator('#active-status').innerText(), 'Gap');
  assert.equal(await page.getByLabel('Next step for this gap').inputValue(), 'Ask a stakeholder for a mock interview.');

  // A new tab (a later visit) sees the same prep in its packet.
  const later = await page.context().newPage();
  await later.goto(host.url + '#/interview/packet');
  const packet = await later.locator('#packet-body').innerText();
  assert.match(packet, /checked totals against the ledger/);
  assert.match(packet, /Ask a stakeholder for a mock interview/);
  assert.match(packet, /Accessibility reviews/);

  // Edits in one tab reach the other.
  await queue(page).nth(1).click();
  await notes(page).fill('Synthetic cross-tab note');
  await later.getByRole('button', { name: 'Workbench' }).click();
  await later.locator('#queue-list button').nth(1).click();
  await until(later, () => document.getElementById('notes').value === 'Synthetic cross-tab note');

  await page.getByRole('button', { name: 'Job & résumé' }).click();
  await page.getByRole('button', { name: 'Start blank' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Discard draft' }).click();
  await later.locator('#queue-list button').first().waitFor({ state: 'detached' });
  // Nothing is left to lose, so the sample reloads without a prompt.
  await page.getByRole('button', { name: 'Reload sample' }).click();
  await until(page, k => localStorage.getItem(k) === null, key);
  await page.reload();
  assert.equal(await active(page).innerText(), 'SQL reporting');
  assert.equal(await notes(page).inputValue(), '');
  await later.locator('#queue-list button', { hasText: 'SQL reporting' }).waitFor();
  assert.equal(await later.locator('#queue-list button').count(), 3);
});

scenario('unreadable or unwritable storage falls back without losing the page', async (page, host) => {
  await page.addInitScript(k => {
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem(k, '{not json');
    }
  }, key);
  await page.goto(host.url + '#/interview');
  assert.equal(await active(page).innerText(), 'SQL reporting');
  assert.match(await page.locator('#draft-status').innerText(), /could not be read/);
  assert.match(await page.locator('#draft-warning').innerText(), /could not be read/);

  await page.evaluate(() => {
    Storage.prototype.setItem = () => { throw new DOMException('Synthetic quota', 'QuotaExceededError'); };
  });
  await notes(page).fill('Kept in memory');
  await page.locator('#draft-warning', { hasText: /could not save/ }).waitFor();
  assert.match(await page.locator('#draft-status').innerText(), /could not save/);
  assert.equal(await notes(page).inputValue(), 'Kept in memory');
});

scenario('the single draft of the first version becomes a prep with its notes, evidence and gaps', async (page, host) => {
  const draft = {
    version: 1, requirements: 'About Us\nSQL reporting\nStakeholder interviews\nData validation', resume: first + '\n\nSecond passage.',
    rows: [
      { key: 'about us', quote: 'About Us', source: 'About Us', notes: '', gap: false, skipped: true },
      { key: 'sql reporting', quote: 'SQL reporting', source: 'SQL reporting', notes: 'My old story', attachment: first, gap: false, skipped: false },
      { key: 'stakeholder interviews', quote: 'Stakeholder interviews', source: 'Stakeholder interviews', notes: '', nextStep: 'Ask Sam', gap: true, skipped: false },
      { key: 'data validation', quote: 'Data validation', source: 'Data validation', notes: 'Checked every row', gap: false, skipped: false },
    ],
    archive: [{ key: 'excel', quote: 'Excel', source: '- Excel', notes: 'Pivot tables', gap: false, skipped: false }], active: 2,
  };
  await page.goto(host.url + '#/plan');
  await page.evaluate(([name, value]) => localStorage.setItem(name, JSON.stringify(value)), [legacyKey, draft]);
  await page.goto(host.url + '#/interview');
  await page.reload();
  assert.equal(await active(page).innerText(), 'Stakeholder interviews');
  assert.equal(await page.locator('#active-status').innerText(), 'Gap');
  assert.equal(await page.getByLabel('Next step for this gap').inputValue(), 'Ask Sam');
  await page.locator('#queue-list button', { hasText: 'SQL reporting' }).click();
  assert.equal(await notes(page).inputValue(), 'My old story');
  assert.equal(await page.locator('#candidates .attached blockquote').innerText(), first);
  await page.getByRole('button', { name: 'Prep packet' }).click();
  assert.match(await page.locator('#packet-body').innerText(), /My old story[\s\S]*Checked every row[\s\S]*Notes from removed requirements[\s\S]*Pivot tables/);
  // The old copy goes away once the new one is written.
  assert.deepEqual(await page.evaluate(([old, now]) => [localStorage.getItem(old), JSON.parse(localStorage.getItem(now)).version], [legacyKey, key]), [null, 2]);
});

scenario('another tab’s edits sync without moving this tab off its requirement', async (page, host) => {
  await page.goto(host.url + '#/interview');
  const other = await page.context().newPage();
  await other.goto(host.url + '#/interview');
  await other.locator('#queue-list button', { hasText: 'Stakeholder interviews' }).click();
  await queue(page).first().click();
  await notes(page).fill('Synthetic note from the first tab');
  await other.locator('#queue-list button', { hasText: 'SQL reporting' }).filter({ hasText: 'Needs evidence' }).waitFor();
  assert.equal(await other.locator('#active-title').innerText(), 'Stakeholder interviews');
  assert.equal(await other.getByLabel('Your answer notes').inputValue(), '');
  await other.locator('#queue-list button', { hasText: 'SQL reporting' }).click();
  assert.equal(await other.getByLabel('Your answer notes').inputValue(), 'Synthetic note from the first tab');
});
