import { Schema, model } from 'mongoose';
import { createdOnlyOptions, ref, text, date, count } from '../schema-fields';

const session = new Schema({
  accountId: ref('Account'), tokenHash: { ...text, unique: true, select: false },
  expiresAt: date, revokedAt: Date, sessionVersion: count,
}, createdOnlyOptions);
session.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
session.index({ accountId: 1, revokedAt: 1, sessionVersion: 1 });
export const Session = model('Session', session);
