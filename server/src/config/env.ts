export const oauthCallbackPath = '/api/auth/github/callback';
const loopback = new Set(['127.0.0.1', 'localhost', '[::1]']);

export class ConfigError extends Error {
  constructor(name: string) {
    super('Missing or invalid server configuration: ' + name);
  }
}

export function loadConfig(env: NodeJS.ProcessEnv) {
  function fail(name: string): never { throw new ConfigError(name); }
  function required(name: string) {
    const value = env[name];
    return value && value.trim() === value ? value : fail(name);
  }
  function url(name: string) {
    try { return new URL(required(name)); } catch { return fail(name); }
  }
  const mode = env.NODE_ENV ?? 'production';
  if (!['production', 'development', 'test'].includes(mode)) fail('NODE_ENV');
  const production = mode === 'production';

  function publicUrl(name: string) {
    const value = url(name);
    if (value.username || value.password || value.search || value.hash) fail(name);
    if (value.protocol !== 'https:' && (production || value.protocol !== 'http:' || !loopback.has(value.hostname))) fail(name);
    return value;
  }
  function key(name: string) {
    const value = required(name);
    if (!/^[a-fA-F0-9]{64}$/.test(value)) fail(name);
    const bytes = Buffer.from(value, 'hex');
    if (new Set(bytes).size < 16) fail(name);
    return bytes;
  }

  const database = url('DATABASE_URL');
  if (!['postgres:', 'postgresql:'].includes(database.protocol) || !database.hostname ||
      database.pathname.length < 2 || !database.username || database.hash ||
      database.searchParams.has('host')) fail('DATABASE_URL');
  if (production && !loopback.has(database.hostname) &&
      (database.searchParams.getAll('sslmode').join() !== 'require' ||
       database.searchParams.getAll('sslaccept').join() !== 'strict')) fail('DATABASE_URL');

  const frontend = publicUrl('FRONTEND_URL');
  if (frontend.pathname !== '/') fail('FRONTEND_URL');
  const callback = publicUrl('GITHUB_CALLBACK_URL');
  if (callback.pathname !== oauthCallbackPath) fail('GITHUB_CALLBACK_URL');
  const githubClientId = required('GITHUB_CLIENT_ID');
  if (!/^[a-zA-Z0-9_-]{8,128}$/.test(githubClientId)) fail('GITHUB_CLIENT_ID');
  const githubClientSecret = required('GITHUB_CLIENT_SECRET');
  if (!/^[a-zA-Z0-9_-]{32,256}$/.test(githubClientSecret) ||
      new Set(githubClientSecret).size < 12) fail('GITHUB_CLIENT_SECRET');
  const jwtKey = key('JWT_SECRET');
  const refreshKey = key('JWT_REFRESH_SECRET');
  if (jwtKey.toString('hex') === githubClientSecret.toLowerCase()) fail('JWT_SECRET');
  if (jwtKey.equals(refreshKey) || refreshKey.toString('hex') === githubClientSecret.toLowerCase()) fail('JWT_REFRESH_SECRET');

  const host = production ? required('HOST') : env.HOST ?? '127.0.0.1';
  if (host !== '127.0.0.1' && host !== '::1') fail('HOST');
  const port = production ? required('PORT') : env.PORT ?? '3001';
  if (!/^[1-9]\d{0,4}$/.test(port) || Number(port) > 65535) fail('PORT');
  const trustProxy = env.TRUST_LOOPBACK_PROXY ?? 'false';
  if (!['true', 'false'].includes(trustProxy) || (production && trustProxy !== 'true')) fail('TRUST_LOOPBACK_PROXY');

  return {
    mode, host, port: Number(port), trustLoopbackProxy: trustProxy === 'true',
    frontendOrigin: frontend.origin, callbackUrl: callback.href, secureCookies: callback.protocol === 'https:',
    githubClientId, githubClientSecret, jwtKey, refreshKey,
  };
}

export type Config = ReturnType<typeof loadConfig>;
