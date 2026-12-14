import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import { ApiError, duplicateKey } from '../errors/api-error';
import { failure } from '../views/api.view';

export const handleError: ErrorRequestHandler = (error: unknown, _req, res, next) => {
  if (res.headersSent) return next(error);
  function send(status: number, message: string, code: string, details?: unknown) {
    res.status(status).json(failure(message, code, details));
  }

  if (error instanceof ApiError) {
    send(error.status, error.message, error.code);
    return;
  }
  if (error instanceof ZodError) {
    send(422, 'Check the supplied fields.', 'VALIDATION_ERROR',
      error.issues.map(issue => ({ field: issue.path.join('.'), message: issue.message })));
    return;
  }
  if (duplicateKey(error)) {
    const keys = Object.keys((error as { keyPattern?: object }).keyPattern ?? {});
    const fields: Record<string, [string, string]> = {
      nationalId: ['A beneficiary with that national ID already exists.', 'DUPLICATE_NATIONAL_ID'],
      email: ['That email address is already in use.', 'DUPLICATE_EMAIL'],
      'beneficiaryId,activityId': ['This beneficiary is already enrolled in the activity.', 'DUPLICATE_ENROLLMENT'],
      'projectId,donorId': ['This project already has an invitation for that donor.', 'DUPLICATE_FUNDING'],
      'centerId,role': ['There is already an active account for that leadership role.', 'CENTER_ROLE_OCCUPIED'],
      beneficiaryId: ['This beneficiary already has a login account.', 'BENEFICIARY_ACCOUNT_EXISTS'],
      donorId: ['This donor already has a login account.', 'DONOR_ACCOUNT_EXISTS'],
      referenceNumber: ['This reference number is already in use.', 'DUPLICATE_REFERENCE'],
    };
    const duplicate = fields[keys.join(',')] ?? (keys.includes('referenceNumber') ? fields.referenceNumber : undefined);
    send(409, duplicate?.[0] ?? 'A record with those details already exists.', duplicate?.[1] ?? 'DUPLICATE_RECORD');
    return;
  }
  const status = error && typeof error === 'object' && 'status' in error ? error.status : undefined;
  if (status === 400 || status === 413 || status === 415) {
    send(status, status === 413 ? 'Request body is too large.' : 'Invalid request encoding or JSON.', 'INVALID_REQUEST');
    return;
  }
  const name = error instanceof Error ? error.name : '';
  if (['MongoServerSelectionError', 'MongooseServerSelectionError', 'MongoNetworkError',
    'MongoNotConnectedError', 'MongoNetworkTimeoutError'].includes(name)) {
    send(503, 'Database unavailable.', 'DATABASE_UNAVAILABLE');
    return;
  }
  console.error('An API operation failed.', /^[A-Za-z0-9]{1,50}$/.test(name) ? name : '');
  send(500, 'The operation could not be completed.', 'INTERNAL_ERROR');
};
