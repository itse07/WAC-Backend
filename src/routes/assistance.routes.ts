import * as controller from '../controllers/assistance.controller';
import * as v from '../validators/input';
import { created, id, type EndpointRegistrar } from './endpoint';

export function registerAssistanceRoutes(endpoint: EndpointRegistrar) {
  endpoint('get', '/enrollments', 'enrollments:read', { query: v.enrollmentsQuery }, controller.listEnrollments);
  endpoint('post', '/enrollments', 'enrollments:create', { body: v.staffEnrollment, ...created }, controller.staffEnrollment);
  endpoint('get', '/enrollments/:id', 'enrollments:read', id, controller.getEnrollment);
  endpoint('post', '/enrollments/:id/approve', 'enrollments:review', { ...id, body: v.noBody }, controller.approveEnrollment);
  endpoint('post', '/enrollments/:id/reject', 'enrollments:review', { ...id, body: v.reason }, controller.rejectEnrollment);
  endpoint('post', '/enrollments/:id/cancel', 'enrollments:cancel', { ...id, body: v.noBody }, controller.cancelEnrollment);

  endpoint('get', '/exceptions', 'exceptions:read', { query: v.exceptionsQuery }, controller.listExceptions);
  endpoint('post', '/exceptions', 'exceptions:create', { body: v.exceptionInput, ...created }, controller.createException);
  endpoint('get', '/exceptions/:id', 'exceptions:read', id, controller.getException);
  endpoint('post', '/exceptions/:id/decision', 'exceptions:decide', { ...id, body: v.exceptionDecision }, controller.decideException);

  endpoint('get', '/deliveries', 'deliveries:read', { query: v.deliveriesQuery }, controller.listDeliveries);
  endpoint('post', '/deliveries', 'deliveries:record', { body: v.deliveryInput, ...created }, controller.recordDelivery);
  endpoint('get', '/deliveries/:id', 'deliveries:read', id, controller.getDelivery);

  endpoint('get', '/employment', 'employment:read', { query: v.employmentQuery }, controller.listEmployment);
  endpoint('post', '/employment', 'employment:manage', { body: v.employmentInput, ...created }, controller.createEmployment);
  endpoint('get', '/employment/:id', 'employment:read', id, controller.getEmployment);
  endpoint('patch', '/employment/:id', 'employment:manage', { ...id, body: v.employmentUpdate }, controller.updateEmployment);
}
