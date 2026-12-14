import type { ClientSession } from 'mongoose';
import { transaction } from '../config/db';
import { requireThat } from '../errors/api-error';
import { Account, Center, Donor, Session } from '../models';
import { managers, type Actor } from '../types/domain';
import type * as input from '../validators/input';
import type { Input } from '../validators/input';
import { passwordHash } from './auth';
import { allow, audit, byId, paginate, same, scopeCenter, search, verifyActive, type Id } from './common';

const leadership = (role: string) => role === 'manager' || role === 'coordinator';

export async function listAccounts(actor: Actor, { centerId, role, isActive, ...query }: Input<typeof input.accountsQuery>) {
  const center = scopeCenter(actor, centerId);
  return paginate(Account, { ...(center && { centerId: center }), ...(role && { role }), ...(isActive !== undefined && { isActive }),
    ...search(['email', 'fullName'], query.search) }, query);
}

export async function createAccount(actor: Actor, data: Input<typeof input.accountInput>) {
  allow(actor, managers);
  const { fullName, email, password, role, donorId } = data;
  const encrypted = await passwordHash(password);
  return transaction(async session => {
    const centerId = role !== 'donor' ? scopeCenter(actor, data.centerId) : undefined;
    if (role === 'donor') {
      allow(actor, ['administrator']);
      requireThat(donorId && !data.centerId, 422, 'A donor organization is required for this account.', 'INVALID_ACCOUNT_LINK');
      verifyActive((await byId(Donor, donorId, session)).isActive, 'Donor');
    } else {
      requireThat(centerId && !donorId && (actor.role === 'administrator' || role !== 'manager'), 403,
        'The staff role or center is outside your authority.', 'ROLE_FORBIDDEN');
      await byId(Center, centerId, session);
    }
    const result = await new Account({ fullName, email, passwordHash: encrypted, role, centerId, donorId, createdBy: actor._id }).save({ session });
    await audit(session, actor, 'created', 'account', result, centerId);
    return result;
  });
}

export async function getAccount(actor: Actor, id: Id, session?: ClientSession) {
  const account = await byId(Account, id, session);
  if (actor.role !== 'administrator') {
    requireThat(account.centerId, 403, 'This account is outside your center.', 'CENTER_FORBIDDEN');
    scopeCenter(actor, account.centerId);
  }
  return account;
}

async function revokeAccountSessions(id: Id, session: ClientSession) {
  await Session.updateMany({ accountId: id, revokedAt: null }, { revokedAt: new Date() }, { session });
}

export async function updateAccount(actor: Actor, id: Id, data: Input<typeof input.accountUpdate>) {
  return transaction(async session => {
    const account = await getAccount(actor, id, session);
    requireThat((actor.role === 'administrator' || account.role !== 'manager') &&
      (data.isActive !== false || !same(id, actor._id)) && account.role !== 'administrator',
    403, 'This account is protected.', 'ACCOUNT_PROTECTED');
    if (data.isActive === false && account.isActive && account.centerId && leadership(account.role)) {
      const center = await byId(Center, account.centerId, session);
      requireThat(!center.isActive, 409, 'Replace this leadership account to keep the active center staffed.', 'REPLACEMENT_REQUIRED');
      await Center.updateOne({ _id: center._id }, { $inc: { staffingVersion: 1 } }, { session });
    }
    if (data.isActive === false && account.isActive) {
      account.sessionVersion += 1;
      await revokeAccountSessions(account._id, session);
    }
    account.set(data);
    await account.save({ session });
    await audit(session, actor, data.isActive === false ? 'deactivated' : 'updated', 'account', account, account.centerId);
    return account;
  });
}

export async function replaceLead(actor: Actor, id: Id, data: Input<typeof input.replacementAccount>) {
  const encrypted = await passwordHash(data.password);
  return transaction(async session => {
    const current = await getAccount(actor, id, session);
    requireThat(current.centerId && current.isActive && leadership(current.role), 409,
      'Select the active manager or coordinator to replace.', 'INVALID_REPLACEMENT');
    requireThat(actor.role === 'administrator' || current.role === 'coordinator', 403,
      'Only the administrator can replace a manager.', 'FORBIDDEN');

    current.isActive = false;
    current.sessionVersion += 1;
    await current.save({ session });
    await revokeAccountSessions(current._id, session);
    const replacement = await new Account({
      fullName: data.fullName, email: data.email, passwordHash: encrypted, role: current.role,
      centerId: current.centerId, createdBy: actor._id,
    }).save({ session });
    await audit(session, actor, 'deactivated', 'account', current, current.centerId);
    await audit(session, actor, 'created', 'account', replacement, current.centerId);
    return replacement;
  });
}
