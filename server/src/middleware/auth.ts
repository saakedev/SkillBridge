import type { RequestHandler } from 'express';
import type { Config } from '../config/env';
import { prisma } from '../lib/prisma';
import { verifyToken } from '../lib/tokens';

export const authenticateJWT: RequestHandler = async (req, res, next) => {
  const authorization = req.get('Authorization')?.match(/^Bearer ([A-Za-z0-9._-]+)$/i);
  const claims = authorization && verifyToken(req.app.locals.config as Config, authorization[1], 'access');
  if (!claims) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  try {
    const session = await prisma.userSession.findFirst({
      where: { id: claims.sessionId, userId: claims.userId, expiresAt: { gt: new Date() } },
      include: { user: { include: { profile: true } } },
    });
    if (!session) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    req.user = session.user;
    res.locals.sessionId = session.id;
    next();
  } catch (error) {
    next(error);
  }
};
