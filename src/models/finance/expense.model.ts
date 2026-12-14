import { Schema, model } from 'mongoose';
import { schemaOptions, ref, optionalRef, text, date, positive, currency } from '../schema-fields';

const expense = new Schema({
  centerId: ref('Center'), projectId: optionalRef('Project'), financialRequestId: optionalRef('FinancialRequest'),
  amount: positive, currency, purpose: text, expenseDate: date, recordedBy: ref('Account'),
  referenceNumber: text, requestHash: { ...text, select: false },
}, schemaOptions);
expense.index({ centerId: 1, referenceNumber: 1 }, { unique: true });
expense.index({ projectId: 1, currency: 1, expenseDate: -1 });
export const Expense = model('Expense', expense);
