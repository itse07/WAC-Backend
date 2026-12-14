import { randomBytes } from 'node:crypto';
import type { ClientSession } from 'mongoose';
import { Account, Activity, Center, Funding, Project, Resource } from '../models';
import { transaction } from '../config/db';
import { requireThat } from '../errors/api-error';
import { activeCenter, audit, byId, identifier, matchingIds, paginate, projectIds, same, scopeCenter,
  search, validateCategories, verifyActive, type Id } from './common';
import type { Actor } from '../types/domain';
import type * as input from '../validators/input';
import type { Input } from '../validators/input';

const donorProjectView = 'projectCode title description centerId targetBeneficiaryCount proposedBudget currency startDate endDate status';
const activityView = '_id activityCode projectId title description activityType maximumBeneficiaries registrationStartDate registrationEndDate activityDate publicLinkKey status';
const operatingStatuses: readonly ProjectStatus[] = ['approved', 'active'];
const eligibilityStatuses: readonly ActivityStatus[] = ['scheduled', 'active'];
type ProjectStatus = typeof import('../types/domain').projectStatuses[number];
type ActivityStatus = typeof import('../types/domain').activityStatuses[number];

export function operating(status: ProjectStatus) {
  requireThat(operatingStatuses.includes(status), 409, 'The project must be approved or active.', 'PROJECT_NOT_OPERATING');
}

export async function lockProject(projectId: Id, session: ClientSession) {
  const project = await byId(Project, projectId, session);
  await Project.updateOne({ _id: projectId }, { $inc: { workflowVersion: 1 } }, { session, timestamps: false });
  return project;
}

function validateProjectDates(startDate: Date, endDate: Date) {
  requireThat(startDate <= endDate, 422, 'The project end date must be on or after its start date.', 'INVALID_DATE_RANGE');
}

export async function listProjects(actor: Actor, { centerId, status, statusGroup, ...query }: Input<typeof input.projectsQuery>) {
  let allowedIds: Id[] | undefined;
  const center = actor.role === 'donor' ? centerId : scopeCenter(actor, centerId);
  if (actor.role === 'donor') {
    allowedIds = (await Funding.find({ donorId: actor.donorId }).select('projectId').lean()).map(row => row.projectId);
  }
  const coordinatorIds = actor.role === 'manager' || actor.role === 'coordinator'
    ? await matchingIds(Account, ['fullName'], query.search, {
      centerId: center, role: 'coordinator', ...(actor.role === 'coordinator' && { _id: actor._id }),
    }) : [];
  const group: readonly ProjectStatus[] = statusGroup === 'spending' ? [...operatingStatuses, 'completed'] : operatingStatuses;
  const stage = statusGroup ? { $in: group.filter(item => !status || item === status) } : status;
  return paginate(Project, { ...(center && { centerId: center }), ...(stage && { status: stage }),
    ...(allowedIds && { _id: { $in: allowedIds } }),
    ...search(['title', 'projectCode'], query.search, [{ coordinatorId: { $in: coordinatorIds } }]) },
  query, actor.role === 'donor' ? donorProjectView : undefined);
}

export async function getProject(actor: Actor, id: Id) {
  if (actor.role === 'donor') {
    requireThat(await Funding.exists({ donorId: actor.donorId, projectId: id }), 403,
      'This project has not been forwarded to your organization.', 'FORBIDDEN');
    return Project.findById(id).select(donorProjectView);
  }
  const project = await byId(Project, id);
  scopeCenter(actor, project.centerId);
  const coordinatorName = actor.role === 'manager'
    ? (await Account.findOne({ _id: project.coordinatorId, centerId: project.centerId }).select('fullName').lean())?.fullName
    : same(actor._id, project.coordinatorId) ? actor.fullName : undefined;
  return { ...project.toObject(), coordinatorName };
}

export async function createProject(actor: Actor, data: Input<typeof input.projectInput>) {
  const centerId = scopeCenter(actor, data.centerId);
  requireThat(centerId, 422, 'Select a center.', 'CENTER_REQUIRED');
  const coordinatorId = actor.role === 'coordinator' ? actor._id : data.coordinatorId;
  requireThat(coordinatorId && (!data.coordinatorId || same(data.coordinatorId, coordinatorId)), 422,
    'Select the center coordinator.', 'INVALID_COORDINATOR');
  validateProjectDates(data.startDate, data.endDate);
  return transaction(async session => {
    await activeCenter(centerId, session);
    const coordinator = await byId(Account, coordinatorId, session);
    requireThat(coordinator.role === 'coordinator' && same(coordinator.centerId, centerId) && coordinator.isActive, 422,
      'The coordinator must be active and belong to the selected center.', 'INVALID_COORDINATOR');
    await validateCategories(data.targetCategoryIds, session);
    const project = await new Project({ ...data, centerId, coordinatorId, projectCode: identifier('PRJ') }).save({ session });
    await audit(session, actor, 'created', 'project', project, centerId);
    return project;
  });
}

export async function updateProject(actor: Actor, id: Id, data: Input<typeof input.projectUpdate>) {
  return transaction(async session => {
    const project = await byId(Project, id, session);
    scopeCenter(actor, project.centerId);
    requireThat(['draft', 'rejected'].includes(project.status), 409, 'Only draft or rejected projects can be edited.', 'INVALID_PROJECT_STATUS');
    if (data.targetCategoryIds) await validateCategories(data.targetCategoryIds, session);
    project.set(data);
    validateProjectDates(project.startDate, project.endDate);
    await project.save({ session });
    await audit(session, actor, 'updated', 'project', project, project.centerId);
    return project;
  });
}

const projectTransitions = {
  submit: { from: ['draft', 'rejected'], to: 'pending_approval' },
  approve: { from: ['pending_approval'], to: 'approved' },
  reject: { from: ['pending_approval'], to: 'rejected' },
  activate: { from: ['approved'], to: 'active' },
  complete: { from: ['active'], to: 'completed' },
  cancel: { from: ['draft', 'pending_approval', 'approved', 'rejected', 'active'], to: 'cancelled' },
} satisfies Record<string, { from: string[]; to: ProjectStatus }>;
export type ProjectAction = keyof typeof projectTransitions;

export async function changeProject(actor: Actor, id: Id, action: ProjectAction, reason?: string) {
  return transaction(async session => {
    const project = await byId(Project, id, session);
    scopeCenter(actor, project.centerId);
    const transition = projectTransitions[action];
    requireThat(transition.from.includes(project.status), 409, 'This project status change is unavailable.', 'INVALID_PROJECT_STATUS');
    if (action === 'submit') {
      await activeCenter(project.centerId, session);
      await validateCategories(project.targetCategoryIds, session);
      if (actor.role === 'coordinator') project.coordinatorId = actor._id;
      project.reviewedBy = undefined;
      project.reviewedAt = undefined;
      project.rejectionReason = undefined;
    }
    if (action === 'approve' || action === 'reject') {
      requireThat(!same(actor._id, project.coordinatorId), 403, 'A project author cannot review the project.', 'SELF_APPROVAL');
      if (action === 'approve') await activeCenter(project.centerId, session);
      project.reviewedBy = actor._id;
      project.reviewedAt = new Date();
      project.rejectionReason = reason;
    }
    if (action === 'complete') {
      requireThat(!await Activity.exists({ projectId: id, status: { $nin: ['completed', 'cancelled'] } }).session(session), 409,
        'Finish or cancel all project activities first.', 'UNFINISHED_ACTIVITIES');
    }
    if (action === 'cancel') {
      await Activity.updateMany({ projectId: id, status: { $nin: ['completed', 'cancelled'] } },
        { status: 'cancelled', enrollmentOpen: false }, { session });
    }
    project.status = transition.to;
    await project.save({ session });
    await audit(session, actor, action, 'project', project, project.centerId);
    return project;
  });
}

async function validateActivity(data: Input<typeof input.activityInput>, project: { startDate: Date; endDate: Date; currency: string },
  session: ClientSession) {
  requireThat(data.registrationStartDate <= data.registrationEndDate && data.registrationEndDate <= data.activityDate &&
    data.activityDate >= project.startDate && data.activityDate <= project.endDate, 422,
  'Registration dates must precede the activity, which must fall within the project dates.', 'INVALID_DATE_RANGE');

  if (data.activityType === 'employment') {
    requireThat(!data.resourceId && data.plannedQuantity === 0 && data.quantityPerBeneficiary === 0, 422,
      'Employment activities use no assistance resource or quantity.', 'INVALID_ACTIVITY_RESOURCE');
    return;
  }
  requireThat(data.resourceId && data.quantityPerBeneficiary > 0 &&
    BigInt(data.quantityPerBeneficiary) * BigInt(data.maximumBeneficiaries) <= BigInt(data.plannedQuantity), 422,
  'Provide a resource and enough planned quantity for the activity capacity.', 'INVALID_ACTIVITY_QUANTITY');
  const resource = await byId(Resource, data.resourceId, session);
  verifyActive(resource.isActive, 'Resource');
  requireThat(data.activityType === 'cash_assistance'
    ? resource.type === 'cash' && resource.currency === project.currency
    : resource.type === 'in_kind' && data.plannedQuantity % 100 === 0 && data.quantityPerBeneficiary % 100 === 0, 422,
  'The resource type, currency or unit does not match this activity.', 'INVALID_ACTIVITY_RESOURCE');
}

export async function listActivities(actor: Actor, {
  centerId, projectId, activityType, status, eligibility, registrationOpen, ...query
}: Input<typeof input.activitiesQuery>) {
  const beneficiary = actor.role === 'beneficiary';
  const registration = actor.role === 'registration_officer';
  if (beneficiary) {
    requireThat(!centerId && (!status || ['scheduled', 'active'].includes(status)), 403,
      'Only open activities are available from this account.', 'FORBIDDEN');
  }
  if (registration) {
    requireThat(!status || ['scheduled', 'active'].includes(status), 403,
      'Only scheduled and active activities are available to registration staff.', 'FORBIDDEN_FILTER');
  }
  const center = beneficiary ? undefined : scopeCenter(actor, centerId);
  const now = new Date();
  const activeCenters = beneficiary ? await Center.find({ isActive: true }).select('_id').lean() : [];
  const projects = beneficiary
    ? (await Project.find({ status: { $in: operatingStatuses }, centerId: { $in: activeCenters.map(item => item._id) } })
      .select('_id').lean()).map(item => item._id)
    : eligibility || registrationOpen
      ? (await Project.find({ centerId: center, status: { $in: operatingStatuses } }).select('_id').lean()).map(row => row._id)
      : center ? await projectIds(center) : undefined;
  if (projectId && center) scopeCenter(actor, (await byId(Project, projectId)).centerId);
  if ((beneficiary || eligibility || registrationOpen) && projectId && !projects?.some(id => same(id, projectId))) {
    return { items: [], pagination: { page: query.page, limit: query.limit, total: 0, totalPages: 0 } };
  }
  const projectMatches = await matchingIds(Project, ['title'], query.search, projects ? { _id: { $in: projects } } : {});
  const page = await paginate(Activity, {
    ...((beneficiary || registrationOpen) && {
      enrollmentOpen: true, registrationStartDate: { $lte: now }, registrationEndDate: { $gte: now },
      status: { $in: ['scheduled', 'active'] }, $expr: { $lt: ['$enrollmentCount', '$maximumBeneficiaries'] },
    }),
    ...(projectId ? { projectId } : projects ? { projectId: { $in: projects } } : {}),
    ...((registration || eligibility || registrationOpen) && { status: { $in: eligibilityStatuses.filter(item => !status || item === status) } }),
    ...(status && !registration && !eligibility && !registrationOpen && { status }), ...(activityType && { activityType }),
    ...search(['title', 'activityCode'], query.search, [{ projectId: { $in: projectMatches } }]),
  }, query, beneficiary ? activityView : registration ? activityView.replace(' publicLinkKey', ' enrollmentOpen enrollmentCount') : undefined);
  const titles = await Project.find({ _id: { $in: page.items.map(row => row.projectId) } }).select('title').lean();
  const titleById = new Map(titles.map(project => [String(project._id), project.title]));
  return { ...page, items: page.items.map(row => ({ ...row, projectTitle: titleById.get(String(row.projectId)) })) };
}

export function isOpen(activity: {
  enrollmentOpen: boolean; status: string; registrationStartDate: Date; registrationEndDate: Date;
  enrollmentCount: number; maximumBeneficiaries: number;
}, now: Date) {
  return activity.enrollmentOpen && ['scheduled', 'active'].includes(activity.status) &&
    activity.registrationStartDate <= now && activity.registrationEndDate >= now &&
    activity.enrollmentCount < activity.maximumBeneficiaries;
}

export async function getActivity(actor: Actor, id: Id) {
  const activity = await byId(Activity, id);
  const project = await byId(Project, activity.projectId);
  if (actor.role === 'beneficiary') {
    operating(project.status);
    await activeCenter(project.centerId);
    requireThat(isOpen(activity, new Date()), 404, 'This activity is unavailable for applications.', 'ACTIVITY_UNAVAILABLE');
    const visible = await Activity.findById(id).select(activityView).lean();
    return visible && { ...visible, projectTitle: project.title };
  }
  scopeCenter(actor, project.centerId);
  if (actor.role === 'registration_officer') {
    requireThat(['scheduled', 'active'].includes(activity.status), 403, 'This activity is outside registration scope.', 'FORBIDDEN');
    const visible = await Activity.findById(id).select(activityView.replace(' publicLinkKey', ' enrollmentOpen enrollmentCount')).lean();
    return visible && { ...visible, projectTitle: project.title };
  }
  if (actor.role === 'manager') {
    const visible = await Activity.findById(id).select(activityView.replace(' publicLinkKey', '')).lean();
    return visible && { ...visible, projectTitle: project.title };
  }
  return { ...activity.toObject(), projectTitle: project.title };
}

export async function getRegistrationLink(key: string) {
  const activity = await Activity.findOne({ publicLinkKey: key });
  requireThat(activity && isOpen(activity, new Date()), 404, 'This registration link is unavailable.', 'REGISTRATION_CLOSED');
  const project = await byId(Project, activity.projectId);
  operating(project.status);
  await activeCenter(project.centerId);
  return { activityId: activity._id, projectId: project._id, centerId: project.centerId, title: activity.title,
    description: activity.description, activityType: activity.activityType, registrationEndDate: activity.registrationEndDate,
    activityDate: activity.activityDate };
}

export async function createActivity(actor: Actor, data: Input<typeof input.activityInput>) {
  return transaction(async session => {
    const project = await lockProject(data.projectId, session);
    scopeCenter(actor, project.centerId);
    operating(project.status);
    await activeCenter(project.centerId, session);
    await validateActivity(data, project, session);
    const activity = await new Activity({ ...data, activityCode: identifier('ACT'),
      publicLinkKey: randomBytes(24).toString('base64url') }).save({ session });
    await audit(session, actor, 'created', 'activity', activity, project.centerId);
    return activity;
  });
}

export async function updateActivity(actor: Actor, id: Id, data: Input<typeof input.activityUpdate>) {
  return transaction(async session => {
    const activity = await byId(Activity, id, session);
    const project = await lockProject(activity.projectId, session);
    scopeCenter(actor, project.centerId);
    operating(project.status);
    requireThat(activity.status === 'draft' && activity.enrollmentCount === 0, 409,
      'Only draft activities without applications can be edited.', 'INVALID_ACTIVITY_STATUS');
    const merged = { ...activity.toObject(), ...data };
    await validateActivity(merged, project, session);
    activity.set(data);
    await activity.save({ session });
    await audit(session, actor, 'updated', 'activity', activity, project.centerId);
    return activity;
  });
}

const activityTransitions = {
  schedule: { from: ['draft'], to: 'scheduled' },
  activate: { from: ['scheduled'], to: 'active' },
  complete: { from: ['active'], to: 'completed' },
  cancel: { from: ['draft', 'scheduled', 'active'], to: 'cancelled' },
} satisfies Record<string, { from: string[]; to: ActivityStatus }>;
export type ActivityAction = keyof typeof activityTransitions;

export async function changeActivity(actor: Actor, id: Id, action: ActivityAction) {
  return transaction(async session => {
    const activity = await byId(Activity, id, session);
    const project = await lockProject(activity.projectId, session);
    scopeCenter(actor, project.centerId);
    operating(project.status);
    const transition = activityTransitions[action];
    requireThat(transition.from.includes(activity.status), 409, 'This activity status change is unavailable.', 'INVALID_ACTIVITY_STATUS');
    if (action === 'activate') requireThat(project.status === 'active', 409, 'Activate the project first.', 'PROJECT_NOT_ACTIVE');
    activity.status = transition.to;
    if (action === 'complete' || action === 'cancel') activity.enrollmentOpen = false;
    await activity.save({ session });
    await audit(session, actor, action, 'activity', activity, project.centerId);
    return activity;
  });
}

export async function setRegistrationLink(actor: Actor, id: Id, enrollmentOpen: boolean) {
  return transaction(async session => {
    const activity = await byId(Activity, id, session);
    const project = await lockProject(activity.projectId, session);
    scopeCenter(actor, project.centerId);
    operating(project.status);
    requireThat(['scheduled', 'active'].includes(activity.status), 409,
      'Only scheduled or active activities can change registration availability.', 'INVALID_ACTIVITY_STATUS');
    if (enrollmentOpen) requireThat(activity.registrationEndDate >= new Date(), 409,
      'The registration window has expired.', 'REGISTRATION_CLOSED');
    activity.enrollmentOpen = enrollmentOpen;
    await activity.save({ session });
    await audit(session, actor, enrollmentOpen ? 'opened_registration' : 'closed_registration', 'activity', activity, project.centerId);
    return { activityId: id, enrollmentOpen, publicLinkKey: activity.publicLinkKey,
      registrationPath: '/api/activities/registration/' + activity.publicLinkKey };
  });
}
