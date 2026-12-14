import * as centers from '../services/centers';
import type { AuthenticatedRequest, Body, IdParams, Query } from '../types/http';
import type * as v from '../validators/input';

export function listCenters({ actor, query }: AuthenticatedRequest & Query<typeof v.centersQuery>) {
  return centers.listCenters(actor, query);
}

export function createCenter({ actor, body }: AuthenticatedRequest & Body<typeof v.centerInput>) {
  return centers.createCenter(actor, body);
}

export function getCenter({ actor, params }: AuthenticatedRequest & IdParams) {
  return centers.getCenter(actor, params.id);
}

export function updateCenter({ actor, params, body }: AuthenticatedRequest & IdParams & Body<typeof v.centerUpdate>) {
  return centers.updateCenter(actor, params.id, body);
}

export function listPoints({ actor, query }: AuthenticatedRequest & Query<typeof v.pointsQuery>) {
  return centers.listPoints(actor, query);
}

export function createPoint({ actor, body }: AuthenticatedRequest & Body<typeof v.pointInput>) {
  return centers.createPoint(actor, body);
}

export function getPoint({ actor, params }: AuthenticatedRequest & IdParams) {
  return centers.getPoint(actor, params.id);
}

export function updatePoint({ actor, params, body }: AuthenticatedRequest & IdParams & Body<typeof v.pointUpdate>) {
  return centers.updatePoint(actor, params.id, body);
}
