'use strict';

/**
 * Read-only access to the public GitHub REST API for the analysis endpoints.
 * No user credential is used. GITHUB_API_TOKEN (optional, a token with no
 * scopes) only raises the shared rate limit from 60 to 5,000 requests/hour.
 */
const { GITHUB_LOGIN, analyzeRepositories, publicRepositories } = require('./analysis');

const CACHE_MS = 10 * 60 * 1000;
const TIMEOUT_MS = 8000;
const cache = new Map();

class GitHubError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.name = 'GitHubError';
    this.status = status;
  }
}

const githubGet = async (path) => {
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'SkillBridge',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (process.env.GITHUB_API_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_API_TOKEN}`;

  let response;
  try {
    response = await fetch(`https://api.github.com${path}`, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (error) {
    throw new GitHubError('Could not reach GitHub. Try again in a minute.', 504);
  }
  if (response.status === 404) return null;
  if (response.status === 403 || response.status === 429) {
    throw new GitHubError('GitHub is rate limiting SkillBridge right now. Try again later.', 503);
  }
  if (!response.ok) throw new GitHubError(`GitHub returned ${response.status}. Try again later.`, 502);
  return response.json();
};

/**
 * Public repositories, public events and their summary for a GitHub login.
 * Cached per login for ten minutes in this function instance.
 */
const publicGitHubSnapshot = async (login, { now = Date.now() } = {}) => {
  if (typeof login !== 'string' || !GITHUB_LOGIN.test(login)) {
    throw new GitHubError('Your account has no valid GitHub username.', 400);
  }
  const key = login.toLowerCase();
  const hit = cache.get(key);
  if (hit && now - hit.at < CACHE_MS) return hit.value;

  const user = encodeURIComponent(login);
  const [rawRepos, rawEvents] = await Promise.all([
    githubGet(`/users/${user}/repos?type=owner&sort=pushed&per_page=100`),
    githubGet(`/users/${user}/events/public?per_page=100`),
  ]);
  if (rawRepos === null) throw new GitHubError(`GitHub has no public account named ${login}.`, 404);

  const repositories = publicRepositories(rawRepos, login);
  const value = {
    username: login,
    fetchedAt: new Date(now).toISOString(),
    repositories,
    analysis: analyzeRepositories(repositories, rawEvents || [], now),
  };
  cache.set(key, { at: now, value });
  if (cache.size > 500) cache.delete(cache.keys().next().value);
  return value;
};

module.exports = { GitHubError, publicGitHubSnapshot };
