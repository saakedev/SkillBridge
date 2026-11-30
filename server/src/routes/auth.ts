import { Router, type CookieOptions, type Request } from 'express';
import rateLimit from 'express-rate-limit';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { type Config } from '../config/env';
import { prisma } from '../lib/prisma';
import { type GitHubProvider } from '../lib/github';
import { digest, issueTokens, nonce, verifyToken } from '../lib/tokens';
import { authenticateJWT } from '../middleware/auth';

const stateLifetime = 10 * 60 * 1000;
const grantLifetime = 60 * 1000;
const nonceFormat = /^[a-zA-Z0-9_-]{43}$/;
const refreshBody = z.object({ refreshToken: z.string().min(1).max(2048) }).strict();

function readCookie(req: Request, name: string) {
  const prefix = name + '=';
  const matches = (req.get('Cookie') ?? '').split(';').map(value => value.trim()).filter(value => value.startsWith(prefix));
  const value = matches.length === 1 ? matches[0].slice(prefix.length) : '';
  return nonceFormat.test(value) ? value : null;
}

function verifier(state: string, browserNonce: string) {
  return digest('skillbridge-pkce:' + state + ':' + browserNonce);
}

export function authRoutes(config: Config, github: GitHubProvider) {
  const router = Router();
  const prefix = config.secureCookies ? '__Host-' : '';
  const stateCookie = prefix + 'skillbridge-oauth';
  const grantCookie = prefix + 'skillbridge-exchange';
  const cookie: CookieOptions = { httpOnly: true, secure: config.secureCookies, sameSite: 'lax', path: '/' };
  const oauthLimiter = rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false });
  const callback = new URL('/auth/callback', config.frontendOrigin).href;
  const callbackError = new URL('/auth/error?message=authentication_failed', config.frontendOrigin).href;

  router.use((_req, res, next) => {
    res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
    next();
  });

  router.get('/github', oauthLimiter, async (_req, res, next) => {
    try {
      const state = nonce();
      const browserNonce = nonce();
      const now = new Date();
      await prisma.$transaction([
        prisma.oAuthState.deleteMany({ where: { expiresAt: { lte: now } } }),
        prisma.oAuthGrant.deleteMany({ where: { expiresAt: { lte: now } } }),
        prisma.oAuthState.create({
          data: { stateHash: digest(state), browserHash: digest(browserNonce), expiresAt: new Date(now.getTime() + stateLifetime) },
        }),
      ]);
      res.clearCookie(grantCookie, cookie);
      res.cookie(stateCookie, browserNonce, { ...cookie, maxAge: stateLifetime });
      res.redirect(302, github.authorize(state, verifier(state, browserNonce)));
    } catch (error) {
      next(error);
    }
  });

  router.get('/github/callback', oauthLimiter, async (req, res) => {
    const browserNonce = readCookie(req, stateCookie);
    const { state, code, error } = req.query;
    const validState = typeof state === 'string' && nonceFormat.test(state);
    if (!browserNonce || !validState) {
      res.redirect(303, callbackError);
      return;
    }
    try {
      const { count } = await prisma.oAuthState.deleteMany({
        where: { stateHash: digest(state), browserHash: digest(browserNonce), expiresAt: { gt: new Date() } },
      });
      if (count !== 1) {
        res.redirect(303, callbackError);
        return;
      }
      res.clearCookie(stateCookie, cookie);
      if (error || typeof code !== 'string' || !/^[a-zA-Z0-9_-]{1,512}$/.test(code)) {
        res.redirect(303, callbackError);
        return;
      }

      const identity = await github.identity(code, verifier(state, browserNonce));
      const grant = nonce();
      await prisma.$transaction(async tx => {
        const data = { username: identity.login, email: identity.email, name: identity.name, avatarUrl: identity.avatarUrl };
        const user = await tx.user.upsert({ where: { githubId: identity.id }, create: { githubId: identity.id, ...data }, update: data });
        await tx.userProfile.upsert({
          where: { userId: user.id },
          create: { userId: user.id, experienceLevel: 'intermediate', careerGoals: [] },
          update: {},
        });
        await tx.oAuthGrant.create({ data: { grantHash: digest(grant), userId: user.id, expiresAt: new Date(Date.now() + grantLifetime) } });
      });
      res.cookie(grantCookie, grant, { ...cookie, maxAge: grantLifetime });
      res.redirect(303, callback);
    } catch {
      console.error('SkillBridge GitHub sign-in failed');
      res.redirect(303, callbackError);
    }
  });

  router.post('/exchange', oauthLimiter, async (req, res, next) => {
    if (req.get('Origin') !== config.frontendOrigin) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    const grant = readCookie(req, grantCookie);
    if (!grant) {
      res.status(401).json({ error: 'Invalid sign-in grant' });
      return;
    }
    try {
      const result = await prisma.$transaction(async tx => {
        const grantHash = digest(grant);
        const row = await tx.oAuthGrant.findUnique({ where: { grantHash }, include: { user: true } });
        if (!row) return null;
        const { count } = await tx.oAuthGrant.deleteMany({ where: { grantHash, expiresAt: { gt: new Date() } } });
        if (count !== 1) return null;
        const id = randomUUID();
        const tokens = issueTokens(config, row.userId, id);
        await tx.userSession.create({
          data: { id, userId: row.userId, refreshTokenHash: digest(tokens.refreshToken), expiresAt: tokens.expiresAt },
        });
        return { accessToken: tokens.accessToken, refreshToken: tokens.refreshToken, user: row.user };
      });
      res.clearCookie(grantCookie, cookie);
      if (!result) {
        res.status(401).json({ error: 'Invalid sign-in grant' });
        return;
      }
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  router.post('/refresh', oauthLimiter, async (req, res, next) => {
    const parsed = refreshBody.safeParse(req.body);
    const previous = parsed.success ? parsed.data.refreshToken : '';
    const claims = verifyToken(config, previous, 'refresh');
    if (!claims) {
      res.status(401).json({ error: 'Invalid refresh token' });
      return;
    }
    try {
      const result = await prisma.$transaction(async tx => {
        const tokens = issueTokens(config, claims.userId, claims.sessionId);
        const { count } = await tx.userSession.updateMany({
          where: { id: claims.sessionId, userId: claims.userId, refreshTokenHash: digest(previous), expiresAt: { gt: new Date() } },
          data: { refreshTokenHash: digest(tokens.refreshToken), expiresAt: tokens.expiresAt },
        });
        if (count !== 1) return null;
        const user = await tx.user.findUniqueOrThrow({ where: { id: claims.userId } });
        return { accessToken: tokens.accessToken, refreshToken: tokens.refreshToken, user };
      });
      if (!result) {
        res.status(401).json({ error: 'Invalid refresh token' });
        return;
      }
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  router.get('/me', authenticateJWT, async (req, res, next) => {
    try {
      const user = await prisma.user.findUniqueOrThrow({
        where: { id: req.user!.id },
        include: { profile: true, skills: { orderBy: { proficiencyLevel: 'desc' } } },
      });
      const { id, username, email, avatarUrl, name, profile, skills, createdAt } = user;
      res.json({ id, username, email, avatarUrl, name, profile, skills, createdAt });
    } catch (error) {
      next(error);
    }
  });

  router.post('/logout', authenticateJWT, async (req, res, next) => {
    try {
      const body = z.object({ refreshToken: z.string().min(1).max(2048).optional() }).strict().parse(req.body ?? {});
      await prisma.userSession.deleteMany({
        where: {
          userId: req.user!.id,
          ...(body.refreshToken ? { id: res.locals.sessionId } : {}),
        },
      });
      res.json({ message: 'Logged out successfully' });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
