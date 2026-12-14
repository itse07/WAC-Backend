import { createHash } from 'node:crypto';
import type { ClientSession } from 'mongoose';
import { Activity, Balance, Donor, Expense, FinancialRequest, Funding, OutflowReference, Project, Receipt, Resource } from '../models';
import { transaction } from '../config/db';
import { duplicateKey, requireThat } from '../errors/api-error';
import { amountLimit } from '../utils/money';
import type { Actor } from '../types/domain';
import type * as input from '../validators/input';
import type { Input } from '../validators/input';
import { activeCenter, activityContext, activityIds, audit, byId, matchingIds, owner, paginate, projectIds,
  same, scopeCenter, search, verifyActive, type Id } from './common';
import { lockProject, operating } from './projects';

export const requestHash = (data: object) => createHash('sha256').update(JSON.stringify(data)).digest('hex');

export function checkReplay(savedHash: string, currentHash: string) {
  requireThat(savedHash === currentHash, 409, 'The reference number was already used for a different submission.', 'IDEMPOTENCY_CONFLICT');
}

export async function idempotent<T>(work: (session: ClientSession) => Promise<T>) {
  try {
    return await transaction(work);
  } catch (error) {
    if (!duplicateKey(error)) throw error;
    // A concurrent transaction may have committed the same reference or created the first balance.
    return transaction(work);
  }
}

export function checkUnit(type: string, amount: number) {
  requireThat(type === 'cash' || amount % 100 === 0, 422, 'In-kind quantities must use whole units.', 'INVALID_QUANTITY');
}

export async function reserveOutflow(centerId: Id, referenceNumber: string, kind: 'expense' | 'delivery', session: ClientSession) {
  const recorded = await OutflowReference.exists({ centerId, referenceNumber }).session(session);
  requireThat(!recorded, 409, 'This reference is already recorded as a center outflow.', 'DUPLICATE_REFERENCE');
  await new OutflowReference({ centerId, referenceNumber, kind }).save({ session });
}

export async function debit(projectId: Id, resourceId: Id, amount: number, field: 'totalDelivered' | 'totalExpenses',
  session: ClientSession) {
  const changed = await Balance.updateOne({ projectId, resourceId, availableQuantity: { $gte: amount } },
    { $inc: { availableQuantity: -amount, [field]: amount } }, { session });
  requireThat(changed.matchedCount === 1, 409, 'Actual receipts do not cover this transaction.', 'INSUFFICIENT_BALANCE');
}

async function fundingMatches(value?: string, projects?: Id[], donorId?: Id) {
  return Promise.all([
    matchingIds(Project, ['title'], value, projects ? { _id: { $in: projects } } : {}),
    matchingIds(Donor, ['organizationName'], value, donorId ? { _id: donorId } : {}),
  ]);
}

export async function listFunding(actor: Actor, { centerId, projectId, donorId, resourceId, decision, ...query }: Input<typeof input.fundingQuery>) {
  let center: Id | undefined;
  if (actor.role === 'donor') {
    if (donorId) owner(actor.donorId, donorId);
    donorId = actor.donorId ?? undefined;
    center = centerId;
  } else {
    center = scopeCenter(actor, centerId);
    if (projectId) scopeCenter(actor, (await byId(Project, projectId)).centerId);
  }
  const projects = center ? await projectIds(center) : undefined;
  const [matchingProjects, matchingDonors] = await fundingMatches(query.search, projects, donorId);
  const page = await paginate(Funding, {
    ...(projects && { projectId: { $in: projects } }), ...(projectId && { $and: [{ projectId }] }),
    ...(donorId && { donorId }), ...(resourceId && { resourceId }), ...(decision && { decision }),
    ...search(['notes'], query.search, [{ projectId: { $in: matchingProjects } }, { donorId: { $in: matchingDonors } }]),
  }, query);
  const context = await fundingLabels(page.items);
  return { ...page, items: page.items.map(row => ({ ...row, ...context(row) })) };
}

async function fundingLabels(rows: { projectId: Id; donorId: Id; resourceId: Id }[]) {
  const [projects, donors, resources] = await Promise.all([
    Project.find({ _id: { $in: rows.map(row => row.projectId) } }).select('title status').lean(),
    Donor.find({ _id: { $in: rows.map(row => row.donorId) } }).select('organizationName').lean(),
    Resource.find({ _id: { $in: rows.map(row => row.resourceId) } }).select('name currency unit').lean(),
  ]);
  const projectMap = new Map(projects.map(row => [String(row._id), row]));
  const donorMap = new Map(donors.map(row => [String(row._id), row.organizationName]));
  const resourceMap = new Map(resources.map(row => [String(row._id), row]));
  return (row: typeof rows[number]) => {
    const project = projectMap.get(String(row.projectId));
    return { projectTitle: project?.title, projectStatus: project?.status,
      donorName: donorMap.get(String(row.donorId)), resource: resourceMap.get(String(row.resourceId)) };
  };
}

async function viewFunding(actor: Actor, fundingId: Id, session?: ClientSession) {
  const funding = await byId(Funding, fundingId, session);
  if (actor.role === 'donor') owner(actor.donorId, funding.donorId);
  const project = await byId(Project, funding.projectId, session);
  if (actor.role !== 'donor') scopeCenter(actor, project.centerId);
  return { funding, project };
}

export async function getFunding(actor: Actor, id: Id) {
  const { funding } = await viewFunding(actor, id);
  const labels = await fundingLabels([funding]);
  return { ...funding.toObject(), ...labels(funding) };
}

export async function forward(actor: Actor, projectId: Id, data: Input<typeof input.fundingInput>) {
  return transaction(async session => {
    const project = await lockProject(projectId, session);
    scopeCenter(actor, project.centerId);
    requireThat(project.status === 'approved', 409, 'Forward the project while it is approved.', 'PROJECT_NOT_APPROVED');
    verifyActive((await byId(Donor, data.donorId, session)).isActive, 'Donor');
    const resource = await byId(Resource, data.resourceId, session);
    verifyActive(resource.isActive, 'Resource');
    checkUnit(resource.type, data.pledgedQuantity);
    const funding = await new Funding({ ...data, projectId, forwardedAt: new Date() }).save({ session });
    await audit(session, actor, 'forwarded', 'funding', funding, project.centerId);
    return funding;
  });
}

export async function decideFunding(actor: Actor, id: Id, data: Input<typeof input.fundingDecision>) {
  return transaction(async session => {
    const { funding, project } = await viewFunding(actor, id, session);
    await lockProject(project._id, session);
    operating(project.status);
    requireThat(funding.decision === 'pending', 409, 'This invitation already has a decision.', 'FUNDING_ALREADY_DECIDED');
    funding.set({ decision: data.decision, decisionAt: new Date(), ...(data.notes && { notes: data.notes }) });
    await funding.save({ session });
    await audit(session, actor, data.decision, 'funding', funding, project.centerId);
    return funding;
  });
}

export async function listReceipts(actor: Actor, { centerId, fundingId, projectId, ...query }: Input<typeof input.receiptsQuery>) {
  if (fundingId) await viewFunding(actor, fundingId);
  const center = actor.role === 'donor' ? centerId : scopeCenter(actor, centerId);
  if (projectId && actor.role !== 'donor') scopeCenter(actor, (await byId(Project, projectId)).centerId);
  const projects = center ? await projectIds(center) : undefined;
  const filter = {
    ...(actor.role === 'donor' && { donorId: actor.donorId }), ...(projectId && { projectId }),
    ...(projects && { $and: [{ projectId: { $in: projects } }] }), ...(fundingId && { _id: fundingId }),
  };
  const funding = await Funding.find(filter).select('projectId donorId resourceId').lean();
  const [matchingProjects, matchingDonors] = await fundingMatches(query.search, projects, actor.donorId ?? undefined);
  const projectMatches = new Set(matchingProjects.map(String));
  const donorMatches = new Set(matchingDonors.map(String));
  const matchingFunding = funding.filter(row => projectMatches.has(String(row.projectId)) || donorMatches.has(String(row.donorId)));
  const page = await paginate(Receipt, { fundingId: { $in: funding.map(record => record._id) },
    ...search(['referenceNumber'], query.search, [{ fundingId: { $in: matchingFunding.map(row => row._id) } }]) }, query);
  const references = new Map(funding.map(record => [String(record._id), record]));
  const labels = await fundingLabels(page.items.flatMap(row => references.get(String(row.fundingId)) ?? []));
  return { ...page, items: page.items.map(row => {
    const commitment = references.get(String(row.fundingId));
    return { ...row, ...(commitment && labels(commitment)) };
  }) };
}

export async function getReceipt(actor: Actor, id: Id) {
  const receipt = await byId(Receipt, id);
  const { funding } = await viewFunding(actor, receipt.fundingId);
  const labels = await fundingLabels([funding]);
  return { ...receipt.toObject(), ...labels(funding) };
}

export async function recordReceipt(actor: Actor, data: Input<typeof input.receiptInput>) {
  const fingerprint = requestHash(data);
  const receivedAt = data.receivedAt ?? new Date();
  return idempotent(async session => {
    const { funding, project } = await viewFunding(actor, data.fundingId, session);
    const existing = await Receipt.findOne({ fundingId: funding._id, referenceNumber: data.referenceNumber })
      .select('+requestHash').session(session);
    if (existing) {
      checkReplay(existing.requestHash, fingerprint);
      return existing;
    }
    requireThat(funding.decision === 'approved', 409, 'Only approved commitments can receive resources.', 'FUNDING_NOT_APPROVED');
    requireThat(receivedAt <= new Date(), 422, 'The receipt date cannot be in the future.', 'INVALID_RECEIPT_DATE');
    const resource = await byId(Resource, funding.resourceId, session);
    checkUnit(resource.type, data.quantity);
    const fundingUpdate = await Funding.updateOne({
      _id: funding._id, decision: 'approved', receivedQuantity: { $lte: funding.pledgedQuantity - data.quantity },
    }, { $inc: { receivedQuantity: data.quantity } }, { session });
    requireThat(fundingUpdate.matchedCount === 1, 409, 'This receipt would exceed the pledged quantity.', 'PLEDGE_EXCEEDED');

    const balanceKey = { projectId: project._id, resourceId: resource._id };
    const balance = await Balance.findOne(balanceKey).session(session);
    requireThat((balance?.totalReceived ?? 0) <= amountLimit - data.quantity, 409,
      'This resource balance exceeds the supported range.', 'BALANCE_LIMIT');
    await Balance.updateOne(balanceKey, { $inc: { availableQuantity: data.quantity, totalReceived: data.quantity } },
      { session, upsert: true });
    const receipt = await new Receipt({ ...data, receivedAt, requestHash: fingerprint, recordedBy: actor._id }).save({ session });
    await audit(session, actor, 'recorded', 'receipt', receipt, project.centerId);
    return receipt;
  });
}

export async function listFinancial(actor: Actor, { centerId, activityId, projectId, status, ...query }: Input<typeof input.financialQuery>) {
  if (actor.role === 'accountant') {
    requireThat(!status || status === 'approved', 403, 'Only approved financial requests are available.', 'FORBIDDEN_FILTER');
    status = 'approved';
  }
  const center = scopeCenter(actor, centerId);
  if (activityId) scopeCenter(actor, (await activityContext(activityId)).project.centerId);
  if (projectId) scopeCenter(actor, (await byId(Project, projectId)).centerId);
  const activities = projectId ? (await Activity.find({ projectId }).select('_id').lean()).map(row => row._id)
    : !activityId && center ? await activityIds(center) : undefined;
  const selected = activityId && (!activities || activities.some(id => same(id, activityId)))
    ? activityId : activities ? { $in: activityId ? [] : activities } : undefined;
  const matches = await matchingIds(Activity, ['title'], query.search, activities ? { _id: { $in: activities } } : {});
  const page = await paginate(FinancialRequest, {
    ...(selected && { activityId: selected }),
    ...(status && { status }), ...search(['purpose', 'currency'], query.search, [{ activityId: { $in: matches } }]),
  }, query);
  const references = await Activity.find({ _id: { $in: page.items.map(row => row.activityId) } })
    .select('title projectId').lean();
  const activityMap = new Map(references.map(row => [String(row._id), row]));
  return { ...page, items: page.items.map(row => {
    const activity = activityMap.get(String(row.activityId));
    return { ...row, activityTitle: activity?.title, projectId: activity?.projectId };
  }) };
}

export async function getFinancial(actor: Actor, id: Id) {
  const request = await byId(FinancialRequest, id);
  const { activity, project } = await activityContext(request.activityId);
  scopeCenter(actor, project.centerId);
  requireThat(actor.role !== 'accountant' || request.status === 'approved', 403,
    'Only approved financial requests are available.', 'FORBIDDEN');
  return { ...request.toObject(), activityTitle: activity.title, projectId: project._id, projectTitle: project.title, activityStatus: activity.status };
}

export async function createFinancial(actor: Actor, data: Input<typeof input.financialInput>) {
  return transaction(async session => {
    const { activity } = await activityContext(data.activityId, session);
    const project = await lockProject(activity.projectId, session);
    scopeCenter(actor, project.centerId);
    operating(project.status);
    requireThat(['scheduled', 'active'].includes(activity.status), 409, 'Schedule the activity before requesting money.', 'INVALID_ACTIVITY_STATUS');
    requireThat(data.currency === project.currency && data.amount <= activity.allocatedBudget, 422,
      'The amount must fit the allocated budget and match the project currency.', 'INVALID_FINANCIAL_REQUEST');
    const request = await new FinancialRequest({ ...data, requestedBy: actor._id, requestDate: new Date() }).save({ session });
    await audit(session, actor, 'requested', 'financial_request', request, project.centerId);
    return request;
  });
}

export async function decideFinancial(actor: Actor, id: Id, approved: boolean, reason?: string) {
  return transaction(async session => {
    const request = await byId(FinancialRequest, id, session);
    const { activity } = await activityContext(request.activityId, session);
    const project = await lockProject(activity.projectId, session);
    scopeCenter(actor, project.centerId);
    operating(project.status);
    requireThat(request.status === 'pending', 409, 'Only pending financial requests can be reviewed.', 'INVALID_REQUEST_STATUS');
    requireThat(!same(request.requestedBy, actor._id), 403, 'The requester cannot review this request.', 'SELF_APPROVAL');
    if (approved) {
      requireThat(['scheduled', 'active'].includes(activity.status), 409, 'The activity can no longer be funded.', 'INVALID_ACTIVITY_STATUS');
      const alreadyApproved = await FinancialRequest.find({ activityId: request.activityId, status: 'approved' })
        .select('amount').session(session).lean();
      const total = alreadyApproved.reduce((sum, record) => sum + BigInt(record.amount), BigInt(request.amount));
      requireThat(total <= BigInt(activity.allocatedBudget), 409, 'Approval would exceed the allocated activity budget.', 'BUDGET_EXCEEDED');
    }
    request.set({ status: approved ? 'approved' : 'rejected', reviewedBy: actor._id,
      reviewedAt: new Date(), rejectionReason: reason });
    await request.save({ session });
    await audit(session, actor, request.status, 'financial_request', request, project.centerId);
    return request;
  });
}

export async function listExpenses(actor: Actor, { centerId, projectId, currency, ...query }: Input<typeof input.expensesQuery>) {
  const center = scopeCenter(actor, centerId);
  if (projectId) scopeCenter(actor, (await byId(Project, projectId)).centerId);
  const matches = await matchingIds(Project, ['title'], query.search, { centerId: center });
  return paginate(Expense, { ...(center && { centerId: center }), ...(projectId && { projectId }),
    ...(currency && { currency }), ...search(['purpose', 'referenceNumber'], query.search, [{ projectId: { $in: matches } }]) }, query);
}

export async function getExpense(actor: Actor, id: Id) {
  const expense = await byId(Expense, id);
  scopeCenter(actor, expense.centerId);
  return expense;
}

export async function recordExpense(actor: Actor, data: Input<typeof input.expenseInput>) {
  const expenseDate = data.expenseDate ?? new Date();
  return idempotent(async session => {
    const project = data.projectId ? await byId(Project, data.projectId, session) : undefined;
    const centerId = scopeCenter(actor, data.centerId ?? project?.centerId);
    requireThat(centerId && (!project || same(centerId, project.centerId)), 422,
      'Select the correct center for the expense.', 'INVALID_EXPENSE_CENTER');
    const fingerprint = requestHash({ ...data, projectId: data.projectId ?? null,
      financialRequestId: data.financialRequestId ?? null, centerId });
    const existing = await Expense.findOne({ centerId, referenceNumber: data.referenceNumber }).select('+requestHash').session(session);
    if (existing) {
      checkReplay(existing.requestHash, fingerprint);
      return existing;
    }
    await activeCenter(centerId, session);
    requireThat(expenseDate <= new Date(), 422, 'The expense date cannot be in the future.', 'INVALID_EXPENSE_DATE');
    requireThat(!project || ['approved', 'active', 'completed'].includes(project.status), 409,
      'The project has no eligible spending status.', 'INVALID_PROJECT_STATUS');
    if (project) await lockProject(project._id, session);
    if (data.financialRequestId) {
      const request = await byId(FinancialRequest, data.financialRequestId, session);
      const { project: related } = await activityContext(request.activityId, session);
      requireThat(project && same(project._id, related._id) && request.currency === data.currency && request.status === 'approved', 422,
        'Link an approved financial request for the same project and currency.', 'INVALID_FINANCIAL_REQUEST');
      const updated = await FinancialRequest.updateOne({ _id: request._id, spentAmount: { $lte: request.amount - data.amount } },
        { $inc: { spentAmount: data.amount } }, { session });
      requireThat(updated.matchedCount === 1, 409, 'This expense would exceed the approved financial request.', 'REQUEST_AMOUNT_EXCEEDED');
    }
    await reserveOutflow(centerId, data.referenceNumber, 'expense', session);
    if (project) {
      const resource = await Resource.findOne({ type: 'cash', currency: data.currency }).session(session);
      requireThat(resource, 409, 'The project has no cash resource in this currency.', 'INSUFFICIENT_BALANCE');
      await debit(project._id, resource._id, data.amount, 'totalExpenses', session);
    }
    const expense = await new Expense({ ...data, centerId, expenseDate, requestHash: fingerprint, recordedBy: actor._id }).save({ session });
    await audit(session, actor, 'recorded', 'expense', expense, centerId);
    return expense;
  });
}

export async function listBalances(actor: Actor, projectId: Id, { resourceId, ...query }: Input<typeof input.balancesQuery>) {
  const project = await byId(Project, projectId);
  scopeCenter(actor, project.centerId);
  const resources = query.search ? await Resource.find(search(['name', 'currency', 'unit'], query.search)).select('_id').lean() : undefined;
  const page = await paginate(Balance, { projectId, ...(resourceId && { resourceId }),
    ...(resources && { $and: [{ resourceId: { $in: resources.map(entry => entry._id) } }] }) }, query);
  const definitions = await Resource.find({ _id: { $in: page.items.map(row => row.resourceId) } }).lean();
  return { ...page, items: page.items.map(row => ({ ...row, resource: definitions.find(definition => same(definition._id, row.resourceId)) })) };
}
