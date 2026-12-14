import { Schema, model } from 'mongoose';
import { schemaOptions, ref, text, date, positive } from '../schema-fields';

const receipt = new Schema({
  fundingId: ref('FundingCommitment'), quantity: positive, receivedAt: date, recordedBy: ref('Account'),
  referenceNumber: text, notes: String, requestHash: { ...text, select: false },
}, schemaOptions);
receipt.index({ fundingId: 1, referenceNumber: 1 }, { unique: true });
export const Receipt = model('Receipt', receipt);
