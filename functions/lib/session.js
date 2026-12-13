'use strict';

/**
 * Signed, expiring session tokens for the SkillBridge V1 API.
 *
 * Format: sb1.<base64url(JSON payload)>.<base64url(HMAC-SHA256)>
 * The HMAC covers "sb1.<payload>" and uses SESSION_SECRET from the
 * functions environment. The payload holds no GitHub credential.
 */
const crypto = require('crypto');

const TOKEN_PREFIX = 'sb1';
const DEFAULT_TTL_SECONDS = 7 * 24 * 60 * 60; // one week
const CLOCK_SKEW_SECONDS = 60;
const MIN_SECRET_LENGTH = 32;

class AuthError extends Error {
  constructor(message) {
    super(message);
    this.name = 'AuthError';
    this.status = 401;
  }
}

class ConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ConfigError';
    this.status = 500;
  }
}

const readSecret = (secret) => {
  const value = secret === undefined ? process.env.SESSION_SECRET : secret;
  if (typeof value !== 'string' || value.length < MIN_SECRET_LENGTH) {
    throw new ConfigError(
      `SESSION_SECRET must be set to a random string of at least ${MIN_SECRET_LENGTH} characters`
    );
  }
  return value;
};

const hmac = (secret, data) =>
  crypto.createHmac('sha256', secret).update(data).digest('base64url');

const safeEqual = (a, b) => {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
};

/**
 * Create a session token for a GitHub user id.
 * @param {{userId: string|number, login: string}} subject
 * @param {{secret?: string, ttlSeconds?: number, now?: number}} [options]
 */
const signSession = ({ userId, login }, options = {}) => {
  const secret = readSecret(options.secret);
  const ttl = options.ttlSeconds || DEFAULT_TTL_SECONDS;
  const iat = Math.floor((options.now || Date.now()) / 1000);
  const payload = {
    v: 1,
    sub: String(userId),
    login: String(login || ''),
    iat,
    exp: iat + ttl,
    jti: crypto.randomBytes(12).toString('base64url'),
  };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = hmac(secret, `${TOKEN_PREFIX}.${body}`);
  return `${TOKEN_PREFIX}.${body}.${signature}`;
};

/**
 * Verify a session token and return its payload. Throws AuthError when the
 * token is missing, malformed, forged or expired.
 * @param {string} token
 * @param {{secret?: string, now?: number}} [options]
 */
const verifySession = (token, options = {}) => {
  const secret = readSecret(options.secret);
  if (typeof token !== 'string' || token.length === 0 || token.length > 2048) {
    throw new AuthError('Missing or invalid session token');
  }
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== TOKEN_PREFIX || !parts[1] || !parts[2]) {
    throw new AuthError('Invalid session token format');
  }
  const expected = hmac(secret, `${TOKEN_PREFIX}.${parts[1]}`);
  if (!safeEqual(expected, parts[2])) {
    throw new AuthError('Invalid session token signature');
  }

  let payload;
  try {
    payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  } catch (error) {
    throw new AuthError('Invalid session token payload');
  }

  const now = Math.floor((options.now || Date.now()) / 1000);
  if (!payload || payload.v !== 1 || typeof payload.sub !== 'string' || !/^\d{1,20}$/.test(payload.sub)) {
    throw new AuthError('Invalid session token payload');
  }
  if (typeof payload.exp !== 'number' || payload.exp <= now) {
    throw new AuthError('Session expired, please sign in again');
  }
  if (typeof payload.iat !== 'number' || payload.iat > now + CLOCK_SKEW_SECONDS) {
    throw new AuthError('Invalid session token issue time');
  }
  return payload;
};

/** Read the bearer token from an Authorization header value. */
const bearerToken = (authHeader) => {
  if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
    throw new AuthError('No authorization token provided');
  }
  return authHeader.slice('Bearer '.length).trim();
};

/** Random value for the OAuth `state` parameter. */
const createOAuthState = () => crypto.randomBytes(32).toString('hex');

/** Read one cookie from a Cookie header without extra dependencies. */
const readCookie = (cookieHeader, name) => {
  if (typeof cookieHeader !== 'string') return null;
  for (const part of cookieHeader.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    if (part.slice(0, index).trim() === name) {
      return decodeURIComponent(part.slice(index + 1).trim());
    }
  }
  return null;
};

/**
 * Normalise a requested post-sign-in origin and return it only when it is in
 * the allow list; otherwise null. Only the origin is kept, so a path or query
 * can't be smuggled into the redirect.
 */
const allowedReturnOrigin = (value, allowedOrigins) => {
  if (typeof value !== 'string' || !value) return null;
  let origin;
  try {
    origin = new URL(value).origin;
  } catch {
    return null;
  }
  return Array.isArray(allowedOrigins) && allowedOrigins.includes(origin) ? origin : null;
};

// Firebase Hosting forwards only the cookie named __session to functions, so
// the OAuth state and the origin to return to share that one cookie value.
const packOAuthCookie = (state, returnOrigin) =>
  returnOrigin ? `${state}~${Buffer.from(returnOrigin).toString('base64url')}` : state;

const unpackOAuthCookie = (value) => {
  if (typeof value !== 'string' || !value) return { state: null, returnOrigin: null };
  const [state, encoded] = value.split('~', 2);
  let returnOrigin = null;
  if (encoded) {
    try {
      returnOrigin = Buffer.from(encoded, 'base64url').toString('utf8');
    } catch {
      returnOrigin = null;
    }
  }
  return { state: state || null, returnOrigin };
};

module.exports = {
  AuthError,
  ConfigError,
  DEFAULT_TTL_SECONDS,
  allowedReturnOrigin,
  bearerToken,
  createOAuthState,
  packOAuthCookie,
  readCookie,
  safeEqual,
  signSession,
  unpackOAuthCookie,
  verifySession,
};
