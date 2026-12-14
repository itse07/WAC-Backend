import { Schema, model } from 'mongoose';
import { schemaOptions, text, active, zero, code } from '../schema-fields';

const center = new Schema({
  name: text, code, serviceArea: text, address: text, phone: text, isActive: active, staffingVersion: zero,
}, schemaOptions);
export const Center = model('Center', center);
