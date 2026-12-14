import { transaction } from '../config/db';
import { requireThat } from '../errors/api-error';
import { Account, Center, RegistrationPoint } from '../models';
import type { Actor } from '../types/domain';
import type * as input from '../validators/input';
import type { Input } from '../validators/input';
import { allow, audit, byId, paginate, scopeCenter, search, type Id } from './common';

export async function listCenters(actor: Actor, { isActive, ...query }: Input<typeof input.centersQuery>) {
  const center = scopeCenter(actor);
  return paginate(Center, { ...(center && { _id: center }), ...(isActive !== undefined && { isActive }),
    ...search(['name', 'code', 'serviceArea'], query.search) }, query);
}

export async function getCenter(actor: Actor, id: Id) {
  scopeCenter(actor, id);
  return byId(Center, id);
}

export async function createCenter(actor: Actor, data: Input<typeof input.centerInput>) {
  return transaction(async session => {
    const center = await new Center({ ...data, isActive: false }).save({ session });
    await audit(session, actor, 'created', 'center', center, center._id);
    return center;
  });
}

export async function updateCenter(actor: Actor, id: Id, data: Input<typeof input.centerUpdate>) {
  scopeCenter(actor, id);
  if (data.isActive !== undefined) allow(actor, ['administrator']);
  return transaction(async session => {
    const center = await byId(Center, id, session);
    if (data.isActive === true) {
      const leads = await Account.countDocuments({ centerId: id, isActive: true, role: { $in: ['manager', 'coordinator'] } }).session(session);
      requireThat(leads === 2, 409, 'Assign an active manager and coordinator before activating the center.', 'CENTER_LEADS_REQUIRED');
    }
    center.set(data);
    await center.save({ session });
    await audit(session, actor, data.isActive === false ? 'deactivated' : 'updated', 'center', center, id);
    return center;
  });
}

export async function listPoints(actor: Actor, { centerId, isActive, ...query }: Input<typeof input.pointsQuery>) {
  const center = scopeCenter(actor, centerId);
  return paginate(RegistrationPoint, { ...(center && { centerId: center }), ...(isActive !== undefined && { isActive }),
    ...search(['name', 'location'], query.search) }, query);
}

export async function getPoint(actor: Actor, id: Id) {
  const point = await byId(RegistrationPoint, id);
  scopeCenter(actor, point.centerId);
  return point;
}

export async function createPoint(actor: Actor, data: Input<typeof input.pointInput>) {
  scopeCenter(actor, data.centerId);
  return transaction(async session => {
    await byId(Center, data.centerId, session);
    const point = await new RegistrationPoint(data).save({ session });
    await audit(session, actor, 'created', 'registration_point', point, point.centerId);
    return point;
  });
}

export async function updatePoint(actor: Actor, id: Id, data: Input<typeof input.pointUpdate>) {
  return transaction(async session => {
    const point = await byId(RegistrationPoint, id, session);
    scopeCenter(actor, point.centerId);
    point.set(data);
    await point.save({ session });
    await audit(session, actor, 'updated', 'registration_point', point, point.centerId);
    return point;
  });
}
