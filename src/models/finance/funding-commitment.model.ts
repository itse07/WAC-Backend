import { Schema, model } from 'mongoose';
import { fundingDecisions } from '../../types/domain';
import { schemaOptions, ref, date, positive, zero } from '../schema-fields';

const funding = new Schema({
  projectId: ref('Project'), donorId: ref('Donor'), resourceId: ref('Resource'), pledgedQuantity: positive,
  receivedQuantity: zero, decision: { type: String, enum: fundingDecisions, default: 'pending', required: true },
  forwardedAt: date, decisionAt: Date, notes: String,
}, schemaOptions);
funding.index({ projectId: 1, donorId: 1 }, { unique: true });
funding.index({ donorId: 1, decision: 1, createdAt: -1 });
export const Funding = model('FundingCommitment', funding);
