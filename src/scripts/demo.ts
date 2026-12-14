import { createHash, randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { compare } from 'bcryptjs';
import { Types, type ClientSession } from 'mongoose';
import { pingDatabase, readyDatabase, transaction } from '../config/db';
import { Account, Activity, Beneficiary, Category, Center, Donor, Employment, Enrollment, ExceptionReview,
  FinancialRequest, Funding, Project, RegistrationPoint, Resource, collections,
} from '../models';
import { passwordHash } from '../services/auth';
import { audit } from '../services/common';
import { recordDelivery } from '../services/assistance';
import { recordExpense, recordReceipt } from '../services/finance';
import { changeActivity, changeProject } from '../services/projects';
import type { Actor, Role } from '../types/domain';

const seedId = (key: string) => new Types.ObjectId(createHash('sha256').update('wac-demo-v1:' + key).digest('hex').slice(0, 24));
const emailFor = (key: string) => key + '@demo.wac.test';
const days = (anchor: Date, offset: number) => new Date(anchor.getTime() + offset * 86_400_000);
const categories = [
  ['DIVORCED', 'Divorced Women', 'المطلقات'], ['WIDOW', 'Widows', 'الأرامل'],
  ['PREGNANT', 'Pregnant Women', 'الحوامل'], ['NURSING', 'Breastfeeding Women', 'مرضعات'],
  ['CANCER', 'Cancer Patients', 'مريضات السرطان'], ['HEAD_OF_HOUSEHOLD', 'Female Heads of Households', 'معيلات الأسر'],
  ['WAR_INJURED', 'War-Injured Women', 'مصابات الحروب'], ['DISABILITY', 'Women with Disabilities', 'ذوات الإعاقة'],
  ['ELDERLY', 'Elderly Women', 'كبيرات السن'],
] as const;
const beneficiaryNames = [
  'آية محمود أبو الخير', 'هالة فؤاد النجار', 'ريم خالد الأسطل', 'مريم عادل شهاب', 'ليان فادي أبو وردة',
  'دعاء يوسف مرتجى', 'حنان طارق النحال', 'إسراء محمد أبو عودة', 'سجى أحمد منصور', 'ميساء سامي بركات',
  'رنا أنور الحلو', 'هناء خليل شرف', 'نور نبيل أبو طه', 'سحر رائد مسلم', 'بسمة وليد صيام',
  'أمل إياد المصري', 'عبير حسني المدهون', 'إيمان مازن القيشاوي', 'سهى ياسر الديري', 'رباب وائل السقا',
  'ياسمين عمر أبو زيد', 'نجوى أمين حمدان', 'صفاء نادر عيسى', 'نسرين جمال الجمل', 'سمية حاتم أبو عيشة',
  'وفاء غسان الحداد', 'زينة زياد سلامة', 'فاتن شادي أبو حليمة', 'رائدة فهد المغربي', 'هدى هاني سليمان',
];
const centerDefinitions = [
  ['gaza', 'Gaza Center', 'GAZA', 'غزة وشمال غزة', 'حي الرمال، غزة', 'هديل تيسير شاهين', 'لينا زياد أبو رحمة',
    'سمر ماجد صالح', 'دعاء فوزي عوض', 'ندى محمود رجب'],
  ['south', 'Southern Gaza Center', 'SOUTH', 'خان يونس ورفح', 'حي الأمل، خان يونس', 'منال سعيد الفرا',
    'ياسمين علاء البرغوثي', 'وفاء رامي شاهين', 'نجوى حسن زعرب', 'تغريد أمجد القدرة'],
] as const;
const donorDefinitions = [
  ['olive', 'Olive Branch Solidarity Fund', 'سامي خليل العطار'],
  ['coast', 'Coastal Community Foundation', 'نوال فريد العبد'],
  ['bridge', 'Bridge for Families Trust', 'هدى نبيل سليمان'],
] as const;
const resourceDefinitions = [
  { name: 'USD', type: 'cash', unit: 'USD', currency: 'USD' },
  { name: 'ILS', type: 'cash', unit: 'ILS', currency: 'ILS' },
  { name: 'Food Parcels', type: 'in_kind', unit: 'parcel' },
  { name: 'Hygiene Kits', type: 'in_kind', unit: 'kit' },
  { name: 'Blankets', type: 'in_kind', unit: 'blanket' },
  { name: 'Medical Supplies', type: 'in_kind', unit: 'pack' },
] as const;

interface DemoAccount { key: string; role: Role; name: string; center?: string; beneficiary?: number; donor?: string }
const demoAccounts: DemoAccount[] = [
  { key: 'admin', role: 'administrator', name: 'سلمى إبراهيم خضر' },
  ...centerDefinitions.flatMap(([center, , , , , manager, coordinator, accountant, officer1, officer2]): DemoAccount[] => [
    { key: 'manager.' + center, role: 'manager', name: manager, center },
    { key: 'coordinator.' + center, role: 'coordinator', name: coordinator, center },
    { key: 'accountant.' + center, role: 'accountant', name: accountant, center },
    { key: 'registration.' + center + '.1', role: 'registration_officer', name: officer1, center },
    { key: 'registration.' + center + '.2', role: 'registration_officer', name: officer2, center },
  ]),
  ...donorDefinitions.map(([donor, , name]): DemoAccount => ({ key: 'donor.' + donor, role: 'donor', name, donor })),
  ...beneficiaryNames.slice(0, 10).map((name, beneficiary): DemoAccount => ({
    key: 'beneficiary.' + String(beneficiary + 1).padStart(2, '0'), role: 'beneficiary', name, beneficiary,
  })),
];

async function credentialsFile(path: string) {
  function parse(markdown: string) {
    const lines = markdown.matchAll(/^\| [a-z_]+ \| `([^\s`]+)` \| `([^\s`]+)` \|$/gm);
    return new Map(Array.from(lines, ([, email, password]) => [email, password]));
  }
  try {
    return parse(await readFile(path, 'utf8'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  const credentials = new Map(demoAccounts.map(account => [emailFor(account.key), randomBytes(20).toString('base64url')]));
  try {
    await writeFile(path, credentialMarkdown(credentials, 'Credentials prepared for the next seed run.'), { flag: 'wx', mode: 0o600 });
    return credentials;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    return parse(await readFile(path, 'utf8'));
  }
}

function credentialMarkdown(credentials: Map<string, string>, status: string) {
  const headings = ['# WAC demonstration logins', '', status, '',
    '| Role | Email | Password |', '| --- | --- | --- |'];
  const rows = demoAccounts.flatMap(account => {
    const email = emailFor(account.key);
    const password = credentials.get(email);
    return password ? ['| ' + account.role + ' | `' + email + '` | `' + password + '` |'] : [];
  });
  return [...headings, ...rows, ''].join('\n');
}

function beneficiaryId(index: number) { return seedId('beneficiary:' + index); }
function activityId(key: string) { return seedId('activity:' + key); }
function enrollmentId(activity: string, index: number) { return seedId('enrollment:' + activity + ':' + index); }
function fundingId(project: number, donor: string) { return seedId('funding:' + project + ':' + donor); }
function accountId(key: string) { return seedId('account:' + key); }

async function baseData(anchor: Date, credentials: Map<string, string>) {
  const encrypted = new Map<string, string>();
  for (const account of demoAccounts) {
    const email = emailFor(account.key);
    if (account.role === 'administrator' ? await Account.exists({ role: 'administrator' }) : await Account.exists({ _id: accountId(account.key) })) continue;
    const password = credentials.get(email) ?? randomBytes(20).toString('base64url');
    credentials.set(email, password);
    encrypted.set(email, await passwordHash(password));
  }

  return transaction(async session => {
    let admin = await Account.findOne({ role: 'administrator' }).session(session);
    if (!admin) {
      const data = demoAccounts[0];
      admin = await new Account({
        _id: accountId(data.key), fullName: data.name, email: emailFor(data.key),
        passwordHash: encrypted.get(emailFor(data.key)), role: 'administrator',
      }).save({ session });
      await audit(session, admin, 'created', 'account', admin);
    }

    for (const [key, name, code, serviceArea, address] of centerDefinitions) {
      const _id = seedId('center:' + key);
      if (!await Center.exists({ _id }).session(session)) {
        await new Center({ _id, code, name, serviceArea, address, createdAt: anchor,
          phone: '05980000' + (key === 'gaza' ? '01' : '02') }).save({ session });
      }
      for (let n = 0; n < 2; n++) {
        const pointId = seedId('point:' + key + ':' + n);
        if (!await RegistrationPoint.exists({ _id: pointId }).session(session)) {
          await new RegistrationPoint({ _id: pointId, centerId: _id,
            name: (n ? 'Community Outreach Desk' : 'Main Registration Desk'), location: address }).save({ session });
        }
      }
    }

    for (const [code, nameEn, nameAr] of categories) {
      await Category.updateOne({ code }, { $setOnInsert: { _id: seedId('category:' + code), nameEn, nameAr,
        createdAt: anchor, updatedAt: anchor } }, { upsert: true, timestamps: false, session });
    }
    const categoryIds = new Map((await Category.find({ code: { $in: categories.map(entry => entry[0]) } }).session(session))
      .map(category => [category.code, category._id]));

    for (const { name, type, unit, ...rest } of resourceDefinitions) {
      const filter = 'currency' in rest ? { currency: rest.currency, type } : { name, type };
      await Resource.updateOne(filter, { $setOnInsert: { _id: seedId('resource:' + name), name, unit,
        createdAt: anchor, updatedAt: anchor } }, { upsert: true, timestamps: false, session });
    }
    const usd = (await Resource.findOne({ type: 'cash', currency: 'USD' }).session(session))!._id;
    const meals = (await Resource.findOne({ type: 'in_kind', name: 'Food Parcels' }).session(session))!._id;
    const hygiene = (await Resource.findOne({ type: 'in_kind', name: 'Hygiene Kits' }).session(session))!._id;

    for (const [key, organizationName, contactPerson] of donorDefinitions) {
      const _id = seedId('donor:' + key);
      if (!await Donor.exists({ _id }).session(session)) {
        await new Donor({ _id, organizationName, contactPerson, email: emailFor('contact.' + key),
          phone: '059810000' + (donorDefinitions.findIndex(row => row[0] === key) + 1), address: 'Community liaison office' }).save({ session });
      }
    }

    async function addAccounts(beneficiaries: boolean) {
      for (const account of demoAccounts.filter(candidate => (candidate.role === 'beneficiary') === beneficiaries && candidate.role !== 'administrator')) {
        const _id = accountId(account.key);
        if (await Account.exists({ _id }).session(session)) continue;
        const centerId = account.center ? seedId('center:' + account.center) : undefined;
        await new Account({
          _id, fullName: account.name, email: emailFor(account.key), passwordHash: encrypted.get(emailFor(account.key)),
          role: account.role, centerId, donorId: account.donor ? seedId('donor:' + account.donor) : undefined,
          beneficiaryId: account.beneficiary === undefined ? undefined : beneficiaryId(account.beneficiary), createdBy: admin!._id,
        }).save({ session });
        await audit(session, admin!, 'created', 'account', { _id }, centerId);
      }
    }
    await addAccounts(false);
    for (const [index, fullName] of beneficiaryNames.entries()) {
      const _id = beneficiaryId(index);
      if (await Beneficiary.exists({ _id }).session(session)) continue;
      const center = index < 15 ? 'gaza' : 'south';
      const officer = (index % 2) + 1;
      const primary = categories[index % categories.length][0];
      const assigned = [categoryIds.get(primary)!];
      if (index % 4 === 0) assigned.push(categoryIds.get(categories[(index + 3) % categories.length][0])!);
      const governorate = center === 'gaza' ? 'غزة' : 'خان يونس';
      await new Beneficiary({
        _id, fullName, phone: '05990000' + String(index + 1).padStart(2, '0'),
        nationalId: String(990_000_001 + index), beneficiaryCode: 'WAC-DEMO-' + String(index + 1).padStart(3, '0'),
        ageAtRegistration: 20 + (index * 7 % 54), maritalStatus: ['متزوجة', 'أرملة', 'مطلقة', 'عزباء'][index % 4],
        educationLevel: ['ثانوية', 'بكالوريوس', 'دبلوم'][index % 3],
        governorateBeforeDisplacement: governorate, governorateAfterDisplacement: governorate,
        areaBeforeDisplacement: index % 2 ? 'البلد' : 'الوسط', areaAfterDisplacement: index % 2 ? 'حي الأمل' : 'مركز الإيواء',
        registrationPointId: seedId('point:' + center + ':' + (officer - 1)),
        registeredBy: accountId('registration.' + center + '.' + officer), registrationDate: days(anchor, -290), categoryIds: assigned,
      }).save({ session });
      const actor = { ...(await Account.findById(accountId('registration.' + center + '.' + officer)).session(session))!.toObject() };
      await audit(session, actor, 'registered', 'beneficiary', { _id }, seedId('center:' + center));
    }
    await addAccounts(true);

    await addProjects(anchor, { usd, meals, hygiene }, session);
  });
}

async function addProjects(anchor: Date, resources: Record<'usd' | 'meals' | 'hygiene', Types.ObjectId>, session: ClientSession) {
  const projects = [
    ['gaza', 'Gaza Family Recovery', 'active'], ['south', 'Winter Food Support', 'active'],
    ['south', 'Southern Hygiene Support', 'approved'], ['gaza', 'Women Back to Work', 'pending_approval'],
    ['south', 'Household Accessibility Supplies', 'draft'], ['gaza', 'Displacement Support Pilot', 'rejected'],
  ] as const;
  for (const [index, [center, title, status]] of projects.entries()) {
    const _id = seedId('project:' + index);
    if (await Project.exists({ _id }).session(session)) continue;
    const reviewed = ['approved', 'active', 'rejected'].includes(status);
    await new Project({
      _id, title, status, description: 'Fictional WAC demonstration project for ' + title.toLowerCase() + '.',
      centerId: seedId('center:' + center), coordinatorId: accountId('coordinator.' + center),
      projectCode: 'PRJ-DEMO-' + (index + 1), targetCategoryIds: [], targetBeneficiaryCount: 50,
      currency: 'USD', proposedBudget: 600_000, startDate: days(anchor, -280), endDate: days(anchor, index === 1 ? -150 : 120),
      reviewedBy: reviewed ? accountId('manager.' + center) : undefined, reviewedAt: reviewed ? days(anchor, -270) : undefined,
      rejectionReason: status === 'rejected' ? 'Revise the field implementation plan.' : undefined,
    }).save({ session });
  }

  const activities = [
    ['old-cash', 0, 'Winter Cash Distribution', 'cash_assistance', 'usd', -246, -236, -230, false],
    ['recent-cash', 0, 'Emergency Household Cash', 'cash_assistance', 'usd', -43, -36, -32, false],
    ['open-cash', 0, 'Family Cash Assistance', 'cash_assistance', 'usd', -6, 21, 28, true],
    ['work', 0, 'Community Center Employment', 'employment', null, -20, 17, 22, true],
    ['winter-food', 1, 'Winter Food Parcels', 'in_kind_assistance', 'meals', -240, -232, -227, false],
    ['hygiene', 2, 'Southern Hygiene Kits', 'in_kind_assistance', 'hygiene', -5, 16, 20, true],
  ] as const;
  const applications = [
    ['old-cash', 0, 'approved'], ['recent-cash', 1, 'approved'], ['recent-cash', 2, 'approved'],
    ['open-cash', 3, 'approved'], ['open-cash', 4, 'pending'],
    ['work', 7, 'approved'], ['work', 8, 'approved'], ['winter-food', 16, 'approved'], ['hygiene', 18, 'pending'],
  ] as const;
  for (const [key, projectIndex, title, type, resource, start, end, activityAt, open] of activities) {
    const _id = activityId(key);
    if (await Activity.exists({ _id }).session(session)) continue;
    const per = type === 'cash_assistance' ? 15_000 : resource ? 100 : 0;
    const project = projects[projectIndex];
    const code = 'ACT-DEMO-' + key.toUpperCase();
    await new Activity({
      _id, title, description: 'Fictional demonstration activity.', activityType: type, activityCode: code,
      projectId: seedId('project:' + projectIndex), resourceId: resource ? resources[resource] : undefined,
      quantityPerBeneficiary: per, plannedQuantity: per * 20, maximumBeneficiaries: 20, allocatedBudget: 90_000,
      registrationStartDate: days(anchor, start), registrationEndDate: days(anchor, end), activityDate: days(anchor, activityAt),
      status: project[2] === 'approved' ? 'scheduled' : 'active', enrollmentOpen: open,
      publicLinkKey: randomBytes(24).toString('base64url'),
      enrollmentCount: applications.filter(row => row[0] === key).length,
    }).save({ session });

    for (const [, index, status] of applications.filter(row => row[0] === key)) {
      const officer = accountId('registration.' + project[0] + '.1');
      await new Enrollment({
        _id: enrollmentId(key, index), activityId: _id, beneficiaryId: beneficiaryId(index), enteredBy: officer,
        channel: 'in_person', status, submittedAt: days(anchor, start + 1),
        reviewedBy: status === 'approved' ? accountId('coordinator.' + project[0]) : undefined,
        reviewedAt: status === 'approved' ? days(anchor, start + 2) : undefined,
      }).save({ session });
    }
  }

  const pledges = [
    [0, 'olive', 'usd', 320_000, 'approved'], [0, 'coast', 'hygiene', 5000, 'approved'],
    [0, 'bridge', 'meals', 10_000, 'declined'], [1, 'coast', 'meals', 9000, 'approved'],
    [2, 'bridge', 'hygiene', 6000, 'pending'], [2, 'olive', 'usd', 110_000, 'declined'],
  ] as const;
  for (const [project, donor, resource, pledgedQuantity, decision] of pledges) {
    const _id = fundingId(project, donor);
    if (await Funding.exists({ _id }).session(session)) continue;
    await new Funding({
      _id, projectId: seedId('project:' + project), donorId: seedId('donor:' + donor), resourceId: resources[resource],
      pledgedQuantity, decision, forwardedAt: days(anchor, -265), decisionAt: decision === 'pending' ? undefined : days(anchor, -260),
    }).save({ session });
  }

  for (const [index, status] of ['approved', 'pending', 'rejected'].entries()) {
    const _id = seedId('financial:' + index);
    if (await FinancialRequest.exists({ _id }).session(session)) continue;
    await new FinancialRequest({
      _id, activityId: activityId('open-cash'), requestedBy: accountId('coordinator.gaza'),
      amount: [12_500, 8500, 2000][index], currency: 'USD', purpose: ['Field venue hire', 'Accessibility transport', 'Equipment rental'][index],
      status, requestDate: days(anchor, -5), reviewedBy: status === 'pending' ? undefined : accountId('manager.gaza'),
      reviewedAt: status === 'pending' ? undefined : days(anchor, -4), rejectionReason: status === 'rejected' ? 'Use existing equipment.' : undefined,
    }).save({ session });
  }
}

async function demoActor(key: string): Promise<Actor> {
  const account = await Account.findById(accountId(key));
  if (!account) throw new Error('A required demo account is missing.');
  return account;
}

async function operations(anchor: Date) {
  const gazaAccountant = await demoActor('accountant.gaza');
  const southAccountant = await demoActor('accountant.south');
  const gazaCoordinator = await demoActor('coordinator.gaza');
  const southCoordinator = await demoActor('coordinator.south');
  await recordReceipt(gazaAccountant, { fundingId: fundingId(0, 'olive'), quantity: 120_000,
    receivedAt: days(anchor, -255), referenceNumber: 'DEMO-R-USD-1' });
  await recordReceipt(gazaAccountant, { fundingId: fundingId(0, 'olive'), quantity: 80_000,
    receivedAt: days(anchor, -253), referenceNumber: 'DEMO-R-USD-2' });
  await recordReceipt(gazaAccountant, { fundingId: fundingId(0, 'coast'), quantity: 5000,
    receivedAt: days(anchor, -252), referenceNumber: 'DEMO-R-KIT-1' });
  await recordReceipt(southAccountant, { fundingId: fundingId(1, 'coast'), quantity: 9000,
    receivedAt: days(anchor, -250), referenceNumber: 'DEMO-R-FOOD-1' });

  for (const [activity, index, offset, quantity] of [
    ['old-cash', 0, -230, 15_000], ['recent-cash', 1, -32, 10_000], ['recent-cash', 2, -32, 10_000],
    ['winter-food', 16, -227, 100],
  ] as const) {
    await recordDelivery(activity === 'winter-food' ? southCoordinator : gazaCoordinator, {
      enrollmentId: enrollmentId(activity, index), referenceNumber: 'DEMO-D-' + index, quantity,
    }, () => days(anchor, offset));
  }

  await recordExpense(gazaAccountant, { projectId: seedId('project:0'), financialRequestId: seedId('financial:0'),
    referenceNumber: 'DEMO-E-VENUE', amount: 7500, currency: 'USD', purpose: 'Field venue hire', expenseDate: days(anchor, -3) });
  await recordExpense(southAccountant, {
    referenceNumber: 'DEMO-E-OFFICE', amount: 15_000, currency: 'ILS', purpose: 'Center office supplies', expenseDate: days(anchor, -2),
  });

  await transaction(async session => {
    for (const [index, decision] of [[1, 'approved'], [2, 'pending']] as const) {
      const enrollment = enrollmentId('open-cash', index);
      const _id = seedId('exception:' + index);
      if (await ExceptionReview.exists({ _id }).session(session)) continue;
      const [application] = await Enrollment.create([{
        _id: enrollment, activityId: activityId('open-cash'), beneficiaryId: beneficiaryId(index),
        status: decision, enteredBy: gazaCoordinator._id, channel: 'staff_nomination', submittedAt: days(anchor, -3),
        reviewedBy: decision === 'approved' ? gazaCoordinator._id : undefined, reviewedAt: decision === 'approved' ? days(anchor, -1) : undefined,
      }], { session });
      await Activity.updateOne({ _id: activityId('open-cash') }, { $inc: { enrollmentCount: 1 } }, { session });
      const review = await new ExceptionReview({
        _id, enrollmentId: enrollment, reason: 'Documented emergency displacement and loss of essential household supplies.',
        requestedBy: gazaCoordinator._id, requestedAt: days(anchor, -3), decision,
        decidedBy: decision === 'approved' ? accountId('manager.gaza') : undefined,
        decidedAt: decision === 'approved' ? days(anchor, -2) : undefined,
        decisionNotes: decision === 'approved' ? 'Verified extraordinary household hardship.' : undefined,
      }).save({ session });
      await audit(session, gazaCoordinator, 'submitted', 'enrollment', application);
      await audit(session, gazaCoordinator, 'requested', 'exception', review);
      if (decision === 'approved') {
        const manager = (await Account.findById(accountId('manager.gaza')).session(session))!;
        await audit(session, manager, 'approved', 'exception', review);
        await audit(session, gazaCoordinator, 'approved', 'enrollment', application);
      }
    }
    for (const [index, status, position] of [[7, 'referred', 'Community outreach assistant'], [8, 'employed', 'Center records assistant']] as const) {
      const _id = seedId('employment:' + index);
      if (await Employment.exists({ _id }).session(session)) continue;
      const employment = await new Employment({
        _id, enrollmentId: enrollmentId('work', index), beneficiaryId: beneficiaryId(index),
        employerCenterId: gazaCoordinator.centerId, position, status, referredAt: days(anchor, -10),
        startedAt: status === 'employed' ? days(anchor, -7) : undefined,
      }).save({ session });
      await audit(session, gazaCoordinator, status, 'employment', employment);
    }
  });
  if ((await Activity.findById(activityId('winter-food')))?.status === 'active') {
    await changeActivity(southCoordinator, activityId('winter-food'), 'complete');
  }
  if ((await Project.findById(seedId('project:1')))?.status === 'active') {
    await changeProject(southCoordinator, seedId('project:1'), 'complete');
  }
}

export async function seedDemo(path: string) {
  await pingDatabase();
  await readyDatabase();
  const credentials = await credentialsFile(path);
  const prior = await Center.findById(seedId('center:gaza')).lean();
  const anchor = prior?.createdAt ?? new Date();
  await baseData(anchor, credentials);
  await operations(anchor);

  const verified = new Map<string, string>();
  for (const [email, password] of credentials) {
    const account = await Account.findOne({ email, isActive: true }).select('+passwordHash');
    if (account && await compare(password, account.passwordHash)) verified.set(email, password);
  }
  await writeFile(path, credentialMarkdown(verified,
    'These credentials matched their stored passwords at seed time. Keep this file private.'), { mode: 0o600 });
  const counts = Object.fromEntries(await Promise.all(collections.map(async model =>
    [model.collection.name, await model.countDocuments()] as const)));
  return { counts, demoLogins: verified.size };
}
