import { Schema, model } from 'mongoose';
import { reviewStatuses } from '../../types/domain';
import { schemaOptions, ref, optionalRef, text, date, positive, zero, currency } from '../schema-fields';

const financialRequest = new Schema({
  activityId: ref('Activity'), requestedBy: ref('Account'), amount: positive, currency, purpose: text, requestDate: date,
  status: { type: String, enum: reviewStatuses, default: 'pending', required: true }, reviewedBy: optionalRef('Account'),
  reviewedAt: Date, rejectionReason: String, spentAmount: zero,
}, schemaOptions);
financialRequest.index({ activityId: 1, status: 1, createdAt: -1 });
export const FinancialRequest = model('FinancialRequest', financialRequest);
