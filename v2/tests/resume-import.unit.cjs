// Node-only tests of résumé text extraction: the vendored pdf.js reads the
// PDF fixture, and the line/passage formatting rules are checked directly.
// (DOCX parsing needs DOMParser and is covered by the Chrome suite.)
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const vm = require('node:vm');
const { test } = require('node:test');

const app = path.resolve(__dirname, '..');
function load() {
  const window = {};
  const context = vm.createContext({ window, document: { getElementById: () => null }, TextDecoder, Uint8Array, DataView, Blob });
  vm.runInContext(readFileSync(path.join(app, 'resume-import.js'), 'utf8'), context);
  return window.SkillBridgeResumeImport;
}

test('vendored pdf.js extracts résumé passages from a PDF', async () => {
  const pdfjs = await import(pathToFileURL(path.join(app, 'vendor', 'pdfjs', 'pdf.min.mjs')).href);
  pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(path.join(app, 'vendor', 'pdfjs', 'pdf.worker.min.mjs')).href;
  const file = readFileSync(path.join(__dirname, 'fixtures', 'synthetic-resume.pdf'));
  const text = await load().readPdf(file.buffer.slice(file.byteOffset, file.byteOffset + file.length), pdfjs);
  assert.equal(text, [
    'Synthetic Candidate',
    '',
    '- Built a SQL reporting dashboard for weekly order reviews and',
    'shared it with the operations team.',
    '- Wrote data validation checks for nightly inventory imports.',
    '',
    'Maintained a Python command that summarises CSV records',
    'and rejects invalid rows with clear errors.',
  ].join('\n'));
});

test('extracted lines become passages: bullets normalised, headings and extra blank lines dropped', () => {
  const { formatBlocks } = load();
  assert.equal(formatBlocks(['  EXPERIENCE: ', '● Led\ta migration', '', '', 'Skills', 'SQL, Python']),
    '- Led a migration\n\nSQL, Python');
  assert.equal(formatBlocks(['']), '');
  assert.equal(formatBlocks(['x'.repeat(50000)]).length, 40000);
});

test('PDF text runs on one baseline join into one line and wide gaps start a new passage', () => {
  const { pdfPageBlocks } = load();
  const run = (str, x, y, width, hasEOL = false) => ({ str, transform: [10, 0, 0, 10, x, y], width, height: 10, hasEOL });
  assert.equal(JSON.stringify(pdfPageBlocks([
    run('Built', 72, 700, 24), run('a dashboard', 100, 700, 50, true),
    run('for weekly reviews.', 72, 686, 90, true),
    run('Projects', 72, 650, 40, true),
  ])), JSON.stringify(['Built a dashboard', 'for weekly reviews.', '', 'Projects']));
});

test('the builder keeps section headings, columns and every character', () => {
  const { formatBlocks, pdfPageBlocks } = load();
  const headings = { headings: true };
  assert.equal(formatBlocks(['Ada Obi', '  EXPERIENCE: ', 'Developer\tJan  2024', '● Led a migration', 'Skills', 'SQL, Python'], headings),
    'Ada Obi\n\nEXPERIENCE:\n\nDeveloper\tJan 2024\n\n- Led a migration\n\nSkills\n\nSQL, Python');
  assert.equal(formatBlocks(['x'.repeat(50000)], headings).length, 50000);
  const run = (str, x, width, hasEOL = false) => ({ str, transform: [10, 0, 0, 10, x, 700], width, height: 10, hasEOL });
  const items = [run('Web Developer', 72, 70), run('2019 to 2021', 400, 60, true)];
  assert.equal(pdfPageBlocks(items, headings)[0], 'Web Developer\t2019 to 2021');
  assert.equal(pdfPageBlocks(items)[0], 'Web Developer 2019 to 2021');
});
