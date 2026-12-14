import type { Role } from '../types/domain';

const a = 'administrator';
const m = 'manager';
const c = 'coordinator';
const o = 'registration_officer';
const f = 'accountant';
const d = 'donor';
const b = 'beneficiary';

// This matrix grants actions. Services still enforce center, ownership and workflow state.
export const grants = {
  'accounts:read': [a, m], 'accounts:manage': [a, m],
  'centers:read': [a, m, c, o, f], 'centers:create': [a], 'centers:edit': [a, m],
  'points:read': [a, m, o], 'points:manage': [a, m],
  'beneficiaries:read': [m, c, o], 'beneficiaries:view': [m, c, o, b],
  'beneficiaries:register': [o], 'beneficiaries:edit': [o, m], 'beneficiaries:lookup': [o],
  'beneficiaries:correct': [m], 'beneficiaries:account': [o], 'beneficiaries:eligibility': [c, o, b],
  'categories:read': [a, c, o, b], 'categories:manage': [a],
  'projects:read': [m, c, f, d], 'projects:manage': [c], 'projects:review': [m],
  'projects:balances': [c, f],
  'activities:read': [c, o, b], 'activities:view': [m, c, o, b], 'activities:manage': [c],
  'donors:read': [a, c, d], 'donors:manage': [a],
  'resources:read': [a, c, f], 'resources:manage': [a],
  'funding:read': [c, f, d], 'funding:forward': [c], 'funding:decide': [d],
  'receipts:read': [f, d], 'receipts:record': [f],
  'requests:read': [m, c, f], 'requests:create': [c], 'requests:review': [m],
  'expenses:read': [f], 'expenses:record': [f],
  'enrollments:read': [m, c, o, b], 'enrollments:create': [c, o], 'enrollments:online': [b],
  'enrollments:review': [c], 'enrollments:cancel': [c, b],
  'exceptions:read': [m, c], 'exceptions:create': [c], 'exceptions:decide': [m],
  'deliveries:read': [c, b], 'deliveries:record': [c],
  'employment:read': [c, b], 'employment:manage': [c],
  'dashboard:read': [a, m, c], 'report:read': [a, m, f], 'audit:read': [a],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof grants;

export function permissionsFor(role: Role) {
  return (Object.keys(grants) as Permission[]).filter(permission => {
    const roles: readonly Role[] = grants[permission];
    return roles.includes(role);
  });
}
