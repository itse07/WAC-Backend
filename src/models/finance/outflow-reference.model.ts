import { Schema, model } from 'mongoose';
import { createdOnlyOptions, ref, text } from '../schema-fields';

const outflow = new Schema({
  centerId: ref('Center'), referenceNumber: text, kind: { type: String, enum: ['expense', 'delivery'], required: true },
}, createdOnlyOptions);
outflow.index({ centerId: 1, referenceNumber: 1 }, { unique: true });
export const OutflowReference = model('OutflowReference', outflow);
