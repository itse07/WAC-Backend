import * as controller from '../controllers/reports.controller';
import * as v from '../validators/input';
import { id, type EndpointRegistrar } from './endpoint';

export function registerReportsRoutes(endpoint: EndpointRegistrar) {
  endpoint('get', '/reports/dashboard', 'dashboard:read', { query: v.dashboardQuery }, controller.dashboard);
  endpoint('get', '/reports/financial', 'report:read', { query: v.reportQuery }, controller.financialReport);

  endpoint('get', '/audit-events', 'audit:read', { query: v.auditQuery }, controller.listAudit);
  endpoint('get', '/audit-events/:id', 'audit:read', id, controller.getAudit);
}
