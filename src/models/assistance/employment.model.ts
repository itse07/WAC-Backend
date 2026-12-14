import { Schema, model } from 'mongoose';
import { employmentStatuses } from '../../types/domain';
import { schemaOptions, ref, text, date } from '../schema-fields';

const employment = new Schema({
  enrollmentId: { ...ref('Enrollment'), unique: true }, beneficiaryId: ref('Beneficiary'),
  employerCenterId: ref('Center'), position: text, referredAt: date, startedAt: Date, endedAt: Date,
  status: { type: String, enum: employmentStatuses, required: true, default: 'referred' },
}, schemaOptions);
employment.index({ beneficiaryId: 1, employerCenterId: 1, status: 1 });
employment.index({ employerCenterId: 1, status: 1 });
export const Employment = model('Employment', employment);
