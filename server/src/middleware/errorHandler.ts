import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';

export interface AppError extends Error {
  statusCode?: number;
  isOperational?: boolean;
}

export const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  if (res.headersSent) {
    res.destroy();
    return;
  }
  if (error instanceof ZodError) {
    return res.status(400).json({
      error: 'Validation Error',
      details: error.issues.map(issue => ({ field: issue.path.join('.'), code: issue.code })),
    });
  }
  if (error.isOperational && Number.isInteger(error.statusCode) && error.statusCode >= 400 && error.statusCode < 500) {
    return res.status(error.statusCode).json({ error: error.message });
  }
  if (error.code === 'P2002') return res.status(409).json({ error: 'Resource already exists' });
  if (error.code === 'P2025') return res.status(404).json({ error: 'Resource not found' });
  if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
  if (error.type === 'entity.too.large') return res.status(413).json({ error: 'Request too large' });

  console.error('SkillBridge request failed');
  return res.status(500).json({ error: 'Internal server error' });
};

export function createError(message: string, statusCode = 500): AppError {
  return Object.assign(new Error(message), { statusCode, isOperational: true });
}
