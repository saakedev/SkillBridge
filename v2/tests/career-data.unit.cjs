// Node-only checks of the role and skill catalogue (no browser needed).
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const app = path.resolve(__dirname, '..');
function load() {
  const context = vm.createContext({ URL, URLSearchParams });
  vm.runInContext(readFileSync(path.join(app, 'career-data.js'), 'utf8') +
    ';this.roles = careerRoles; this.skills = careerSkills;', context);
  return context;
}

test('every role lists defined skills with an official https resource', () => {
  const { roles, skills } = load();
  for (const [key, role] of Object.entries(roles)) {
    assert.ok(role.title && role.project, key);
    assert.ok(role.skills.length >= 4, key);
    assert.equal(new Set(role.skills).size, role.skills.length, key);
    for (const skill of role.skills) assert.ok(Object.hasOwn(skills, skill), key + ' → ' + skill);
  }
  for (const [key, entry] of Object.entries(skills)) {
    const [name, aliases, hours, label, url, task, check] = entry;
    assert.equal(entry.length, 7, key);
    assert.ok(name && label && task && check, key);
    assert.ok(Array.isArray(aliases) && aliases.length, key);
    assert.ok(aliases.every(alias => alias === alias.toLowerCase()), key);
    assert.ok(Number.isInteger(hours) && hours > 0, key);
    assert.equal(new URL(url).protocol, 'https:', key);
  }
});

test('mobile, DevOps and machine learning engineer roles are offered in the form', () => {
  const { roles } = load();
  for (const role of ['mobile', 'devops', 'ml-engineer']) assert.ok(Object.hasOwn(roles, role), role);
  const html = readFileSync(path.join(app, 'index.html'), 'utf8');
  const options = [...html.matchAll(/<option value="([^"]+)">/g)].map(match => match[1]);
  assert.deepEqual(options.sort(), Object.keys(roles).sort());
});

test('new roles recognise their GitHub languages and topics', () => {
  const context = load();
  const evidence = (language, topics, skill) =>
    vm.runInContext('evidenceFor', context)({ name: 'x', language, topics }, skill);
  assert.equal(evidence('Kotlin', [], 'kotlin'), 'GitHub primary language');
  assert.equal(evidence('Dart', [], 'flutter'), 'GitHub primary language');
  assert.equal(evidence('HCL', [], 'terraform'), 'GitHub primary language');
  assert.equal(evidence('Shell', [], 'shell'), 'GitHub primary language');
  assert.equal(evidence('TypeScript', ['react-native'], 'react-native'), 'GitHub topic · react-native');
  assert.equal(evidence('Python', ['pytorch'], 'pytorch'), 'GitHub topic · pytorch');
  assert.equal(evidence('Go', ['k8s'], 'kubernetes'), 'GitHub topic · k8s');
  assert.equal(evidence('Python', [], 'mlflow'), '');
});
