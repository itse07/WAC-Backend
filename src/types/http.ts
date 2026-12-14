import type { Types } from 'mongoose';
import type { output, ZodType } from 'zod';
import type { Actor } from './domain';

export interface AuthenticatedRequest {
  actor: Actor;
  sessionId: Types.ObjectId;
}

export type Body<S extends ZodType> = { body: output<S> };
export type Query<S extends ZodType> = { query: output<S> };
export type IdParams = { params: { id: Types.ObjectId } };
export type LinkParams = { params: { key: string } };
