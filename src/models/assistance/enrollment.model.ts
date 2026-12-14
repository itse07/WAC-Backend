import { Schema, model } from 'mongoose';
import { channels, enrollmentStatuses } from '../../types/domain';
import { schemaOptions, ref, optionalRef, date } from '../schema-fields';

const enrollment = new Schema({
  beneficiaryId: ref('Beneficiary'), activityId: ref('Activity'), enteredBy: ref('Account'),
  channel: { type: String, enum: channels, required: true },
  status: { type: String, enum: enrollmentStatuses, default: 'pending', required: true }, submittedAt: date,
  reviewedBy: optionalRef('Account'), reviewedAt: Date, rejectionReason: String,
}, schemaOptions);
enrollment.index({ beneficiaryId: 1, activityId: 1 }, { unique: true });
enrollment.index({ activityId: 1, status: 1, createdAt: -1 });
export const Enrollment = model('Enrollment', enrollment);
