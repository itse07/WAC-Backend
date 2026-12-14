import { Schema, model } from 'mongoose';
import { roles } from '../../types/domain';
import { schemaOptions, optionalRef, text, email, active, zero } from '../schema-fields';

const account = new Schema({
  fullName: text, email: { ...email, unique: true }, passwordHash: { ...text, select: false },
  role: { type: String, enum: roles, required: true }, centerId: optionalRef('Center'),
  beneficiaryId: optionalRef('Beneficiary'), donorId: optionalRef('Donor'), isActive: active,
  lastLoginAt: Date, createdBy: optionalRef('Account'), sessionVersion: zero,
}, schemaOptions);
account.pre('validate', function () {
  const staff = ['manager', 'coordinator', 'registration_officer', 'accountant'].includes(this.role);
  if (Boolean(this.centerId) !== staff || Boolean(this.beneficiaryId) !== (this.role === 'beneficiary') ||
      Boolean(this.donorId) !== (this.role === 'donor')) {
    this.invalidate('role', 'Role and account relationships must agree.');
  }
});
account.index({ role: 1 }, { name: 'one_administrator', unique: true, partialFilterExpression: { role: 'administrator' } });
account.index({ centerId: 1, role: 1 }, {
  name: 'one_active_center_lead_per_role', unique: true,
  partialFilterExpression: { isActive: true, role: { $in: ['manager', 'coordinator'] } },
});
account.index({ beneficiaryId: 1 }, { unique: true, partialFilterExpression: { beneficiaryId: { $type: 'objectId' } } });
account.index({ donorId: 1 }, { unique: true, partialFilterExpression: { donorId: { $type: 'objectId' } } });
account.index({ centerId: 1, createdAt: -1 });
export const Account = model('Account', account);
