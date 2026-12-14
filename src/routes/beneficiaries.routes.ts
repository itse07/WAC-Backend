import * as controller from '../controllers/beneficiaries.controller';
import * as v from '../validators/input';
import { created, id, type EndpointRegistrar } from './endpoint';

export function registerBeneficiariesRoutes(endpoint: EndpointRegistrar) {
  endpoint('post', '/beneficiaries/identity-lookup', 'beneficiaries:lookup', { body: v.identityLookup }, controller.lookupIdentity);
  endpoint('get', '/beneficiaries', 'beneficiaries:read', { query: v.beneficiariesQuery }, controller.listBeneficiaries);
  endpoint('post', '/beneficiaries', 'beneficiaries:register', { body: v.beneficiaryInput, ...created, message: 'Beneficiary registered.' },
    controller.createBeneficiary);
  endpoint('get', '/beneficiaries/:id', 'beneficiaries:view', id, controller.getBeneficiary);
  endpoint('patch', '/beneficiaries/:id', 'beneficiaries:edit', { ...id, body: v.beneficiaryUpdate },
    controller.updateBeneficiary);
  endpoint('post', '/beneficiaries/:id/account', 'beneficiaries:account', { ...id, body: v.beneficiaryAccount, ...created },
    controller.createBeneficiaryAccount);
  endpoint('get', '/beneficiaries/:id/eligibility', 'beneficiaries:eligibility', { ...id, query: v.eligibilityQuery },
    controller.getEligibility);

  endpoint('get', '/categories', 'categories:read', { query: v.centersQuery }, controller.listCategories);
  endpoint('post', '/categories', 'categories:manage', { body: v.categoryInput, ...created }, controller.saveCategory);
  endpoint('get', '/categories/:id', 'categories:read', id, controller.getCategory);
  endpoint('patch', '/categories/:id', 'categories:manage', { ...id, body: v.categoryUpdate }, controller.updateCategory);
}
