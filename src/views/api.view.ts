import { decimal } from '../utils/money';

const amounts = new Set(['proposedBudget', 'plannedQuantity', 'quantityPerBeneficiary', 'allocatedBudget', 'pledgedQuantity',
  'receivedQuantity', 'quantity', 'amount', 'spentAmount', 'availableQuantity', 'totalReceived', 'totalDelivered', 'totalExpenses']);
const internalFields = new Set(['passwordHash', 'tokenHash', 'sessionVersion', 'requestHash',
  'eligibilityVersion', 'workflowVersion', 'staffingVersion']);

function present(value: unknown): unknown {
  if (value instanceof Date) return value;
  if (Array.isArray(value)) return value.map(present);
  if (!value || typeof value !== 'object') return value;
  if ('toHexString' in value && typeof value.toHexString === 'function') return value.toHexString();
  if ('toObject' in value && typeof value.toObject === 'function') return present(value.toObject());
  return Object.fromEntries(Object.entries(value).filter(([field]) => !internalFields.has(field))
    .map(([field, entry]) => [field, amounts.has(field) && typeof entry === 'number' ? decimal(entry) : present(entry)]));
}

export function success(message: string, data: unknown) {
  return { success: true, message, data: present(data) };
}

export function failure(message: string, code: string, details?: unknown) {
  return { success: false, message, code, ...(details === undefined ? {} : { details }) };
}
