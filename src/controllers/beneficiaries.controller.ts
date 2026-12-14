import * as beneficiaries from '../services/beneficiaries';
import { EligibilityService } from '../services/eligibility';
import type { AuthenticatedRequest, Body, IdParams, Query } from '../types/http';
import type * as v from '../validators/input';

export function listBeneficiaries({ actor, query }: AuthenticatedRequest & Query<typeof v.beneficiariesQuery>) {
  return beneficiaries.listBeneficiaries(actor, query);
}

export function lookupIdentity({ body }: Body<typeof v.identityLookup>) {
  return beneficiaries.lookupIdentity(body.nationalId);
}

export function createBeneficiary({ actor, body }: AuthenticatedRequest & Body<typeof v.beneficiaryInput>) {
  return beneficiaries.createBeneficiary(actor, body);
}

export function getBeneficiary({ actor, params }: AuthenticatedRequest & IdParams) {
  return beneficiaries.getBeneficiary(actor, params.id);
}

export function updateBeneficiary({ actor, params, body }: AuthenticatedRequest & IdParams & Body<typeof v.beneficiaryUpdate>) {
  return beneficiaries.updateBeneficiary(actor, params.id, body);
}

export function createBeneficiaryAccount({ actor, params, body }: AuthenticatedRequest & IdParams & Body<typeof v.beneficiaryAccount>) {
  return beneficiaries.createBeneficiaryAccount(actor, params.id, body);
}

export function getEligibility({ actor, params, query }: AuthenticatedRequest & IdParams & Query<typeof v.eligibilityQuery>) {
  return EligibilityService.forActor(actor, params.id, query.activityId);
}

export function listCategories({ query }: Query<typeof v.centersQuery>) {
  return beneficiaries.listCategories(query);
}

export function saveCategory({ actor, body }: AuthenticatedRequest & Body<typeof v.categoryInput>) {
  return beneficiaries.saveCategory(actor, body);
}

export function getCategory({ params }: IdParams) {
  return beneficiaries.getCategory(params.id);
}

export function updateCategory({ actor, params, body }: AuthenticatedRequest & IdParams & Body<typeof v.categoryUpdate>) {
  return beneficiaries.updateCategory(actor, params.id, body);
}
