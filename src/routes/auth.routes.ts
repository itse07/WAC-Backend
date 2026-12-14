import * as controller from '../controllers/auth.controller';
import { loginLimiter } from '../middleware/login-rate-limit.middleware';
import * as v from '../validators/input';
import type { EndpointRegistrar } from './endpoint';

export function registerAuthRoutes(endpoint: EndpointRegistrar) {
  endpoint('post', '/auth/login', 'public', { body: v.login, middleware: loginLimiter, message: 'Signed in.' }, controller.login);
  endpoint('post', '/auth/logout', 'signed-in', { message: 'Signed out.' }, controller.logout);
  endpoint('post', '/auth/logout-all', 'signed-in', { message: 'All sessions revoked.' }, controller.logoutAll);
  endpoint('get', '/auth/me', 'signed-in', {}, controller.me);
  endpoint('patch', '/auth/change-password', 'signed-in',
    { body: v.changePassword, message: 'Password changed. Sign in again.' }, controller.changePassword);
}
