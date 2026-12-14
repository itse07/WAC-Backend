import { Schema, model } from 'mongoose';
import { schemaOptions, text, email, active } from '../schema-fields';

const donor = new Schema({
  organizationName: text, contactPerson: text, email: { ...email, unique: true },
  phone: text, address: text, isActive: active,
}, schemaOptions);
export const Donor = model('Donor', donor);
