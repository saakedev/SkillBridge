// The résumé builder in Chrome: writing one by hand with the keyboard, imports,
// order and visibility, undo, printing, downloads, checks, phones and two tabs.
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const vm = require('node:vm');
const { suite, until, settles } = require('./lib/harness.js');

const { scenario } = suite();
const key = 'skillbridge-resume-v1';
const fixture = name => path.join(__dirname, 'fixtures', name);
const editor = page => page.locator('#resume-sections');
const sheets = page => page.locator('#resume-paper .sheet');
const row = (page, target) => page.locator('[data-key="row ' + target + '"]');
const tab = (page, name) => page.locator('#resume-tabs [data-tab="' + name + '"]');
const saved = page => page.evaluate(name => JSON.parse(localStorage.getItem(name)), key);
const focused = page => page.evaluate(() => document.activeElement.dataset.path ?? document.activeElement.dataset.key ?? document.activeElement.id);
const press = async (page, ...keys) => { for (const name of keys) await page.keyboard.press(name); };

const example = {
  version: 1,
  basics: { name: 'Zoë Okafor', headline: 'Frontend developer', email: 'zoe@example.com', phone: '+44 7700 900123', location: 'Leeds, UK',
    links: [{ label: 'GitHub', url: 'https://github.com/zoe' }] },
  summary: 'Frontend developer who builds accessible interfaces for public services.',
  experience: [
    { id: 'role-1', title: 'Senior Developer', company: 'Acme Ltd', location: 'Leeds, UK', start: 'Jan 2022', end: '', current: true,
      bullets: ['Rebuilt the checkout in React, cutting page weight by 310 KB.', 'Set up tests that run on every change.', 'Mentored two juniors.'] },
    { id: 'role-2', title: 'Web Developer', company: 'Beta Studio', location: 'Remote', start: 'Mar 2019', end: 'Dec 2021', bullets: ['Built 12 client sites with Node.js.'] },
  ],
  projects: [{ id: 'project-1', name: 'toolkit', url: 'https://github.com/zoe/toolkit', tech: 'TypeScript, CSS', bullets: ['Form parts used in three projects.'] }],
  education: [{ id: 'school-1', school: 'University of Leeds', degree: 'BSc Computer Science', start: '2015', end: '2018', detail: 'First class' }],
  skills: [{ id: 'skill-1', group: 'Languages', items: ['TypeScript', 'SQL'] }],
  extras: [{ id: 'extra-1', heading: 'Certificates', items: ['AWS Cloud Practitioner'] }],
};

async function openWith(page, host, model = example) {
  await page.goto(host.root + 'privacy.html');
  await page.evaluate(([name, value]) => localStorage.setItem(name, JSON.stringify(value)), [key, model]);
  await page.goto(host.root + '#/resume');
  await row(page, 'basics').waitFor();
}

async function readPdf(bytes) {
  const app = path.resolve(__dirname, '..');
  const pdfjs = await import(pathToFileURL(path.join(app, 'vendor', 'pdfjs', 'pdf.min.mjs')).href);
  pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(path.join(app, 'vendor', 'pdfjs', 'pdf.worker.min.mjs')).href;
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(bytes), verbosity: 0 }).promise;
  const pages = [];
  for (let number = 1; number <= pdf.numPages; number++) {
    const page = await pdf.getPage(number);
    pages.push({ size: page.view.slice(2).map(Math.round), text: (await page.getTextContent()).items.map(item => item.str + (item.hasEOL ? '\n' : '')).join(''),
      links: (await page.getAnnotations()).filter(({ subtype }) => subtype === 'Link').map(({ url }) => url) });
  }
  await pdf.loadingTask.destroy();
  const window = {};
  vm.runInContext(readFileSync(path.join(app, 'resume-import.js'), 'utf8'), vm.createContext({ window, document: { getElementById: () => null }, TextDecoder, Uint8Array, DataView, Blob }));
  return { pages, text: await window.SkillBridgeResumeImport.readPdf(new Uint8Array(bytes), pdfjs, { headings: true }) };
}

scenario('a résumé can be written from scratch with the keyboard alone', async (page, host) => {
  await page.goto(host.root + '#/resume');
  assert.match(await sheets(page).innerText(), /Your name[\s\S]*What you built or ran/);
  assert.equal(await page.locator('#resume-output').isVisible(), false);
  await page.getByRole('button', { name: 'Start from scratch' }).focus();
  await press(page, 'Enter');
  await settles(() => focused(page), 'basics.name');
  await page.keyboard.type('Ada Obi');
  await press(page, 'Tab');
  await page.keyboard.type('Backend developer');
  await press(page, 'Tab');
  await page.keyboard.type('ada@example.com');
  await press(page, 'Escape');
  await settles(() => focused(page), 'row basics');
  assert.match(await row(page, 'basics').innerText(), /Ada Obi\s+Backend developer, ada@example\.com/);

  await page.getByRole('button', { name: 'Add role' }).focus();
  await press(page, 'Enter');
  await page.keyboard.type('Backend developer');
  await press(page, 'Tab');
  await page.keyboard.type('Acme');
  await press(page, 'Tab', 'Tab');
  await page.keyboard.type('Mar 2024');
  await press(page, 'Tab', 'Tab', 'Space', 'Tab');
  assert.match(await focused(page), /\.bullets\.0$/);
  await page.keyboard.type('Built an API');
  await press(page, 'Enter');
  await page.keyboard.type('Ran 3 services');
  // Enter on an empty line does not pile up more of them.
  await press(page, 'Enter', 'Enter', 'Enter');
  assert.equal(await editor(page).locator('.resume-lines textarea').count(), 3);
  await press(page, 'Backspace');
  assert.equal(await editor(page).locator('.resume-lines textarea').count(), 2);
  assert.match(await focused(page), /\.bullets\.1$/);
  await press(page, 'Alt+ArrowUp');
  assert.match(await focused(page), /\.bullets\.0$/);
  await page.getByRole('button', { name: 'Done' }).focus();
  await press(page, 'Enter');
  assert.match(await focused(page), /^row experience:/);

  await until(page, name => JSON.parse(localStorage.getItem(name))?.experience[0]?.bullets.length === 2, key);
  await page.locator('#resume-saved', { hasText: 'Saved' }).waitFor();
  const model = await saved(page);
  assert.equal(model.basics.name, 'Ada Obi');
  assert.deepEqual({ ...model.experience[0], id: '' }, { id: '', title: 'Backend developer', company: 'Acme', location: '', start: 'Mar 2024', end: '', current: true,
    bullets: ['Ran 3 services', 'Built an API'] });
  assert.match(await sheets(page).innerText(), /Ada Obi[\s\S]*Mar 2024 – Present[\s\S]*Ran 3 services/);
  assert.doesNotMatch(await sheets(page).innerText(), /Your name/);

  // An entry left empty is not kept, and focus goes somewhere useful.
  await page.getByRole('button', { name: 'Add project' }).click();
  await press(page, 'Escape');
  await settles(() => focused(page), 'add projects');
  await page.reload();
  await row(page, 'basics').waitFor();
  assert.match(await sheets(page).innerText(), /Ada Obi/);
});

scenario('bullets split, join and paste as separate lines, and a removed one comes back', async (page, host) => {
  await openWith(page, host);
  await row(page, 'experience:role-2').click();
  const lines = editor(page).locator('.resume-lines textarea');
  await lines.first().fill('Built 12 client sites with Node.js.');
  await lines.first().evaluate(node => node.setSelectionRange(5, 5));
  await press(page, 'Enter');
  assert.deepEqual(await lines.evaluateAll(all => all.map(node => node.value)), ['Built', '12 client sites with Node.js.']);
  await press(page, 'Backspace');
  assert.deepEqual(await lines.evaluateAll(all => all.map(node => node.value)), ['Built12 client sites with Node.js.']);
  await lines.first().fill('');
  await lines.first().evaluate((node, text) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/plain', text);
    node.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
  }, '• First thing\r\n\r\n- Second thing\n3. Third thing\n' + 'word '.repeat(150));
  const values = await lines.evaluateAll(all => all.map(node => node.value));
  assert.deepEqual(values.slice(0, 3), ['First thing', 'Second thing', 'Third thing']);
  assert.equal(values.slice(3).join(' ').split(' ').length, 150);
  assert.ok(values.every(text => text.length <= 600));

  await lines.nth(1).focus();
  await page.getByRole('button', { name: 'Remove line 2' }).click();
  assert.equal((await lines.evaluateAll(all => all.map(node => node.value))).includes('Second thing'), false);
  await page.getByRole('button', { name: 'Undo' }).click();
  assert.equal((await lines.evaluateAll(all => all.map(node => node.value)))[1], 'Second thing');
});

scenario('entries and sections can be reordered, hidden, removed and brought back', async (page, host) => {
  await openWith(page, host);
  await page.getByRole('button', { name: 'Arrange' }).click();
  await page.getByRole('button', { name: 'Move Projects up' }).focus();
  await press(page, 'Enter');
  assert.equal(await page.locator('#announcement').innerText(), 'Projects moved to position 2 of 6.');
  // The button keeps the focus until it cannot be pressed any more.
  await press(page, 'Enter');
  await settles(() => focused(page), 'down projects');
  await page.getByRole('button', { name: 'Move Web Developer up' }).click();
  await page.getByRole('button', { name: 'Hide Education' }).click();
  await until(page, name => JSON.parse(localStorage.getItem(name)).options?.hidden[0] === 'education', key);
  const { options, experience } = await saved(page);
  assert.deepEqual(options.order.slice(0, 3), ['projects', 'summary', 'experience']);
  assert.deepEqual(experience.map(({ id }) => id), ['role-2', 'role-1']);
  await until(page, () => !/University of Leeds/.test(document.getElementById('resume-paper').innerText));
  assert.match(await sheets(page).innerText(), /toolkit[\s\S]*Summary[\s\S]*Web Developer[\s\S]*Senior Developer/);
  await page.locator('#resume-arrange').click();
  await page.getByRole('button', { name: 'Show Education in the résumé' }).click();
  await until(page, () => /University of Leeds/.test(document.getElementById('resume-paper').innerText));

  // Undo puts a removed entry back in its place and keeps later typing.
  await row(page, 'experience:role-2').click();
  // Leaving a line must not move the buttons under the pointer.
  await editor(page).locator('.resume-lines textarea').first().focus();
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  await settles(() => focused(page), 'row experience:role-1');
  await row(page, 'basics').click();
  await page.locator('#resume-view').getByLabel('Headline').fill('Lead developer');
  await until(page, name => JSON.parse(localStorage.getItem(name)).experience.length === 1, key);
  await page.getByRole('button', { name: 'Undo' }).click();
  await until(page, name => JSON.parse(localStorage.getItem(name)).experience.length === 2, key);
  const after = await saved(page);
  assert.deepEqual(after.experience.map(({ id }) => id), ['role-2', 'role-1']);
  assert.equal(after.basics.headline, 'Lead developer');
});

scenario('a Word résumé is read, sorted, and can be undone; replacing one asks first', async (page, host) => {
  await openWith(page, host);
  const choose = () => page.locator('#resume-source').setInputFiles(fixture('synthetic-resume.docx'));
  await choose();
  const dialog = page.locator('#resume-dialog');
  await dialog.getByText('Replace your résumé?').waitFor();
  await dialog.getByRole('button', { name: 'Keep mine' }).click();
  assert.equal((await saved(page)).basics.name, 'Zoë Okafor');
  await choose();
  await dialog.getByRole('button', { name: 'Replace' }).click();
  await page.getByRole('heading', { name: 'Read from synthetic-resume.docx' }).waitFor();
  const model = await saved(page);
  assert.notEqual(model.basics.name, 'Zoë Okafor');
  // Every line of the file is in the résumé somewhere.
  const everything = JSON.stringify(model);
  for (const words of ['Built a SQL reporting dashboard for weekly order reviews.', 'Wrote data validation checks for nightly inventory imports.', 'Python command that summarises CSV records']) {
    assert.ok(everything.includes(words), words);
  }
  await page.getByText('Show the text that was read').click();
  assert.match(await page.locator('#resume-imported pre').innerText(), /Experience[\s\S]*Projects/);
  await page.getByRole('button', { name: 'Undo import' }).click();
  await until(page, name => JSON.parse(localStorage.getItem(name)).basics.name === 'Zoë Okafor', key);
});

scenario('pasted text shows what was recognised and what is left to sort', async (page, host) => {
  await page.goto(host.root + '#/resume');
  await page.getByRole('button', { name: 'Paste text' }).click();
  await page.locator('#resume-view').getByLabel(/Keep headings such as/).fill(['Priya Rao', 'Data analyst', 'priya@example.com', 'Available from March', 'References on request', '',
    'Experience', 'Analyst, Acme', '2021 - 2023', '- Built 4 reports', '', 'Skills', 'SQL, Python'].join('\n'));
  await page.getByRole('button', { name: 'Read this text' }).click();
  assert.match(await page.locator('#resume-imported').innerText(), /Found your contact details, 1 role and 1 skill group\./);
  const sorter = editor(page).locator('.resume-sorter');
  assert.match(await sorter.innerText(), /2 lines to sort/);
  await sorter.getByLabel('Available from March').check();
  await sorter.getByRole('combobox').selectOption('summary');
  await sorter.getByRole('button', { name: 'Move' }).click();
  await sorter.getByLabel('References on request').check();
  await sorter.getByRole('combobox').selectOption({ label: 'Analyst' });
  await sorter.getByRole('button', { name: 'Move' }).click();
  await sorter.waitFor({ state: 'detached' });
  await until(page, name => {
    const { summary, experience } = JSON.parse(localStorage.getItem(name));
    return summary === 'Available from March' && experience[0].bullets.length === 2;
  }, key);
  const model = await saved(page);
  assert.deepEqual(model.experience[0].bullets, ['Built 4 reports', 'References on request']);
  assert.deepEqual(model.extras, []);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await editor(page).getByText('1 line to sort').waitFor();
});

scenario('files that cannot be read say why and change nothing', async (page, host) => {
  await page.goto(host.root + '#/resume');
  const message = page.locator('#resume-message');
  const file = (name, text) => ({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(text) });
  await page.locator('#resume-source').setInputFiles(file('photo.png', 'x'));
  await message.filter({ hasText: 'Choose a PDF or Word' }).waitFor();
  await page.locator('#resume-source').setInputFiles(file('data.json', '{"a":1}'));
  await message.filter({ hasText: 'not a JSON Resume file' }).waitFor();
  await page.locator('#resume-source').setInputFiles(file('long.txt', 'word '.repeat(13000)));
  await message.filter({ hasText: 'longer than a résumé' }).waitFor();
  assert.equal(await page.locator('#resume-start').isVisible(), true);
  await page.locator('#resume-source').setInputFiles(file('cv.json', JSON.stringify({ basics: { name: 'Jo Lee' }, work: [{ name: 'Acme', position: 'Tester', startDate: '2024-01' }] })));
  await page.getByRole('heading', { name: 'Read from cv.json' }).waitFor();
  assert.equal(await message.isVisible(), false);
  assert.match(await sheets(page).innerText(), /Jo Lee[\s\S]*Jan 2024 – Present/);
});

scenario('printing gives only the résumé, on the chosen paper, with real text and links', async (page, host) => {
  await openWith(page, host);
  const print = () => page.pdf({ preferCSSPageSize: true });
  for (const [template, paper, size] of [['clear', 'a4', [595, 842]], ['compact', 'letter', [612, 792]], ['classic', 'a4', [595, 842]]]) {
    await page.locator('[data-template-name="' + template + '"]').click();
    await page.locator('#resume-view').getByLabel('Paper size').selectOption(paper);
    await until(page, name => document.getElementById('resume-paper').dataset.template === name, template);
    const { pages, text } = await readPdf(await print());
    assert.equal(pages.length, 1, template);
    assert.deepEqual(pages[0].size, size);
    assert.match(text, /^Zoë Okafor/);
    // Every letter and figure has to reach programs that read applications.
    assert.doesNotMatch(text, /[\u0000-\u0008\ufffd\ufb00-\ufb06]/);
    assert.doesNotMatch(text, /SkillBridge|Arrange|Print or save|Career plan/);
    assert.ok(pages[0].links.includes('mailto:zoe@example.com') && pages[0].links.includes('https://github.com/zoe/toolkit'));
    // What the file says survives being read by another program: this app's importer.
    const back = await page.evaluate(value => window.SkillBridgeResume.fromPlainText(value), text);
    assert.equal(back.basics.name, 'Zoë Okafor');
    assert.equal(back.basics.email, 'zoe@example.com');
    assert.deepEqual(back.experience.map(({ title, company, start, bullets }) => [title, company, start, bullets.length]),
      [['Senior Developer', 'Acme Ltd', 'Jan 2022', 3], ['Web Developer', 'Beta Studio', 'Mar 2019', 1]], template);
    assert.deepEqual(back.skills[0].items, ['TypeScript', 'SQL']);
  }
  assert.equal(await page.title(), 'Résumé · SkillBridge');
});

scenario('long résumés break between entries and bullets, in the preview and on paper alike', async (page, host) => {
  const bullets = index => Array.from({ length: 5 }, (_, at) => 'Bullet ' + index + '-' + at + ' ' + 'explains one thing that was built and what changed because of it '.repeat(2).trim() + '.');
  await openWith(page, host, { ...example, experience: Array.from({ length: 9 }, (_, index) => ({ id: 'role-' + index, title: 'Role ' + index, company: 'Company ' + index, start: '2020', end: '2021', bullets: bullets(index) })) });
  await until(page, () => document.querySelectorAll('#resume-paper .sheet').length > 1);
  const shown = await sheets(page).evaluateAll(all => all.map(sheet => ({
    text: sheet.innerText, fits: sheet.querySelector('.cv-flow').offsetHeight <= sheet.clientHeight - 2 * parseFloat(getComputedStyle(sheet).paddingTop) + 1,
    last: [...sheet.querySelectorAll('h3, h4, li')].at(-1).tagName,
  })));
  assert.equal(await page.locator('#resume-pages').innerText(), shown.length + ' pages');
  assert.ok(shown.every(({ fits }) => fits));
  // A heading or a job title never ends a page.
  assert.ok(shown.every(({ last }) => last === 'LI'));
  const { pages } = await readPdf(await page.pdf({ preferCSSPageSize: true }));
  assert.equal(pages.length, shown.length);
  const names = text => text.match(/Bullet \d-\d/g);
  assert.deepEqual(pages.map(({ text }) => names(text)), shown.map(({ text }) => names(text)));
  await tab(page, 'check').click();
  await page.getByText('This is ' + shown.length + ' pages.').waitFor();
});

scenario('every format downloads under the person’s name', async (page, host) => {
  await openWith(page, host);
  const toggle = page.getByRole('button', { name: 'Download', exact: true });
  const get = async name => {
    await toggle.click();
    const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#resume-download').getByRole('button', { name: new RegExp('^' + name) }).click()]);
    return [file.suggestedFilename(), await readFile(await file.path())];
  };
  const [docx, word] = await get('Word');
  assert.equal(docx, 'zoe-okafor-resume.docx');
  assert.equal(word.subarray(0, 2).toString(), 'PK');
  const [txt, text] = await get('Plain text');
  assert.equal(txt, 'zoe-okafor-resume.txt');
  assert.match(text.toString(), /EXPERIENCE\nSenior Developer/);
  const [md, markdown] = await get('Markdown');
  assert.equal(md, 'zoe-okafor-resume.md');
  assert.match(markdown.toString(), /^# Zoë Okafor/);
  const [json, data] = await get('JSON Resume');
  assert.equal(json, 'zoe-okafor-resume.json');
  assert.equal(JSON.parse(data).work[0].position, 'Senior Developer');
  await toggle.click();
  await press(page, 'ArrowDown', 'Escape');
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');

  // The Word file comes back through the importer as the same résumé.
  await page.locator('#resume-source').setInputFiles({ name: docx, mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: word });
  await page.locator('#resume-dialog').getByRole('button', { name: 'Replace' }).click();
  await page.getByRole('heading', { name: 'Read from ' + docx }).waitFor();
  const plain = ({ basics, summary, experience, projects, education, skills, extras }) => JSON.parse(JSON.stringify({ basics, summary, experience, projects, education, skills, extras },
    (name, value) => name === 'id' || name === 'repo' ? undefined : value));
  const normal = await page.evaluate(model => window.SkillBridgeResume.normalise(model), example);
  assert.deepEqual(plain(await saved(page)), plain(normal));
});

scenario('checks lead to the field, and a posting is compared word for word', async (page, host) => {
  await openWith(page, host, { ...example, basics: { ...example.basics, email: 'zoe@' },
    experience: [{ ...example.experience[0], bullets: ['Built 3 things.', 'Responsible for my team.'] }, { ...example.experience[1], start: '', end: '' }] });
  assert.match(await tab(page, 'check').innerText(), /^Check\s*4$/);
  const follow = async text => {
    await tab(page, 'check').click();
    await page.locator('#resume-check-list button', { hasText: text }).click();
    return focused(page);
  };
  assert.equal(await follow('email address'), 'basics.email');
  assert.equal(await follow('Responsible for'), 'experience:role-1.bullets.1');
  assert.equal(await follow('Add dates to this role'), 'experience:role-2.start');
  await page.keyboard.type('2019');
  await tab(page, 'check').click();
  await page.locator('#resume-check-list', { hasText: 'Add an end date' }).waitFor();
  assert.equal(await page.locator('#resume-check-list button', { hasText: 'Add dates to this role' }).count(), 0);

  await tab(page, 'compare').click();
  assert.equal(await page.evaluate(() => location.hash), '#/resume/compare');
  assert.equal(await page.locator('#resume-job-field').isVisible(), false);
  await page.locator('#resume-posting').fill('We use TypeScript, GraphQL and SQL. You bring accessibility.');
  const terms = title => page.locator('.resume-terms', { hasText: title }).last().locator('li').allInnerTexts();
  await page.locator('.resume-terms').first().waitFor();
  assert.deepEqual(await page.locator('.resume-terms').nth(0).locator('li').allInnerTexts(), ['TypeScript', 'SQL']);
  assert.deepEqual(await terms('Not in your résumé'), ['GraphQL', 'accessibility']);

  // Jobs saved elsewhere in the app can be chosen instead of pasted.
  await page.evaluate(() => {
    window.SkillBridgeJobs = { list: () => [{ id: 'j1', title: 'Engineer', company: 'Acme', posting: 'Kubernetes and Docker' }, { id: 'j2', title: 'No text', posting: '' }] };
    window.SkillBridgeResumeBuilder.compareWith('j1');
  });
  assert.deepEqual(await terms('Not in your résumé'), ['Kubernetes', 'Docker']);
  assert.deepEqual(await page.locator('#resume-job option').allInnerTexts(), ['Engineer, Acme', 'Paste another posting']);
});

scenario('repositories chosen in Portfolio become projects to write about', async (page, host) => {
  await page.goto(host.root + 'privacy.html');
  await page.evaluate(() => localStorage.setItem('skillbridge-career-v2:initial', JSON.stringify({
    profile: { role: 'frontend', hours: 5, username: 'fixture-dev' }, progress: {}, selections: {}, nextSteps: {},
    evidence: { 'fixture-dev': { status: 'ok', fetchedAt: '2026-12-01T00:00:00Z', repos: [
      { name: 'web-kit', owner: { login: 'fixture-dev' }, private: false, fork: false, language: 'TypeScript', topics: ['typescript', 'react', 'forms'] }] } },
  })));
  await page.goto(host.root + '#/resume');
  await page.getByRole('button', { name: 'Start from scratch' }).click();
  assert.equal(await page.locator('#resume-view').getByLabel('Address').inputValue(), 'https://github.com/fixture-dev');
  await page.locator('#resume-view').getByLabel('Name', { exact: true }).fill('Sam Dev');
  await page.getByRole('button', { name: 'Add from Portfolio' }).click();
  await page.getByRole('button', { name: 'Add web-kit' }).click();
  await editor(page).getByText('Added').waitFor();
  await settles(() => focused(page), 'repositories done');
  await press(page, 'Enter');
  const entry = editor(page).locator('[data-section="projects"] .resume-row');
  assert.match(await entry.innerText(), /web-kit\s+No bullets yet\. TypeScript, React, forms/);
  await entry.click();
  await editor(page).getByText('came from GitHub').waitFor();
  await until(page, name => JSON.parse(localStorage.getItem(name))?.projects[0]?.repo === 'fixture-dev/web-kit', key);
  assert.deepEqual((await saved(page)).projects[0].bullets, []);
});

scenario('an unfinished link says that it is left out', async (page, host) => {
  await openWith(page, host);
  await row(page, 'basics').click();
  await page.getByRole('button', { name: 'Add link' }).click();
  await page.keyboard.type('my site');
  await press(page, 'Tab');
  const address = page.getByRole('group', { name: 'Link 2' }).getByLabel('Address');
  assert.equal(await address.getAttribute('aria-invalid'), 'true');
  await editor(page).getByText('It is left out until then').waitFor();
  await address.fill('zoe.example.dev');
  assert.equal(await address.getAttribute('aria-invalid'), 'false');
  await until(page, () => /zoe\.example\.dev/.test(document.getElementById('resume-paper').innerText));
});

scenario('two tabs stay in step without taking the field that is being typed in', async (page, host) => {
  await openWith(page, host);
  const other = await page.context().newPage();
  await other.goto(host.root + '#/resume');
  await row(page, 'basics').click();
  await row(other, 'basics').click();
  await other.locator('#resume-view').getByLabel('Headline').fill('Typed here ');
  await other.locator('#resume-view').getByLabel('Headline').press('End');
  await until(other, name => JSON.parse(localStorage.getItem(name)).basics.headline === 'Typed here', key);
  await until(page, () => document.querySelector('[data-path="basics.headline"]').value === 'Typed here');

  // The same field changes elsewhere: this tab keeps what is under the cursor.
  await page.locator('#resume-view').getByLabel('Headline').fill('From the first tab');
  await page.locator('#resume-view').getByLabel('City or region').fill('York');
  await until(other, () => document.querySelector('[data-path="basics.location"]').value === 'York');
  assert.equal(await other.locator('#resume-view').getByLabel('Headline').inputValue(), 'Typed here ');
  await settles(() => focused(other), 'basics.headline');
  // Left untouched, it takes the newer value once the cursor moves on.
  await other.locator('#resume-view').getByLabel('Phone').focus();
  await until(other, () => document.querySelector('[data-path="basics.headline"]').value === 'From the first tab');
  await settles(() => focused(other), 'basics.phone');
  await other.keyboard.press('End');
  await other.keyboard.type('4');
  await until(other, name => JSON.parse(localStorage.getItem(name)).basics.phone.endsWith('1234'), key);
  assert.equal((await saved(other)).basics.headline, 'From the first tab');

  // Changes made in both tabs at the same moment are both kept.
  await page.evaluate(() => {
    const field = document.querySelector('[data-path="basics.email"]');
    field.value = 'both@example.com';
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await other.getByRole('button', { name: 'Add project' }).click();
  await other.locator('#resume-view').getByLabel('Project name').fill('Second');
  await until(page, name => {
    const { basics, projects } = JSON.parse(localStorage.getItem(name));
    return basics.email === 'both@example.com' && projects[1]?.name === 'Second';
  }, key);
});

scenario('starting over asks, clears and can be undone', async (page, host) => {
  await openWith(page, host);
  const more = async name => {
    await page.getByRole('button', { name: 'More actions' }).click();
    await page.locator('#resume-more').getByRole('button', { name }).click();
  };
  await more('Start over');
  const dialog = page.locator('#resume-dialog');
  const [copy] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Download a copy' }).click()]);
  assert.equal(copy.suggestedFilename(), 'zoe-okafor-resume.json');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  assert.equal(await page.locator('#resume-start').isVisible(), false);
  await more('Start over');
  await dialog.getByRole('button', { name: 'Start over' }).click();
  await page.locator('#resume-start').waitFor();
  await until(page, name => JSON.parse(localStorage.getItem(name)).basics.name === '', key);
  await page.getByRole('button', { name: 'Undo' }).click();
  await row(page, 'experience:role-1').waitFor();
  await until(page, name => JSON.parse(localStorage.getItem(name)).basics.name === 'Zoë Okafor', key);
});

scenario('blocked storage and unreadable data have a way out', async (page, host) => {
  await openWith(page, host);
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
  await row(page, 'basics').click();
  await page.locator('#resume-view').getByLabel('Headline').fill('Not saved');
  const notice = page.locator('#resume-notice');
  await notice.filter({ hasText: 'could not save your résumé' }).waitFor();
  assert.equal(await page.locator('#resume-saved').innerText(), 'Not saved');
  const [copy] = await Promise.all([page.waitForEvent('download'), notice.getByRole('button', { name: 'Download a copy' }).click()]);
  assert.match(await readFile(await copy.path(), 'utf8'), /"label": "Not saved"/);

  const next = await page.context().newPage();
  await next.goto(host.root + 'privacy.html');
  await next.evaluate(name => localStorage.setItem(name, '{"version":9,"text":"from later"}'), key);
  await next.goto(host.root + '#/resume');
  await next.locator('#resume-notice', { hasText: 'Nothing has been deleted' }).waitFor();
  await next.getByRole('button', { name: 'Start from scratch' }).click();
  await next.getByLabel('Name', { exact: true }).fill('New');
  await next.waitForTimeout(600);
  assert.match(await next.evaluate(name => localStorage.getItem(name), key), /from later/);
  await next.getByRole('button', { name: 'Clear it and start again' }).click();
  await next.locator('#resume-dialog').getByRole('button', { name: 'Clear it' }).click();
  await until(next, name => JSON.parse(localStorage.getItem(name))?.basics?.name === 'New', key);
  assert.equal(await next.locator('#resume-notice').isVisible(), false);
});

scenario('on a phone, editing and preview take turns and nothing scrolls sideways', async (page, host) => {
  await openWith(page, host);
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.equal(await page.locator('#resume-preview').isVisible(), false);
  assert.equal(await tab(page, 'preview').isVisible(), true);
  for (const target of ['basics', 'experience:role-1', 'projects:project-1', 'skills:skill-1']) {
    await row(page, target).click();
    assert.equal(await overflow(), 0, target);
    const small = await editor(page).locator('.resume-form :is(input:not([type="checkbox"]), textarea, button)').evaluateAll(all =>
      all.filter(node => node.offsetHeight && (node.offsetHeight < 44 || node.offsetWidth < 44)).map(node => node.outerHTML.slice(0, 80)));
    assert.deepEqual(small, []);
  }
  await tab(page, 'preview').click();
  assert.equal(await page.locator('#resume-editor').isVisible(), false);
  assert.equal(await overflow(), 0);
  const box = await sheets(page).first().boundingBox();
  assert.ok(Math.abs(box.height / box.width - 297 / 210) < .01);
  assert.ok(box.x >= 0 && box.x + box.width <= 320);
  // A part of the page opens the entry behind it.
  await page.locator('#resume-paper .cv-entry').first().click({ position: { x: 5, y: 4 } });
  await page.locator('#resume-editor').waitFor();
  assert.equal(await row(page, 'experience:role-1').getAttribute('aria-expanded'), 'true');
  await page.goBack();
  await page.locator('#resume-preview').waitFor();
  await page.getByRole('button', { name: 'Actual size' }).click();
  assert.equal(await overflow(), 0);
  // Printing works from any tab.
  await tab(page, 'check').click();
  const { pages } = await readPdf(await page.pdf({ preferCSSPageSize: true }));
  assert.equal(pages.length, 1);
  assert.match(pages[0].text, /Zoë Okafor/);
}, { viewport: { width: 320, height: 640 } });
