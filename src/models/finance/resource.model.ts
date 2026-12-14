import { Schema, model } from 'mongoose';
import { schemaOptions, text, active } from '../schema-fields';

const resource = new Schema({
  name: { ...text, unique: true }, type: { type: String, enum: ['cash', 'in_kind'], required: true },
  unit: text, currency: { type: String, match: /^[A-Z]{3}$/ }, isActive: active,
}, schemaOptions);
resource.index({ currency: 1 }, {
  name: 'one_cash_resource_per_currency', unique: true, partialFilterExpression: { type: 'cash' },
});
export const Resource = model('Resource', resource);
