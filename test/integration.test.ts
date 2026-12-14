import assert from 'node:assert/strict';
import { mkdtemp, readFile, unlink, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { startHttp } from './http';

interface Row { _id: string; [key: string]: unknown }
interface Envelope<T> { success: boolean; code?: string; message: string; data: T }
interface Page<T> { items: T[]; pagination: { total: number } }

test('WAC HTTP workflows against a disposable MongoDB replica set', { timeout: 220_000 }, async t => {
  const repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  t.after(() => repl.stop());
  const folder = await mkdtemp(join(tmpdir(), 'wac-integration-'));
  const credentialsPath = join(folder, 'DEMO_CREDENTIALS.local.md');
  t.after(async () => {
    await unlink(credentialsPath).catch(() => {});
    await rmdir(folder);
  });
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = repl.getUri();
  process.env.SESSION_SECRET = randomBytes(48).toString('base64url');
  process.env.SESSION_EXPIRES_IN = '7d';
  process.env.CORS_ORIGINS = 'http://localhost:5173';
  const { closeDatabase } = await import('../src/config/db.js');
  const { seedDemo } = await import('../src/scripts/demo.js');
  const { recordDelivery } = await import('../src/services/assistance.js');
  const { addCalendarMonths, businessDate } = await import('../src/services/eligibility.js');
  const db = await import('../src/models/index.js');
  const app = (require('../src/app') as typeof import('../src/app')).default;
  t.after(closeDatabase);
  const initialSeed = await seedDemo(credentialsPath);
  const credentials = new Map(Array.from((await readFile(credentialsPath, 'utf8'))
    .matchAll(/^\| [a-z_]+ \| `([^\s`]+)` \| `([^\s`]+)` \|$/gm), ([, email, password]) => [email, password]));

  assert.equal(initialSeed.demoLogins, 24);
  assert.equal(initialSeed.counts.beneficiaries, 30);
  const http = await startHttp(app);
  t.after(http.close);
  const request = <T = Row>(method: string, path: string, token?: string, body?: object) =>
    http.request<Envelope<T>>(method, '/api' + path, { token, body });
  function expectOk<T>(result: { status: number; body: Envelope<T> }, expected = 200) {
    assert.equal(result.status, expected, JSON.stringify(result.body));
    assert.equal(result.body.success, true);
    return result.body.data;
  }
  function expectError(result: { status: number; body: Envelope<unknown> }, expected: number, code?: string) {
    assert.equal(result.status, expected, JSON.stringify(result.body));
    assert.equal(result.body.success, false);
    if (code) assert.equal(result.body.code, code);
  }
  const demoEmail = (name: string) => name + '@demo.wac.test';
  const signIn = async (name: string) => {
    const email = demoEmail(name);
    return expectOk(await request<{ token: string; account: Row }>('POST', '/auth/login', undefined,
      { email: email.toUpperCase(), password: credentials.get(email) }));
  };
  const tokens: Record<string, string> = {};
  const password = 'Integration-only-phrase-927';
  const roles = {
    admin: 'administrator', 'manager.gaza': 'manager', 'coordinator.gaza': 'coordinator',
    'registration.gaza.1': 'registration_officer', 'accountant.gaza': 'accountant',
    'donor.olive': 'donor', 'beneficiary.01': 'beneficiary',
  };
  await t.test('01 successful login for every role and no secret fields in the response', async () => {
    for (const [name, role] of Object.entries(roles)) {
      const { token, account } = await signIn(name);
      tokens[name] = token;
      assert.equal(account.role, role);
      assert.equal('passwordHash' in account, false);
      assert.equal('sessionVersion' in account, false);
      assert.match(token, /^[A-Za-z0-9_-]{43}$/);
      const session = expectOk(await request<Row>('GET', '/auth/me', token));
      assert.deepEqual(account.permissions, session.permissions);
    }
    assert.equal(await db.Session.countDocuments({ tokenHash: { $in: Object.values(tokens) } }), 0);
  });
  for (const name of ['manager.south', 'coordinator.south', 'registration.south.1', 'accountant.south', 'donor.coast', 'beneficiary.02', 'beneficiary.03']) {
    tokens[name] = (await signIn(name)).token;
  }
  const admin = tokens.admin;
  const manager = tokens['manager.gaza'];
  const coordinator = tokens['coordinator.gaza'];
  const southCoordinator = tokens['coordinator.south'];
  const officer = tokens['registration.gaza.1'];
  const accountant = tokens['accountant.gaza'];
  const donor = tokens['donor.olive'];
  const beneficiaryToken = tokens['beneficiary.01'];
  const [gaza, south, point, usd, kits, olive, coast, openCash, pendingProject, originalBeneficiary, secondBeneficiary, categoryA, categoryB] = await Promise.all([
    db.Center.findOne({ code: 'GAZA' }).orFail(), db.Center.findOne({ code: 'SOUTH' }).orFail(),
    db.RegistrationPoint.findOne({ location: 'حي الرمال، غزة' }).orFail(), db.Resource.findOne({ currency: 'USD' }).orFail(),
    db.Resource.findOne({ name: 'Hygiene Kits' }).orFail(),
    db.Donor.findOne({ email: demoEmail('contact.olive') }).orFail(), db.Donor.findOne({ email: demoEmail('contact.coast') }).orFail(),
    db.Activity.findOne({ activityCode: 'ACT-DEMO-OPEN-CASH' }).orFail(), db.Project.findOne({ status: 'pending_approval' }).orFail(),
    db.Beneficiary.findOne({ beneficiaryCode: 'WAC-DEMO-001' }).orFail(), db.Beneficiary.findOne({ beneficiaryCode: 'WAC-DEMO-002' }).orFail(),
    db.Category.findOne({ code: 'DIVORCED' }).orFail(), db.Category.findOne({ code: 'WIDOW' }).orFail(),
  ]);
  const gazaId = String(gaza._id);
  const southId = String(south._id);
  const openCashId = String(openCash._id);
  const usdId = String(usd._id);
  const kitId = String(kits._id);
  const now = Date.now();
  const date = (days: number) => new Date(now + days * 86_400_000).toISOString();
  let serial = 100;
  const newProfile = (overrides: object = {}) => ({
    nationalId: String(990_010_000 + serial++), fullName: 'سلمى إياد حجازي', phone: '0598123000',
    ageAtRegistration: 29, maritalStatus: 'متزوجة', educationLevel: 'دبلوم',
    governorateBeforeDisplacement: 'غزة', areaBeforeDisplacement: 'المدينة', governorateAfterDisplacement: 'غزة',
    areaAfterDisplacement: 'حي الرمال', registrationPointId: String(point._id), categoryIds: [String(categoryA._id)], ...overrides,
  });
  const createProfile = async () => expectOk(await request('POST', '/beneficiaries', officer, newProfile()), 201);
  const memberAccount = (member: Row, email: string, token = officer) =>
    request('POST', '/beneficiaries/' + member._id + '/account', token, { email, password });
  const eligibility = (member: Row, activityId: string, token = coordinator) =>
    request<{ eligible: boolean; reason: string; employmentRestriction: boolean; lastDeliveryDate: string | null; nextEligibleDate: string | null }>(
      'GET', '/beneficiaries/' + member._id + '/eligibility?activityId=' + activityId, token);
  const nominate = async (member: Row, activityId: string, token = coordinator) =>
    expectOk(await request<{ enrollment: Row }>('POST', '/enrollments', token, {
      beneficiaryId: member._id, activityId, channel: 'staff_nomination',
    }), 201).enrollment;
  const enrollAtSouthDesk = async (member: Row, activityId: string) =>
    expectOk(await request<{ enrollment: Row }>('POST', '/enrollments', tokens['registration.south.1'], {
      nationalId: member.nationalId, activityId, channel: 'in_person',
    }), 201).enrollment;
  const approve = async (enrollment: Row, token = coordinator) => expectOk(await request('POST', '/enrollments/' + enrollment._id + '/approve', token));
  const deliver = (enrollment: Row, referenceNumber: string, token = coordinator, quantity = '25.00') =>
    request('POST', '/deliveries', token, { enrollmentId: enrollment._id, referenceNumber, quantity });
  const expense = (projectId: string, referenceNumber: string, amount: string, token = accountant) =>
    request('POST', '/expenses', token, { projectId, referenceNumber, amount, currency: 'USD', purpose: 'Authorized venue services' });
  const invite = async (projectId: string, resourceId: string, token: string, amount: string) => {
    const commitment = expectOk(await request('POST', '/projects/' + projectId + '/forward', token, {
      donorId: String(olive._id), resourceId, pledgedQuantity: amount,
    }), 201);
    expectOk(await request('POST', '/funding/' + commitment._id + '/decision', donor, { decision: 'approved' }));
    return commitment;
  };
  const receipt = (funding: Row, quantity: string, referenceNumber: string, token = accountant) =>
    request('POST', '/receipts', token, { fundingId: funding._id, quantity, referenceNumber });
  async function createActiveProject(options: { south?: boolean; stock?: boolean; funded?: string; targetCategoryIds?: string[] } = {}) {
    const token = options.south ? southCoordinator : coordinator;
    const managerToken = options.south ? tokens['manager.south'] : manager;
    const accountsToken = options.south ? tokens['accountant.south'] : accountant;
    const project = expectOk(await request('POST', '/projects', token, {
      title: 'Integration services ' + serial++, description: 'An integration fixture', targetCategoryIds: options.targetCategoryIds ?? [],
      targetBeneficiaryCount: 15, proposedBudget: '1000.00', currency: 'USD', startDate: date(-20), endDate: date(60),
    }), 201);
    expectOk(await request('POST', '/projects/' + project._id + '/submit', token));
    expectOk(await request('POST', '/projects/' + project._id + '/approve', managerToken));
    const funding = await invite(project._id, options.stock ? kitId : usdId, token, '400.00');
    if (options.funded) expectOk(await receipt(funding, options.funded, 'TEST-RECEIPT-' + serial++, accountsToken), 201);
    expectOk(await request('POST', '/projects/' + project._id + '/activate', token));
    return { project, funding };
  }
  async function createActivity(projectId: string, token = coordinator, options: { stock?: boolean; max?: number; employment?: boolean } = {}) {
    const activity = expectOk(await request('POST', '/activities', token, {
      projectId, title: 'Integration activity ' + serial++, description: 'An integration fixture',
      activityType: options.employment ? 'employment' : options.stock ? 'in_kind_assistance' : 'cash_assistance',
      resourceId: options.employment ? null : options.stock ? kitId : usdId,
      maximumBeneficiaries: options.max ?? 10, quantityPerBeneficiary: options.employment ? '0' : options.stock ? '2' : '25.00',
      plannedQuantity: options.employment ? '0' : options.stock ? '20' : '250.00', allocatedBudget: '200.00',
      registrationStartDate: date(-7), registrationEndDate: date(5), activityDate: date(10),
    }), 201);
    expectOk(await request('POST', '/activities/' + activity._id + '/schedule', token));
    expectOk(await request('POST', '/activities/' + activity._id + '/activate', token));
    expectOk(await request('PATCH', '/activities/' + activity._id + '/registration', token, { enrollmentOpen: true }));
    return activity;
  }

  await t.test('02 incorrect login credentials', async () => {
    expectError(await request('POST', '/auth/login', undefined, { email: demoEmail('admin'), password: 'incorrect' }), 401, 'INVALID_CREDENTIALS');
  });
  await t.test('03 protected route requires authentication', async () => {
    expectError(await request('GET', '/beneficiaries'), 401, 'INVALID_SESSION');
  });
  await t.test('04 role and strict bodies prevent privilege escalation', async () => {
    expectError(await request('POST', '/accounts', officer, { role: 'administrator' }), 403, 'FORBIDDEN');
    expectError(await request('POST', '/accounts', admin, {
      fullName: 'Privilege escalation', email: 'another-admin@example.test', password, role: 'administrator',
    }), 422, 'VALIDATION_ERROR');
    assert.equal(await db.Account.countDocuments({ role: 'administrator' }), 1);
  });
  await t.test('05 account deactivation revokes existing access immediately', async () => {
    const account = expectOk(await request('POST', '/accounts', manager, {
      fullName: 'Temporary accountant', email: 'temp-accountant@example.test', password, role: 'accountant',
    }), 201);
    const session = expectOk(await request<{ token: string }>('POST', '/auth/login', undefined, { email: account.email, password }));
    expectOk(await request('PATCH', '/accounts/' + account._id, manager, { isActive: false }));
    expectError(await request('GET', '/auth/me', session.token), 401, 'INVALID_SESSION');
    expectError(await request('POST', '/auth/login', undefined, { email: account.email, password }), 401, 'INVALID_CREDENTIALS');
  });

  await t.test('30 repeating seed preserves record counts, credentials and financial balances', async () => {
    const before = await Promise.all([db.Balance.find().sort('_id').lean(), db.Account.find().select('+passwordHash').sort('_id').lean()]);
    const repeat = await seedDemo(credentialsPath);
    const after = await Promise.all([db.Balance.find().sort('_id').lean(), db.Account.find().select('+passwordHash').sort('_id').lean()]);
    for (const key of Object.keys(initialSeed.counts).filter(key => !['accounts', 'auditevents', 'sessions', 'loginattempts'].includes(key))) {
      assert.equal(repeat.counts[key], initialSeed.counts[key], key);
    }
    assert.equal(repeat.demoLogins, 24);
    assert.deepEqual(after, before);
  });

  await t.test('06 duplicate national ID is rejected globally including Arabic digit input', async () => {
    const arabic = originalBeneficiary.nationalId.replace(/\d/g, digit => String.fromCharCode(0x660 + Number(digit)));
    expectError(await request('POST', '/beneficiaries', officer, newProfile({ nationalId: arabic })), 409, 'DUPLICATE_NATIONAL_ID');
    const found = expectOk(await request<Page<Row>>('GET', '/beneficiaries?nationalId=' + arabic, officer));
    assert.equal(found.items[0]._id, String(originalBeneficiary._id));
  });
  await t.test('07 duplicate email is case-insensitive', async () => {
    expectError(await request('POST', '/accounts', manager, {
      fullName: 'Duplicated accountant', email: demoEmail('accountant.gaza').toUpperCase(), password, role: 'accountant',
    }), 409, 'DUPLICATE_EMAIL');
  });
  let profile: Row;
  await t.test('08 registration does not implicitly create an account', async () => {
    profile = await createProfile();
    assert.equal(await db.Account.countDocuments({ beneficiaryId: profile._id }), 0);
  });
  await t.test('09 an optional account links to an existing profile', async () => {
    const count = await db.Beneficiary.countDocuments();
    const result = expectOk(await memberAccount(profile, 'optional@example.test'), 201);
    assert.equal(result.beneficiaryId, profile._id);
    assert.equal(await db.Beneficiary.countDocuments(), count);
    expectError(await memberAccount(profile, 'second-optional@example.test'), 409, 'BENEFICIARY_ACCOUNT_EXISTS');
  });
  await t.test('10 enrollment is unique across all channels', async () => {
    await nominate(profile, openCashId);
    expectError(await request('POST', '/enrollments', officer, {
      beneficiaryId: profile._id, activityId: openCashId, channel: 'in_person',
    }), 409, 'DUPLICATE_ENROLLMENT');
  });
  await t.test('11 project approval is separate from administration and coordination', async () => {
    expectError(await request('POST', '/projects/' + pendingProject._id + '/approve', coordinator), 403, 'FORBIDDEN');
    expectError(await request('POST', '/projects/' + pendingProject._id + '/approve', admin), 403, 'FORBIDDEN');
    const session = expectOk(await request<{ permissions: string[] }>('GET', '/auth/me', admin));
    assert(session.permissions.includes('audit:read'));
    assert(!session.permissions.includes('receipts:record'));
    expectError(await request('GET', '/beneficiaries', accountant), 403, 'FORBIDDEN');
    expectError(await request('GET', '/employment', officer), 403, 'FORBIDDEN');
    expectError(await request('GET', '/receipts', manager), 403, 'FORBIDDEN');
  });
  await t.test('12 staff are restricted to their own center, including project review', async () => {
    expectError(await request('GET', '/centers/' + southId, coordinator), 403, 'CENTER_FORBIDDEN');
    expectError(await request('GET', '/beneficiaries?centerId=' + southId, officer), 403, 'CENTER_FORBIDDEN');
    expectError(await request('POST', '/projects/' + pendingProject._id + '/approve', tokens['manager.south']), 403, 'CENTER_FORBIDDEN');
    expectError(await request('GET', '/accounts?centerId=' + southId, manager), 403, 'CENTER_FORBIDDEN');
  });
  await t.test('13 donors can read and decide only their own invitations', async () => {
    expectError(await request('GET', '/donors/' + coast._id, donor), 403, 'FORBIDDEN');
    const another = await db.Funding.findOne({ donorId: coast._id }).orFail();
    expectError(await request('GET', '/funding/' + another._id, donor), 403, 'FORBIDDEN');
    expectError(await request('POST', '/funding/' + another._id + '/decision', donor, { decision: 'declined' }), 403, 'FORBIDDEN');
  });

  const { project: gazaProject } = await createActiveProject({ funded: '200.00', targetCategoryIds: [String(categoryA._id)] });
  const { project: southProject } = await createActiveProject({ south: true, stock: true, funded: '30.00', targetCategoryIds: [String(categoryB._id)] });
  const activity1 = await createActivity(gazaProject._id);
  const activity2 = await createActivity(gazaProject._id);
  const stockActivity = await createActivity(southProject._id, southCoordinator, { stock: true });
  const bothCategories = async () => expectOk(await request('POST', '/beneficiaries', officer,
    newProfile({ categoryIds: [String(categoryA._id), String(categoryB._id)] })), 201);

  await t.test('14 delivery within six months is denied even if enrollment was approved earlier', async () => {
    const person = await createProfile();
    const first = await nominate(person, activity1._id);
    const second = await nominate(person, activity2._id);
    await approve(first);
    await approve(second);
    expectOk(await deliver(first, 'TEST-WAIT-1'), 201);
    expectError(await deliver(second, 'TEST-WAIT-2'), 409, 'EXCEPTION_REQUIRED');
    const current = expectOk(await eligibility(person, activity2._id));
    assert.equal(current.eligible, false);
    assert.equal(current.nextEligibleDate, addCalendarMonths(current.lastDeliveryDate!, 6));
  });

  await t.test('15 delivery succeeds exactly six Gaza calendar months later, including month-end clamp', async () => {
    const person = await createProfile();
    const first = await nominate(person, activity1._id);
    const second = await nominate(person, activity2._id);
    await approve(first);
    await approve(second);
    const staff = await db.Account.findOne({ email: demoEmail('coordinator.gaza') }).orFail();
    const firstAt = new Date('2025-08-31T16:00:00Z');
    const justBefore = new Date('2026-02-27T21:59:59Z');
    const eligibleAt = new Date('2026-02-27T22:00:00Z');
    assert.equal(businessDate(firstAt), '2025-08-31');
    assert.equal(businessDate(justBefore), '2026-02-27');
    assert.equal(businessDate(eligibleAt), '2026-02-28');
    const payload = (enrollment: Row, referenceNumber: string) => ({
      enrollmentId: new db.Enrollment.base.Types.ObjectId(enrollment._id), quantity: 1000, referenceNumber,
    });
    await recordDelivery(staff, payload(first, 'TEST-CALENDAR-1'), () => firstAt);
    await assert.rejects(recordDelivery(staff, payload(second, 'TEST-CALENDAR-2'), () => justBefore), { code: 'EXCEPTION_REQUIRED' });
    const delivery = await recordDelivery(staff, payload(second, 'TEST-CALENDAR-2'), () => eligibleAt);
    assert.equal(delivery.deliveredAt.toISOString(), eligibleAt.toISOString());
  });

  await t.test('16 and 17 waiting period follows the beneficiary across centers, categories and resource types', async () => {
    const person = await createProfile();
    const first = await nominate(person, activity1._id);
    await approve(first);
    expectOk(await deliver(first, 'TEST-CROSS-FIRST'), 201);
    expectOk(await request('PATCH', '/beneficiaries/' + person._id, officer, { categoryIds: [String(categoryB._id)] }));
    const matched = expectOk(await request<{ match: Record<string, unknown> }>('POST', '/beneficiaries/identity-lookup',
      tokens['registration.south.1'], { nationalId: String(person.nationalId).replace(/\d/g, digit => String.fromCharCode(1632 + Number(digit))) }));
    assert.deepEqual(Object.keys(matched.match).sort(), ['beneficiaryCode', 'maskedName']);
    const localOnly = expectOk(await request<Page<Row>>('GET', '/beneficiaries?nationalId=' + person.nationalId, tokens['registration.south.1']));
    assert.equal(localOnly.pagination.total, 0);
    expectError(await request('POST', '/enrollments', southCoordinator, {
      beneficiaryId: person._id, activityId: stockActivity._id, channel: 'staff_nomination',
    }), 403, 'CENTER_FORBIDDEN');
    expectError(await request('GET', '/beneficiaries/' + person._id + '/eligibility?activityId=' + stockActivity._id, southCoordinator), 403);
    const second = await enrollAtSouthDesk(person, stockActivity._id);
    expectError(await request('POST', '/enrollments/' + second._id + '/approve', southCoordinator), 409, 'EXCEPTION_REQUIRED');
    const check = expectOk(await eligibility(person, stockActivity._id, southCoordinator));
    assert.equal(check.eligible, false);
    assert.match(check.reason, /six months/);
    assert.equal((await db.Beneficiary.findById(person._id).orFail()).categoryIds[0].toString(), String(categoryB._id));
  });

  let exceptionDelivery: { applied: Row; deliveryId: string };
  await t.test('18 an approved, documented exception permits only the named enrollment', async () => {
    const person = await bothCategories();
    const first = await nominate(person, activity1._id);
    await approve(first);
    expectOk(await deliver(first, 'TEST-EXCEPTION-FIRST', coordinator, '5.00'), 201);
    const applied = await enrollAtSouthDesk(person, stockActivity._id);
    const exception = expectOk(await request('POST', '/exceptions', southCoordinator, {
      enrollmentId: applied._id, reason: 'Verified immediate household crisis',
    }), 201);
    expectError(await request('POST', '/exceptions/' + exception._id + '/decision', southCoordinator,
      { decision: 'approved', decisionNotes: 'Unauthorized review' }), 403);
    expectOk(await request('POST', '/exceptions/' + exception._id + '/decision', tokens['manager.south'],
      { decision: 'approved', decisionNotes: 'Independent review verified the facts' }));
    await approve(applied, southCoordinator);
    const result = expectOk(await deliver(applied, 'TEST-AUTHORIZED-EXCEPTION', southCoordinator, '2'), 201);
    assert.equal(result.exceptionReviewId, exception._id);
    exceptionDelivery = { applied, deliveryId: result._id };
    const other = await nominate(person, activity2._id);
    expectError(await request('POST', '/enrollments/' + other._id + '/approve', coordinator), 409, 'EXCEPTION_REQUIRED');
  });
  await t.test('19 rejected exceptions cannot approve an application or authorize delivery', async () => {
    const pending = await db.ExceptionReview.findOne({ decision: 'pending' }).orFail();
    expectOk(await request('POST', '/exceptions/' + pending._id + '/decision', manager,
      { decision: 'rejected', decisionNotes: 'The supplied evidence did not support the request' }));
    expectError(await request('POST', '/enrollments/' + pending.enrollmentId + '/approve', coordinator), 409, 'EXCEPTION_REQUIRED');
    expectError(await deliver({ _id: String(pending.enrollmentId) }, 'TEST-REJECTED-EXCEPTION'), 409, 'DELIVERY_NOT_ALLOWED');
  });
  await t.test('20 replay returns the original delivery and changed duplicates are denied', async () => {
    const { applied, deliveryId } = exceptionDelivery;
    const replayed = expectOk(await deliver(applied, 'TEST-AUTHORIZED-EXCEPTION', southCoordinator, '2'), 201);
    assert.equal(replayed._id, deliveryId);
    expectError(await deliver(applied, 'TEST-AUTHORIZED-EXCEPTION', southCoordinator, '1'), 409, 'IDEMPOTENCY_CONFLICT');
    expectError(await deliver(applied, 'TEST-SECOND-DELIVERY', southCoordinator, '2'), 409, 'DUPLICATE_DELIVERY');
    assert.equal(await db.Delivery.countDocuments({ enrollmentId: applied._id }), 1);
  });

  const { project: financeProject, funding } = await createActiveProject();
  await t.test('23 unreceived approved pledges do not fund expenses', async () => {
    expectError(await expense(financeProject._id, 'TEST-UNRECEIVED', '15.00'), 409, 'INSUFFICIENT_BALANCE');
  });
  await t.test('21 partial receipts accumulate and identical replay is idempotent', async () => {
    const result = expectOk(await receipt(funding, '30.10', 'TEST-PARTIAL-1'), 201);
    const replay = expectOk(await receipt(funding, '30.10', 'TEST-PARTIAL-1'), 201);
    assert.equal(replay._id, result._id);
    expectOk(await receipt(funding, '19.90', 'TEST-PARTIAL-2'), 201);
    const balances = expectOk(await request<Page<Row>>('GET', '/projects/' + financeProject._id + '/balances', accountant));
    assert.equal(balances.items[0].availableQuantity, '50.00');
    assert.equal(balances.items[0].totalReceived, '50.00');
  });
  await t.test('22 a receipt cannot exceed the pledged quantity or reuse its reference with new data', async () => {
    expectError(await receipt(funding, '350.01', 'TEST-PLEDGE-EXCESS'), 409, 'PLEDGE_EXCEEDED');
    expectError(await receipt(funding, '40.00', 'TEST-PARTIAL-1'), 409, 'IDEMPOTENCY_CONFLICT');
    assert.equal(await db.Receipt.countDocuments({ fundingId: funding._id }), 2);
  });
  await t.test('24 excessive expenses roll back without deducting the balance', async () => {
    expectError(await expense(financeProject._id, 'TEST-OVERSPEND', '50.01'), 409, 'INSUFFICIENT_BALANCE');
    assert.equal(await db.Expense.countDocuments({ referenceNumber: 'TEST-OVERSPEND' }), 0);
    assert.equal((await db.Balance.findOne({ projectId: financeProject._id }).orFail()).availableQuantity, 5000);
  });
  await t.test('25 only active employment restricts assistance, and only at the employing center', async () => {
    const person = await bothCategories();
    const work = await createActivity(gazaProject._id, coordinator, { employment: true });
    const application = await nominate(person, work._id);
    await approve(application);
    const job = expectOk(await request('POST', '/employment', coordinator, { enrollmentId: application._id, position: 'Office assistant' }), 201);
    assert.equal(expectOk(await eligibility(person, activity1._id)).employmentRestriction, false);
    expectOk(await request('PATCH', '/employment/' + job._id, coordinator, { status: 'employed' }));
    assert.equal(expectOk(await eligibility(person, activity1._id)).employmentRestriction, true);
    await enrollAtSouthDesk(person, stockActivity._id);
    assert.equal(expectOk(await eligibility(person, stockActivity._id, southCoordinator)).eligible, true);
    expectOk(await request('PATCH', '/employment/' + job._id, coordinator, { status: 'ended' }));
    assert.equal(expectOk(await eligibility(person, activity1._id)).eligible, true);
  });
  await t.test('26 invalid, expired and revoked tokens are rejected independently of TTL', async () => {
    expectError(await request('GET', '/auth/me', 'invalid-token'), 401, 'INVALID_SESSION');
    const initial = (await signIn('donor.coast')).token;
    const account = await db.Account.findOne({ email: demoEmail('donor.coast') }).orFail();
    await db.Session.updateMany({ accountId: account._id }, { expiresAt: new Date(Date.now() - 1000) });
    expectError(await request('GET', '/auth/me', initial), 401, 'INVALID_SESSION');
    const token1 = (await signIn('donor.coast')).token;
    const token2 = (await signIn('donor.coast')).token;
    expectOk(await request('POST', '/auth/logout-all', token1));
    expectError(await request('GET', '/auth/me', token1), 401, 'INVALID_SESSION');
    expectError(await request('GET', '/auth/me', token2), 401, 'INVALID_SESSION');
    const token3 = (await signIn('donor.coast')).token;
    expectOk(await request('POST', '/auth/logout', token3));
    expectError(await request('GET', '/auth/me', token3), 401, 'INVALID_SESSION');
  });
  await t.test('27 simultaneous cross-center deliveries cannot bypass the beneficiary lock', async () => {
    const person = await bothCategories();
    const entries = [await nominate(person, activity1._id), await enrollAtSouthDesk(person, stockActivity._id)];
    await approve(entries[0]);
    await approve(entries[1], southCoordinator);
    const results = await Promise.all([
      deliver(entries[0], 'TEST-RACE-DELIVERY-1', coordinator, '3'),
      deliver(entries[1], 'TEST-RACE-DELIVERY-2', southCoordinator, '1'),
    ]);
    assert.deepEqual(results.map(result => result.status).sort(), [201, 409], JSON.stringify(results.map(result => result.body)));
    assert.equal(results.find(result => result.status === 409)?.body.code, 'EXCEPTION_REQUIRED');
    assert.equal(await db.Delivery.countDocuments({ beneficiaryId: person._id }), 1);
  });
  await t.test('28 concurrent expenses cannot overdraw a shared resource balance', async () => {
    const results = await Promise.all([
      expense(financeProject._id, 'TEST-RACE-EXPENSE-1', '35.00'),
      expense(financeProject._id, 'TEST-RACE-EXPENSE-2', '35.00'),
    ]);
    assert.deepEqual(results.map(result => result.status).sort(), [201, 409], JSON.stringify(results.map(result => result.body)));
    assert.equal(results.find(result => result.status === 409)?.body.code, 'INSUFFICIENT_BALANCE');
    assert.equal((await db.Balance.findOne({ projectId: financeProject._id }).orFail()).availableQuantity, 1500);
  });
  await t.test('29 beneficiary profiles, applications and history enforce ownership', async () => {
    expectOk(await request('GET', '/beneficiaries/' + originalBeneficiary._id, beneficiaryToken));
    expectError(await request('GET', '/beneficiaries/' + secondBeneficiary._id, beneficiaryToken), 403, 'FORBIDDEN');
    expectError(await request('GET', '/deliveries?beneficiaryId=' + secondBeneficiary._id, beneficiaryToken), 403, 'FORBIDDEN');
    expectError(await request('GET', '/enrollments?beneficiaryId=' + secondBeneficiary._id, beneficiaryToken), 403, 'FORBIDDEN');
    const review = await db.ExceptionReview.findOne({ decision: 'rejected' }).orFail();
    const ownReview = expectOk(await request<Row>('GET', '/enrollments/' + review.enrollmentId, tokens['beneficiary.03']));
    assert.equal(ownReview.exceptionStatus, 'rejected');
    assert(!('decisionNotes' in ownReview));
    expectError(await request('GET', '/exceptions/' + review._id, tokens['beneficiary.03']), 403);
  });
  await t.test('registration links, capacity, health, CORS, and scoped reports', async () => {
    const activity = await createActivity(gazaProject._id, coordinator, { max: 1 });
    const link = String(activity.publicLinkKey);
    expectOk(await request('GET', '/activities/registration/' + link));
    const people = await Promise.all([createProfile(), createProfile()]);
    const responses = await Promise.all(people.map(person => request('POST', '/enrollments', officer, {
      beneficiaryId: person._id, activityId: activity._id, channel: 'in_person',
    })));
    assert.deepEqual(responses.map(result => result.status).sort(), [201, 409]);
    expectError(await request('GET', '/activities/registration/' + link), 404, 'REGISTRATION_CLOSED');
    const online = await createActivity(gazaProject._id);
    const onlineKey = String(online.publicLinkKey);
    expectOk(await request('POST', '/activities/registration/' + onlineKey + '/enroll', beneficiaryToken), 201);

    const health = await http.request<{ database: string }>('GET', '/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.body.database, 'connected');
    const preflight = await http.request('OPTIONS', '/api/projects', { headers: {
      Origin: 'http://localhost:5173', 'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'Authorization,Content-Type',
    } });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get('access-control-allow-origin'), 'http://localhost:5173');
    assert.equal(preflight.headers.get('access-control-max-age'), '600');
    assert.equal((await http.request('GET', '/api/health', { headers: { Origin: 'https://untrusted.example' } })).status, 403);
    const org = expectOk(await request<{ totalRegisteredBeneficiaries: number; financial: object }>('GET', '/reports/dashboard', admin));
    const center = expectOk(await request<{ totalRegisteredBeneficiaries: number; financial: object }>('GET', '/reports/dashboard', manager));
    assert(org.totalRegisteredBeneficiaries > center.totalRegisteredBeneficiaries);
    assert(center.financial);
    const overview = expectOk(await request<Record<string, unknown>>('GET', '/reports/dashboard?view=overview', manager));
    assert.equal(overview.totalRegisteredBeneficiaries, center.totalRegisteredBeneficiaries);
    assert.equal('financial' in overview, false);
    assert.equal('eligibleBeneficiaries' in overview, false);
    assert(Array.isArray(overview.recentActivity) && overview.recentActivity.length <= 6);
    expectError(await request('GET', '/reports/dashboard?view=overview&centerId=' + southId, manager), 403, 'CENTER_FORBIDDEN');
    expectOk(await request('GET', '/reports/financial?centerId=' + gazaId, accountant));
    expectError(await request('GET', '/reports/financial?centerId=' + southId, accountant), 403, 'CENTER_FORBIDDEN');
    expectOk(await request('GET', '/audit-events?limit=2&sort=oldest', admin));
    expectError(await request('GET', '/audit-events', manager), 403, 'FORBIDDEN');
  });
  await t.test('center staffing protects the manager and coordinator during replacement', async () => {
    const former = await db.Account.findOne({ email: demoEmail('coordinator.gaza') }).orFail();
    expectError(await request('PATCH', '/accounts/' + former._id, manager,
      { isActive: false }), 409, 'REPLACEMENT_REQUIRED');
    const replacement = expectOk(await request('POST', '/accounts/' + former._id + '/replace', manager, {
      fullName: 'Replacement coordinator', email: 'replacement@example.test', password,
    }), 201);
    assert.equal(replacement.role, 'coordinator');
    assert.equal(await db.Account.countDocuments({ centerId: gazaId, role: 'coordinator', isActive: true }), 1);
    expectError(await request('GET', '/auth/me', coordinator), 401, 'INVALID_SESSION');
  });
  await t.test('a cash delivery reference cannot also appear as an expense', async () => {
    expectError(await expense(gazaProject._id, 'TEST-WAIT-1', '5.00'), 409, 'DUPLICATE_REFERENCE');
    const expenseData = {
      projectId: null, centerId: gazaId, referenceNumber: 'TEST-GENERAL-CENTER', amount: '10.00',
      currency: 'USD', purpose: 'Independent center expenditure',
    };
    const before = await db.Balance.findOne({ projectId: gazaProject._id }).lean().orFail();
    expectOk(await request('POST', '/expenses', accountant, expenseData), 201);
    assert.deepEqual(await db.Balance.findOne({ projectId: gazaProject._id }).lean().orFail(), before);
  });
});
