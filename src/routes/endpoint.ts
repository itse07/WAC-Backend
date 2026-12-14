import type { Router, RequestHandler } from 'express';
import type { output, ZodType } from 'zod';
import { authenticate, authorize } from '../middleware/auth.middleware';
import type { Role } from '../types/domain';
import type { AuthenticatedRequest } from '../types/http';
import { idParam } from '../validators/input';
import { success } from '../views/api.view';
import { grants, type Permission } from './policies';

type Method = 'get' | 'post' | 'patch';
type Policy = Permission | 'signed-in' | 'public';
type Schema = ZodType | undefined;
type Parsed<S extends Schema> = S extends ZodType ? output<S> : undefined;
type SessionContext<P extends Policy> = P extends 'public' ? object : AuthenticatedRequest;

interface EndpointSpec {
  method: Method;
  path: string;
  policy: readonly Role[] | 'signed-in' | 'public';
  status: number;
  body?: ZodType;
  query?: ZodType;
}

type EndpointOptions<P extends Schema, B extends Schema, Q extends Schema> = {
  params?: P;
  body?: B;
  query?: Q;
  status?: number;
  message?: string;
  middleware?: RequestHandler;
};

type ControllerRequest<Access extends Policy, P extends Schema, B extends Schema, Q extends Schema> =
  SessionContext<Access> & { params: Parsed<P>; body: Parsed<B>; query: Parsed<Q> };

export const id = { params: idParam };
export const created = { status: 201 };

function rolesFor(policy: Policy): EndpointSpec['policy'] {
  return policy === 'public' || policy === 'signed-in' ? policy : grants[policy];
}

export function createEndpointRegistry(router: Router) {
  const endpointCatalog: EndpointSpec[] = [];

  function endpoint<Access extends Policy, P extends Schema = undefined, B extends Schema = undefined, Q extends Schema = undefined>(
    method: Method, path: string, policy: Access, options: EndpointOptions<P, B, Q>,
    controller: (request: ControllerRequest<Access, P, B, Q>) => unknown,
  ) {
    const status = options.status ?? 200;
    const access = rolesFor(policy);
    endpointCatalog.push({ method, path, policy: access, status, query: options.query, body: options.body });

    const middleware: RequestHandler[] = [];
    if (policy !== 'public') middleware.push(authenticate);
    if (typeof access !== 'string') middleware.push(authorize(access));
    if (options.middleware) middleware.push(options.middleware);

    router[method](path, ...middleware, async (req, res) => {
      const session = policy === 'public' ? {} : { actor: res.locals.actor, sessionId: res.locals.sessionId };
      const data = await controller({
        ...session,
        params: options.params?.parse(req.params) as Parsed<P>,
        body: options.body?.parse(req.body) as Parsed<B>,
        query: options.query?.parse(req.query) as Parsed<Q>,
      } as ControllerRequest<Access, P, B, Q>);
      res.status(status).json(success(options.message ?? 'Request completed.', data));
    });
  }

  return { endpoint, endpointCatalog };
}

export type EndpointRegistrar = ReturnType<typeof createEndpointRegistry>['endpoint'];
