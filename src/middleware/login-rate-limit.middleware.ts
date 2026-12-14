import type { RequestHandler } from 'express';
import { requireThat } from '../errors/api-error';
import { checkLoginLimit } from '../services/auth';

export const loginLimiter: RequestHandler = async (req, res, next) => {
  const limit = await checkLoginLimit(req.ip ?? req.socket.remoteAddress ?? 'unknown');
  if (!limit.allowed) res.set('Retry-After', String(limit.retryAfter));
  requireThat(limit.allowed, 429, 'Too many sign-in attempts. Try again later.', 'LOGIN_RATE_LIMIT');
  next();
};
