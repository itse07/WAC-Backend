import { Schema, model } from 'mongoose';
import { schemaOptions, ref, zero } from '../schema-fields';

const balance = new Schema({
  projectId: ref('Project'), resourceId: ref('Resource'), availableQuantity: zero, totalReceived: zero,
  totalDelivered: zero, totalExpenses: zero,
}, schemaOptions);
balance.index({ projectId: 1, resourceId: 1 }, { unique: true });
export const Balance = model('ResourceBalance', balance);
