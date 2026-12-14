import { Schema, model } from 'mongoose';
import { schemaOptions, ref, text, active, date, zero, code } from '../schema-fields';

const beneficiary = new Schema({
  beneficiaryCode: code, nationalId: { ...text, unique: true, match: /^\d{9}$/ }, fullName: text, phone: text,
  dateOfBirth: Date, ageAtRegistration: { type: Number, min: 0, max: 125, validate: Number.isInteger },
  maritalStatus: text, educationLevel: text, disabilityType: String, governorateBeforeDisplacement: text,
  areaBeforeDisplacement: text, governorateAfterDisplacement: text, areaAfterDisplacement: text,
  categoryIds: { type: [ref('BeneficiaryCategory')], validate: (ids: unknown[]) => new Set(ids.map(String)).size === ids.length },
  registrationPointId: ref('RegistrationPoint'), registeredBy: ref('Account'), registrationDate: date,
  isActive: active, notes: String, eligibilityVersion: zero, latestDeliveryAt: Date,
}, schemaOptions);
beneficiary.pre('validate', function () {
  if (Boolean(this.dateOfBirth) === (this.ageAtRegistration != null)) {
    this.invalidate('dateOfBirth', 'Store either date of birth or age at registration.');
  }
});
beneficiary.index({ registrationPointId: 1, registrationDate: -1 });
beneficiary.index({ categoryIds: 1, isActive: 1 });
beneficiary.index({ phone: 1 });
beneficiary.index({ isActive: 1, latestDeliveryAt: 1 });
export const Beneficiary = model('Beneficiary', beneficiary);
