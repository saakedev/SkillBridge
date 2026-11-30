export function getAuthApiOrigin(config = process.env.REACT_APP_AUTH_API_ORIGIN): string | null {
  if (!config) return null;
  try {
    const url = new URL(config);
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.username || url.password || url.pathname !== '/' || url.search || url.hash) return null;
    if (url.protocol !== 'https:' && !(loopback && url.protocol === 'http:')) return null;
    return url.origin;
  } catch {
    return null;
  }
}

export function getGitHubLoginUrl(): string | null {
  const origin = getAuthApiOrigin();
  return origin && origin + '/api/auth/github';
}

export function isAuthReturn(path: string): boolean {
  return /^\/auth\/(?:callback|error)\/?$/i.test(path);
}

export function clearAuthReturnLocation(): void {
  if (isAuthReturn(window.location.pathname) && (window.location.search || window.location.hash)) {
    window.history.replaceState(window.history.state, '', window.location.pathname);
  }
}

export function discardLegacyCredentials(): void {
  for (const name of ['localStorage', 'sessionStorage'] as const) {
    try {
      window[name].removeItem('accessToken');
      window[name].removeItem('refreshToken');
      window[name].removeItem('skillbridge_cache_user_profile');
    } catch {
      // Storage can be disabled. The new session keeps the access token in memory.
    }
  }
}

export class SessionExpired extends Error {}

type TokenPair = { accessToken: string; refreshToken: string };

async function readPair(response: Response): Promise<TokenPair> {
  const data = await response.json().catch(() => null);
  if (typeof data?.accessToken !== 'string' || typeof data?.refreshToken !== 'string' ||
      !/^[a-zA-Z0-9._-]{1,2048}$/.test(data.accessToken) ||
      !/^[a-zA-Z0-9._-]{1,2048}$/.test(data.refreshToken)) {
    throw new Error('The authentication server returned an invalid session.');
  }
  return { accessToken: data.accessToken, refreshToken: data.refreshToken };
}

export class BrowserAuthSession {
  private readonly storageKey: string | null;
  private accessToken: string | null = null;
  private refreshToken: string | null = null;
  private generation = 0;
  private exchangeFlight?: Promise<void>;
  private refreshFlight?: Promise<void>;
  private logoutFlight?: Promise<void>;

  constructor(private readonly origin: string | null) {
    this.storageKey = origin && 'skillbridge:refresh:' + origin;
  }

  private readRefreshToken() {
    if (this.refreshToken) return this.refreshToken;
    if (!this.storageKey) return null;
    try { return window.sessionStorage.getItem(this.storageKey); } catch { return null; }
  }

  hasSession(): boolean {
    return !!this.readRefreshToken();
  }

  reset(): void {
    this.generation++;
    this.accessToken = this.refreshToken = null;
    this.refreshFlight = undefined;
    if (this.storageKey) {
      try { window.sessionStorage.removeItem(this.storageKey); } catch { /* unavailable */ }
    }
  }

  private setPair(pair: TokenPair, generation: number): void {
    if (this.generation !== generation) throw new SessionExpired();
    this.accessToken = pair.accessToken;
    this.refreshToken = pair.refreshToken;
    if (this.storageKey) {
      try { window.sessionStorage.setItem(this.storageKey, pair.refreshToken); } catch { /* memory-only session */ }
    }
  }

  private send(path: string, init: RequestInit): Promise<Response> {
    if (!this.origin || !path.startsWith('/api/')) throw new Error('The authenticated API is unavailable.');
    const url = new URL(path, this.origin);
    if (url.origin !== this.origin || !url.pathname.startsWith('/api/') || url.hash) {
      throw new Error('Invalid authenticated API route.');
    }
    for (const key of ['token', 'refresh', 'access_token', 'refresh_token', 'accessToken', 'refreshToken']) {
      if (url.searchParams.has(key)) throw new Error('Invalid authenticated API route.');
    }
    return fetch(url.href, { credentials: 'omit', ...init, redirect: 'error', cache: 'no-store' });
  }

  exchange(): Promise<void> {
    if (!this.exchangeFlight) {
      this.reset();
      const generation = this.generation;
      this.exchangeFlight = (async () => {
        const response = await this.send('/api/auth/exchange', { method: 'POST', credentials: 'include' });
        if (!response.ok) throw new Error('Could not finish sign-in. Start again from the sign-in page.');
        this.setPair(await readPair(response), generation);
      })();
    }
    return this.exchangeFlight;
  }

  private rotate(): Promise<void> {
    if (this.refreshFlight) return this.refreshFlight;
    const refreshToken = this.readRefreshToken();
    if (!refreshToken) return Promise.reject(new SessionExpired());
    const generation = this.generation;
    const flight = (async () => {
      const response = await this.send('/api/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
      if (response.status === 401) {
        if (generation === this.generation) this.reset();
        throw new SessionExpired();
      }
      if (!response.ok) throw new Error('Could not refresh the session.');
      this.setPair(await readPair(response), generation);
    })();
    this.refreshFlight = flight;
    const finish = () => { if (this.refreshFlight === flight) this.refreshFlight = undefined; };
    void flight.then(finish, finish);
    return flight;
  }

  private async authorized(path: string, init: RequestInit | (() => RequestInit)): Promise<Response> {
    const generation = this.generation;
    const send = (token: string) => {
      const options = typeof init === 'function' ? init() : init;
      const headers = new Headers(options.headers);
      headers.set('Authorization', 'Bearer ' + token);
      return this.send(path, { ...options, headers, credentials: 'omit' });
    };

    if (!this.accessToken) await this.rotate();
    const token = this.accessToken;
    if (!token || generation !== this.generation) throw new SessionExpired();
    const response = await send(token);
    if (generation !== this.generation) throw new SessionExpired();
    if (response.status !== 401) return response;

    if (this.accessToken === token) await this.rotate();
    if (!this.accessToken || generation !== this.generation) throw new SessionExpired();
    const retried = await send(this.accessToken);
    if (generation !== this.generation) throw new SessionExpired();
    if (retried.status === 401) {
      this.reset();
      throw new SessionExpired();
    }
    return retried;
  }

  request(path: string, init: RequestInit = {}): Promise<Response> {
    if (this.logoutFlight) return Promise.reject(new SessionExpired());
    return this.authorized(path, init);
  }

  logout(): Promise<void> {
    if (!this.logoutFlight) {
      const flight = (async () => {
        try {
          if (!this.hasSession()) return;
          if (this.refreshFlight) await this.refreshFlight;
          const response = await this.authorized('/api/auth/logout', () => ({
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ refreshToken: this.readRefreshToken() }),
          }));
          if (!response.ok) throw new Error('The server could not confirm sign-out.');
        } catch (error) {
          if (!(error instanceof SessionExpired)) throw new Error('The server could not confirm sign-out.');
        } finally {
          this.reset();
        }
      })();
      this.logoutFlight = flight;
      const finish = () => { if (this.logoutFlight === flight) this.logoutFlight = undefined; };
      void flight.then(finish, finish);
    }
    return this.logoutFlight;
  }
}
