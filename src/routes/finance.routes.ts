import * as controller from '../controllers/finance.controller';
import * as v from '../validators/input';
import { created, id, type EndpointRegistrar } from './endpoint';

export function registerFinanceRoutes(endpoint: EndpointRegistrar) {
  endpoint('get', '/donors', 'donors:read', { query: v.centersQuery }, controller.listDonors);
  endpoint('post', '/donors', 'donors:manage', { body: v.donorInput, ...created }, controller.createDonor);
  endpoint('get', '/donors/:id', 'donors:read', id, controller.getDonor);
  endpoint('patch', '/donors/:id', 'donors:manage', { ...id, body: v.donorUpdate }, controller.updateDonor);

  endpoint('get', '/funding', 'funding:read', { query: v.fundingQuery }, controller.listFunding);
  endpoint('get', '/funding/:id', 'funding:read', id, controller.getFunding);
  endpoint('post', '/funding/:id/decision', 'funding:decide', { ...id, body: v.fundingDecision }, controller.decideFunding);

  endpoint('get', '/resources', 'resources:read', { query: v.resourcesQuery }, controller.listResources);
  endpoint('post', '/resources', 'resources:manage', { body: v.resourceInput, ...created }, controller.createResource);
  endpoint('get', '/resources/:id', 'resources:read', id, controller.getResource);
  endpoint('patch', '/resources/:id', 'resources:manage', { ...id, body: v.resourceUpdate }, controller.updateResource);

  endpoint('get', '/receipts', 'receipts:read', { query: v.receiptsQuery }, controller.listReceipts);
  endpoint('post', '/receipts', 'receipts:record', { body: v.receiptInput, ...created }, controller.recordReceipt);
  endpoint('get', '/receipts/:id', 'receipts:read', id, controller.getReceipt);

  endpoint('get', '/financial-requests', 'requests:read', { query: v.financialQuery }, controller.listFinancial);
  endpoint('post', '/financial-requests', 'requests:create', { body: v.financialInput, ...created }, controller.createFinancial);
  endpoint('get', '/financial-requests/:id', 'requests:read', id, controller.getFinancial);
  endpoint('post', '/financial-requests/:id/approve', 'requests:review', { ...id, body: v.noBody }, controller.approveFinancial);
  endpoint('post', '/financial-requests/:id/reject', 'requests:review', { ...id, body: v.reason }, controller.rejectFinancial);

  endpoint('get', '/expenses', 'expenses:read', { query: v.expensesQuery }, controller.listExpenses);
  endpoint('post', '/expenses', 'expenses:record', { body: v.expenseInput, ...created }, controller.recordExpense);
  endpoint('get', '/expenses/:id', 'expenses:read', id, controller.getExpense);
}
