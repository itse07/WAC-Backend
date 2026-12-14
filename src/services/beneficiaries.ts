import { transaction } from '../config/db';
import { requireThat } from '../errors/api-error';
import { Account, Beneficiary, Category, RegistrationPoint } from '../models';
import type { Actor } from '../types/domain';
import type * as input from '../validators/input';
import type { Input } from '../validators/input';
import { passwordHash } from './auth';
import { businessDate } from './eligibility';
import { activeCenter, allow, audit, beneficiaryHome, byId, identifier, literal, owner, paginate,
  scopeCenter, search, validateCategories, verifyActive, type Id } from './common';

const candidateView = 'beneficiaryCode fullName categoryIds registrationPointId isActive';
const correctionView = 'beneficiaryCode fullName nationalId registrationPointId isActive';

function projectProfile(record: object, fields: string) {
  const allowed = fields.split(' ');
  return Object.fromEntries(Object.entries(record).filter(([key]) => key === '_id' || allowed.includes(key)));
}

export async function lookupIdentity(nationalId: string) {
  const match = await Beneficiary.findOne({ nationalId }).select('beneficiaryCode fullName').lean();
  if (!match) return { match: null };
  const words = match.fullName.split(/\s+/);
  const [initial] = Array.from(words.at(-1) ?? '');
  return { match: { beneficiaryCode: match.beneficiaryCode, maskedName: words.length > 1 ? words[0] + ' ' + initial + '…' : initial + '…' } };
}

export async function listBeneficiaries(actor: Actor, {
  centerId, isActive, categoryId, nationalId, beneficiaryCode, fullName, phone, ...query
}: Input<typeof input.beneficiariesQuery>) {
  const center = scopeCenter(actor, centerId);
  if (actor.role === 'coordinator') {
    requireThat(!nationalId && !phone, 403, 'Use a beneficiary name or code.', 'FORBIDDEN_FILTER');
  }
  const points = center ? await RegistrationPoint.find({ centerId: center }).select('_id').lean() : [];
  return paginate(Beneficiary, {
    ...(center && { registrationPointId: { $in: points.map(point => point._id) } }),
    ...(isActive !== undefined && { isActive }), ...(categoryId && { categoryIds: categoryId }), ...(nationalId && { nationalId }),
    ...(beneficiaryCode && { beneficiaryCode }), ...(fullName && { fullName: literal(fullName) }), ...(phone && { phone }),
    ...search(['fullName', 'beneficiaryCode',
      ...(actor.role === 'registration_officer' || actor.role === 'manager' ? ['nationalId'] : []),
      ...(actor.role === 'registration_officer' ? ['phone'] : [])], query.search),
  }, query, actor.role === 'coordinator' ? candidateView : actor.role === 'manager' ? correctionView : undefined);
}

export async function getBeneficiary(actor: Actor, id: Id) {
  if (actor.role === 'beneficiary') {
    owner(actor.beneficiaryId, id);
    const beneficiary = (await byId(Beneficiary, id)).toObject();
    const { notes: _notes, registeredBy: _registeredBy, ...profile } = beneficiary;
    const categories = await Category.find({ _id: { $in: profile.categoryIds } }).select('nameAr nameEn').lean();
    const point = await RegistrationPoint.findById(profile.registrationPointId).select('name').lean();
    return { ...profile, categories, registrationPointName: point?.name };
  }
  const { beneficiary, point } = await beneficiaryHome(id);
  scopeCenter(actor, point.centerId);
  if (actor.role !== 'registration_officer') {
    return projectProfile(beneficiary.toObject(), actor.role === 'manager' ? correctionView : candidateView);
  }
  const hasAccount = Boolean(await Account.exists({ beneficiaryId: id }));
  return { ...beneficiary.toObject(), hasAccount };
}

function validateBirth(dateOfBirth: Date | undefined, registrationDate: Date) {
  if (!dateOfBirth) return;
  const date = dateOfBirth.toISOString().slice(0, 10);
  const registrationDay = businessDate(registrationDate);
  const age = Number(registrationDay.slice(0, 4)) - Number(date.slice(0, 4)) -
    Number(registrationDay.slice(5) < date.slice(5));
  requireThat(date <= registrationDay && age <= 125, 422,
    'Date of birth is outside the supported range.', 'INVALID_BIRTH_DATE');
}

export async function createBeneficiary(actor: Actor, data: Input<typeof input.beneficiaryInput>) {
  validateBirth(data.dateOfBirth, new Date());
  return transaction(async session => {
    const point = await byId(RegistrationPoint, data.registrationPointId, session);
    scopeCenter(actor, point.centerId);
    await activeCenter(point.centerId, session);
    verifyActive(point.isActive, 'Registration point');
    await validateCategories(data.categoryIds, session);
    const record = await new Beneficiary({
      ...data, beneficiaryCode: identifier('WAC'), registeredBy: actor._id, registrationDate: new Date(),
    }).save({ session });
    await audit(session, actor, 'registered', 'beneficiary', record, point.centerId);
    return record;
  });
}

export async function updateBeneficiary(actor: Actor, id: Id, data: Input<typeof input.beneficiaryUpdate>) {
  if (actor.role === 'manager') {
    requireThat(Object.keys(data).every(key => key === 'nationalId' || key === 'isActive'), 403,
      'Use registration staff to edit profile details.', 'PROFILE_FIELDS_FORBIDDEN');
  } else {
    requireThat(data.isActive === undefined && data.nationalId === undefined, 403,
      'Only the home-center manager can correct identity or change eligibility status.', 'PROFILE_FIELDS_FORBIDDEN');
  }
  return transaction(async session => {
    const { beneficiary, point } = await beneficiaryHome(id, session);
    scopeCenter(actor, point.centerId);
    if (data.categoryIds) await validateCategories(data.categoryIds, session);
    validateBirth(data.dateOfBirth, beneficiary.registrationDate);
    beneficiary.set(data);
    if (data.dateOfBirth !== undefined) beneficiary.set('ageAtRegistration', undefined);
    if (data.ageAtRegistration !== undefined) beneficiary.set('dateOfBirth', undefined);
    await beneficiary.save({ session });
    await audit(session, actor, 'updated', 'beneficiary', beneficiary, point.centerId);
    return actor.role === 'manager' ? projectProfile(beneficiary.toObject(), correctionView) : beneficiary;
  });
}

export async function createBeneficiaryAccount(actor: Actor, id: Id, data: Input<typeof input.beneficiaryAccount>) {
  allow(actor, ['registration_officer']);
  const encrypted = await passwordHash(data.password);
  return transaction(async session => {
    const { beneficiary, point } = await beneficiaryHome(id, session);
    scopeCenter(actor, point.centerId);
    verifyActive(beneficiary.isActive, 'Beneficiary');
    const account = await new Account({
      email: data.email, passwordHash: encrypted, fullName: beneficiary.fullName,
      beneficiaryId: id, role: 'beneficiary', createdBy: actor._id,
    }).save({ session });
    await audit(session, actor, 'created', 'account', account, point.centerId);
    return account;
  });
}

export async function listCategories({ isActive, ...query }: Input<typeof input.centersQuery>) {
  return paginate(Category, { ...(isActive !== undefined && { isActive }), ...search(['nameEn', 'nameAr', 'code'], query.search) }, query);
}

export function getCategory(id: Id) {
  return byId(Category, id);
}

export async function saveCategory(actor: Actor, data: Input<typeof input.categoryInput>) {
  return transaction(async session => {
    const category = await new Category(data).save({ session });
    await audit(session, actor, 'created', 'category', category);
    return category;
  });
}

export async function updateCategory(actor: Actor, id: Id, data: Input<typeof input.categoryUpdate>) {
  return transaction(async session => {
    const category = await byId(Category, id, session);
    category.set(data);
    await category.save({ session });
    await audit(session, actor, 'updated', 'category', category);
    return category;
  });
}
