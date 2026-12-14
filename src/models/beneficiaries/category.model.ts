import { Schema, model } from 'mongoose';
import { schemaOptions, text, active, code } from '../schema-fields';

const category = new Schema({ code, nameEn: text, nameAr: text, isActive: active }, schemaOptions);
export const Category = model('BeneficiaryCategory', category);
