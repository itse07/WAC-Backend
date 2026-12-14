import { transaction } from '../config/db';
import { Resource } from '../models';
import type { Actor } from '../types/domain';
import type * as input from '../validators/input';
import type { Input } from '../validators/input';
import { audit, byId, paginate, search, type Id } from './common';

export async function listResources({ isActive, type, ...query }: Input<typeof input.resourcesQuery>) {
  return paginate(Resource, { ...(isActive !== undefined && { isActive }), ...(type && { type }), ...search(['name', 'currency'], query.search) }, query);
}

export function getResource(id: Id) {
  return byId(Resource, id);
}

export async function createResource(actor: Actor, data: Input<typeof input.resourceInput>) {
  return transaction(async session => {
    const resource = await new Resource(data).save({ session });
    await audit(session, actor, 'created', 'resource', resource);
    return resource;
  });
}

export async function updateResource(actor: Actor, id: Id, data: Input<typeof input.resourceUpdate>) {
  return transaction(async session => {
    const resource = await byId(Resource, id, session);
    resource.set(data);
    await resource.save({ session });
    await audit(session, actor, 'updated', 'resource', resource);
    return resource;
  });
}
