import type { RequestHandler } from 'express';
import { pingDatabase } from '../config/db';
import { ApiError } from '../errors/api-error';
import { failure } from '../views/api.view';

export const health: RequestHandler = async (_req, res) => {
  try {
    await pingDatabase();
    res.json({ success: true, message: 'WAC Backend is running', database: 'connected' });
  } catch (error) {
    const code = error instanceof ApiError ? error.code : 'DATABASE_UNAVAILABLE';
    res.status(503).json({ ...failure('Database unavailable.', code), database: 'unavailable' });
  }
};
