import * as controller from '../controllers/programs.controller';
import * as v from '../validators/input';
import { created, id, type EndpointRegistrar } from './endpoint';

export function registerProgramsRoutes(endpoint: EndpointRegistrar) {
  endpoint('get', '/projects', 'projects:read', { query: v.projectsQuery }, controller.listProjects);
  endpoint('post', '/projects', 'projects:manage', { body: v.projectInput, ...created }, controller.createProject);
  endpoint('get', '/projects/:id', 'projects:read', id, controller.getProject);
  endpoint('patch', '/projects/:id', 'projects:manage', { ...id, body: v.projectUpdate }, controller.updateProject);
  for (const action of ['submit', 'approve', 'activate', 'complete', 'cancel'] as const) {
    endpoint('post', '/projects/:id/' + action, ['approve', 'cancel'].includes(action) ? 'projects:review' : 'projects:manage',
      { ...id, body: v.noBody }, controller.projectTransition(action));
  }
  endpoint('post', '/projects/:id/reject', 'projects:review', { ...id, body: v.reason }, controller.rejectProject);
  endpoint('post', '/projects/:id/forward', 'funding:forward', { ...id, body: v.fundingInput, ...created }, controller.forward);
  endpoint('get', '/projects/:id/balances', 'projects:balances', { ...id, query: v.balancesQuery }, controller.listBalances);

  endpoint('get', '/activities/registration/:key', 'public', { params: v.linkParam }, controller.getRegistrationLink);
  endpoint('post', '/activities/registration/:key/enroll', 'enrollments:online', { params: v.linkParam, body: v.noBody, ...created },
    controller.onlineEnrollment);
  endpoint('get', '/activities', 'activities:read', { query: v.activitiesQuery }, controller.listActivities);
  endpoint('post', '/activities', 'activities:manage', { body: v.activityInput, ...created }, controller.createActivity);
  endpoint('get', '/activities/:id', 'activities:view', id, controller.getActivity);
  endpoint('patch', '/activities/:id', 'activities:manage', { ...id, body: v.activityUpdate }, controller.updateActivity);
  endpoint('patch', '/activities/:id/registration', 'activities:manage', { ...id, body: v.linkState },
    controller.setRegistrationLink);
  for (const action of ['schedule', 'activate', 'complete', 'cancel'] as const) {
    endpoint('post', '/activities/:id/' + action, 'activities:manage', { ...id, body: v.noBody },
      controller.activityTransition(action));
  }
}
