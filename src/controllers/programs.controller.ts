import * as projects from '../services/projects';
import * as assistance from '../services/assistance';
import * as funds from '../services/finance';
import type { AuthenticatedRequest, Body, IdParams, LinkParams, Query } from '../types/http';
import type * as v from '../validators/input';

export function listProjects({ actor, query }: AuthenticatedRequest & Query<typeof v.projectsQuery>) {
  return projects.listProjects(actor, query);
}

export function createProject({ actor, body }: AuthenticatedRequest & Body<typeof v.projectInput>) {
  return projects.createProject(actor, body);
}

export function getProject({ actor, params }: AuthenticatedRequest & IdParams) {
  return projects.getProject(actor, params.id);
}

export function updateProject({ actor, params, body }: AuthenticatedRequest & IdParams & Body<typeof v.projectUpdate>) {
  return projects.updateProject(actor, params.id, body);
}

export function projectTransition(action: projects.ProjectAction) {
  return ({ actor, params }: AuthenticatedRequest & IdParams) => projects.changeProject(actor, params.id, action);
}

export function rejectProject({ actor, params, body }: AuthenticatedRequest & IdParams & Body<typeof v.reason>) {
  return projects.changeProject(actor, params.id, 'reject', body.reason);
}

export function forward({ actor, params, body }: AuthenticatedRequest & IdParams & Body<typeof v.fundingInput>) {
  return funds.forward(actor, params.id, body);
}

export function listBalances({ actor, params, query }: AuthenticatedRequest & IdParams & Query<typeof v.balancesQuery>) {
  return funds.listBalances(actor, params.id, query);
}

export function getRegistrationLink({ params }: LinkParams) {
  return projects.getRegistrationLink(params.key);
}

export function onlineEnrollment({ actor, params }: AuthenticatedRequest & LinkParams) {
  return assistance.onlineEnrollment(actor, params.key);
}

export function listActivities({ actor, query }: AuthenticatedRequest & Query<typeof v.activitiesQuery>) {
  return projects.listActivities(actor, query);
}

export function createActivity({ actor, body }: AuthenticatedRequest & Body<typeof v.activityInput>) {
  return projects.createActivity(actor, body);
}

export function getActivity({ actor, params }: AuthenticatedRequest & IdParams) {
  return projects.getActivity(actor, params.id);
}

export function updateActivity({ actor, params, body }: AuthenticatedRequest & IdParams & Body<typeof v.activityUpdate>) {
  return projects.updateActivity(actor, params.id, body);
}

export function setRegistrationLink({ actor, params, body }: AuthenticatedRequest & IdParams & Body<typeof v.linkState>) {
  return projects.setRegistrationLink(actor, params.id, body.enrollmentOpen);
}

export function activityTransition(action: projects.ActivityAction) {
  return ({ actor, params }: AuthenticatedRequest & IdParams) => projects.changeActivity(actor, params.id, action);
}
