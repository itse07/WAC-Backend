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

test('WAC search and registration refinements against a disposable MongoDB replica set', { timeout: 220_000 }, async t => {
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
  const db = await import('../src/models/index.js');
  const app = (require('../src/app') as typeof import('../src/app')).default;
  t.after(closeDatabase);
  await seedDemo(credentialsPath);
  const credentials = new Map(Array.from((await readFile(credentialsPath, 'utf8'))
    .matchAll(/^\| [a-z_]+ \| `([^\s`]+)` \| `([^\s`]+)` \|$/gm), ([, email, password]) => [email, password]));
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
  const names = ['admin', 'manager.gaza', 'coordinator.gaza', 'registration.gaza.1', 'accountant.gaza',
    'donor.olive', 'beneficiary.01', 'registration.south.1'];
  const tokens = Object.fromEntries(await Promise.all(names.map(async name => [name, (await signIn(name)).token])));
  const [admin, manager, coordinator, officer, accountant, donor, beneficiaryToken] = names.map(name => tokens[name]);
  const [gaza, point, kits, olive, coast, openCash, pendingProject, originalBeneficiary, categoryA, categoryB] = await Promise.all([
    db.Center.findOne({ code: 'GAZA' }).orFail(),
    db.RegistrationPoint.findOne({ location: 'حي الرمال، غزة' }).orFail(),
    db.Resource.findOne({ name: 'Hygiene Kits' }).orFail(),
    db.Donor.findOne({ email: demoEmail('contact.olive') }).orFail(),
    db.Donor.findOne({ email: demoEmail('contact.coast') }).orFail(),
    db.Activity.findOne({ activityCode: 'ACT-DEMO-OPEN-CASH' }).orFail(),
    db.Project.findOne({ status: 'pending_approval' }).orFail(),
    db.Beneficiary.findOne({ beneficiaryCode: 'WAC-DEMO-001' }).orFail(),
    db.Category.findOne({ code: 'DIVORCED' }).orFail(),
    db.Category.findOne({ code: 'WIDOW' }).orFail(),
  ]);
  let serial = 100;
  const newProfile = (overrides: object = {}) => ({
    nationalId: String(990_010_000 + serial++), fullName: 'سلمى إياد حجازي', phone: '0598123000',
    ageAtRegistration: 29, maritalStatus: 'متزوجة', educationLevel: 'دبلوم',
    governorateBeforeDisplacement: 'غزة', areaBeforeDisplacement: 'المدينة', governorateAfterDisplacement: 'غزة',
    areaAfterDisplacement: 'حي الرمال', registrationPointId: String(point._id), categoryIds: [String(categoryA._id)], ...overrides,
  });
  const createProfile = async () => expectOk(await request('POST', '/beneficiaries', officer, newProfile()), 201);

  await t.test('search finds displayed fields across authorized pages and keeps role boundaries', async () => {
    const list = async (path: string, token: string, term: string, params: Record<string, string> = {}) =>
      expectOk(await request<Page<Row>>('GET', path + '?' + new URLSearchParams({ search: term, ...params }), token));
    const coordinatorAccount = await db.Account.findOne({ email: demoEmail('coordinator.gaza') }).orFail();
    const activityProject = await db.Project.findById(openCash.projectId).orFail();
    const spot = await db.RegistrationPoint.findById(point._id).orFail();
    const employed = await db.Employment.findOne({ position: 'Center records assistant' }).orFail();
    const employee = await db.Beneficiary.findById(employed.beneficiaryId).orFail();
    const delivered = await db.Delivery.findOne({ referenceNumber: 'DEMO-D-0' }).orFail();
    const recipient = await db.Beneficiary.findById(delivered.beneficiaryId).orFail();
    const review = await db.ExceptionReview.findOne({ reason: /emergency displacement/i }).orFail();
    const cases: [string, string, string, string, string][] = [
      ['/accounts', admin, coordinatorAccount.email, 'email', coordinatorAccount.email],
      ['/centers', admin, 'gaza', 'code', gaza.code],
      ['/registration-points', officer, spot.location.slice(0, 5), 'name', spot.name],
      ['/beneficiaries', officer, originalBeneficiary.fullName.split(' ')[0]!, 'beneficiaryCode', originalBeneficiary.beneficiaryCode],
      ['/beneficiaries', officer, '٩٩٠٠٠٠٠٠١', 'beneficiaryCode', originalBeneficiary.beneficiaryCode],
      ['/beneficiaries', officer, originalBeneficiary.phone, 'beneficiaryCode', originalBeneficiary.beneficiaryCode],
      ['/categories', admin, categoryB.nameAr, 'nameEn', categoryB.nameEn],
      ['/projects', manager, '  ' + pendingProject.title.toUpperCase().slice(0, 12) + '  ', 'projectCode', pendingProject.projectCode],
      ['/projects', manager, coordinatorAccount.fullName, 'projectCode', pendingProject.projectCode],
      ['/activities', officer, activityProject.title, 'activityCode', openCash.activityCode],
      ['/enrollments', coordinator, 'Family Cash', 'activityTitle', openCash.title],
      ['/enrollments', coordinator, recipient.beneficiaryCode, 'beneficiaryName', recipient.fullName],
      ['/donors', admin, olive.contactPerson, 'organizationName', olive.organizationName],
      ['/resources', admin, 'hygiene', 'name', kits.name],
      ['/funding', donor, activityProject.title, 'donorName', olive.organizationName],
      ['/receipts', accountant, olive.organizationName, 'referenceNumber', 'DEMO-R-USD-1'],
      ['/receipts', donor, activityProject.title, 'referenceNumber', 'DEMO-R-USD-1'],
      ['/financial-requests', manager, 'Family Cash', 'purpose', 'Accessibility transport'],
      ['/expenses', accountant, activityProject.title, 'referenceNumber', 'DEMO-E-VENUE'],
      ['/deliveries', coordinator, recipient.fullName, 'referenceNumber', delivered.referenceNumber],
      ['/employment', coordinator, employee.fullName, 'position', employed.position],
      ['/exceptions', manager, 'emergency displacement', '_id', String(review._id)],
      ['/audit-events', admin, coordinatorAccount.fullName, 'actorName', coordinatorAccount.fullName],
    ];
    for (const [path, token, term, key, expected] of cases) {
      const page = await list(path, token, term, { limit: '100' });
      assert(page.items.some(row => row[key] === expected), path + ' did not find ' + expected);
    }
    const first = (await list('/projects', manager, ' ', { limit: '1' })).items[0]!;
    const second = (await list('/projects', manager, '', { page: '2', limit: '1' })).items[0]!;
    assert.notEqual(first._id, second._id);
    assert.equal((await list('/projects', manager, String(second.projectCode), { limit: '1' })).items[0]?._id, second._id);
    assert.equal((await list('/projects', manager, pendingProject.title, { status: 'pending_approval' })).pagination.total, 1);
    assert.equal((await list('/projects', manager, pendingProject.title, { status: 'active' })).pagination.total, 0);
    assert.equal((await list('/projects', manager, 'Southern Hygiene Support')).pagination.total, 0);
    assert.equal((await list('/projects', manager, '.*[x]')).pagination.total, 0);
    assert.equal((await list('/donors', coordinator, olive.contactPerson)).pagination.total, 0);
    assert.equal((await list('/funding', donor, coast.organizationName)).pagination.total, 0);
    assert.equal((await list('/beneficiaries', coordinator, originalBeneficiary.nationalId)).pagination.total, 0);
    assert.equal((await list('/enrollments', beneficiaryToken, employee.fullName)).pagination.total, 0);
  });

  await t.test('eligibility candidates are filtered before pagination and respect center scope', async () => {
    const page = async (token: string, suffix = '') => expectOk(await request<Page<Row>>(
      'GET', '/activities?eligibility=true&limit=1' + suffix, token));
    const first = await page(coordinator);
    const subsequent = await page(coordinator, '&page=2');
    assert(first.pagination.total > 1);
    assert.notEqual(first.items[0]?._id, subsequent.items[0]?._id);
    assert(first.items.every(row => ['scheduled', 'active'].includes(String(row.status)) && row.projectTitle));
    assert.equal((await page(coordinator, '&status=draft')).pagination.total, 0);
    assert.equal((await page(coordinator, '&search=Southern+Hygiene')).pagination.total, 0);
    assert.equal((await page(tokens['registration.south.1'], '&status=scheduled')).items[0]?.status, 'scheduled');
    assert((await page(beneficiaryToken)).items.every(row => !('resourceId' in row)));
  });

  await t.test('date of birth is calendar-safe and legacy age-only profiles remain editable', async () => {
    const birth = { ...newProfile(), ageAtRegistration: undefined, dateOfBirth: '1996-12-14' };
    const created = expectOk(await request('POST', '/beneficiaries', officer, birth), 201);
    assert.equal(created.dateOfBirth, '1996-12-14T00:00:00.000Z');
    assert.equal('ageAtRegistration' in created, false);
    expectError(await request('POST', '/beneficiaries', officer, { ...birth, dateOfBirth: '2099-01-01' }), 422, 'INVALID_BIRTH_DATE');
    expectError(await request('POST', '/beneficiaries', officer, { ...birth, dateOfBirth: '1800-01-01' }), 422, 'INVALID_BIRTH_DATE');
    expectError(await request('POST', '/beneficiaries', officer, { ...birth, dateOfBirth: '2001-02-29' }), 422, 'VALIDATION_ERROR');
    const legacy = await createProfile();
    const patched = expectOk(await request('PATCH', '/beneficiaries/' + legacy._id, officer, { notes: 'An unrelated edit.' }));
    assert.equal(patched.ageAtRegistration, 29);
    assert.equal('dateOfBirth' in patched, false);
    const exact = expectOk(await request('PATCH', '/beneficiaries/' + legacy._id, officer, { dateOfBirth: '1996-12-14' }));
    assert.equal(exact.dateOfBirth, '1996-12-14T00:00:00.000Z');
    assert.equal('ageAtRegistration' in exact, false);
    const own = expectOk(await request('GET', '/beneficiaries/' + originalBeneficiary._id, beneficiaryToken));
    assert(Array.isArray(own.categories) && own.categories.length > 0 && own.categories.every(category => category.nameEn && category.nameAr));
  });

});
