import * as accounts from '../services/accounts';
import type { AuthenticatedRequest, Body, IdParams, Query } from '../types/http';
import type * as v from '../validators/input';

export function listAccounts({ actor, query }: AuthenticatedRequest & Query<typeof v.accountsQuery>) {
  return accounts.listAccounts(actor, query);
}

export function createAccount({ actor, body }: AuthenticatedRequest & Body<typeof v.accountInput>) {
  return accounts.createAccount(actor, body);
}

export function getAccount({ actor, params }: AuthenticatedRequest & IdParams) {
  return accounts.getAccount(actor, params.id);
}

export function updateAccount({ actor, params, body }: AuthenticatedRequest & IdParams & Body<typeof v.accountUpdate>) {
  return accounts.updateAccount(actor, params.id, body);
}

export function replaceLead({ actor, params, body }: AuthenticatedRequest & IdParams & Body<typeof v.replacementAccount>) {
  return accounts.replaceLead(actor, params.id, body);
}
