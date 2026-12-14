import type { ClientSession } from 'mongoose';
import { Activity, Beneficiary, Delivery, Employment, Enrollment, ExceptionReview, Project, RegistrationPoint, Resource } from '../models';
import { transaction } from '../config/db';
import { requireThat } from '../errors/api-error';
import type { Actor } from '../types/domain';
import type * as input from '../validators/input';
import type { Input } from '../validators/input';
import { activeCenter, activityContext, activityIds, allow, audit, byId, matchingIds, owner, paginate, same,
  scopeCenter, search, type Id } from './common';
import { EligibilityService, lockBeneficiary } from './eligibility';
import { checkReplay, debit, idempotent, requestHash, reserveOutflow } from './finance';
import { isOpen, lockProject, operating } from './projects';

type EnrollmentChannel = typeof import('../types/domain').channels[number];

async function enrollmentContext(id: Id, session?: ClientSession) {
  const enrollment = await byId(Enrollment, id, session);
  return { enrollment, ...await activityContext(enrollment.activityId, session) };
}

function viewScope(actor: Actor, beneficiaryId: Id, centerId: Id) {
  if (actor.role === 'beneficiary') owner(actor.beneficiaryId, beneficiaryId);
  else scopeCenter(actor, centerId);
}

function listOwnership(actor: Actor, centerId?: Id, beneficiaryId?: Id) {
  if (actor.role !== 'beneficiary') return { centerId: scopeCenter(actor, centerId), beneficiaryId };
  requireThat(!centerId && actor.beneficiaryId, 403, 'This filter is outside your account scope.', 'FORBIDDEN');
  if (beneficiaryId) owner(actor.beneficiaryId, beneficiaryId);
  return { beneficiaryId: actor.beneficiaryId };
}

function peopleMatches(actor: Actor, value?: string) {
  return actor.role === 'beneficiary' ? [] : matchingIds(Beneficiary, ['fullName', 'beneficiaryCode'], value);
}

async function peopleLabels(rows: { beneficiaryId: Id }[], actor: Actor) {
  const people = actor.role === 'beneficiary' || !rows.length ? [] : await Beneficiary.find({
    _id: { $in: rows.map(row => row.beneficiaryId) },
  }).select('fullName beneficiaryCode').lean();
  return new Map(people.map(row => [String(row._id), row]));
}

export async function listEnrollments(actor: Actor, {
  centerId, beneficiaryId, activityId, status, channel, ...query
}: Input<typeof input.enrollmentsQuery>) {
  const scope = listOwnership(actor, centerId, beneficiaryId);
  if (activityId && actor.role !== 'beneficiary') scopeCenter(actor, (await activityContext(activityId)).project.centerId);
  const activities = scope.centerId && !activityId ? await activityIds(scope.centerId) : undefined;
  const [activityMatches, beneficiaryMatches] = await Promise.all([
    matchingIds(Activity, ['title'], query.search, activities ? { _id: { $in: activities } } : {}),
    peopleMatches(actor, query.search),
  ]);
  const page = await paginate(Enrollment, {
    ...(scope.beneficiaryId && { beneficiaryId: scope.beneficiaryId }),
    ...(activityId ? { activityId } : activities ? { activityId: { $in: activities } } : {}),
    ...(status && { status }), ...(channel && { channel }), ...search(['rejectionReason'], query.search,
      [{ activityId: { $in: activityMatches } }, { beneficiaryId: { $in: beneficiaryMatches } }]),
  }, query);
  const activitiesById = new Map((await Activity.find({ _id: { $in: page.items.map(row => row.activityId) } })
    .select('title').lean()).map(row => [String(row._id), row.title]));
  const peopleById = await peopleLabels(page.items, actor);
  return { ...page, items: page.items.map(row => ({
    ...enrollmentView(row), activityTitle: activitiesById.get(String(row.activityId)),
    beneficiaryName: peopleById.get(String(row.beneficiaryId))?.fullName,
    beneficiaryCode: peopleById.get(String(row.beneficiaryId))?.beneficiaryCode,
  })) };
}

function enrollmentView(row: {
  _id: Id; beneficiaryId: Id; activityId: Id; channel: string; status: string;
  submittedAt: Date; reviewedAt?: Date | null; rejectionReason?: string | null;
}) {
  const { _id, beneficiaryId, activityId, channel, status, submittedAt, reviewedAt, rejectionReason } = row;
  return { _id, beneficiaryId, activityId, channel, status, submittedAt, reviewedAt, rejectionReason };
}

export async function getEnrollment(actor: Actor, id: Id) {
  const { enrollment, activity, project } = await enrollmentContext(id);
  viewScope(actor, enrollment.beneficiaryId, project.centerId);
  const base = { ...enrollmentView(enrollment), activityTitle: activity.title };
  if (actor.role === 'registration_officer' || actor.role === 'manager') {
    const beneficiary = await Beneficiary.findById(enrollment.beneficiaryId).select('fullName').lean();
    return { ...base, beneficiaryName: beneficiary?.fullName };
  }
  const [beneficiary, review, delivery, employment] = await Promise.all([
    byId(Beneficiary, enrollment.beneficiaryId),
    ExceptionReview.findOne({ enrollmentId: id }).select('decision').sort({ requestedAt: -1, _id: -1 }).lean(),
    Delivery.exists({ enrollmentId: id }),
    Employment.exists({ enrollmentId: id }),
  ]);
  const eligibility = await EligibilityService.verify(beneficiary, project, activity.activityType, new Date());
  const detail = { ...base, eligibility, exceptionStatus: review?.decision ?? null,
    fulfilled: Boolean(delivery || employment), deliveryId: delivery?._id, employmentId: employment?._id };
  if (actor.role === 'beneficiary') return detail;
  return { ...detail, beneficiaryName: beneficiary.fullName, beneficiaryCode: beneficiary.beneficiaryCode, activityType: activity.activityType,
    activityStatus: activity.status, projectStatus: project.status, quantityPerBeneficiary: activity.quantityPerBeneficiary };
}

export async function onlineEnrollment(actor: Actor, key: string) {
  allow(actor, ['beneficiary']);
  requireThat(actor.beneficiaryId, 403, 'A beneficiary account is required.', 'FORBIDDEN');
  const activity = await Activity.findOne({ publicLinkKey: key }).select('_id');
  requireThat(activity, 404, 'This registration link is unavailable.', 'REGISTRATION_CLOSED');
  return enroll(actor, { beneficiaryId: actor.beneficiaryId }, activity._id, 'online');
}

export async function staffEnrollment(actor: Actor, data: Input<typeof input.staffEnrollment>) {
  allow(actor, data.channel === 'in_person' ? ['registration_officer'] : ['coordinator']);
  return enroll(actor, data, data.activityId, data.channel);
}

async function enroll(actor: Actor, identity: { beneficiaryId?: Id; nationalId?: string }, activityId: Id, channel: EnrollmentChannel) {
  return transaction(async session => {
    const activity = await byId(Activity, activityId, session);
    const project = await lockProject(activity.projectId, session);
    if (channel !== 'online') scopeCenter(actor, project.centerId);
    operating(project.status);
    await activeCenter(project.centerId, session);
    // Cross-center in-person enrollment must resolve an exact identity, not a guessed record ID.
    const beneficiary = identity.beneficiaryId
      ? await byId(Beneficiary, identity.beneficiaryId, session)
      : await Beneficiary.findOne({ nationalId: identity.nationalId }).session(session);
    requireThat(beneficiary, 404, 'No beneficiary matches this national ID.', 'IDENTITY_NOT_FOUND');
    if (channel !== 'online' && identity.beneficiaryId) {
      const home = await byId(RegistrationPoint, beneficiary.registrationPointId, session);
      scopeCenter(actor, home.centerId);
    }
    const beneficiaryId = beneficiary._id;
    const duplicate = await Enrollment.exists({ beneficiaryId, activityId }).session(session);
    requireThat(!duplicate, 409, 'This beneficiary is already enrolled in the activity.', 'DUPLICATE_ENROLLMENT');
    const now = new Date();
    requireThat(isOpen(activity, now), 409, 'Registration is closed or the activity is full.', 'REGISTRATION_CLOSED');
    const eligibility = await EligibilityService.verify(beneficiary, project, activity.activityType, now, session);
    requireThat(eligibility.eligible || (channel !== 'online' && eligibility.exceptionRequired), 409, eligibility.reason,
      eligibility.exceptionRequired ? 'EXCEPTION_REQUIRED' : 'NOT_ELIGIBLE');
    const claimed = await Activity.updateOne({
      _id: activityId, enrollmentOpen: true, status: { $in: ['scheduled', 'active'] },
      registrationStartDate: { $lte: now }, registrationEndDate: { $gte: now },
      enrollmentCount: { $lt: activity.maximumBeneficiaries },
    }, { $inc: { enrollmentCount: 1 } }, { session });
    requireThat(claimed.matchedCount === 1, 409, 'Registration is closed or the activity is full.', 'REGISTRATION_CLOSED');
    const enrollment = await new Enrollment({ beneficiaryId, activityId, enteredBy: actor._id, channel, submittedAt: now }).save({ session });
    await audit(session, actor, 'submitted', 'enrollment', enrollment, project.centerId);
    return { enrollment: enrollmentView(enrollment), eligibility };
  });
}

async function requiredException(enrollmentId: Id, eligible: boolean, exceptionRequired: boolean, reason: string, session: ClientSession) {
  if (eligible) return undefined;
  requireThat(exceptionRequired, 409, reason, 'NOT_ELIGIBLE');
  const exception = await ExceptionReview.findOne({ enrollmentId, decision: 'approved' }).session(session);
  requireThat(exception, 409, reason + '. An approved humanitarian exception is required.', 'EXCEPTION_REQUIRED');
  return exception._id;
}

export async function reviewEnrollment(actor: Actor, id: Id, action: 'approved' | 'rejected' | 'cancelled', reason?: string) {
  return transaction(async session => {
    const { enrollment, activity, project } = await enrollmentContext(id, session);
    await lockProject(project._id, session);
    viewScope(actor, enrollment.beneficiaryId, project.centerId);
    if (action === 'cancelled') {
      requireThat(['pending', 'approved'].includes(enrollment.status), 409, 'This application can no longer be cancelled.', 'INVALID_ENROLLMENT_STATUS');
      requireThat(!await Delivery.exists({ enrollmentId: id }).session(session) && !await Employment.exists({ enrollmentId: id }).session(session),
        409, 'This application already has an assistance or employment record.', 'APPLICATION_FULFILLED');
    } else {
      operating(project.status);
      requireThat(enrollment.status === 'pending' && ['scheduled', 'active'].includes(activity.status), 409,
        'Only pending applications for scheduled or active activities can be reviewed.', 'INVALID_ENROLLMENT_STATUS');
    }
    if (action === 'approved') {
      const beneficiary = await lockBeneficiary(enrollment.beneficiaryId, session);
      const status = await EligibilityService.verify(beneficiary, project, activity.activityType, new Date(), session);
      await requiredException(id, status.eligible, status.exceptionRequired, status.reason, session);
    } else {
      await Activity.updateOne({ _id: activity._id, enrollmentCount: { $gt: 0 } }, { $inc: { enrollmentCount: -1 } }, { session });
    }
    enrollment.set({ status: action, reviewedAt: new Date(), reviewedBy: actor._id, rejectionReason: reason });
    await enrollment.save({ session });
    await audit(session, actor, action, 'enrollment', enrollment, project.centerId);
    return enrollment;
  });
}

export async function listExceptions(actor: Actor, { centerId, enrollmentId, decision, ...query }: Input<typeof input.exceptionsQuery>) {
  const center = scopeCenter(actor, centerId);
  if (enrollmentId) scopeCenter(actor, (await enrollmentContext(enrollmentId)).project.centerId);
  const enrollments = !enrollmentId && center
    ? await Enrollment.find({ activityId: { $in: await activityIds(center) } }).select('_id').lean()
    : undefined;
  const page = await paginate(ExceptionReview, {
    ...(enrollmentId ? { enrollmentId } : enrollments ? { enrollmentId: { $in: enrollments.map(row => row._id) } } : {}),
    ...(decision && { decision }), ...search(['reason', 'decisionNotes'], query.search),
  }, query);
  const applications = await Enrollment.find({ _id: { $in: page.items.map(row => row.enrollmentId) } }).select('activityId beneficiaryId').lean();
  const [titles, people] = await Promise.all([
    Activity.find({ _id: { $in: applications.map(row => row.activityId) } }).select('title').lean(),
    peopleLabels(applications, actor),
  ]);
  const activitiesById = new Map(titles.map(row => [String(row._id), row.title]));
  const labels = new Map(applications.map(row => [String(row._id), [
    activitiesById.get(String(row.activityId)), people.get(String(row.beneficiaryId))?.beneficiaryCode,
  ].filter(Boolean).join(' · ')]));
  return { ...page, items: page.items.map(row => ({ ...row, enrollmentLabel: labels.get(String(row.enrollmentId)) })) };
}

export async function getException(actor: Actor, id: Id) {
  const exception = await byId(ExceptionReview, id);
  const { enrollment, project, activity } = await enrollmentContext(exception.enrollmentId);
  scopeCenter(actor, project.centerId);
  const people = await peopleLabels([enrollment], actor);
  return { ...exception.toObject(), enrollmentLabel: [activity.title, people.get(String(enrollment.beneficiaryId))?.beneficiaryCode].filter(Boolean).join(' · ') };
}

export async function createException(actor: Actor, data: Input<typeof input.exceptionInput>) {
  return transaction(async session => {
    const { enrollment, activity, project } = await enrollmentContext(data.enrollmentId, session);
    scopeCenter(actor, project.centerId);
    await lockProject(project._id, session);
    operating(project.status);
    requireThat(['pending', 'approved'].includes(enrollment.status) && ['scheduled', 'active'].includes(activity.status) &&
      !await Delivery.exists({ enrollmentId: enrollment._id }).session(session), 409,
    'The application is not open for exception review.', 'INVALID_ENROLLMENT_STATUS');
    const beneficiary = await lockBeneficiary(enrollment.beneficiaryId, session);
    const status = await EligibilityService.verify(beneficiary, project, activity.activityType, new Date(), session);
    requireThat(status.exceptionRequired, 409, 'There is no restriction eligible for humanitarian review.', 'EXCEPTION_NOT_APPLICABLE');
    const existing = await ExceptionReview.exists({ enrollmentId: enrollment._id, decision: { $in: ['pending', 'approved'] } }).session(session);
    requireThat(!existing, 409, 'An open or approved exception already exists.', 'EXCEPTION_EXISTS');
    const review = await new ExceptionReview({ ...data, requestedBy: actor._id, requestedAt: new Date() }).save({ session });
    await audit(session, actor, 'requested', 'exception', review, project.centerId);
    return review;
  });
}

export async function decideException(actor: Actor, id: Id, data: Input<typeof input.exceptionDecision>) {
  return transaction(async session => {
    const review = await byId(ExceptionReview, id, session);
    const { enrollment, activity, project } = await enrollmentContext(review.enrollmentId, session);
    scopeCenter(actor, project.centerId);
    await lockProject(project._id, session);
    requireThat(!same(actor._id, review.requestedBy), 403, 'The requester cannot decide this exception.', 'SELF_APPROVAL');
    requireThat(review.decision === 'pending', 409, 'This exception already has a decision.', 'EXCEPTION_ALREADY_DECIDED');
    if (data.decision === 'approved') {
      operating(project.status);
      requireThat(['pending', 'approved'].includes(enrollment.status) && ['scheduled', 'active'].includes(activity.status),
        409, 'The application is not open for exception review.', 'INVALID_ENROLLMENT_STATUS');
    }
    review.set({ ...data, decidedAt: new Date(), decidedBy: actor._id });
    await review.save({ session });
    await audit(session, actor, data.decision, 'exception', review, project.centerId);
    return review;
  });
}

export async function listDeliveries(actor: Actor, {
  centerId, beneficiaryId, projectId, activityId, ...query
}: Input<typeof input.deliveriesQuery>) {
  const scope = listOwnership(actor, centerId, beneficiaryId);
  if (actor.role !== 'beneficiary') {
    if (activityId) scopeCenter(actor, (await activityContext(activityId)).project.centerId);
    if (projectId) scopeCenter(actor, (await byId(Project, projectId)).centerId);
  }
  const [activityMatches, beneficiaryMatches] = await Promise.all([
    matchingIds(Activity, ['title'], query.search),
    peopleMatches(actor, query.search),
  ]);
  const page = await paginate(Delivery, {
    ...(scope.centerId && { centerId: scope.centerId }), ...(scope.beneficiaryId && { beneficiaryId: scope.beneficiaryId }),
    ...(projectId && { projectId }), ...(activityId && { activityId }), ...search(['referenceNumber'], query.search,
      [{ activityId: { $in: activityMatches } }, { beneficiaryId: { $in: beneficiaryMatches } }]),
  }, query);
  return { ...page, items: await describeDeliveries(page.items, actor) };
}

async function describeDeliveries<T extends { resourceId: Id; activityId: Id; beneficiaryId: Id }>(rows: T[], actor: Actor) {
  const [resources, activities, people] = await Promise.all([
    Resource.find({ _id: { $in: rows.map(row => row.resourceId) } }).select('name unit currency').lean(),
    Activity.find({ _id: { $in: rows.map(row => row.activityId) } }).select('title').lean(),
    peopleLabels(rows, actor),
  ]);
  const units = new Map(resources.map(resource => [String(resource._id), resource]));
  const titles = new Map(activities.map(activity => [String(activity._id), activity.title]));
  return rows.map(row => ({ ...row, resource: units.get(String(row.resourceId)), activityTitle: titles.get(String(row.activityId)),
    beneficiaryName: people.get(String(row.beneficiaryId))?.fullName }));
}

export async function getDelivery(actor: Actor, id: Id) {
  const delivery = await byId(Delivery, id);
  viewScope(actor, delivery.beneficiaryId, delivery.centerId);
  return (await describeDeliveries([delivery.toObject()], actor))[0];
}

export async function recordDelivery(actor: Actor, data: Input<typeof input.deliveryInput>, clock = () => new Date()) {
  const fingerprint = requestHash(data);
  return idempotent(async session => {
    const { enrollment, activity, project } = await enrollmentContext(data.enrollmentId, session);
    scopeCenter(actor, project.centerId);
    const existing = await Delivery.findOne({ enrollmentId: enrollment._id }).select('+requestHash').session(session);
    if (existing) {
      requireThat(existing.referenceNumber === data.referenceNumber, 409, 'This enrollment has already received assistance.', 'DUPLICATE_DELIVERY');
      checkReplay(existing.requestHash, fingerprint);
      return existing;
    }
    await lockProject(project._id, session);
    await activeCenter(project.centerId, session);
    requireThat(project.status === 'active' && activity.status === 'active'
      && enrollment.status === 'approved' && activity.activityType !== 'employment' && activity.resourceId,
    409, 'An approved enrollment in an active assistance activity is required.', 'DELIVERY_NOT_ALLOWED');
    requireThat(data.quantity <= activity.quantityPerBeneficiary &&
      (activity.activityType !== 'in_kind_assistance' || data.quantity % 100 === 0), 422,
    'The quantity exceeds the per-beneficiary allocation or uses an invalid unit.', 'INVALID_DELIVERY_QUANTITY');

    // Every delivery and employment transition writes the same beneficiary document before checking eligibility.
    const beneficiary = await lockBeneficiary(enrollment.beneficiaryId, session);
    const deliveredAt = clock();
    requireThat(!beneficiary.latestDeliveryAt || beneficiary.latestDeliveryAt <= deliveredAt, 409,
      'The delivery date precedes existing delivery history.', 'INVALID_DELIVERY_DATE');
    const status = await EligibilityService.verify(beneficiary, project, activity.activityType, deliveredAt, session);
    const exceptionReviewId = await requiredException(enrollment._id, status.eligible, status.exceptionRequired, status.reason, session);
    await reserveOutflow(project.centerId, data.referenceNumber, 'delivery', session);
    await debit(project._id, activity.resourceId, data.quantity, 'totalDelivered', session);
    const delivery = await new Delivery({
      ...data, beneficiaryId: beneficiary._id, activityId: activity._id, projectId: project._id,
      centerId: project.centerId, resourceId: activity.resourceId, deliveredAt,
      deliveredBy: actor._id, exceptionReviewId, requestHash: fingerprint,
    }).save({ session });
    beneficiary.latestDeliveryAt = deliveredAt;
    await beneficiary.save({ session });
    await audit(session, actor, 'delivered', 'assistance', delivery, project.centerId);
    return delivery;
  });
}

export async function listEmployment(actor: Actor, { centerId, beneficiaryId, status, ...query }: Input<typeof input.employmentQuery>) {
  const scope = listOwnership(actor, centerId, beneficiaryId);
  const beneficiaryMatches = await peopleMatches(actor, query.search);
  const page = await paginate(Employment, { ...(scope.centerId && { employerCenterId: scope.centerId }),
    ...(scope.beneficiaryId && { beneficiaryId: scope.beneficiaryId }),
    ...(status && { status }), ...search(['position'], query.search, [{ beneficiaryId: { $in: beneficiaryMatches } }]) }, query);
  const people = await peopleLabels(page.items, actor);
  return { ...page, items: page.items.map(row => ({ ...row, beneficiaryName: people.get(String(row.beneficiaryId))?.fullName })) };
}

export async function getEmployment(actor: Actor, id: Id) {
  const record = await byId(Employment, id);
  viewScope(actor, record.beneficiaryId, record.employerCenterId);
  const people = await peopleLabels([record], actor);
  return { ...record.toObject(), beneficiaryName: people.get(String(record.beneficiaryId))?.fullName };
}

export async function createEmployment(actor: Actor, data: Input<typeof input.employmentInput>) {
  return transaction(async session => {
    const { enrollment, activity, project } = await enrollmentContext(data.enrollmentId, session);
    scopeCenter(actor, project.centerId);
    await lockProject(project._id, session);
    requireThat(project.status === 'active' && activity.status === 'active' &&
      activity.activityType === 'employment' && enrollment.status === 'approved', 409,
    'An approved enrollment in an active employment activity is required.', 'INVALID_EMPLOYMENT_ENROLLMENT');
    const beneficiary = await byId(Beneficiary, enrollment.beneficiaryId, session);
    requireThat(beneficiary.isActive, 409, 'The beneficiary is inactive.', 'INACTIVE_RECORD');
    const record = await new Employment({
      ...data, beneficiaryId: enrollment.beneficiaryId, employerCenterId: project.centerId, referredAt: new Date(),
    }).save({ session });
    await audit(session, actor, 'referred', 'employment', record, project.centerId);
    return record;
  });
}

export async function updateEmployment(actor: Actor, id: Id, status: Input<typeof input.employmentUpdate>['status']) {
  return transaction(async session => {
    const record = await byId(Employment, id, session);
    scopeCenter(actor, record.employerCenterId);
    const beneficiary = await lockBeneficiary(record.beneficiaryId, session);
    const valid = (record.status === 'referred' && ['employed', 'rejected'].includes(status))
      || (record.status === 'employed' && status === 'ended');
    requireThat(valid, 409, 'This employment status change is unavailable.', 'INVALID_EMPLOYMENT_STATUS');
    if (status === 'employed') {
      requireThat(beneficiary.isActive, 409, 'The beneficiary is inactive.', 'INACTIVE_RECORD');
      record.startedAt = new Date();
    }
    if (status === 'ended') record.endedAt = new Date();
    record.status = status;
    await record.save({ session });
    await audit(session, actor, status, 'employment', record, record.employerCenterId);
    return record;
  });
}
