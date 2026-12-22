// Node-only tests of where the résumé's pages end.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const window = {};
vm.runInContext(readFileSync(path.resolve(__dirname, '..', 'resume-paper.js'), 'utf8'), vm.createContext({ window }));
const breaks = (boxes, height) => [...window.SkillBridgeResumePaper.breaks(boxes, height)];
// Boxes under each other: "h" is held to the one after it, "b" is not.
const stack = (kinds, size = 10) => [...kinds].map((kind, index) => ({ top: index * size, bottom: (index + 1) * size, keep: kind === 'h' }));

test('pages fill up and the next one starts at the box that did not fit', () => {
  assert.deepEqual(breaks([], 100), []);
  assert.deepEqual(breaks(stack('bbb'), 30), [0]);
  assert.deepEqual(breaks(stack('bbbb'), 30), [0, 3]);
  assert.deepEqual(breaks(stack('bbbbbbb'), 30), [0, 3, 6]);
});

test('headings move along with what follows them', () => {
  assert.deepEqual(breaks(stack('bbhb'), 30), [0, 2]);
  assert.deepEqual(breaks(stack('bhhb'), 30), [0, 1]);
  assert.deepEqual(breaks(stack('bbhbbbhb'), 40), [0, 4]);
});

test('a chain or a box longer than a page still breaks somewhere', () => {
  assert.deepEqual(breaks(stack('hhhhb'), 30), [0, 3]);
  assert.deepEqual(breaks([{ top: 0, bottom: 90 }, { top: 90, bottom: 100 }], 30), [0, 1]);
});
