import { Schema, model } from 'mongoose';
import { activityStatuses, activityTypes } from '../../types/domain';
import { schemaOptions, ref, optionalRef, text, date, count, positive, zero, code } from '../schema-fields';

const activity = new Schema({
  activityCode: code, projectId: ref('Project'), title: text, description: text,
  activityType: { type: String, enum: activityTypes, required: true }, resourceId: optionalRef('Resource'),
  plannedQuantity: count, quantityPerBeneficiary: count, maximumBeneficiaries: positive, allocatedBudget: count,
  registrationStartDate: date, registrationEndDate: date, activityDate: date,
  enrollmentOpen: { type: Boolean, default: false, required: true }, publicLinkKey: { ...text, unique: true },
  status: { type: String, enum: activityStatuses, default: 'draft', required: true }, enrollmentCount: zero,
}, schemaOptions);
activity.index({ projectId: 1, status: 1 });
activity.index({ enrollmentOpen: 1, status: 1, registrationEndDate: 1 });
export const Activity = model('Activity', activity);
