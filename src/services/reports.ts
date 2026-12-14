import {
  Account, Activity, AuditEvent, Balance, Beneficiary, Category, Center, Delivery, Employment, Enrollment, ExceptionReview,
  Expense, Funding, Project, Receipt, RegistrationPoint, Resource,
} from '../models';
import { decimal } from '../utils/money';
import type { Actor } from '../types/domain';
import type * as input from '../validators/input';
import type { Input } from '../validators/input';
import { byId, matchingIds, paginate, projectIds, scopeCenter, search, type Id } from './common';
import { businessDate } from './eligibility';

async function measurements(centerId?: Id, scopedProjects?: Id[]) {
  const projects = scopedProjects ?? await projectIds(centerId);
  const scope = { projectId: { $in: projects } };
  const [pledged, received, expenses, balances, resources, projectNames] = await Promise.all([
    Funding.aggregate([
      { $match: { ...scope, decision: { $in: ['pending', 'approved'] } } },
      { $group: { _id: { resourceId: '$resourceId', decision: '$decision' }, amount: { $sum: { $toDecimal: '$pledgedQuantity' } } } },
    ]),
    Receipt.aggregate([
      { $lookup: { from: Funding.collection.name, localField: 'fundingId', foreignField: '_id', as: 'funding' } },
      { $unwind: '$funding' }, { $match: { 'funding.projectId': { $in: projects } } },
      { $group: { _id: '$funding.resourceId', amount: { $sum: { $toDecimal: '$quantity' } } } },
    ]),
    Expense.aggregate([
      { $match: centerId ? { centerId } : {} },
      { $group: { _id: { currency: '$currency', scope: { $cond: [{ $ifNull: ['$projectId', false] }, 'project', 'center'] } },
        amount: { $sum: { $toDecimal: '$amount' } } } },
    ]),
    Balance.find(scope).lean(),
    Resource.find().select('name type unit currency').lean(),
    Project.find({ _id: { $in: projects } }).select('title').lean(),
  ]);
  const definitions = new Map(resources.map(resource => [String(resource._id), resource]));
  const names = new Map(projectNames.map(project => [String(project._id), project.title]));
  return {
    pledgedContributions: pledged.map(row => ({
      resource: definitions.get(String(row._id.resourceId)), decision: row._id.decision, quantity: decimal(String(row.amount)),
    })),
    receivedContributions: received.map(row => ({
      resource: definitions.get(String(row._id)), quantity: decimal(String(row.amount)),
    })),
    expenses: expenses.map(row => ({ ...row._id, amount: decimal(String(row.amount)) })),
    remainingResourceBalances: balances.map(row => ({ ...row, projectTitle: names.get(String(row.projectId)), resource: definitions.get(String(row.resourceId)) })),
  };
}

export async function financialReport(actor: Actor, centerId?: Id) {
  return measurements(scopeCenter(actor, centerId));
}

async function countEligible(filter: { registrationPointId?: { $in: Id[] } }, centers: Id[]) {
  if (!centers.length) return 0;
  const today = businessDate(new Date());
  const [count] = await Beneficiary.aggregate<{ total: number }>([
    { $match: { ...filter, isActive: true } },
    { $match: { $or: [{ latestDeliveryAt: { $exists: false } }, { $expr: {
      $lte: [
        { $dateToString: { format: '%Y-%m-%d', date: { $dateAdd: {
          startDate: { $dateFromString: { dateString: { $dateToString: {
            date: '$latestDeliveryAt', format: '%Y-%m-%d', timezone: 'Asia/Gaza',
          } } } }, unit: 'month', amount: 6,
        } } } },
        today,
      ],
    } }] } },
    { $lookup: { from: Employment.collection.name, localField: '_id', foreignField: 'beneficiaryId', as: 'employment',
      pipeline: [{ $match: { status: 'employed', employerCenterId: { $in: centers } } }, { $project: { employerCenterId: 1 } }] } },
    { $match: { $expr: { $not: [{ $setIsSubset: [centers, '$employment.employerCenterId'] }] } } },
    { $count: 'total' },
  ]);
  return count?.total ?? 0;
}

export async function dashboard(actor: Actor, centerId?: Id, overview = false) {
  const center = scopeCenter(actor, centerId);
  const centerFilter = center ? { centerId: center } : {};
  const projects = center || !overview ? projectIds(center) : Promise.resolve([]);
  const activities = (center
    ? projects.then(ids => Activity.find({ projectId: { $in: ids } }).select('_id').lean())
    : Activity.find().select('_id').lean().exec()).then(rows => rows.map(row => row._id));
  const registrations = center
    ? RegistrationPoint.find(centerFilter).select('_id').lean().then(points => ({ registrationPointId: { $in: points.map(point => point._id) } }))
    : Promise.resolve({});
  const enrollmentFilter = activities.then(ids => ({ activityId: { $in: ids } }));

  const summary = Promise.all([
    registrations.then(filter => Beneficiary.countDocuments(filter)),
    registrations.then(beneficiaryFilter => Beneficiary.aggregate([
      { $match: beneficiaryFilter }, { $unwind: '$categoryIds' }, { $group: { _id: '$categoryIds', total: { $sum: 1 } } },
      { $lookup: { from: Category.collection.name, localField: '_id', foreignField: '_id', as: 'category' } },
      { $unwind: '$category' }, { $project: { total: 1, nameEn: '$category.nameEn', nameAr: '$category.nameAr' } },
      { $sort: { nameEn: 1 } },
    ])),
    registrations.then(beneficiaryFilter => Beneficiary.aggregate([
      { $match: beneficiaryFilter },
      { $lookup: { from: RegistrationPoint.collection.name, localField: 'registrationPointId', foreignField: '_id', as: 'point' } },
      { $unwind: '$point' }, { $group: { _id: '$point.centerId', total: { $sum: 1 } } },
      { $lookup: { from: Center.collection.name, localField: '_id', foreignField: '_id', as: 'center' } },
      { $unwind: '$center' }, { $project: { total: 1, name: '$center.name', code: '$center.code' } },
      { $sort: { name: 1 } },
    ])),
    Project.countDocuments({ ...centerFilter, status: 'active' }),
    enrollmentFilter.then(filter => Enrollment.countDocuments({ ...filter, status: 'pending' })),
    Delivery.countDocuments(centerFilter),
    AuditEvent.find({ ...centerFilter, ...(actor.role === 'coordinator' && { actorId: actor._id }) })
      .sort({ createdAt: -1, _id: -1 }).limit(overview ? 6 : 12).lean(),
  ]).then(([totalRegisteredBeneficiaries, beneficiariesByCategory, beneficiariesByCenter,
    activeProjects, pendingEnrollments, completedDeliveries, recentActivity]) => ({
    totalRegisteredBeneficiaries, beneficiariesByCategory, beneficiariesByCenter,
    activeProjects, pendingEnrollments, completedDeliveries, recentActivity,
  }));

  // The workspace summary skips the full report's eligibility and financial calculations.
  if (overview) return summary;

  const [base, pendingProjectApprovals, activeActivities, approvedEnrollments, eligibleBeneficiaries,
    pendingExceptionRequests, employmentCounts, financial] = await Promise.all([
    summary,
    Project.countDocuments({ ...centerFilter, status: 'pending_approval' }),
    projects.then(ids => Activity.countDocuments({ projectId: { $in: ids }, status: 'active' })),
    enrollmentFilter.then(filter => Enrollment.countDocuments({ ...filter, status: 'approved' })),
    Promise.all([registrations, Center.find({ ...(center && { _id: center }), isActive: true }).select('_id').lean()])
      .then(([filter, centers]) => countEligible(filter, centers.map(record => record._id))),
    activities.then(ids => ExceptionReview.aggregate<{ total: number }>([
      { $match: { decision: 'pending' } },
      { $lookup: { from: Enrollment.collection.name, localField: 'enrollmentId', foreignField: '_id', as: 'enrollment' } },
      { $match: { 'enrollment.activityId': { $in: ids } } }, { $count: 'total' },
    ])),
    Employment.aggregate([
      { $match: center ? { employerCenterId: center } : {} }, { $group: { _id: '$status', total: { $sum: 1 } } },
    ]),
    actor.role === 'coordinator' ? Promise.resolve(undefined) : projects.then(ids => measurements(center, ids)),
  ]);
  return {
    ...base, pendingProjectApprovals, activeActivities, approvedEnrollments, eligibleBeneficiaries,
    pendingExceptionRequests: pendingExceptionRequests[0]?.total ?? 0,
    employmentStatistics: Object.fromEntries(['referred', 'employed', 'ended', 'rejected'].map(status =>
      [status, employmentCounts.find(item => item._id === status)?.total ?? 0])),
    ...(financial && { financial }),
  };
}

export async function listAudit({ centerId, entityType, entityId, ...query }: Input<typeof input.auditQuery>) {
  const actors = await matchingIds(Account, ['fullName'], query.search);
  const page = await paginate(AuditEvent, { ...(centerId && { centerId }), ...(entityType && { entityType }), ...(entityId && { entityId }),
    ...search(['action', 'description', 'entityType'], query.search, [{ actorId: { $in: actors } }]) }, query);
  const accounts = await Account.find({ _id: { $in: page.items.map(row => row.actorId) } }).select('fullName').lean();
  const names = new Map(accounts.map(row => [String(row._id), row.fullName]));
  return { ...page, items: page.items.map(row => ({ ...row, actorName: names.get(String(row.actorId)) })) };
}

export async function getAudit(id: Id) {
  const record = await byId(AuditEvent, id);
  const actor = await Account.findById(record.actorId).select('fullName').lean();
  return { ...record.toObject(), actorName: actor?.fullName };
}
