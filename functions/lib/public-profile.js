'use strict';

/**
 * Builds the public view of a profile for /api/public-profiles/<username>.
 *
 * A profile is shown only when its owner turned on preferences.publicProfile.
 * The response is built from an allow list, so nothing else stored on the user
 * or profile documents (email, location, tokens, timestamps, ...) can leak.
 */
const { GITHUB_LOGIN } = require('./analysis');

const MAX_TEXT = 500;
const MAX_TECH_ITEMS = 50;
const MAX_TECH_LENGTH = 100;

/** True when the value is a valid GitHub login: 1-39 letters, digits or single inner hyphens. */
const isValidUsername = (value) => typeof value === 'string' && GITHUB_LOGIN.test(value);

/** True only when the owner explicitly made the profile public. */
const isProfilePublic = (profile) => Boolean(
  profile && profile.preferences && profile.preferences.publicProfile === true
);

const text = (value) => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, MAX_TEXT) : null;
};

const httpsUrl = (value) => (typeof value === 'string' && value.startsWith('https://') ? value : null);

const techList = (value) => (Array.isArray(value)
  ? value
    .filter((item) => typeof item === 'string')
    .map((item) => item.trim())
    .filter((item) => item.length > 0 && item.length <= MAX_TECH_LENGTH)
    .slice(0, MAX_TECH_ITEMS)
  : []);

/** Steps completed on the roadmap for the profile's current target role. */
const completedRoadmapSteps = (profile) => {
  const progress = profile.roadmapProgress;
  if (!progress || typeof progress !== 'object' || !profile.targetRole) return 0;
  const entry = progress[`${profile.targetRole}-roadmap`];
  return entry && Array.isArray(entry.completedSteps) ? entry.completedSteps.length : 0;
};

/**
 * The public fields of a user and profile, or null when the profile is not public.
 * @param {object|null} user Firestore users/{id} document data.
 * @param {object|null} profile Firestore profiles/{id} document data.
 */
const toPublicProfile = (user, profile) => {
  if (!user || !isValidUsername(user.username) || !isProfilePublic(profile)) return null;
  return {
    username: user.username,
    name: text(user.name) || user.username,
    avatarUrl: httpsUrl(user.avatarUrl),
    currentRole: text(profile.currentRole),
    targetRole: text(profile.targetRole),
    experienceLevel: text(profile.experienceLevel),
    techStack: techList(profile.techStack),
    careerGoal: text(profile.careerGoal),
    completedRoadmapSteps: completedRoadmapSteps(profile),
  };
};

/**
 * Username from a request path, or null. Firebase Hosting passes the full path
 * (/api/public-profiles/octocat); calling the function URL directly gives /octocat.
 */
const usernameFromPath = (path) => {
  const match = /^(?:\/api\/public-profiles)?\/([^/]+)\/?$/.exec(String(path || ''));
  if (!match) return null;
  let decoded;
  try {
    decoded = decodeURIComponent(match[1]);
  } catch {
    return null;
  }
  return isValidUsername(decoded) ? decoded : null;
};

module.exports = {
  isProfilePublic,
  isValidUsername,
  toPublicProfile,
  usernameFromPath,
};
