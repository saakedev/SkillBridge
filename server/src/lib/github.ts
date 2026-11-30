import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { Config } from '../config/env';

type GitHubIdentity = { id: number; login: string; email: string; name: string | null; avatarUrl: string | null };
export type GitHubProvider = {
  authorize(state: string, verifier: string): string;
  identity(code: string, verifier: string): Promise<GitHubIdentity>;
};

export function githubProvider(config: Config, request: typeof fetch = fetch): GitHubProvider {
  async function json(url: string, init: RequestInit) {
    const response = await request(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error('GitHub request failed');
    return response.json();
  }

  return {
    authorize(state, verifier) {
      const url = new URL('https://github.com/login/oauth/authorize');
      url.search = new URLSearchParams({
        client_id: config.githubClientId,
        redirect_uri: config.callbackUrl,
        scope: 'read:user user:email',
        state,
        code_challenge: createHash('sha256').update(verifier).digest('base64url'),
        code_challenge_method: 'S256',
      }).toString();
      return url.href;
    },
    async identity(code, verifier) {
      const exchange = z.object({ access_token: z.string().min(1) }).parse(await json('https://github.com/login/oauth/access_token', {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: new URLSearchParams({
          client_id: config.githubClientId,
          client_secret: config.githubClientSecret,
          code, code_verifier: verifier, redirect_uri: config.callbackUrl,
        }),
      }));
      const headers = { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + exchange.access_token };
      const [rawProfile, rawEmails] = await Promise.all([
        json('https://api.github.com/user', { headers }),
        json('https://api.github.com/user/emails', { headers }),
      ]);
      const profile = z.object({
        id: z.number().int().positive().max(2147483647),
        login: z.string().regex(/^[a-zA-Z0-9-]{1,39}$/),
        name: z.string().max(255).nullable(),
        avatar_url: z.string().url().nullable(),
      }).parse(rawProfile);
      const emails = z.array(z.object({ email: z.string().email(), primary: z.boolean(), verified: z.boolean() })).parse(rawEmails);
      const email = emails.find(item => item.primary && item.verified)?.email ?? 'github-' + profile.id + '@example.invalid';
      const avatarUrl = profile.avatar_url && new URL(profile.avatar_url).protocol === 'https:' ? profile.avatar_url : null;
      return { id: profile.id, login: profile.login, email, name: profile.name, avatarUrl };
    },
  };
}
