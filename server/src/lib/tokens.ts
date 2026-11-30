import { createHash, randomBytes, randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import type { Config } from '../config/env';

const issuer = 'skillbridge-api';
const audience = 'skillbridge-app';
const accessLifetime = 15 * 60;
const refreshLifetime = 7 * 24 * 60 * 60;

export function nonce() { return randomBytes(32).toString('base64url'); }
export function digest(value: string) { return createHash('sha256').update(value).digest('hex'); }

export function issueTokens(config: Config, userId: string, sessionId: string) {
  function sign(type: 'access' | 'refresh', secret: Buffer, lifetime: number) {
    return jwt.sign({ type, sid: sessionId }, secret, {
      algorithm: 'HS256', subject: userId, issuer, audience, expiresIn: lifetime, jwtid: randomUUID(),
    });
  }
  return {
    accessToken: sign('access', config.jwtKey, accessLifetime),
    refreshToken: sign('refresh', config.refreshKey, refreshLifetime),
    expiresAt: new Date(Date.now() + refreshLifetime * 1000),
  };
}

export function verifyToken(config: Config, token: string, type: 'access' | 'refresh') {
  if (token.length > 2048) return null;
  try {
    const claims = jwt.verify(token, type === 'access' ? config.jwtKey : config.refreshKey, {
      algorithms: ['HS256'], issuer, audience, maxAge: type === 'access' ? accessLifetime : refreshLifetime,
    });
    if (typeof claims !== 'object' || claims.type !== type || !claims.sub || typeof claims.sid !== 'string' ||
        !claims.sid || !claims.jti || typeof claims.exp !== 'number') return null;
    return { userId: claims.sub, sessionId: claims.sid };
  } catch {
    return null;
  }
}
