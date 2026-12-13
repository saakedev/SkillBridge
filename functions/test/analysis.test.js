'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  analyzeRepositories,
  learningRoadmap,
  publicRepositories,
  resolveRole,
  scoreResume,
  skillGap,
} = require('../lib/analysis');

const now = Date.parse('2026-12-01T00:00:00Z');
const repo = (name, language, topics = [], extra = {}) => ({
  name, language, topics, private: false, fork: false, owner: { login: 'octocat' },
  html_url: `https://github.com/octocat/${name}`, stargazers_count: 2, pushed_at: '2026-11-20T00:00:00Z', ...extra,
});

test('publicRepositories drops forks, private repos and other owners', () => {
  const repos = publicRepositories([
    repo('app', 'TypeScript'),
    repo('fork', 'Go', [], { fork: true }),
    repo('secret', 'Go', [], { private: true }),
    repo('theirs', 'Go', [], { owner: { login: 'someone' } }),
  ], 'octocat');
  assert.deepEqual(repos.map((r) => r.name), ['app']);
});

test('analyzeRepositories counts languages, topics and recent pushes from the data', () => {
  const repos = publicRepositories([
    repo('ui', 'TypeScript', ['react']),
    repo('api', 'JavaScript', ['docker', 'rest-api']),
    repo('old', 'Python', [], { pushed_at: '2024-01-01T00:00:00Z' }),
  ], 'octocat');
  const result = analyzeRepositories(repos, [
    { type: 'PushEvent', created_at: '2026-11-20T10:00:00Z' },
    { type: 'PushEvent', created_at: '2026-11-20T12:00:00Z' },
    { type: 'PullRequestEvent', created_at: '2026-11-21T09:00:00Z' },
  ], now);
  assert.equal(result.totalRepos, 3);
  assert.equal(result.recentlyPushed, 2);
  assert.equal(result.totalStars, 6);
  assert.deepEqual(result.languages.map((l) => l.name), ['JavaScript', 'Python', 'TypeScript']);
  const detected = result.skillsDetected.map((s) => s.key).sort();
  assert.deepEqual(detected, ['api', 'docker', 'javascript', 'python', 'react', 'typescript']);
  assert.equal(result.activity.events, 3);
  assert.equal(result.activity.activeDays, 2);
});

test('skillGap depends on the evidence and the role', () => {
  const analysis = analyzeRepositories(publicRepositories([repo('ui', 'TypeScript', ['react'])], 'octocat'), [], now);
  const gap = skillGap({ targetRole: 'frontend-developer', analysis, declaredSkills: ['CSS'] });
  const status = Object.fromEntries(gap.skills.map((s) => [s.key, s.status]));
  assert.deepEqual(status, { html: 'missing', css: 'declared', javascript: 'missing', react: 'evidenced', typescript: 'evidenced' });
  assert.equal(gap.summary.evidenced, 2);

  const empty = skillGap({ targetRole: 'data-scientist', analysis: null });
  assert.equal(empty.role.key, 'data-science');
  assert.ok(empty.skills.every((s) => s.status === 'missing'));
});

test('onboarding roles map to skill maps; unsupported ones fall back and say so', () => {
  assert.equal(resolveRole('mobile-developer').key, 'mobile');
  assert.equal(resolveRole('devops-engineer').key, 'devops');
  assert.equal(resolveRole('data-scientist').key, 'data-science');
  assert.equal(resolveRole('Machine Learning Engineer').key, 'ml-engineer');
  assert.deepEqual(resolveRole('engineering-manager'), { key: 'fullstack', exact: false });
  const gap = skillGap({ targetRole: 'engineering-manager', analysis: null });
  assert.match(gap.role.note, /full-stack/);
});

test('learningRoadmap skips evidenced skills and paces weeks by hours', () => {
  const analysis = analyzeRepositories(publicRepositories([repo('ui', 'TypeScript', ['react'])], 'octocat'), [], now);
  const gap = skillGap({ targetRole: 'frontend-developer', analysis });
  const slow = learningRoadmap({ gap, timeCommitment: '1-2-hours' });
  const fast = learningRoadmap({ gap, timeCommitment: '10-plus-hours', completedSteps: ['frontend-html-learn'] });
  assert.deepEqual(slow.weeks.map((w) => w.theme), ['HTML', 'CSS', 'JavaScript']);
  assert.ok(slow.totalWeeks > fast.totalWeeks);
  assert.equal(fast.weeks[0].items[0].status, 'completed');
  assert.equal(slow.totalHours, 2 + 3 + 4);
});

test('scoreResume follows the rubric instead of returning a constant', () => {
  const weak = scoreResume({ text: 'I am a developer.', targetRole: 'frontend-developer' });
  const strong = scoreResume({
    targetRole: 'frontend-developer',
    text: [
      'Jane Doe · jane@example.com · github.com/janedoe · linkedin.com/in/janedoe',
      'Summary',
      'Frontend developer working in React and TypeScript.',
      'Experience',
      '- Built a React and TypeScript dashboard used by 1,200 staff',
      '- Reduced page load time by 40% by splitting JavaScript bundles',
      'Projects',
      '- Designed an accessible HTML and CSS component library with 30 components',
      'Skills',
      'HTML, CSS, JavaScript, React, TypeScript',
      'Education',
      'BSc Computer Science, 2022',
    ].join('\n'),
  });
  assert.ok(weak.overallScore < 20, `weak score ${weak.overallScore}`);
  assert.equal(strong.overallScore, 100);
  assert.equal(strong.breakdown.reduce((s, b) => s + b.max, 0), 100);
  assert.deepEqual(strong.keywords.missing, []);
  assert.ok(weak.improvements.length > 0);
  // Same input, same output.
  assert.deepEqual(scoreResume({ text: 'I am a developer.', targetRole: 'frontend-developer' }), weak);
});
