// Node-only tests of shared portfolio links: v2 round trips, v1 links that are
// already out there, and links someone else has tampered with.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const window = {};
vm.runInContext(readFileSync(path.resolve(__dirname, '..', 'portfolio-codec.js'), 'utf8'),
  vm.createContext({ window, URL, TextEncoder, TextDecoder, atob, btoa }));
const { encode, shortest, decode, isRepository, safeLink, limits } = window.SkillBridgePortfolioCodec;
const plain = value => JSON.parse(JSON.stringify(value));
const pack = value => '#portfolio-v2=' + Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)).toString('base64url');
const invalid = 'This portfolio link is invalid or incomplete.';

const example = {
  n: 'Zoë 李 😀', h: 'Frontend developer', a: 'Builds accessible interfaces & tools.',
  l: ['https://zoe.example.dev/', 'https://www.linkedin.com/in/zoe'],
  r: [['zoe/todo-sync', 'Works offline, then syncs'], ['Zoe-Org/a_b.c', '']],
};

test('a portfolio survives the round trip in its chosen order', () => {
  const { hash, error } = encode(example);
  assert.equal(error, undefined);
  assert.match(hash, /^#portfolio-v2=[A-Za-z0-9_-]+$/);
  assert.deepEqual(plain(decode(hash)), { data: example, version: 'v2' });
  const minimal = encode({ r: [['a/b', undefined]] });
  assert.deepEqual(plain(decode(minimal.hash)).data, { n: '', h: '', a: '', l: [], r: [['a/b', '']] });
  assert.deepEqual(plain(decode(encode({ n: '  Ada \n Lovelace ', l: ['', ' https://example.com '], r: [['a/b']] }).hash)).data,
    { n: 'Ada Lovelace', h: '', a: '', l: ['https://example.com/'], r: [['a/b', '']] });
});

test('links made before v2 still open under the same rules', () => {
  assert.deepEqual(plain(decode('#portfolio-v1=mdn/content,Ada/engine.js')),
    { data: { n: '', h: '', a: '', l: [], r: [['mdn/content', ''], ['Ada/engine.js', '']] }, version: 'v1' });
  const twelve = Array.from({ length: 12 }, (_, index) => 'ada/repo-' + index);
  assert.equal(decode('#portfolio-v1=' + twelve.join(',')).data.r.length, 12);
  for (const refs of ['', 'ada', 'ada/', '/repo', 'ada/repo/x', 'ada/..', '-ada/repo', 'ada/re po', 'ada/a,ADA/A', 'ada/a,', [...twelve, 'ada/more'].join(','),
    'ada/' + 'x'.repeat(101), 'ada%2Frepo']) {
    assert.deepEqual(plain(decode('#portfolio-v1=' + refs)), { error: invalid }, refs);
  }
  const long = Array.from({ length: 12 }, (_, index) => 'a'.repeat(38) + '/' + 'x'.repeat(98) + index).join(',');
  assert.equal(decode('#portfolio-v1=' + long).error === undefined, ('#portfolio-v1=' + long).length <= 1720);
});

test('a portfolio without text keeps the short v1 link, and any text needs v2', () => {
  assert.deepEqual(plain(shortest({ n: ' ', a: '', l: [], r: [['b/two', ''], ['a/one']] })), { hash: '#portfolio-v1=b/two,a/one', version: 'v1' });
  for (const part of [{ n: 'Ada' }, { h: 'Developer' }, { a: 'Hello' }, { l: ['https://example.com'] }]) {
    const { hash, version } = shortest({ ...part, r: [['a/b', '']] });
    assert.equal(version, 'v2');
    assert.equal(hash, encode({ ...part, r: [['a/b', '']] }).hash);
  }
  assert.equal(shortest({ r: [['a/b', 'Fixed the build']] }).version, 'v2');
  // The longest possible addresses still make a link that decode accepts.
  const long = Array.from({ length: 12 }, (_, index) => ['a'.repeat(39) + '/' + 'x'.repeat(98) + (10 + index), '']);
  assert.equal(decode(shortest({ r: long }).hash).data.r.length, 12);
  assert.equal(shortest({ r: [] }).error, 'Select a public repository to create a link.');
  assert.equal(isRepository('a/b'), true);
  assert.equal(isRepository('a/..'), false);
  assert.equal(safeLink('http://example.com'), '');
});

test('missing, unknown and broken links give the same messages as before', () => {
  for (const hash of ['', undefined, null, 5, {}, []]) assert.equal(decode(hash).error, 'This portfolio link is missing its project list.');
  for (const hash of ['#portfolio-v3=abc', '#portfolio-v10=', '#portfolio-v0=a/b']) assert.equal(decode(hash).error, 'This portfolio link uses an unsupported version.');
  const { hash } = encode(example);
  for (const bad of ['#', '#portfolio', '#portfolio-v2', '#portfolio-v2=', 'portfolio-v2=abc', hash.slice(0, -5), hash + '=', hash + '.', hash + '\n', hash.replace('v2=', 'v2=%'),
    '#portfolio-v2=' + 'A'.repeat(limits.hash), '#portfolio-v2=A', '#portfolio-v2=_____w']) {
    assert.deepEqual(plain(decode(bad)), { error: invalid }, bad.slice(0, 40));
  }
});

test('tampered links are refused whole', () => {
  const r = [['a/b', '']];
  const bad = [
    'null', '[]', '5', '{', { r: [] }, {}, { r: 'a/b' }, { r: ['a/b'] }, { r: [['a/b', 5]] }, { r: [['a/b', '', '']] }, { r: [[]] }, { r: [['../x', '']] },
    { r: [['a/b', ''], ['A/B', '']] }, { r: Array.from({ length: 13 }, (_, index) => ['a/' + index, '']) }, { r, x: 1 }, '{"r":[["a/b",""]],"__proto__":{"n":"x"}}',
    { r, n: 5 }, { r, n: null }, { r, n: 'x'.repeat(61) }, { r, h: 'x'.repeat(121) }, { r, a: 'x'.repeat(401) }, { r: [['a/b', 'x'.repeat(161)]] },
    { r, n: 'a\u202eb' }, { r, n: 'a\u2066b' }, { r, h: 'a\u0000b' }, { r, a: 'a\nb' }, { r: [['a/b', '\u0085']] }, { r, n: 'a\u2028b' }, '{"r":[["a/b",""]],"n":"\\ud800"}',
    { r, l: 'https://example.com' }, { r, l: ['http://example.com'] }, { r, l: ['javascript:alert(1)'] }, { r, l: ['https://user:pass@example.com'] }, { r, l: ['https://localhost'] },
    { r, l: ['https://example.com/ a'] }, { r, l: ['https://example.com/\u202e'] }, { r, l: [5] }, { r, l: [''] }, { r, l: ['https://example.com/' + 'x'.repeat(200)] },
    { r, l: Array(4).fill('https://example.com') },
  ];
  for (const value of bad) assert.deepEqual(plain(decode(pack(value))), { error: invalid }, JSON.stringify(value).slice(0, 80));
  assert.equal(decode(pack({ r })).error, undefined);
  // Bytes that are not UTF-8.
  assert.equal(decode('#portfolio-v2=' + Buffer.from([0x7b, 0x22, 0xff, 0x22, 0x7d]).toString('base64url')).error, invalid);
});

test('encode says what to fix', () => {
  const r = [['ada/site', '']];
  const cases = [
    [{ r: [] }, /Select a public repository/], [null, /Select a public repository/], [undefined, /Select a public repository/], ['x', /Select a public repository/],
    [{ r: Array.from({ length: 13 }, (_, index) => ['a/' + index, '']) }, /up to 12 repositories/], [{ r: [['nope', '']] }, /valid owner\/name/], [{ r: [null] }, /valid owner\/name/],
    [{ r: [['a/b', ''], ['A/b', '']] }, /selected twice/], [{ r, n: 'x'.repeat(61) }, /display name to 60 characters\. It has 61\./],
    [{ r: [['ada/site', 'x'.repeat(161)]] }, /note for ada\/site to 160/], [{ r, h: 'a\u202eb' }, /headline contains hidden characters/], [{ r, a: 5 }, /about text has to be text/],
    [{ r, l: ['http://example.com'] }, /https:\/\//], [{ r, l: ['example.com'] }, /https:\/\//], [{ r, l: Array(4).fill('https://example.com') }, /up to 3 links/], [{ r, l: 'x' }, /links could not be read/],
  ];
  for (const [data, pattern] of cases) {
    const result = encode(data);
    assert.equal(result.hash, undefined);
    assert.match(result.error, pattern);
  }
  const trap = new Proxy({}, { get() { throw new Error('trap'); } });
  assert.match(encode(trap).error, /could not be turned into a link/);
});

test('a link stays under 4000 characters or is refused', () => {
  const notes = length => ({ ...example, r: Array.from({ length: 12 }, (_, index) => ['ada-lovelace/project-number-' + index, 'n'.repeat(length)]) });
  const fits = encode(notes(100));
  assert.ok(('https://skillbridgev1.vercel.app/portfolio.html' + fits.hash).length < 4000);
  assert.equal(decode(fits.hash).data.r.length, 12);
  assert.match(encode({ ...notes(160), a: '李'.repeat(400) }).error, /too long for one link/);
});
