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
    assert.match(role.summary, /^You [^.]+\.$/, key + ' has a one-sentence summary');
    // The plan writes "For a <project>, start here."
    assert.doesNotMatch(role.project, /^[aeiou]/i, key);
    assert.ok(role.skills.length >= 4, key);
    assert.equal(new Set(role.skills).size, role.skills.length, key);
    for (const skill of role.skills) assert.ok(Object.hasOwn(skills, skill), key + ' → ' + skill);
  }
  const used = new Set(Object.values(roles).flatMap(role => [...role.skills]));
  for (const [key, entry] of Object.entries(skills)) {
    assert.ok(used.has(key), key + ' belongs to a role');
    const [name, aliases, hours, label, url, task, check] = entry;
    assert.equal(entry.length, 7, key);
    assert.ok(name && label && task && check, key);
    assert.ok(Array.isArray(aliases) && aliases.length, key);
    assert.ok(aliases.every(alias => alias === alias.toLowerCase()), key);
    assert.ok(Number.isInteger(hours) && hours > 0, key);
    assert.equal(new URL(url).protocol, 'https:', key);
  }
});

test('saved plans keep working: the original roles still list the same skills', () => {
  const { roles } = load();
  const original = {
    frontend: 'html css javascript react typescript', backend: 'node python sql api docker',
    fullstack: 'react node typescript sql aws', 'data-science': 'python sql pandas statistics ml',
    mobile: 'kotlin swift react-native flutter api', devops: 'shell docker ci kubernetes terraform aws',
    'ml-engineer': 'python ml pytorch mlflow docker',
  };
  for (const [key, skills] of Object.entries(original)) assert.equal(roles[key].skills.join(' '), skills, key);
});

test('no GitHub topic or language counts for two skills', () => {
  const owners = new Map();
  for (const [key, [, aliases]] of Object.entries(load().skills)) {
    for (const alias of aliases) {
      assert.ok(!owners.has(alias), alias + ' is claimed by ' + owners.get(alias) + ' and ' + key);
      owners.set(alias, key);
      // Topics are lowercase letters, digits and hyphens. The exceptions are language names.
      assert.match(alias, /^[a-z\d][a-z\d-]{0,49}$|^c#$|^node\.js$/, key);
    }
  }
});

// The form is built from these groups. skillbridge-plan.cjs checks the finished page.
test('every role is placed in a group of the setup form', () => {
  const { roles } = load();
  for (const role of ['mobile', 'devops', 'ml-engineer', 'android', 'ios', 'java', 'dotnet', 'data-engineer', 'qa', 'security']) assert.ok(Object.hasOwn(roles, role), role);
  const source = readFileSync(path.join(app, 'plan-setup.js'), 'utf8');
  const groups = source.slice(source.indexOf('const groups = ['), source.indexOf('  ];'));
  const listed = [...groups.matchAll(/\['[^']+', \[([^\]]+)\]\]/g)].flatMap(([, list]) => [...list.matchAll(/'([^']+)'/g)].map(([, role]) => role));
  assert.deepEqual(listed.sort(), Object.keys(roles).sort());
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
  assert.equal(evidence('Java', [], 'java'), 'GitHub primary language');
  assert.equal(evidence('C#', [], 'csharp'), 'GitHub primary language');
  assert.equal(evidence('Java', ['spring-boot'], 'spring'), 'GitHub topic · spring-boot');
  assert.equal(evidence('Java', [], 'spring'), '');
  assert.equal(evidence('JavaScript', [], 'java'), '');
  assert.equal(evidence('Swift', ['swift-testing'], 'xcode-testing'), 'GitHub topic · swift-testing');
  assert.equal(evidence('Python', ['airflow', 'dbt', 'pyspark'], 'dbt'), 'GitHub topic · dbt');
});
