import * as reports from '../services/reports';
import type { AuthenticatedRequest, IdParams, Query } from '../types/http';
import type * as v from '../validators/input';

export function dashboard({ actor, query }: AuthenticatedRequest & Query<typeof v.dashboardQuery>) {
  return reports.dashboard(actor, query.centerId, query.view === 'overview');
}

export function financialReport({ actor, query }: AuthenticatedRequest & Query<typeof v.reportQuery>) {
  return reports.financialReport(actor, query.centerId);
}

export function listAudit({ query }: Query<typeof v.auditQuery>) {
  return reports.listAudit(query);
}

export function getAudit({ params }: IdParams) {
  return reports.getAudit(params.id);
}
