const assert = require('node:assert/strict');
const path = require('node:path');
const { suite } = require('./lib/harness.js');

const { scenario } = suite();
const fixture = name => path.join(__dirname, 'fixtures', name);
const resume = page => page.getByLabel('Résumé excerpts');
const status = page => page.locator('#resume-import-status');
const picker = page => page.getByLabel(/Import a résumé file/);

scenario('a Word résumé replaces the sample excerpts and feeds the evidence queue', async (page, host) => {
  const requested = [];
  page.on('request', request => requested.push(new URL(request.url()).pathname));
  await page.goto(host.url + '#/interview/job');
  await picker(page).setInputFiles(fixture('synthetic-resume.docx'));
  await status(page).filter({ hasText: /Imported \d+ passages from synthetic-resume\.docx/ }).waitFor();
  const text = await resume(page).inputValue();
  assert.match(text, /^- Built a SQL reporting dashboard for weekly order reviews\.$/m);
  assert.match(text, /^- Wrote data validation checks for nightly inventory imports\.$/m);
  assert.match(text, /Maintained a Python command that summarises CSV records\nand rejects invalid rows\./);
  assert.match(text, /Skills cell: SQL, Python/);
  assert.doesNotMatch(text, /^(Experience|Projects)$/m);
  assert.doesNotMatch(text, /Maintained SQL reporting queries/);
  // No vendored PDF code is loaded for a Word file.
  assert.equal(requested.some(pathname => pathname.includes('/vendor/')), false);
  await page.getByRole('button', { name: 'Workbench' }).click();
  assert.match(await page.locator('#candidates').innerText(), /Built a SQL reporting dashboard/);
});

scenario('a PDF résumé is read in the browser with the vendored pdf.js and appended to typed excerpts', async (page, host) => {
  const requested = [];
  page.on('request', request => requested.push(request.url()));
  await page.goto(host.url + '#/interview/job');
  await resume(page).fill('Mentored two new analysts on query reviews.');
  await picker(page).setInputFiles(fixture('synthetic-resume.pdf'));
  await status(page).filter({ hasText: /Added \d+ passages from synthetic-resume\.pdf/ }).waitFor({ timeout: 15000 });
  const text = await resume(page).inputValue();
  assert.match(text, /^Mentored two new analysts on query reviews\.\n\n/);
  assert.match(text, /- Built a SQL reporting dashboard for weekly order reviews and\nshared it with the operations team\./);
  assert.match(text, /- Wrote data validation checks for nightly inventory imports\./);
  assert.match(text, /Maintained a Python command that summarises CSV records\nand rejects invalid rows with clear errors\./);
  assert.ok(requested.some(url => url.endsWith('/vendor/pdfjs/pdf.min.mjs')));
  assert.ok(requested.some(url => url.endsWith('/vendor/pdfjs/pdf.worker.min.mjs')));
  assert.ok(requested.every(url => new URL(url).origin === new URL(host.root).origin));
  // The imported text is saved with the rest of the prep.
  await page.waitForFunction(() => localStorage.getItem('skillbridge-interview-v1')?.includes('operations team'));
});

scenario('unsupported, broken and empty files explain what to do and leave the excerpts alone', async (page, host) => {
  await page.goto(host.url + '#/interview/job');
  const before = await resume(page).inputValue();
  await picker(page).setInputFiles({ name: 'resume.txt', mimeType: 'text/plain', buffer: Buffer.from('plain text') });
  await status(page).filter({ hasText: /Choose a PDF or Word/ }).waitFor();
  await picker(page).setInputFiles({ name: 'broken.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    buffer: Buffer.from('not a zip file') });
  await status(page).filter({ hasText: /not a valid Word document/ }).waitFor();
  await picker(page).setInputFiles({ name: 'broken.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7 broken') });
  await status(page).filter({ hasText: /could not be read|No selectable text/ }).waitFor({ timeout: 15000 });
  assert.equal(await resume(page).inputValue(), before);
  assert.equal(await picker(page).isEnabled(), true);
});
