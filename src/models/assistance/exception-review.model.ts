import { Schema, model } from 'mongoose';
import { reviewStatuses } from '../../types/domain';
import { schemaOptions, ref, optionalRef, text, date } from '../schema-fields';

const exceptionReview = new Schema({
  enrollmentId: ref('Enrollment'), requestedBy: ref('Account'), reason: text, requestedAt: date,
  decision: { type: String, enum: reviewStatuses, default: 'pending', required: true }, decidedBy: optionalRef('Account'),
  decidedAt: Date, decisionNotes: String,
}, schemaOptions);
exceptionReview.index({ enrollmentId: 1, decision: 1, createdAt: -1 });
exceptionReview.index({ enrollmentId: 1 }, {
  name: 'one_open_or_approved_exception', unique: true, partialFilterExpression: { decision: { $in: ['pending', 'approved'] } },
});
export const ExceptionReview = model('ExceptionReview', exceptionReview);
