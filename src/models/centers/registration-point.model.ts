import { Schema, model } from 'mongoose';
import { schemaOptions, ref, text, active } from '../schema-fields';

const point = new Schema({ centerId: ref('Center'), name: text, location: text, isActive: active }, schemaOptions);
point.index({ centerId: 1, name: 1 }, { unique: true });
export const RegistrationPoint = model('RegistrationPoint', point);
