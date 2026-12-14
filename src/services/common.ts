import { randomBytes } from 'node:crypto';
import type { ClientSession, Model, QueryFilter, Types } from 'mongoose';
import { Activity, AuditEvent, Beneficiary, Category, Center, Project, RegistrationPoint } from '../models';
import { requireThat } from '../errors/api-error';
import type { Actor, Role } from '../types/domain';

export type Id = Types.ObjectId;
export type WithId = { _id: Id };
export const idString = (value: unknown) => String(value ?? '');
export const same = (first: unknown, second: unknown) => first != null && second != null && idString(first) === idString(second);
export const identifier = (prefix: string) => prefix + '-' + randomBytes(8).toString('hex').toUpperCase();

export function allow(actor: Actor, permitted: readonly Role[]) {
  requireThat(permitted.includes(actor.role), 403, 'You do not have permission for this action.', 'FORBIDDEN');
}

export function scopeCenter(actor: Actor, centerId?: Id | null) {
  if (actor.role === 'administrator') return centerId ?? undefined;
  requireThat(actor.centerId && (!centerId || same(actor.centerId, centerId)), 403,
    'This center is outside your account scope.', 'CENTER_FORBIDDEN');
  return actor.centerId;
}

export function owner(actorId: Id | null | undefined, requested: Id) {
  requireThat(same(actorId, requested), 403, 'This record is outside your account scope.', 'FORBIDDEN');
}

export async function byId<T, V, D, S, L>(model: Model<T, {}, {}, V, D, S, L>, id: Id, session?: ClientSession) {
  const record = await model.findById(id).session(session ?? null);
  requireThat(record, 404, 'The requested ' + model.modelName + ' record was not found.', 'NOT_FOUND');
  return record;
}

export function verifyActive(isActive: boolean, label: string) {
  requireThat(isActive, 409, label + ' is inactive.', 'INACTIVE_RECORD');
}

export async function activeCenter(id: Id, session?: ClientSession) {
  const center = await byId(Center, id, session);
  verifyActive(center.isActive, 'Center');
  return center;
}

export async function validateCategories(categoryIds: Id[], session?: ClientSession) {
  requireThat(await Category.countDocuments({ _id: { $in: categoryIds }, isActive: true }).session(session ?? null) === categoryIds.length,
    422, 'Every category must exist and be active.', 'INVALID_CATEGORIES');
}

export async function activityContext(activityId: Id, session?: ClientSession) {
  const activity = await byId(Activity, activityId, session);
  const project = await byId(Project, activity.projectId, session);
  return { activity, project };
}

export async function beneficiaryHome(beneficiaryId: Id, session?: ClientSession) {
  const beneficiary = await byId(Beneficiary, beneficiaryId, session);
  const point = await byId(RegistrationPoint, beneficiary.registrationPointId, session);
  return { beneficiary, point };
}

export async function projectIds(centerId?: Id) {
  return (await Project.find(centerId ? { centerId } : {}).select('_id').lean()).map(row => row._id);
}

export async function activityIds(centerId?: Id) {
  const filter = centerId ? { projectId: { $in: await projectIds(centerId) } } : {};
  return (await Activity.find(filter).select('_id').lean()).map(row => row._id);
}

export async function audit(session: ClientSession, actor: Actor, action: string,
  entityType: string, entity: WithId, centerId?: Id | null) {
  await new AuditEvent({
    actorId: actor._id, action, entityType, entityId: entity._id,
    centerId: centerId ?? actor.centerId ?? undefined, description: action.replace(/_/g, ' ') + ' ' + entityType,
  }).save({ session });
}

export function literal(value: string) {
  return new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'iu');
}

export function search(fields: string[], value?: string, related: Record<string, unknown>[] = []) {
  const term = value?.trim();
  if (!term) return {};
  const normalized = term.replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) % 16));
  const terms = [...new Set([term, normalized])].map(literal);
  return { $or: [...fields.flatMap(field => terms.map(pattern => ({ [field]: pattern }))), ...related] };
}

// Related matches are applied inside the caller's existing center and ownership filters, before pagination.
export async function matchingIds<T, V, D, S, L>(model: Model<T, {}, {}, V, D, S, L>, fields: string[],
  value?: string, scope: QueryFilter<T> = {}) {
  if (!value?.trim()) return [];
  return (await model.find({ ...scope, ...search(fields, value) }).select('_id').lean<WithId[]>()).map(row => row._id);
}

export interface Page { page: number; limit: number; sort: 'newest' | 'oldest'; search?: string }
export async function paginate<T, V, D, S, L>(model: Model<T, {}, {}, V, D, S, L>, filter: QueryFilter<T>, query: Page, projection?: string) {
  const sort = query.sort === 'oldest' ? 1 : -1;
  const find = model.find(filter).select(projection ?? '').sort({ createdAt: sort, _id: sort })
    .skip((query.page - 1) * query.limit).limit(query.limit);
  const [items, total] = await Promise.all([find.lean(), model.countDocuments(filter)]);
  return { items, pagination: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) } };
}
