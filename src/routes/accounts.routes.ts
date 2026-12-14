import * as controller from '../controllers/accounts.controller';
import * as v from '../validators/input';
import { created, id, type EndpointRegistrar } from './endpoint';

export function registerAccountsRoutes(endpoint: EndpointRegistrar) {
  endpoint('get', '/accounts', 'accounts:read', { query: v.accountsQuery }, controller.listAccounts);
  endpoint('post', '/accounts', 'accounts:manage', { body: v.accountInput, ...created, message: 'Account created.' },
    controller.createAccount);
  endpoint('get', '/accounts/:id', 'accounts:read', id, controller.getAccount);
  endpoint('patch', '/accounts/:id', 'accounts:manage', { ...id, body: v.accountUpdate }, controller.updateAccount);
  endpoint('post', '/accounts/:id/replace', 'accounts:manage', { ...id, body: v.replacementAccount, ...created },
    controller.replaceLead);
}
