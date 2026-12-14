import { transaction } from '../config/db';
import { Donor } from '../models';
import type { Actor } from '../types/domain';
import type * as input from '../validators/input';
import type { Input } from '../validators/input';
import { audit, byId, owner, paginate, search, type Id } from './common';

export async function listDonors(actor: Actor, { isActive, ...query }: Input<typeof input.centersQuery>) {
  return paginate(Donor, { ...(actor.role === 'donor' && { _id: actor.donorId }),
    ...(isActive !== undefined && { isActive }),
    ...search(actor.role === 'coordinator' ? ['organizationName'] : ['organizationName', 'contactPerson'], query.search) },
  query, actor.role === 'coordinator' ? 'organizationName isActive' : undefined);
}

export async function getDonor(actor: Actor, id: Id) {
  if (actor.role === 'donor') owner(actor.donorId, id);
  const donor = await byId(Donor, id);
  if (actor.role === 'coordinator') return { _id: donor._id, organizationName: donor.organizationName, isActive: donor.isActive };
  return donor;
}

export async function createDonor(actor: Actor, data: Input<typeof input.donorInput>) {
  return transaction(async session => {
    const donor = await new Donor(data).save({ session });
    await audit(session, actor, 'created', 'donor', donor);
    return donor;
  });
}

export async function updateDonor(actor: Actor, id: Id, data: Input<typeof input.donorUpdate>) {
  return transaction(async session => {
    const donor = await byId(Donor, id, session);
    donor.set(data);
    await donor.save({ session });
    await audit(session, actor, 'updated', 'donor', donor);
    return donor;
  });
}
