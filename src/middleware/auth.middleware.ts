import type { RequestHandler } from 'express';
import type { Types } from 'mongoose';
import { authenticateToken } from '../services/auth';
import { allow } from '../services/common';
import type { Actor, Role } from '../types/domain';

declare global {
  namespace Express {
    interface Locals {
      actor: Actor;
      sessionId: Types.ObjectId;
    }
  }
}

export const authenticate: RequestHandler = async (req, res, next) => {
  const { account, sessionId } = await authenticateToken(req.get('Authorization'));
  res.locals.actor = account;
  res.locals.sessionId = sessionId;
  next();
};

export function authorize(roles: readonly Role[]): RequestHandler {
  return (_req, res, next) => {
    allow(res.locals.actor, roles);
    next();
  };
}
