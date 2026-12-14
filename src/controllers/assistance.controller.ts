import * as assistance from '../services/assistance';
import type { AuthenticatedRequest, Body, IdParams, Query } from '../types/http';
import type * as v from '../validators/input';

export function listEnrollments({ actor, query }: AuthenticatedRequest & Query<typeof v.enrollmentsQuery>) {
  return assistance.listEnrollments(actor, query);
}

export function staffEnrollment({ actor, body }: AuthenticatedRequest & Body<typeof v.staffEnrollment>) {
  return assistance.staffEnrollment(actor, body);
}

export function getEnrollment({ actor, params }: AuthenticatedRequest & IdParams) {
  return assistance.getEnrollment(actor, params.id);
}

export function approveEnrollment({ actor, params }: AuthenticatedRequest & IdParams) {
  return assistance.reviewEnrollment(actor, params.id, 'approved');
}

export function rejectEnrollment({ actor, params, body }: AuthenticatedRequest & IdParams & Body<typeof v.reason>) {
  return assistance.reviewEnrollment(actor, params.id, 'rejected', body.reason);
}

export function cancelEnrollment({ actor, params }: AuthenticatedRequest & IdParams) {
  return assistance.reviewEnrollment(actor, params.id, 'cancelled');
}

export function listExceptions({ actor, query }: AuthenticatedRequest & Query<typeof v.exceptionsQuery>) {
  return assistance.listExceptions(actor, query);
}

export function createException({ actor, body }: AuthenticatedRequest & Body<typeof v.exceptionInput>) {
  return assistance.createException(actor, body);
}

export function getException({ actor, params }: AuthenticatedRequest & IdParams) {
  return assistance.getException(actor, params.id);
}

export function decideException({ actor, params, body }: AuthenticatedRequest & IdParams & Body<typeof v.exceptionDecision>) {
  return assistance.decideException(actor, params.id, body);
}

export function listDeliveries({ actor, query }: AuthenticatedRequest & Query<typeof v.deliveriesQuery>) {
  return assistance.listDeliveries(actor, query);
}

export function recordDelivery({ actor, body }: AuthenticatedRequest & Body<typeof v.deliveryInput>) {
  return assistance.recordDelivery(actor, body);
}

export function getDelivery({ actor, params }: AuthenticatedRequest & IdParams) {
  return assistance.getDelivery(actor, params.id);
}

export function listEmployment({ actor, query }: AuthenticatedRequest & Query<typeof v.employmentQuery>) {
  return assistance.listEmployment(actor, query);
}

export function createEmployment({ actor, body }: AuthenticatedRequest & Body<typeof v.employmentInput>) {
  return assistance.createEmployment(actor, body);
}

export function getEmployment({ actor, params }: AuthenticatedRequest & IdParams) {
  return assistance.getEmployment(actor, params.id);
}

export function updateEmployment({ actor, params, body }: AuthenticatedRequest & IdParams & Body<typeof v.employmentUpdate>) {
  return assistance.updateEmployment(actor, params.id, body.status);
}
