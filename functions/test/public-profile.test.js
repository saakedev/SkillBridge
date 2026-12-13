'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  isProfilePublic,
  isValidUsername,
  toPublicProfile,
  usernameFromPath,
} = require('../lib/public-profile');

const user = {
  id: '9990001',
  githubId: '9990001',
  username: 'octocat',
  email: 'octocat@example.com',
  name: 'The Octocat',
  avatarUrl: 'https://avatars.githubusercontent.com/u/583231',
  bio: 'bio',
  location: 'San Francisco',
  company: '@github',
  blog: 'https://github.blog',
  publicRepos: 8,
  followers: 100,
  following: 9,
  sessionsRevokedAt: '2026-01-01T00:00:00.000Z',
  lastLoginAt: '2026-01-01T00:00:00.000Z',
};

const profile = (overrides = {}) => ({
  userId: '9990001',
  currentRole: ' Junior developer ',
  targetRole: 'backend-developer',
  experienceLevel: 'intermediate',
  techStack: ['Node.js', ' Go ', '', 42],
  careerGoal: 'Ship APIs',
  learningStyle: 'hands-on',
  timeCommitment: '3-5-hours',
  completedOnboarding: true,
  roadmapProgress: {
    'backend-developer-roadmap': { completedSteps: ['a', 'b', 'c'], progressPercentage: 30 },
    'frontend-developer-roadmap': { completedSteps: ['x'] },
  },
  preferences: { theme: 'light', notifications: true, publicProfile: true },
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
});

test('usernames follow GitHub rules', () => {
  for (const ok of ['a', 'octocat', 'Octo-Cat', 'a1-b2-c3', 'x'.repeat(39)]) {
    assert.equal(isValidUsername(ok), true, ok);
  }
  for (const bad of ['', '-a', 'a-', 'a--b', 'a_b', 'a.b', 'x'.repeat(40), '../etc', 'a b', null, 5]) {
    assert.equal(isValidUsername(bad), false, String(bad));
  }
});

test('only an explicit publicProfile: true counts as public', () => {
  assert.equal(isProfilePublic(profile()), true);
  assert.equal(isProfilePublic(profile({ preferences: { publicProfile: false } })), false);
  assert.equal(isProfilePublic(profile({ preferences: { publicProfile: 'true' } })), false);
  assert.equal(isProfilePublic(profile({ preferences: undefined })), false);
  assert.equal(isProfilePublic(null), false);
});

test('a private or missing profile gives null', () => {
  assert.equal(toPublicProfile(user, profile({ preferences: { publicProfile: false } })), null);
  assert.equal(toPublicProfile(user, null), null);
  assert.equal(toPublicProfile(null, profile()), null);
});

test('the public view has only the allow-listed fields', () => {
  const view = toPublicProfile(user, profile());
  assert.deepEqual(view, {
    username: 'octocat',
    name: 'The Octocat',
    avatarUrl: 'https://avatars.githubusercontent.com/u/583231',
    currentRole: 'Junior developer',
    targetRole: 'backend-developer',
    experienceLevel: 'intermediate',
    techStack: ['Node.js', 'Go'],
    careerGoal: 'Ship APIs',
    completedRoadmapSteps: 3,
  });
  const serialized = JSON.stringify(view);
  for (const secret of ['octocat@example.com', 'San Francisco', '9990001', 'sessionsRevokedAt', 'hands-on', '3-5-hours']) {
    assert.equal(serialized.includes(secret), false, secret);
  }
});

test('missing optional fields come back as null or empty', () => {
  const view = toPublicProfile(
    { username: 'octocat', name: '', avatarUrl: 'http://insecure.example/a.png' },
    { preferences: { publicProfile: true } }
  );
  assert.deepEqual(view, {
    username: 'octocat',
    name: 'octocat',
    avatarUrl: null,
    currentRole: null,
    targetRole: null,
    experienceLevel: null,
    techStack: [],
    careerGoal: null,
    completedRoadmapSteps: 0,
  });
});

test('the username is read from the hosting path or the direct function path', () => {
  assert.equal(usernameFromPath('/api/public-profiles/octocat'), 'octocat');
  assert.equal(usernameFromPath('/api/public-profiles/octocat/'), 'octocat');
  assert.equal(usernameFromPath('/octocat'), 'octocat');
  assert.equal(usernameFromPath('/api/public-profiles/'), null);
  assert.equal(usernameFromPath('/api/public-profiles/a--b'), null);
  assert.equal(usernameFromPath('/api/public-profiles/octocat/extra'), null);
  assert.equal(usernameFromPath('/api/public-profiles/%2E%2E'), null);
  assert.equal(usernameFromPath('/api/public-profiles/%E0%A4%A'), null);
  assert.equal(usernameFromPath(undefined), null);
});
