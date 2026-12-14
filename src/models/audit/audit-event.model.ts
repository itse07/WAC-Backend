import { Schema, model } from 'mongoose';
import { createdOnlyOptions, ref, optionalRef, text } from '../schema-fields';

const audit = new Schema({
  actorId: ref('Account'), action: text, entityType: text, entityId: { type: Schema.Types.ObjectId, required: true },
  description: text, centerId: optionalRef('Center'),
}, createdOnlyOptions);
audit.index({ centerId: 1, createdAt: -1 });
audit.index({ entityType: 1, entityId: 1, createdAt: -1 });
export const AuditEvent = model('AuditEvent', audit);
