// Node-only tests of the résumé model: untrusted input, storage results, every
// export format, text import, the writing checks and posting words.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { crc32 } = require('node:zlib');
const { test } = require('node:test');

const source = readFileSync(path.resolve(__dirname, '..', 'resume-model.js'), 'utf8');

function load(storage = {}) {
  const saved = new Map(Object.entries(storage));
  const window = {};
  const localStorage = {
    getItem: key => saved.get(key) ?? null,
    setItem: (key, value) => void saved.set(key, String(value)),
    removeItem: key => void saved.delete(key),
  };
  vm.runInContext(source, vm.createContext({ window, localStorage, URL, TextEncoder }));
  return { resume: window.SkillBridgeResume, saved, localStorage };
}

const { resume } = load();
// Values made inside the vm have another realm's prototypes.
const plain = value => JSON.parse(JSON.stringify(value));
const withoutIds = value => JSON.parse(JSON.stringify(value, (key, item) => key === 'id' ? undefined : item));

const example = {
  version: 1,
  basics: {
    name: 'Zoë Łukasz-Okafor', headline: 'Frontend developer', email: 'zoe@example.com', phone: '+44 7700 900123', location: 'Leeds, UK',
    links: [{ label: 'GitHub', url: 'https://github.com/zoe' }, { label: 'Portfolio', url: 'https://zoe.example.dev' }],
  },
  summary: 'Frontend developer who builds accessible interfaces for public services & small shops.\nLooking for a team that ships weekly.',
  experience: [
    { title: 'Senior Developer', company: 'Acme Ltd', location: 'Leeds, UK', start: 'Jan 2022', end: '', current: true,
      bullets: ['Rebuilt the checkout in React, cutting page weight from 900 KB to 310 KB.', 'Fixed labels in 14 <form> templates & "wizards".'] },
    { title: 'Web Developer', company: 'Beta Studio', location: 'Remote', start: 'Mar 2019', end: 'Dec 2021', current: false,
      bullets: ['Built 12 client sites with Node.js and PostgreSQL.'] },
  ],
  projects: [{ name: 'Todo Sync', url: 'https://github.com/zoe/todo_sync?a=1&b=2', tech: 'React, IndexedDB', repo: 'zoe/todo_sync',
    bullets: ['Notes app that syncs when the network returns.'] }],
  education: [{ school: 'University of Leeds', degree: 'BSc Computer Science', start: '2015', end: '2018', detail: 'First class honours\nDissertation on caching' }],
  skills: [{ group: 'Languages', items: ['JavaScript', 'C++'] }, { group: 'Tools', items: ['Docker', 'AWS (S3, EC2)'] }],
  extras: [{ heading: 'Certifications', items: ['AWS Cloud Practitioner, 2023'] }],
  options: { order: ['summary', 'skills', 'experience', 'projects', 'education', 'extras'], hidden: [], template: 'classic', paper: 'letter' },
};

test('normalise keeps a full résumé, gives entries ids and is stable', () => {
  const model = plain(resume.normalise(example));
  assert.deepEqual(withoutIds(model), example);
  const ids = ['experience', 'projects', 'education', 'skills', 'extras'].flatMap(key => model[key].map(item => item.id));
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(plain(resume.normalise(model)), model);
  assert.equal(resume.isEmpty(model), false);
});

test('blank and new entries are empty but survive a save', () => {
  assert.equal(resume.isEmpty(resume.blank()), true);
  assert.equal(resume.toText(resume.blank()), '');
  assert.equal(resume.toMarkdown(resume.blank()), '');
  const role = resume.newItem('experience');
  assert.match(role.id, /^role-/);
  assert.notEqual(role.id, resume.newItem('experience').id);
  assert.equal(resume.newItem('basics'), null);
  const model = resume.normalise({ experience: [role] });
  assert.equal(model.experience[0].id, role.id);
  assert.equal(resume.isEmpty(model), true);
  assert.equal(resume.layout(model).sections.length, 0);
});

test('hostile input never throws and never gets through', () => {
  const trap = new Proxy({}, { get() { throw new Error('trap'); } });
  const inputs = [undefined, null, 0, NaN, '', 'text', [], {}, () => 1, Symbol('x'), trap, { basics: [] }, { experience: 'x', options: { order: { length: 5 } } },
    { experience: [null, 1, 'a', [], { title: {}, bullets: {}, start: [] }] }];
  for (const input of inputs) {
    for (const name of ['normalise', 'isEmpty', 'layout', 'toText', 'toMarkdown', 'toJSONResume', 'fromJSONResume', 'toDocx', 'fromPlainText', 'checks', 'estimatePages', 'save']) {
      assert.doesNotThrow(() => resume[name](input), name);
    }
    assert.doesNotThrow(() => resume.keywordCoverage(input, input));
    assert.doesNotThrow(() => resume.filename(input, 'docx'));
  }
  const model = plain(resume.normalise({
    basics: { name: ' A\u0000d\u202ea\n\ud800 ', links: [
      { label: 'x', url: 'javascript:alert(1)' }, { url: 'data:text/html,x' }, { url: 'https://user:pass@example.com' }, { url: 'ftp://example.com' },
      { url: 'https://' + 'a'.repeat(600) + '.com' }, null, { label: 'ok', url: 'HTTPS://EXAMPLE.com/%zz' }, { url: 'mailto:a@example.com' }, { url: 'example.dev/me' },
    ] },
    experience: [{ id: '__proto__', title: 'x'.repeat(5000), bullets: ['', ' ', 'y'.repeat(5000), 7] }, { id: 'a' }, { id: 'a' }],
    projects: [{ url: 'mailto:a@example.com', repo: '../../etc' }],
    options: { order: ['skills', 'skills', 'nope'], hidden: ['extras', 'nope'], template: 'neon', paper: 'a0' },
  }));
  assert.equal(model.basics.name, 'Ada');
  assert.deepEqual(model.basics.links, [{ label: 'ok', url: 'https://example.com/%25zz' }, { label: '', url: 'mailto:a@example.com' },
    { label: '', url: 'https://example.dev/me' }]);
  assert.deepEqual(model.experience.map(role => role.id), ['role-1', 'a', 'role-2']);
  assert.equal(model.experience[0].title.length, 160);
  assert.deepEqual(model.experience[0].bullets.map(text => text.length), [600, 1]);
  assert.deepEqual([model.projects[0].url, model.projects[0].repo], ['', '']);
  assert.deepEqual(model.options, { order: ['skills', 'summary', 'experience', 'projects', 'education', 'extras'], hidden: ['extras'], template: 'clear', paper: 'a4' });
  assert.equal(resume.normalise({ experience: Array(500).fill({}) }).experience.length, 30);
  // Cutting text to length does not leave half an emoji behind.
  assert.equal(resume.normalise({ basics: { name: 'a'.repeat(119) + '😀' } }).basics.name, 'a'.repeat(119));
});

test('load, save and clear report problems instead of throwing', () => {
  const { resume: api, saved, localStorage } = load();
  assert.deepEqual([api.load().ok, api.load().found], [true, false]);
  assert.equal(api.save(example).ok, true);
  assert.deepEqual(withoutIds(api.load().model), example);
  assert.equal(api.load().found, true);
  assert.equal(api.clear().ok, true);
  assert.equal(saved.size, 0);
  for (const raw of ['{broken', '[]', 'null', '{"version":9}']) {
    saved.set(api.storageKey, raw);
    const result = api.load();
    assert.equal(result.ok, false);
    assert.match(result.error, /could not be read/);
    assert.equal(api.isEmpty(result.model), true);
  }
  const long = { experience: Array.from({ length: 30 }, () => ({ bullets: Array(40).fill('x'.repeat(600)) })) };
  assert.match(api.save(long).error, /too long/);
  localStorage.setItem = () => { throw new Error('QuotaExceededError'); };
  localStorage.getItem = () => { throw new Error('SecurityError'); };
  localStorage.removeItem = localStorage.getItem;
  assert.match(api.save(example).error, /could not save/);
  assert.equal(api.load().ok, false);
  assert.equal(api.clear().ok, false);
});

test('plain text follows the section order and leaves out hidden sections', () => {
  const text = resume.toText({ ...example, options: { ...example.options, hidden: ['summary', 'extras'] } });
  assert.equal(text, `Zoë Łukasz-Okafor
Frontend developer
zoe@example.com | +44 7700 900123 | Leeds, UK
https://github.com/zoe
Portfolio: https://zoe.example.dev

SKILLS
Languages: JavaScript, C++
Tools: Docker, AWS (S3, EC2)

EXPERIENCE
Senior Developer
Acme Ltd, Leeds, UK
Jan 2022 - Present
- Rebuilt the checkout in React, cutting page weight from 900 KB to 310 KB.
- Fixed labels in 14 <form> templates & "wizards".

Web Developer
Beta Studio, Remote
Mar 2019 - Dec 2021
- Built 12 client sites with Node.js and PostgreSQL.

PROJECTS
Todo Sync
Technologies: React, IndexedDB
https://github.com/zoe/todo_sync?a=1&b=2
- Notes app that syncs when the network returns.

EDUCATION
BSc Computer Science
University of Leeds
2015 - 2018
- First class honours
- Dissertation on caching
`);
  const hidden = { ...example, options: { ...example.options, hidden: ['experience'] } };
  assert.doesNotMatch(resume.toMarkdown(hidden) + JSON.stringify(resume.toJSONResume(hidden)), /Acme/);
});

test('Markdown escapes user text', () => {
  const text = resume.toMarkdown({
    basics: { name: '# <b>*Ada*</b>', links: [{ label: 'a](https://evil.example)', url: 'https://example.com/a_(b)' }] },
    extras: [{ heading: 'Notes', items: ['1. first', '- dash', 'snake_case &copy; [x](y)'] }],
  });
  assert.match(text, /^# \\# \\<b\\>\\\*Ada\\\*\\<\/b\\>$/m);
  assert.match(text, /\[a\\\]\(https:\/\/evil\.example\): example\.com\/a\\_\(b\)\]\(https:\/\/example\.com\/a_%28b%29\)/);
  assert.match(text, /^- 1\\\. first$/m);
  assert.match(text, /^- \\- dash$/m);
  assert.match(text, /^- snake\\_case &amp;copy; \\\[x\\\]\(y\)$/m);
});

test('text, Markdown and JSON Resume all read back as the same résumé', () => {
  const { options, ...content } = example;
  const restored = model => {
    const { options: ignored, ...rest } = withoutIds(model);
    return rest;
  };
  assert.deepEqual(restored(resume.fromPlainText(resume.toText(example))), content);
  assert.deepEqual(restored(resume.fromPlainText(resume.toMarkdown(example))), content);
  const json = resume.fromJSONResume(JSON.stringify(resume.toJSONResume(example)));
  assert.equal(json.ok, true);
  assert.deepEqual(restored(json.model), content);
});

test('JSON Resume dates are ISO or kept as words, and "present" is never invented', () => {
  const roles = [
    { title: 'A', start: 'January 2020', end: '03/2021' }, { title: 'B', start: 'Summer 2021', end: '' },
    { title: 'C', start: '2020', end: '' }, { title: 'D', start: 'Jan 2024', current: true },
  ];
  const { work } = plain(resume.toJSONResume({ experience: roles }));
  assert.deepEqual([work[0].startDate, work[0].endDate], ['2020-01', '2021-03']);
  assert.equal(work[1].startDate, undefined);
  assert.deepEqual(work[1].dateText, { start: 'Summer 2021', end: '', current: false });
  assert.deepEqual(work[3], { position: 'D', startDate: '2024-01' });
  const back = plain(resume.fromJSONResume({ work }).model.experience);
  assert.deepEqual(back.map(role => [role.start, role.end, role.current]),
    [['January 2020', '03/2021', false], ['Summer 2021', '', false], ['2020', '', false], ['Jan 2024', '', true]]);
});

test('JSON Resume files from other tools import, and anything else is refused', () => {
  const { ok, model } = resume.fromJSONResume({
    basics: { name: 'Ada', label: 'Engineer', website: 'https://ada.example', location: { city: 'London', countryCode: 'GB' },
      profiles: [{ network: 'GitHub', username: 'ada', url: 'https://github.com/ada' }, { network: 'Bad', url: 'javascript:1' }] },
    work: [{ company: 'Old schema Ltd', position: 'Engineer', startDate: '2020-05-01', summary: 'Ran the engine.', highlights: ['Halved the cost.'] }],
    education: [{ institution: 'Bath', studyType: 'BSc', area: 'Maths', endDate: '2015', score: '2:1' }],
    skills: [{ name: 'React', level: 'Advanced' }, { name: 'Tools', keywords: ['Git'] }],
    languages: [{ language: 'English', fluency: 'Native' }], awards: [{ title: 'Prize', awarder: 'Society', date: '2019-02' }],
  });
  assert.equal(ok, true);
  const got = withoutIds(model);
  assert.equal(got.basics.location, 'London, GB');
  assert.deepEqual(got.basics.links, [{ label: 'Website', url: 'https://ada.example' }, { label: 'GitHub', url: 'https://github.com/ada' }]);
  assert.deepEqual(got.experience, [{ title: 'Engineer', company: 'Old schema Ltd', location: '', start: 'May 2020', end: '', current: true,
    bullets: ['Ran the engine.', 'Halved the cost.'] }]);
  assert.deepEqual(got.education[0], { school: 'Bath', degree: 'BSc in Maths', start: '', end: '2015', detail: 'Grade: 2:1' });
  assert.deepEqual(got.skills, [{ group: 'Tools', items: ['Git'] }, { group: '', items: ['React'] }]);
  assert.deepEqual(got.extras, [{ heading: 'Awards', items: ['Prize, Society (Feb 2019)'] }, { heading: 'Languages', items: ['English (Native)'] }]);
  for (const bad of ['{', '[]', 'null', '{}', { work: null }, { basics: {} }, 'x'.repeat(900000)]) {
    const result = resume.fromJSONResume(bad);
    assert.equal(result.ok, false);
    assert.equal(typeof result.error, 'string');
  }
});

// Reads the stored entries back and checks each CRC against zlib's.
function unzip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = bytes.length - 22;
  assert.equal(view.getUint32(end, true), 0x06054b50);
  const files = {};
  let at = view.getUint32(end + 16, true);
  for (let index = 0; index < view.getUint16(end + 10, true); index++) {
    assert.equal(view.getUint32(at, true), 0x02014b50);
    const [size, nameLength, local] = [view.getUint32(at + 24, true), view.getUint16(at + 28, true), view.getUint32(at + 42, true)];
    const name = Buffer.from(bytes.subarray(at + 46, at + 46 + nameLength)).toString();
    assert.equal(view.getUint32(local, true), 0x04034b50);
    const start = local + 30 + nameLength;
    const data = bytes.subarray(start, start + size);
    if (crc32) assert.equal(view.getUint32(at + 16, true), crc32(data));
    files[name] = Buffer.from(data).toString('utf8');
    at += 46 + nameLength;
  }
  assert.equal(at, end);
  return files;
}

// Enough of an XML check to catch unescaped text and unbalanced tags.
function assertWellFormed(xml, name) {
  assert.doesNotMatch(xml, /[^\t\n\r\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/u, name);
  const open = [];
  const rest = xml.replace(/^<\?xml [^>]*\?>/, '').replace(/<(\/?)([\w:]+)((?:\s+[\w:]+="[^"<]*")*)\s*(\/?)>/g, (_, close, tag, attributes, empty) => {
    if (close) assert.equal(open.pop(), tag, name);
    else if (!empty) open.push(tag);
    return '';
  });
  assert.deepEqual(open, [], name);
  assert.doesNotMatch(rest, /[<>]|&(?!(?:amp|lt|gt|quot|apos);)/, name);
}

test('the Word file is a valid package with real headings, bullets and links', () => {
  const files = unzip(resume.toDocx(example));
  assert.deepEqual(Object.keys(files), ['[Content_Types].xml', '_rels/.rels', 'docProps/core.xml', 'word/document.xml',
    'word/_rels/document.xml.rels', 'word/styles.xml', 'word/numbering.xml', 'word/settings.xml']);
  for (const [name, content] of Object.entries(files)) assertWellFormed(content, name);
  const document = files['word/document.xml'];
  assert.match(document, /<w:pStyle w:val="Title"\/><\/w:pPr><w:r><w:t xml:space="preserve">Zoë Łukasz-Okafor</);
  assert.equal(document.match(/w:val="Heading1"/g).length, 6);
  assert.equal(document.match(/w:val="Heading2"/g).length, 4);
  assert.equal(document.match(/w:val="ListBullet"/g).length, 7);
  assert.match(document, /14 &lt;form&gt; templates &amp; &quot;wizards&quot;/);
  assert.match(document, /<w:pgSz w:w="12240" w:h="15840"\/>/);
  assert.doesNotMatch(document, /<w:cols|<w:tbl/);
  const links = document.match(/r:id="[^"]+"/g).map(match => match.slice(6, -1));
  assert.equal(links.length, 4);
  for (const id of links) assert.match(files['word/_rels/document.xml.rels'], new RegExp('Id="' + id + '" [^>]*TargetMode="External"'));
  assert.match(files['word/_rels/document.xml.rels'], /todo_sync\?a=1&amp;b=2"/);
  assert.match(files['word/numbering.xml'], /<w:numFmt w:val="bullet"\/>/);
  assert.match(unzip(resume.toDocx({}))['word/document.xml'], /<w:pgSz w:w="11906" w:h="16838"\/>/);
});

test('text that XML forbids is dropped from the Word file', () => {
  const nasty = 'a\u0000\u0008\u000b\ufffe\ud800]]><w:p/>&amp;\'"b';
  const files = unzip(resume.toDocx({ basics: { name: nasty, links: [{ label: nasty, url: 'https://example.com/?q="<>&\'' }] }, summary: nasty,
    experience: [{ title: nasty, bullets: [nasty] }] }));
  for (const [name, content] of Object.entries(files)) assertWellFormed(content, name);
});

test('pasted text splits into roles, study, projects and skills', () => {
  const model = withoutIds(resume.fromPlainText(`PRIYA SHARMA
Ludhiana, Punjab | +91 98765 43210 | priya@example.in | linkedin.com/in/priya

CAREER OBJECTIVE
Web developer who wants to use React and
Node.js to build useful products.

EDUCATION
B.Tech in Computer Science, Punjab Technical University\t\t2019 - 2023
CGPA: 8.2/10

INTERNSHIP EXPERIENCE
Web Development Intern\tJun 2022 – Aug 2022
TechNova Solutions Pvt. Ltd., Chandigarh
• Built 5 landing pages in HTML and CSS, and improved the load time by compressing
images and scripts
•Fixed 20+ bugs

TATA CONSULTANCY SERVICES
Systems Engineer
July 2023 - Present
• Working on a banking portal in Java

PROJECTS
Online shop | React, Node.js | github.com/priya/shop
• Cart and checkout in test mode

TECHNICAL SKILLS
Languages: Java, Python, C++
Frameworks: React, Express.js,
Bootstrap

CO-CURRICULAR
• Member of the coding club`));
  assert.deepEqual(model.basics, { name: 'PRIYA SHARMA', headline: '', email: 'priya@example.in', phone: '+91 98765 43210', location: 'Ludhiana, Punjab',
    links: [{ label: 'LinkedIn', url: 'https://linkedin.com/in/priya' }] });
  assert.equal(model.summary, 'Web developer who wants to use React and Node.js to build useful products.');
  assert.deepEqual(model.education, [{ school: 'Punjab Technical University', degree: 'B.Tech in Computer Science', start: '2019', end: '2023', detail: 'CGPA: 8.2/10' }]);
  assert.deepEqual(model.experience, [
    { title: 'Web Development Intern', company: 'TechNova Solutions Pvt. Ltd.', location: 'Chandigarh', start: 'Jun 2022', end: 'Aug 2022', current: false,
      bullets: ['Built 5 landing pages in HTML and CSS, and improved the load time by compressing images and scripts', 'Fixed 20+ bugs'] },
    { title: 'Systems Engineer', company: 'TATA CONSULTANCY SERVICES', location: '', start: 'July 2023', end: '', current: true,
      bullets: ['Working on a banking portal in Java'] },
  ]);
  assert.deepEqual(model.projects, [{ name: 'Online shop', url: 'https://github.com/priya/shop', tech: 'React, Node.js', repo: 'priya/shop', bullets: ['Cart and checkout in test mode'] }]);
  assert.deepEqual(model.skills, [{ group: 'Languages', items: ['Java', 'Python', 'C++'] }, { group: 'Frameworks', items: ['React', 'Express.js', 'Bootstrap'] }]);
  assert.deepEqual(model.extras, [{ heading: 'Co-curricular', items: ['Member of the coding club'] }]);
});

test('text without headings is guessed from dates, and the rest is kept to sort', () => {
  const text = `Synthetic Candidate
Data analyst
synthetic@example.com
+1 (555) 010-2030

Data Analyst at Example Retail
Jan - Mar 2020
- Built a SQL dashboard for weekly reviews and
shared it with the operations team.

BSc Statistics
State University
2016 - 2019

SQL, Python, Excel

Maintained a Python command that summarises records.`;
  const model = withoutIds(resume.fromPlainText(text));
  assert.equal(model.basics.phone, '+1 (555) 010-2030');
  assert.deepEqual(model.experience, [{ title: 'Data Analyst', company: 'Example Retail', location: '', start: 'Jan 2020', end: 'Mar 2020', current: false,
    bullets: ['Built a SQL dashboard for weekly reviews and shared it with the operations team.'] }]);
  assert.equal(model.education[0].school, 'State University');
  assert.deepEqual(model.skills, [{ group: '', items: ['SQL', 'Python', 'Excel'] }]);
  assert.deepEqual(model.extras, [{ heading: 'Imported text to sort', items: ['Maintained a Python command that summarises records.'] }]);
  assert.ok(resume.checks(model).some(item => item.section === 'extras' && item.level === 'fix'));
});

test('no words are lost from text that does not look like a résumé', () => {
  const words = text => text.match(/[\p{L}\p{N}]+/gu) ?? [];
  const samples = [
    'lorem ipsum\n\n???\n---\n12345\n- a\n- b\n\nDolor sit amet',
    'Skills\n' + 'word '.repeat(300),
    'Experience\n- orphan bullet one\n- orphan bullet two\n\nProjects\n- Alpha: a thing\n- beta',
    'one line '.repeat(500),
    'Experience\nDeveloper\nAcme 2020 - 2021\n' + '- point\n'.repeat(60) + '- final point',
  ];
  for (const text of samples) {
    const kept = new Set(words(JSON.stringify(resume.fromPlainText(text)).replace(/\\n/g, ' ').toLowerCase()));
    assert.deepEqual(words(text.toLowerCase()).filter(word => !kept.has(word)), [], text.slice(0, 40));
  }
});

test('awkward imports finish quickly', () => {
  for (const text of ['a.', 'A', 'a@', '- ', 'jan ', '2020 - ', '((', ' ', 'Developer, Acme 2020\n'].map(part => part.repeat(60000 / part.length))) {
    const start = Date.now();
    resume.keywordCoverage(resume.fromPlainText(text), text);
    assert.ok(Date.now() - start < 1500, JSON.stringify(text.slice(0, 10)) + ' took ' + (Date.now() - start) + 'ms');
  }
});

test('checks flag what is there and stay quiet on a sound résumé', () => {
  assert.deepEqual(plain(resume.checks(example)), []);
  const found = plain(resume.checks({
    basics: { name: 'Ada', email: 'ada@', links: [{ label: 'Site', url: 'http://ada.example' }] },
    summary: 'I build things.',
    experience: [
      { id: 'one', title: 'Dev', bullets: ['Responsible for the website.', 'word '.repeat(31), 'Wrote code with our team'] },
      { id: 'two', title: 'Dev', start: '2020', bullets: ['Cut costs in half.'] },
    ],
    education: [{ id: 'school', school: 'Bath' }],
    projects: [{ id: 'site', name: 'Site', url: 'http://site.example', bullets: ['Responsible for design'] }],
    options: { hidden: ['projects'] },
  }));
  assert.deepEqual(found.map(item => item.id), ['email-shape', 'missing-phone', 'missing-location', 'insecure-link-1', 'pronoun',
    'responsible-for:one:0', 'long-bullet:one:1', 'pronoun:one:2', 'missing-dates:one', 'no-number:one', 'missing-end:two', 'missing-dates:school']);
  assert.deepEqual(found.find(item => item.id === 'long-bullet:one:1'), { id: 'long-bullet:one:1', level: 'consider', section: 'experience', itemId: 'one',
    message: 'This bullet has 31 words. Under about 30 is easier to scan, so consider splitting it.', bullet: 1 });
  assert.ok(found.every(item => ['fix', 'consider'].includes(item.level) && /[.]$/.test(item.message)));
  const missing = resume.checks({}).map(item => item.id);
  assert.deepEqual(plain(missing), ['missing-name', 'missing-email', 'missing-phone', 'missing-location', 'missing-link']);
});

test('pronoun checks leave alone roman numerals, I/O and the US', () => {
  const flagged = text => resume.checks({ experience: [{ title: 'x', start: '2020', end: '2021', bullets: [text + ' 1'] }] }).some(item => item.id.startsWith('pronoun'));
  for (const text of ['I built a tool', 'Built what I needed', "Tools I've shipped", 'Improved my team’s builds']) assert.equal(flagged(text), true, text);
  for (const text of ['Ran Phase I trials', 'Tuned I/O paths', 'Launched in the US', 'Fixed the Type I error rate']) assert.equal(flagged(text), false, text);
});

test('the length check estimates pages', () => {
  assert.ok(resume.estimatePages(example) < 1);
  const long = { ...example, experience: Array.from({ length: 12 }, () => ({ title: 'Dev', start: '2020', end: '2021', bullets: Array(6).fill('Built 3 things for a team. '.repeat(5)) })) };
  assert.ok(resume.estimatePages(long) > 2);
  assert.ok(resume.checks(long).some(item => item.id === 'length'));
});

test('posting words match whole terms exactly and give no score', () => {
  const posting = `About Acme
Join Acme to build payments software from our office in Leeds.

Requirements:
- 3+ years' experience with React, TypeScript and Node.js
- CI/CD, Docker or Kubernetes
- C, C# or Java. Go is a plus. You'll go the extra mile.
- Familiarity with Contentful, Google Analytics and React Native
- Payments domain knowledge
Salary: £40,000`;
  const model = { summary: 'Used node.js, JavaScript, C++ and react for PAYMENTS.', extras: [{ heading: 'x', items: ['google  analytics'] }],
    skills: [{ items: ['Docker'] }], options: { hidden: ['skills'] } };
  assert.deepEqual(plain(resume.keywordCoverage(model, posting)), {
    found: ['payments', 'React', 'Node.js', 'Google Analytics'],
    missing: ['TypeScript', 'CI/CD', 'Docker', 'Kubernetes', 'C', 'C#', 'Java', 'Go', 'Contentful', 'React Native'],
  });
  assert.deepEqual(plain(resume.keywordCoverage(model, '')), { found: [], missing: [] });
});

test('file names come from the name and stay plain', () => {
  assert.equal(resume.filename(example, 'docx'), 'zoe-ukasz-okafor-resume.docx');
  assert.equal(resume.filename({ basics: { name: '../../José "X"' } }, 'txt'), 'jose-x-resume.txt');
  assert.equal(resume.filename({ basics: { name: '李雷' } }, 'json'), 'resume.json');
});

test('two copies merge field by field, and entries by id', () => {
  const base = plain(resume.normalise(example));
  const edit = change => { const copy = plain(base); change(copy); return copy; };
  assert.deepEqual(plain(resume.merge(base, base, base)), base);

  const mine = edit(copy => {
    copy.basics.headline = 'Mine';
    copy.experience[0].bullets.push('Mine');
    copy.projects.push({ id: 'project-9', name: 'Added here' });
  });
  const theirs = edit(copy => {
    copy.basics.phone = '123';
    copy.basics.headline = 'Theirs';
    copy.experience[0].company = 'Theirs';
    copy.experience.reverse();
    copy.options.template = 'classic';
    copy.skills.pop();
  });
  const merged = plain(resume.merge(base, mine, theirs));
  // The same field changed twice: the copy in front of the person wins.
  assert.equal(merged.basics.headline, 'Mine');
  assert.equal(merged.basics.phone, '123');
  assert.deepEqual(merged.experience.map(({ id }) => id), base.experience.map(({ id }) => id).reverse());
  const role = merged.experience.find(({ id }) => id === base.experience[0].id);
  assert.equal(role.company, 'Theirs');
  assert.equal(role.bullets.at(-1), 'Mine');
  assert.equal(merged.projects.at(-1).name, 'Added here');
  assert.equal(merged.skills.length, base.skills.length - 1);
  assert.equal(merged.options.template, 'classic');

  // Removed there: gone if untouched here, kept if it was being changed here.
  const removed = edit(copy => { copy.experience = []; });
  assert.deepEqual(plain(resume.merge(base, base, removed)).experience, []);
  assert.deepEqual(plain(resume.merge(base, mine, removed)).experience.map(({ id }) => id), [base.experience[0].id]);
  // The same call is how undo works: back to the old copy, plus later edits.
  const typed = plain(removed);
  typed.summary = 'Typed after removing';
  const undone = plain(resume.merge(removed, typed, base));
  assert.deepEqual(undone.experience, base.experience);
  assert.equal(undone.summary, 'Typed after removing');
  assert.doesNotThrow(() => resume.merge(null, 'x', { experience: 7 }));
});
