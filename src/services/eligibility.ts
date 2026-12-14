import type { ClientSession } from 'mongoose';
import { Beneficiary, Employment, Enrollment } from '../models';
import { requireThat } from '../errors/api-error';
import type { Actor } from '../types/domain';
import { activeCenter, activityContext, beneficiaryHome, byId, owner, same, scopeCenter, type Id } from './common';
import { isOpen } from './projects';

const gazaCalendar = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Gaza', year: 'numeric', month: '2-digit', day: '2-digit' });

export function businessDate(timestamp: Date) {
  const parts = gazaCalendar.formatToParts(timestamp);
  return ['year', 'month', 'day'].map(part => parts.find(item => item.type === part)!.value).join('-');
}

export function addCalendarMonths(day: string, months: number) {
  const [year, month, date] = day.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, month + months, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 + months, Math.min(date, lastDay))).toISOString().slice(0, 10);
}

export async function lockBeneficiary(id: Id, session: ClientSession) {
  const beneficiary = await Beneficiary.findOneAndUpdate({ _id: id },
    { $inc: { eligibilityVersion: 1 } }, { session, timestamps: false, returnDocument: 'after' });
  requireThat(beneficiary, 404, 'The beneficiary record was not found.', 'NOT_FOUND');
  return beneficiary;
}

export class EligibilityService {
  static async verify(
    beneficiary: { _id: Id; isActive: boolean; categoryIds: Id[]; latestDeliveryAt?: Date | null },
    project: { centerId: Id; targetCategoryIds: Id[] }, activityType: string, now: Date, session?: ClientSession,
  ) {
    const lastDeliveryDate = beneficiary.latestDeliveryAt ? businessDate(beneficiary.latestDeliveryAt) : null;
    const nextEligibleDate = lastDeliveryDate ? addCalendarMonths(lastDeliveryDate, 6) : null;
    const matchesTarget = !project.targetCategoryIds.length ||
      project.targetCategoryIds.some(target => beneficiary.categoryIds.some(category => same(category, target)));
    const assistance = activityType !== 'employment';
    const employmentRestriction = assistance && !!await Employment.exists({
      beneficiaryId: beneficiary._id, employerCenterId: project.centerId, status: 'employed',
    }).session(session ?? null);
    const waiting = assistance && !!nextEligibleDate && businessDate(now) < nextEligibleDate;
    const otherwiseEligible = beneficiary.isActive && matchesTarget;
    const eligible = otherwiseEligible && !waiting && !employmentRestriction;
    const reason = !beneficiary.isActive ? 'The beneficiary is inactive'
      : !matchesTarget ? 'The beneficiary does not match the project target categories'
      : waiting && employmentRestriction ? 'Previous assistance received within six months and active employment at this center'
      : waiting ? 'Previous assistance received within six months'
      : employmentRestriction ? 'Active employment at the assisting center'
      : 'The beneficiary meets the activity eligibility rules';
    return { eligible, lastDeliveryDate, nextEligibleDate, reason,
      exceptionRequired: otherwiseEligible && !eligible, employmentRestriction };
  }

  static async forActor(actor: Actor, beneficiaryId: Id, activityId: Id) {
    if (actor.role === 'beneficiary') owner(actor.beneficiaryId, beneficiaryId);
    const { activity, project } = await activityContext(activityId);
    if (actor.role !== 'beneficiary') scopeCenter(actor, project.centerId);
    if (actor.role === 'beneficiary') {
      const application = await Enrollment.exists({ beneficiaryId, activityId });
      if (!application) {
        requireThat(['approved', 'active'].includes(project.status) && isOpen(activity, new Date()),
          404, 'This activity is unavailable.', 'ACTIVITY_UNAVAILABLE');
        await activeCenter(project.centerId);
      }
      return this.verify(await byId(Beneficiary, beneficiaryId), project, activity.activityType, new Date());
    }
    const { beneficiary, point } = await beneficiaryHome(beneficiaryId);
    requireThat(same(point.centerId, project.centerId) || Boolean(await Enrollment.exists({ beneficiaryId, activityId })),
      403, 'An enrollment is required to check a beneficiary from another center.', 'CENTER_FORBIDDEN');
    return this.verify(beneficiary, project, activity.activityType, new Date());
  }
}
