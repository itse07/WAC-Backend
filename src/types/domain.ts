export const roles = [
  'administrator', 'manager', 'coordinator', 'registration_officer', 'accountant', 'donor', 'beneficiary',
] as const;
export type Role = typeof roles[number];

export const centerStaff = ['manager', 'coordinator', 'registration_officer', 'accountant'] as const;
export const internal = ['administrator', ...centerStaff] as const;
export const managers = ['administrator', 'manager'] as const;
export const coordinators = ['administrator', 'coordinator'] as const;
export const officers = ['administrator', 'registration_officer'] as const;
export const finance = ['administrator', 'manager', 'accountant'] as const;
export const projectStatuses = ['draft', 'pending_approval', 'approved', 'rejected', 'active', 'completed', 'cancelled'] as const;
export const activityTypes = ['cash_assistance', 'in_kind_assistance', 'employment'] as const;
export const activityStatuses = ['draft', 'scheduled', 'active', 'completed', 'cancelled'] as const;
export const enrollmentStatuses = ['pending', 'approved', 'rejected', 'cancelled'] as const;
export const channels = ['online', 'in_person', 'staff_nomination'] as const;
export const reviewStatuses = ['pending', 'approved', 'rejected'] as const;
export const fundingDecisions = ['pending', 'approved', 'declined'] as const;
export const employmentStatuses = ['referred', 'employed', 'ended', 'rejected'] as const;

export interface Actor {
  _id: import('mongoose').Types.ObjectId;
  fullName: string;
  email: string;
  role: Role;
  centerId?: import('mongoose').Types.ObjectId | null;
  donorId?: import('mongoose').Types.ObjectId | null;
  beneficiaryId?: import('mongoose').Types.ObjectId | null;
  sessionVersion: number;
}
