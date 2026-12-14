import { Schema, model } from 'mongoose';
import { schemaOptions, text, date, zero } from '../schema-fields';

const loginAttempt = new Schema({ _id: text, hits: zero, expiresAt: date }, { ...schemaOptions, timestamps: false });
loginAttempt.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const LoginAttempt = model('LoginAttempt', loginAttempt);
