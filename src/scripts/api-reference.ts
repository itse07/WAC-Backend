import { writeFileSync } from 'node:fs';
import { z } from 'zod';
import { endpointCatalog } from '../routes';

const idByModule: Record<string, string> = {
  accounts: 'accountId', centers: 'centerId', 'registration-points': 'registrationPointId',
  beneficiaries: 'beneficiaryId', categories: 'categoryId', projects: 'projectId', activities: 'activityId', donors: 'donorId',
  funding: 'fundingId', resources: 'resourceId', receipts: 'receiptId', 'financial-requests': 'financialRequestId',
  expenses: 'expenseId', enrollments: 'enrollmentId', exceptions: 'exceptionId', deliveries: 'deliveryId',
  employment: 'employmentId', 'audit-events': 'auditEventId',
};

const api = [
  { method: 'get', path: '/health', policy: 'public', status: 200, query: undefined, body: undefined } as const,
  ...endpointCatalog,
];
const shape = (schema?: z.ZodType) => schema instanceof z.ZodObject ? schema.shape : {};
function schemaValue(schema: z.ZodType) {
  const { $schema: _schema, ...definition } = z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' });
  return definition;
}
function permission(policy: typeof api[number]['policy']) {
  return typeof policy === 'string' ? policy : policy.join(', ');
}

const createSamples: Record<string, object> = {
  '/auth/login': { email: '{{email}}', password: '{{password}}' },
  '/auth/change-password': { currentPassword: '{{password}}', newPassword: '{{newPassword}}' },
  '/accounts': { fullName: 'مثال موظفة', email: 'accountant.sample@example.test', password: '{{newPassword}}',
    role: 'accountant', centerId: '{{centerId}}' },
  '/accounts/:id': { fullName: 'Updated staff name' },
  '/accounts/:id/replace': { fullName: 'Replacement center lead', email: 'replacement.sample@example.test', password: '{{newPassword}}' },
  '/centers': { name: 'Sample Center', code: 'SAMPLE', serviceArea: 'Central Gaza', address: 'Sample address', phone: '0598000311' },
  '/centers/:id': { serviceArea: 'Updated service area' },
  '/registration-points': { centerId: '{{centerId}}', name: 'Outreach Desk', location: 'Community Hall' },
  '/registration-points/:id': { location: 'New outreach location' },
  '/beneficiaries': {
    nationalId: '990001234', fullName: 'مريم أحمد عوض', phone: '0598000312', ageAtRegistration: 35, maritalStatus: 'متزوجة',
    educationLevel: 'دبلوم', governorateBeforeDisplacement: 'غزة', areaBeforeDisplacement: 'الرمال',
    governorateAfterDisplacement: 'غزة', areaAfterDisplacement: 'المدينة', registrationPointId: '{{registrationPointId}}',
    categoryIds: ['{{categoryId}}'],
  },
  '/beneficiaries/:id': { phone: '0598000313' },
  '/beneficiaries/:id/account': { email: 'beneficiary.sample@example.test', password: '{{newPassword}}' },
  '/beneficiaries/identity-lookup': { nationalId: '990001234' },
  '/categories': { code: 'SAMPLE_CATEGORY', nameEn: 'Sample category', nameAr: 'فئة تجريبية' },
  '/categories/:id': { nameEn: 'Updated sample category' },
  '/projects': {
    title: 'Family Assistance', description: 'Support displaced families.', targetCategoryIds: ['{{categoryId}}'],
    targetBeneficiaryCount: 20, proposedBudget: '5000.00', currency: 'USD', startDate: '{{today}}', endDate: '{{projectEnd}}',
  },
  '/projects/:id': { description: 'Updated project proposal' },
  '/projects/:id/forward': { donorId: '{{donorId}}', resourceId: '{{resourceId}}', pledgedQuantity: '1000.00',
    notes: 'Proposed support for cash assistance' },
  '/activities': {
    projectId: '{{projectId}}', title: 'Displacement Cash Support', description: 'One distribution round.',
    activityType: 'cash_assistance', resourceId: '{{resourceId}}', plannedQuantity: '600.00',
    quantityPerBeneficiary: '30.00', maximumBeneficiaries: 20, allocatedBudget: '200.00',
    registrationStartDate: '{{today}}', registrationEndDate: '{{registrationEnd}}', activityDate: '{{activityDate}}',
  },
  '/activities/:id': { maximumBeneficiaries: 15 },
  '/activities/:id/registration': { enrollmentOpen: true },
  '/donors': {
    organizationName: 'Community Support Trust', contactPerson: 'Sample Contact', email: 'contact.sample@example.test',
    phone: '0598000314', address: 'Fictional liaison office',
  },
  '/donors/:id': { contactPerson: 'Updated Contact' },
  '/funding/:id/decision': { decision: 'approved', notes: 'Pledge confirmation' },
  '/resources': { name: 'Winter Kit', type: 'in_kind', unit: 'kit' },
  '/resources/:id': { name: 'Winter Kit (standard)' },
  '/receipts': { fundingId: '{{fundingId}}', quantity: '250.00', referenceNumber: 'R-{{referenceSuffix}}' },
  '/financial-requests': { activityId: '{{activityId}}', amount: '100.00', currency: 'USD', purpose: 'Venue and accessibility' },
  '/expenses': { projectId: '{{projectId}}', amount: '50.00', currency: 'USD', purpose: 'Venue receipt',
    referenceNumber: 'E-{{referenceSuffix}}' },
  '/enrollments': { activityId: '{{activityId}}', beneficiaryId: '{{beneficiaryId}}', channel: 'staff_nomination' },
  '/exceptions': { enrollmentId: '{{enrollmentId}}', reason: 'Documented urgent displacement and loss of urgent household supplies' },
  '/exceptions/:id/decision': { decision: 'approved', decisionNotes: 'Supporting records verified' },
  '/deliveries': { enrollmentId: '{{enrollmentId}}', quantity: '30.00', referenceNumber: 'D-{{referenceSuffix}}' },
  '/employment': { enrollmentId: '{{enrollmentId}}', position: 'Center records assistant' },
  '/employment/:id': { status: 'employed' },
};

const example = (route: typeof api[number]) => {
  const sample = createSamples[route.path] ?? (route.path.endsWith('/reject') ? { reason: 'Details require revision.' } : {});
  if (route.body && Object.keys(shape(route.body)).length && !Object.keys(sample).length) {
    throw new Error('Add a realistic body sample for ' + route.path);
  }
  return sample;
};

const paths: Record<string, Record<string, object>> = {};
const groups = new Map<string, object[]>();
const rows = ['| Method | Endpoint | Access | Filters |', '| --- | --- | --- | --- |'];
for (const route of api) {
  const module = route.path.split('/')[1];
  const pathId = idByModule[module];
  const path = '/api' + route.path;
  const queryEntries = Object.entries(shape(route.query)) as Array<[string, z.ZodType]>;
  const keys = queryEntries.map(([field]) => field).filter(field => !['page', 'limit', 'sort', 'search'].includes(field));
  const paged = queryEntries.some(([field]) => field === 'page');
  const filters = [...(paged ? ['Common list options'] : []), ...keys].join(', ');
  rows.push('| ' + route.method.toUpperCase() + ' | `' + path + '` | ' + permission(route.policy) + ' | ' + (filters || '—') + ' |');

  const pathParams = [...path.matchAll(/:([a-z]+)/g)].map(([, name]) => ({
    name, in: 'path', required: true, schema: {
      type: 'string', pattern: name === 'id' ? '^[0-9a-fA-F]{24}$' : '^[A-Za-z0-9_-]{32}$',
    },
  }));
  const openPath = path.replace(/:([a-z]+)/g, '{$1}');
  const timeoutResponse = { description: 'Database unavailable', content: { 'application/json': {
    schema: { type: 'object', required: ['success', 'message', 'code'], properties: {
      success: { const: false }, message: { type: 'string' }, code: { type: 'string' },
    } },
  } } };
  const successSchema = path === '/api/health'
    ? { type: 'object', required: ['success', 'message', 'database'], properties: {
      success: { const: true }, message: { type: 'string' }, database: { const: 'connected' },
    } }
    : { type: 'object', required: ['success', 'message', 'data'], properties: {
      success: { const: true }, message: { type: 'string' },
      data: paged ? { type: 'object', required: ['items', 'pagination'], properties: {
        items: { type: 'array', items: { type: 'object' } },
        pagination: { type: 'object', required: ['page', 'limit', 'total', 'totalPages'], properties: {
          page: { type: 'integer' }, limit: { type: 'integer' }, total: { type: 'integer' }, totalPages: { type: 'integer' },
        } },
      } } : {},
    } };
  paths[openPath] ??= {};
  paths[openPath][route.method] = {
    tags: [module], summary: route.method.toUpperCase() + ' ' + path,
    description: 'Access policy — ' + permission(route.policy),
    security: route.policy === 'public' ? [] : [{ bearerAuth: [] }],
    parameters: [...pathParams, ...queryEntries.map(([field, schema]) => ({
      name: field, in: 'query', required: !schema.isOptional(), schema: schemaValue(schema),
    }))],
    ...(route.body && { requestBody: {
      required: !route.body.isOptional(), content: { 'application/json': { schema: schemaValue(route.body), example: example(route) } },
    } }),
    responses: {
      [route.status]: { description: 'Successful operation', content: { 'application/json': { schema: successSchema } } },
      503: timeoutResponse, default: { ...timeoutResponse, description: 'Request failed' },
    },
  };

  const templatedPath = path.replace('/:id', '/{{' + pathId + '}}').replace('/:key', '/{{publicLinkKey}}');
  const requestBody = route.body ? example(route) : undefined;
  const query = queryEntries.map(([key, schema]) => ({
    key, value: key === 'page' ? '1' : key === 'limit' ? '25' : key === 'sort' ? 'newest' : '{{' + key + '}}',
    disabled: schema.isOptional(), description: schema.isOptional() ? 'Optional filter' : 'Required parameter',
  }));
  const queryString = query.filter(item => !item.disabled).map(item => item.key + '=' + item.value).join('&');
  const events: object[] = [];
  if (path === '/api/auth/login') {
    events.push({ listen: 'test', script: { type: 'text/javascript', exec: [
      'if (pm.response.code === 200) {',
      '  const { token, account } = pm.response.json().data;',
      "  pm.collectionVariables.set('token', token);",
      "  pm.collectionVariables.set('accountId', account._id);",
      "  for (const key of ['centerId', 'beneficiaryId', 'donorId']) if (account[key]) pm.collectionVariables.set(key, account[key]);",
      '}',
    ] } });
  } else if (pathId && route.status === 201 && (route.path === '/' + module || route.path.endsWith('/forward') || route.path.endsWith('/enroll'))) {
    const target = route.path.endsWith('/forward') ? 'fundingId' : route.path.endsWith('/enroll') ? 'enrollmentId' : pathId;
    events.push({ listen: 'test', script: { type: 'text/javascript', exec: [
      'if (pm.response.code === 201) {',
      '  const data = pm.response.json().data;',
      '  const record = data.enrollment || data;',
      "  if (record._id) pm.collectionVariables.set('" + target + "', record._id);",
      "  if (record.publicLinkKey) pm.collectionVariables.set('publicLinkKey', record.publicLinkKey);",
      '}',
    ] } });
  }
  if (path === '/api/auth/logout' || path === '/api/auth/logout-all' || path === '/api/auth/change-password') {
    events.push({ listen: 'test', script: { type: 'text/javascript', exec: [
      "if (pm.response.code === 200) pm.collectionVariables.unset('token');",
    ] } });
  }
  const name = route.method.toUpperCase() + ' ' + route.path;
  const item = {
    name, ...(events.length && { event: events }),
    request: {
      method: route.method.toUpperCase(), description: 'Access policy — ' + permission(route.policy),
      ...(route.policy === 'public' && { auth: { type: 'noauth' } }),
      header: requestBody ? [{ key: 'Content-Type', value: 'application/json' }] : [],
      ...(requestBody && { body: { mode: 'raw', raw: JSON.stringify(requestBody, null, 2), options: { raw: { language: 'json' } } } }),
      url: { raw: '{{baseUrl}}' + templatedPath + (queryString ? '?' + queryString : ''), host: ['{{baseUrl}}'],
        path: templatedPath.slice(1).split('/'), ...(query.length && { query }) },
    },
  };
  groups.set(module, [...(groups.get(module) ?? []), item]);
}

function writeJson(path: string, output: object) {
  writeFileSync(path, JSON.stringify(output, null, 2) + '\n', 'utf8');
}

writeJson('docs/openapi.json', {
  openapi: '3.1.0', info: { title: 'WAC Backend API', version: '1.0.0' },
  servers: [{ url: 'http://localhost:3000' }],
  components: { securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer' } } }, paths,
});

const variables = new Map<string, string>([
  ['baseUrl', 'http://localhost:3000'], ['token', ''], ['email', 'admin@demo.wac.test'], ['password', ''], ['newPassword', ''],
  ...Object.values(idByModule).map(key => [key, ''] as const),
  ['publicLinkKey', ''], ['referenceSuffix', 'SAMPLE-001'], ['today', ''], ['registrationEnd', ''], ['activityDate', ''], ['projectEnd', ''],
]);
writeJson('postman/WAC-Backend.postman_collection.json', {
  info: {
    name: 'WAC Backend', schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
    description: 'Set baseUrl, paste the credentials for the required role into local variables, and send Auth Login. Use GET lists to locate IDs. '
      + 'Create requests save record IDs and link keys for subsequent actions. Change referenceSuffix for a new financial operation and keep it for an exact retry.'
      + ' Sign in with a coordinator account to create projects and activities, and a manager account to review them.',
  },
  auth: { type: 'bearer', bearer: [{ key: 'token', value: '{{token}}', type: 'string' }] },
  event: [{ listen: 'prerequest', script: { type: 'text/javascript', exec: [
    'const day = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);',
    "for (const [key, offset] of [['today', 0], ['registrationEnd', 5], ['activityDate', 10], ['projectEnd', 60]]) {",
    '  if (!pm.collectionVariables.get(key)) pm.variables.set(key, day(offset));',
    '}',
  ] } }],
  variable: [...variables].map(([key, value]) => ({ key, value, type: 'string' })),
  item: [...groups].map(([module, item]) => ({ name: module[0].toUpperCase() + module.slice(1), item })),
});

writeFileSync('docs/endpoints.md', [
  '# REST endpoints', '', 'The API exposes ' + api.length + ' operations. IDs are MongoDB ObjectIds unless a path uses the registration link key.',
  '', 'All list operations support `page` (default 1), `limit` (1–100, default 25), `sort` (`newest` or `oldest`), and `search`.',
  'The Filters column adds module-specific parameters. Each write body and query schema is defined in [OpenAPI](openapi.json).',
  '', ...rows, '',
].join('\n'), 'utf8');
console.log('Generated reference for ' + api.length + ' API endpoints.');
