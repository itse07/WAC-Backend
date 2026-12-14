import * as controller from '../controllers/centers.controller';
import * as v from '../validators/input';
import { created, id, type EndpointRegistrar } from './endpoint';

export function registerCentersRoutes(endpoint: EndpointRegistrar) {
  endpoint('get', '/centers', 'centers:read', { query: v.centersQuery }, controller.listCenters);
  endpoint('post', '/centers', 'centers:create', { body: v.centerInput, ...created }, controller.createCenter);
  endpoint('get', '/centers/:id', 'centers:read', id, controller.getCenter);
  endpoint('patch', '/centers/:id', 'centers:edit', { ...id, body: v.centerUpdate }, controller.updateCenter);

  endpoint('get', '/registration-points', 'points:read', { query: v.pointsQuery }, controller.listPoints);
  endpoint('post', '/registration-points', 'points:manage', { body: v.pointInput, ...created }, controller.createPoint);
  endpoint('get', '/registration-points/:id', 'points:read', id, controller.getPoint);
  endpoint('patch', '/registration-points/:id', 'points:manage', { ...id, body: v.pointUpdate }, controller.updatePoint);
}
