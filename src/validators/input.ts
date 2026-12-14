import { z } from 'zod';
import { Types } from 'mongoose';
import { activityTypes, projectStatuses, activityStatuses, enrollmentStatuses, fundingDecisions,
  reviewStatuses, employmentStatuses, channels, roles, centerStaff } from '../types/domain';
import { amountLimit, cents } from '../utils/money';

export const object = z.strictObject;
export const text = (max = 200) => z.string().trim().min(1).max(max).refine(value => !value.includes('\0'), 'Remove null characters.');
export const notes = text(2000).optional();
export const oid = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Enter a valid ObjectId.')
  .transform(value => new Types.ObjectId(value));
export const idParam = object({ id: oid });
export const idList = z.array(oid).max(50).refine(ids => new Set(ids.map(String)).size === ids.length,
  'Each ID can appear only once.');
export const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
export const loginPassword = z.string().min(1).refine(value => !value.includes('\0') && Buffer.byteLength(value) <= 72);
export const password = loginPassword.refine(value => [...value].length >= 10, 'Use at least 10 characters and at most 72 UTF-8 bytes.');
export const dateOnly = z.iso.date().transform(value => new Date(value + 'T00:00:00Z'));
export const timestamp = z.union([z.iso.datetime({ offset: true }), z.iso.date()]).transform(value => new Date(value));
export const amount = z.union([z.string(), z.number().finite().transform(String)])
  .pipe(z.string().trim().regex(/^\d{1,13}(?:\.\d{1,2})?$/, 'Use a decimal amount with up to two decimal places.'))
  .transform(cents).refine(value => value <= amountLimit, 'Amount exceeds the supported limit.');
export const positiveAmount = amount.refine(value => value > 0, 'Enter an amount greater than zero.');
export const currency = z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/);
function normalizeDigits(value: string) {
  return value.replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) % 16));
}
export const nationalId = text(20).transform(normalizeDigits).pipe(z.string().regex(/^\d{9}$/, 'Enter a nine-digit national ID.'));
export const phone = text(35).transform(value => normalizeDigits(value).replace(/[\s()-]/g, ''))
  .pipe(z.string().regex(/^\+?\d{6,20}$/, 'Enter a valid telephone number.'));
const code = text(24).transform(value => value.toUpperCase()).pipe(z.string().regex(/^[A-Z0-9][A-Z0-9_-]*$/));
const quantityCount = z.number().int().min(1).max(100_000);
const active = z.boolean();
const referenceNumber = text(100).transform(value => value.toUpperCase());

export const login = object({ email, password: loginPassword });
export const changePassword = object({ currentPassword: loginPassword, newPassword: password });
const credentials = { fullName: text(), email, password };
export const accountInput = object({
  ...credentials, role: z.enum([...centerStaff, 'donor']), centerId: oid.optional(), donorId: oid.optional(),
});
export const beneficiaryAccount = object({ email, password });
export const accountUpdate = object({ fullName: text().optional(), isActive: active.optional() }).refine(nonempty);
export const centerInput = object({ name: text(), code, serviceArea: text(), address: text(), phone });
export const centerUpdate = centerInput.omit({ code: true }).partial().extend({ isActive: active.optional() }).refine(nonempty);
export const pointInput = object({ centerId: oid, name: text(), location: text() });
export const pointUpdate = pointInput.omit({ centerId: true }).partial().extend({ isActive: active.optional() }).refine(nonempty);
export const categoryInput = object({ code, nameEn: text(), nameAr: text() });
export const categoryUpdate = categoryInput.omit({ code: true }).partial().extend({ isActive: active.optional() }).refine(nonempty);
const beneficiary = object({
  nationalId, fullName: text(), phone, dateOfBirth: dateOnly.optional(), ageAtRegistration: z.number().int().min(0).max(125).optional(),
  maritalStatus: text(80), educationLevel: text(100), disabilityType: text().nullable().optional(),
  governorateBeforeDisplacement: text(), areaBeforeDisplacement: text(), governorateAfterDisplacement: text(),
  areaAfterDisplacement: text(), categoryIds: idList, registrationPointId: oid, notes: text(2000).nullable().optional(),
});
export const beneficiaryInput = beneficiary.refine(value =>
  (value.dateOfBirth !== undefined) !== (value.ageAtRegistration !== undefined),
'Enter either date of birth or age at registration.');
export const identityLookup = object({ nationalId });
export const beneficiaryUpdate = beneficiary.omit({ registrationPointId: true }).partial().extend({
  isActive: active.optional(),
}).refine(nonempty).refine(value => !(value.dateOfBirth !== undefined && value.ageAtRegistration !== undefined),
'Enter either date of birth or age at registration.');

export const donorInput = object({ organizationName: text(), contactPerson: text(), email, phone, address: text() });
export const donorUpdate = donorInput.partial().extend({ isActive: active.optional() }).refine(nonempty);
export const resourceInput = object({
  name: text(), type: z.enum(['cash', 'in_kind']), unit: text(60), currency: currency.optional(),
}).refine(value => (value.type === 'cash') === Boolean(value.currency), 'Currency is required only for cash.');
export const resourceUpdate = object({ name: text().optional(), isActive: active.optional() }).refine(nonempty);

const projectFields = {
  title: text(), description: text(2000), targetCategoryIds: idList, targetBeneficiaryCount: quantityCount,
  proposedBudget: amount, currency, startDate: timestamp, endDate: timestamp,
};
export const projectInput = object({ ...projectFields, centerId: oid.optional(), coordinatorId: oid.optional() });
export const projectUpdate = object(projectFields).partial().refine(nonempty);
export const reason = object({ reason: text(2000) });
export const noBody = object({}).default({});

const activityFields = {
  title: text(), description: text(2000), activityType: z.enum(activityTypes), resourceId: oid.nullable().optional(),
  plannedQuantity: amount, quantityPerBeneficiary: amount, maximumBeneficiaries: quantityCount, allocatedBudget: amount,
  registrationStartDate: timestamp, registrationEndDate: timestamp, activityDate: timestamp,
};
export const activityInput = object({ projectId: oid, ...activityFields });
export const activityUpdate = object(activityFields).partial().refine(nonempty);
export const linkState = object({ enrollmentOpen: active });
export const linkParam = object({ key: z.string().regex(/^[A-Za-z0-9_-]{32}$/) });
export const fundingInput = object({ donorId: oid, resourceId: oid, pledgedQuantity: positiveAmount, notes });
export const fundingDecision = object({ decision: z.enum(['approved', 'declined']), notes });
export const receiptInput = object({ fundingId: oid, quantity: positiveAmount, receivedAt: timestamp.optional(), referenceNumber, notes });
export const financialInput = object({ activityId: oid, amount: positiveAmount, currency, purpose: text(2000) });
export const expenseInput = object({
  centerId: oid.optional(), projectId: oid.nullable().optional(), financialRequestId: oid.nullable().optional(),
  amount: positiveAmount, currency, purpose: text(2000), expenseDate: timestamp.optional(), referenceNumber,
});
export const staffEnrollment = object({
  beneficiaryId: oid.optional(), nationalId: nationalId.optional(), activityId: oid,
  channel: z.enum(['in_person', 'staff_nomination']),
}).refine(value => Boolean(value.beneficiaryId) !== Boolean(value.nationalId),
  'Provide exactly one beneficiary reference.')
  .refine(value => !value.nationalId || value.channel === 'in_person', 'Identity matching is for in-person enrollment.');
export const exceptionInput = object({ enrollmentId: oid, reason: text(2000) });
export const exceptionDecision = object({ decision: z.enum(['approved', 'rejected']), decisionNotes: text(2000) });
export const deliveryInput = object({ enrollmentId: oid, quantity: positiveAmount, referenceNumber });
export const employmentInput = object({ enrollmentId: oid, position: text() });
export const employmentUpdate = object({ status: z.enum(['employed', 'ended', 'rejected']) });
export const eligibilityQuery = object({ activityId: oid });

const pageNumber = z.string().regex(/^\d{1,6}$/).transform(Number).pipe(z.number().int().min(1));
export const pagination = {
  page: pageNumber.default(1), limit: pageNumber.refine(n => n <= 100).default(25),
  search: z.string().trim().max(100).refine(value => !value.includes('\0'), 'Remove null characters.')
    .transform(value => value || undefined).optional(), sort: z.enum(['newest', 'oldest']).default('newest'),
};
export const centerFilter = { centerId: oid.optional() };
export const isActiveFilter = { isActive: z.enum(['true', 'false']).transform(value => value === 'true').optional() };
export const accountsQuery = object({ ...pagination, ...centerFilter, ...isActiveFilter, role: z.enum(roles).optional() });
export const centersQuery = object({ ...pagination, ...isActiveFilter });
export const pointsQuery = object({ ...pagination, ...centerFilter, ...isActiveFilter });
export const beneficiariesQuery = object({
  ...pagination, ...centerFilter, ...isActiveFilter, categoryId: oid.optional(),
  nationalId: nationalId.optional(), beneficiaryCode: code.optional(), fullName: text().optional(), phone: phone.optional(),
});
export const projectsQuery = object({ ...pagination, ...centerFilter, status: z.enum(projectStatuses).optional(),
  statusGroup: z.enum(['operating', 'spending']).optional(),
});
export const activitiesQuery = object({
  ...pagination, ...centerFilter, projectId: oid.optional(), activityType: z.enum(activityTypes).optional(),
  status: z.enum(activityStatuses).optional(),
  eligibility: z.literal('true').optional(),
  registrationOpen: z.literal('true').optional(),
});
export const fundingQuery = object({
  ...pagination, ...centerFilter, projectId: oid.optional(), donorId: oid.optional(), resourceId: oid.optional(),
  decision: z.enum(fundingDecisions).optional(),
});
export const resourcesQuery = object({ ...pagination, ...isActiveFilter, type: z.enum(['cash', 'in_kind']).optional() });
export const receiptsQuery = object({ ...pagination, ...centerFilter, fundingId: oid.optional(), projectId: oid.optional() });
export const financialQuery = object({ ...pagination, ...centerFilter, activityId: oid.optional(), projectId: oid.optional(),
  status: z.enum(reviewStatuses).optional(),
});
export const expensesQuery = object({ ...pagination, ...centerFilter, projectId: oid.optional(), currency: currency.optional() });
export const enrollmentsQuery = object({
  ...pagination, ...centerFilter, activityId: oid.optional(), beneficiaryId: oid.optional(),
  status: z.enum(enrollmentStatuses).optional(), channel: z.enum(channels).optional(),
});
export const exceptionsQuery = object({ ...pagination, ...centerFilter, enrollmentId: oid.optional(), decision: z.enum(reviewStatuses).optional() });
export const deliveriesQuery = object({
  ...pagination, ...centerFilter, projectId: oid.optional(), activityId: oid.optional(), beneficiaryId: oid.optional(),
});
export const employmentQuery = object({ ...pagination, ...centerFilter, beneficiaryId: oid.optional(), status: z.enum(employmentStatuses).optional() });
export const balancesQuery = object({ ...pagination, resourceId: oid.optional() });
export const auditQuery = object({ ...pagination, ...centerFilter, entityType: text(60).optional(), entityId: oid.optional() });
export const reportQuery = object(centerFilter);
export const dashboardQuery = object({ ...centerFilter, view: z.literal('overview').optional() });
export type Input<S extends z.ZodType> = z.output<S>;

function nonempty(value: object) {
  return Object.keys(value).length > 0;
}
export const replacementAccount = object(credentials);
