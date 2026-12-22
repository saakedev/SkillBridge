// Node-only checks of the study guides (no browser and no network).
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const app = path.resolve(__dirname, '..');
function load() {
  const context = vm.createContext({ URL, URLSearchParams });
  for (const file of ['career-data.js', 'skill-guides.js']) vm.runInContext(readFileSync(path.join(app, file), 'utf8'), context);
  vm.runInContext('this.skills = careerSkills; this.guides = skillGuides;', context);
  return { skills: context.skills, guides: JSON.parse(JSON.stringify(context.guides)) };
}

const { skills, guides } = load();
const entries = Object.entries(guides);

test('every skill has a guide and no guide is left over', () => {
  assert.deepEqual(Object.keys(guides).sort(), Object.keys(skills).sort());
  for (const [key, guide] of entries) assert.deepEqual(Object.keys(guide), ['why', 'steps', 'resources'], key);
});

test('each guide says why in its own words', () => {
  for (const [key, { why }] of entries) {
    assert.ok(why.length >= 60 && why.length <= 200, key + ' has ' + why.length + ' characters');
    assert.match(why, /^[^\s].*\.$/, key);
  }
  assert.equal(new Set(entries.map(([, guide]) => guide.why)).size, entries.length);
});

test('steps have unique ids and shares that add up to the whole estimate', () => {
  for (const [key, { steps }] of entries) {
    assert.ok(steps.length >= 3 && steps.length <= 5, key);
    assert.equal(new Set(steps.map(step => step.id)).size, steps.length, key);
    for (const { id, text, share } of steps) {
      assert.match(id, /^[a-z][a-z\d]*(-[a-z\d]+)*$/, key);
      assert.ok(id.length <= 20, key + ' → ' + id);
      assert.ok(text.length >= 50 && text.length <= 200, key + ' → ' + id + ' has ' + text.length + ' characters');
      assert.match(text, /[.]$/, key + ' → ' + id);
      assert.ok(share > 0 && share < 1, key + ' → ' + id);
    }
    const total = steps.reduce((sum, step) => sum + step.share, 0);
    assert.ok(Math.abs(total - 1) < 1e-9, key + ' adds up to ' + total);
  }
});

test('every step is written for one skill only', () => {
  const texts = entries.flatMap(([, guide]) => guide.steps.map(step => step.text));
  assert.equal(new Set(texts).size, texts.length);
});

test('resources are labelled https links that add to the main one', () => {
  for (const [key, { resources }] of entries) {
    assert.ok(resources.length >= 2 && resources.length <= 3, key);
    const urls = [skills[key][4], ...resources.map(resource => resource.url)];
    assert.equal(new Set(urls).size, urls.length, key + ' repeats a link');
    for (const { label, url, kind } of resources) {
      assert.ok(label && label.length <= 80, key);
      assert.ok(['docs', 'course', 'practice'].includes(kind), key + ' → ' + kind);
      const parsed = new URL(url);
      assert.equal(parsed.protocol, 'https:', key);
      assert.equal(parsed.href, url, key + ' uses the exact address');
      assert.equal(parsed.search + parsed.username + parsed.password, '', key);
    }
  }
});

test('the copy follows the house style', () => {
  const copy = entries.flatMap(([key, guide]) => [guide.why, ...guide.steps.map(step => step.text), ...guide.resources.map(item => item.label)]
    .map(text => [key, text]));
  for (const [key, text] of copy) {
    assert.doesNotMatch(text, /[\u2013\u2014]|!(?! operator)|  |<\/?[a-z]/, key + ': ' + text);
    assert.doesNotMatch(text, /\b(color|behavior|practicing|organize|summarize|minimize|license)\b/i, key + ': ' + text);
  }
});
