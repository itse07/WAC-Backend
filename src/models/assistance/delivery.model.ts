import { Schema, model } from 'mongoose';
import { schemaOptions, ref, optionalRef, text, date, positive } from '../schema-fields';

const delivery = new Schema({
  enrollmentId: { ...ref('Enrollment'), unique: true }, beneficiaryId: ref('Beneficiary'), activityId: ref('Activity'),
  projectId: ref('Project'), centerId: ref('Center'), resourceId: ref('Resource'), quantity: positive,
  deliveredAt: date, deliveredBy: ref('Account'), exceptionReviewId: optionalRef('ExceptionReview'),
  referenceNumber: text, requestHash: { ...text, select: false },
}, schemaOptions);
delivery.index({ centerId: 1, referenceNumber: 1 }, { unique: true });
delivery.index({ beneficiaryId: 1, deliveredAt: -1 });
delivery.index({ projectId: 1, resourceId: 1 });
export const Delivery = model('AssistanceDelivery', delivery);
