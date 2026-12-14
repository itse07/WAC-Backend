import * as auth from '../services/auth';
import type { AuthenticatedRequest, Body } from '../types/http';
import type * as v from '../validators/input';
import { permissionsFor } from '../routes/policies';

export async function login({ body }: Body<typeof v.login>) {
  const session = await auth.login(body.email, body.password);
  return { ...session, account: { ...session.account.toObject(), permissions: permissionsFor(session.account.role) } };
}

export function logout({ actor, sessionId }: AuthenticatedRequest) {
  return auth.logout(actor, sessionId);
}

export function logoutAll({ actor }: AuthenticatedRequest) {
  return auth.logoutAll(actor);
}

export function me({ actor }: AuthenticatedRequest) {
  const { _id, fullName, email, role, centerId, donorId, beneficiaryId } = actor;
  return { _id, fullName, email, role, centerId, donorId, beneficiaryId, permissions: permissionsFor(role) };
}

export function changePassword({ actor, body }: AuthenticatedRequest & Body<typeof v.changePassword>) {
  return auth.changePassword(actor, body.currentPassword, body.newPassword);
}
