import { Schema, model } from 'mongoose';
import { projectStatuses } from '../../types/domain';
import { schemaOptions, ref, optionalRef, text, date, count, positive, zero, currency, code } from '../schema-fields';

const project = new Schema({
  projectCode: code, title: text, description: text, centerId: ref('Center'), coordinatorId: ref('Account'),
  targetCategoryIds: [ref('BeneficiaryCategory')], targetBeneficiaryCount: positive, proposedBudget: count, currency,
  startDate: date, endDate: date, status: { type: String, enum: projectStatuses, default: 'draft', required: true },
  reviewedBy: optionalRef('Account'), reviewedAt: Date, rejectionReason: String, workflowVersion: zero,
}, schemaOptions);
project.index({ centerId: 1, status: 1, createdAt: -1 });
export const Project = model('Project', project);
