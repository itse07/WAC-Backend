import * as donors from '../services/donors';
import * as resources from '../services/resources';
import * as funds from '../services/finance';
import type { AuthenticatedRequest, Body, IdParams, Query } from '../types/http';
import type * as v from '../validators/input';

export function listDonors({ actor, query }: AuthenticatedRequest & Query<typeof v.centersQuery>) {
  return donors.listDonors(actor, query);
}

export function createDonor({ actor, body }: AuthenticatedRequest & Body<typeof v.donorInput>) {
  return donors.createDonor(actor, body);
}

export function getDonor({ actor, params }: AuthenticatedRequest & IdParams) {
  return donors.getDonor(actor, params.id);
}

export function updateDonor({ actor, params, body }: AuthenticatedRequest & IdParams & Body<typeof v.donorUpdate>) {
  return donors.updateDonor(actor, params.id, body);
}

export function listFunding({ actor, query }: AuthenticatedRequest & Query<typeof v.fundingQuery>) {
  return funds.listFunding(actor, query);
}

export function getFunding({ actor, params }: AuthenticatedRequest & IdParams) {
  return funds.getFunding(actor, params.id);
}

export function decideFunding({ actor, params, body }: AuthenticatedRequest & IdParams & Body<typeof v.fundingDecision>) {
  return funds.decideFunding(actor, params.id, body);
}

export function listResources({ query }: Query<typeof v.resourcesQuery>) {
  return resources.listResources(query);
}

export function createResource({ actor, body }: AuthenticatedRequest & Body<typeof v.resourceInput>) {
  return resources.createResource(actor, body);
}

export function getResource({ params }: IdParams) {
  return resources.getResource(params.id);
}

export function updateResource({ actor, params, body }: AuthenticatedRequest & IdParams & Body<typeof v.resourceUpdate>) {
  return resources.updateResource(actor, params.id, body);
}

export function listReceipts({ actor, query }: AuthenticatedRequest & Query<typeof v.receiptsQuery>) {
  return funds.listReceipts(actor, query);
}

export function recordReceipt({ actor, body }: AuthenticatedRequest & Body<typeof v.receiptInput>) {
  return funds.recordReceipt(actor, body);
}

export function getReceipt({ actor, params }: AuthenticatedRequest & IdParams) {
  return funds.getReceipt(actor, params.id);
}

export function listFinancial({ actor, query }: AuthenticatedRequest & Query<typeof v.financialQuery>) {
  return funds.listFinancial(actor, query);
}

export function createFinancial({ actor, body }: AuthenticatedRequest & Body<typeof v.financialInput>) {
  return funds.createFinancial(actor, body);
}

export function getFinancial({ actor, params }: AuthenticatedRequest & IdParams) {
  return funds.getFinancial(actor, params.id);
}

export function approveFinancial({ actor, params }: AuthenticatedRequest & IdParams) {
  return funds.decideFinancial(actor, params.id, true);
}

export function rejectFinancial({ actor, params, body }: AuthenticatedRequest & IdParams & Body<typeof v.reason>) {
  return funds.decideFinancial(actor, params.id, false, body.reason);
}

export function listExpenses({ actor, query }: AuthenticatedRequest & Query<typeof v.expensesQuery>) {
  return funds.listExpenses(actor, query);
}

export function recordExpense({ actor, body }: AuthenticatedRequest & Body<typeof v.expenseInput>) {
  return funds.recordExpense(actor, body);
}

export function getExpense({ actor, params }: AuthenticatedRequest & IdParams) {
  return funds.getExpense(actor, params.id);
}
