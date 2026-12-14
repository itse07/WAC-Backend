# REST endpoints

The API exposes 96 operations. IDs are MongoDB ObjectIds unless a path uses the registration link key.

All list operations support `page` (default 1), `limit` (1–100, default 25), `sort` (`newest` or `oldest`), and `search`.
The Filters column adds module-specific parameters. Each write body and query schema is defined in [OpenAPI](openapi.json).

| Method | Endpoint | Access | Filters |
| --- | --- | --- | --- |
| GET | `/api/health` | public | — |
| POST | `/api/auth/login` | public | — |
| POST | `/api/auth/logout` | signed-in | — |
| POST | `/api/auth/logout-all` | signed-in | — |
| GET | `/api/auth/me` | signed-in | — |
| PATCH | `/api/auth/change-password` | signed-in | — |
| GET | `/api/accounts` | administrator, manager | Common list options, centerId, isActive, role |
| POST | `/api/accounts` | administrator, manager | — |
| GET | `/api/accounts/:id` | administrator, manager | — |
| PATCH | `/api/accounts/:id` | administrator, manager | — |
| POST | `/api/accounts/:id/replace` | administrator, manager | — |
| GET | `/api/centers` | administrator, manager, coordinator, registration_officer, accountant | Common list options, isActive |
| POST | `/api/centers` | administrator | — |
| GET | `/api/centers/:id` | administrator, manager, coordinator, registration_officer, accountant | — |
| PATCH | `/api/centers/:id` | administrator, manager | — |
| GET | `/api/registration-points` | administrator, manager, registration_officer | Common list options, centerId, isActive |
| POST | `/api/registration-points` | administrator, manager | — |
| GET | `/api/registration-points/:id` | administrator, manager, registration_officer | — |
| PATCH | `/api/registration-points/:id` | administrator, manager | — |
| POST | `/api/beneficiaries/identity-lookup` | registration_officer | — |
| GET | `/api/beneficiaries` | manager, coordinator, registration_officer | Common list options, centerId, isActive, categoryId, nationalId, beneficiaryCode, fullName, phone |
| POST | `/api/beneficiaries` | registration_officer | — |
| GET | `/api/beneficiaries/:id` | manager, coordinator, registration_officer, beneficiary | — |
| PATCH | `/api/beneficiaries/:id` | registration_officer, manager | — |
| POST | `/api/beneficiaries/:id/account` | registration_officer | — |
| GET | `/api/beneficiaries/:id/eligibility` | coordinator, registration_officer, beneficiary | activityId |
| GET | `/api/categories` | administrator, coordinator, registration_officer, beneficiary | Common list options, isActive |
| POST | `/api/categories` | administrator | — |
| GET | `/api/categories/:id` | administrator, coordinator, registration_officer, beneficiary | — |
| PATCH | `/api/categories/:id` | administrator | — |
| GET | `/api/projects` | manager, coordinator, accountant, donor | Common list options, centerId, status |
| POST | `/api/projects` | coordinator | — |
| GET | `/api/projects/:id` | manager, coordinator, accountant, donor | — |
| PATCH | `/api/projects/:id` | coordinator | — |
| POST | `/api/projects/:id/submit` | coordinator | — |
| POST | `/api/projects/:id/approve` | manager | — |
| POST | `/api/projects/:id/activate` | coordinator | — |
| POST | `/api/projects/:id/complete` | coordinator | — |
| POST | `/api/projects/:id/cancel` | manager | — |
| POST | `/api/projects/:id/reject` | manager | — |
| POST | `/api/projects/:id/forward` | coordinator | — |
| GET | `/api/projects/:id/balances` | coordinator, accountant | Common list options, resourceId |
| GET | `/api/activities/registration/:key` | public | — |
| POST | `/api/activities/registration/:key/enroll` | beneficiary | — |
| GET | `/api/activities` | coordinator, registration_officer, beneficiary | Common list options, centerId, projectId, activityType, status |
| POST | `/api/activities` | coordinator | — |
| GET | `/api/activities/:id` | manager, coordinator, registration_officer, beneficiary | — |
| PATCH | `/api/activities/:id` | coordinator | — |
| PATCH | `/api/activities/:id/registration` | coordinator | — |
| POST | `/api/activities/:id/schedule` | coordinator | — |
| POST | `/api/activities/:id/activate` | coordinator | — |
| POST | `/api/activities/:id/complete` | coordinator | — |
| POST | `/api/activities/:id/cancel` | coordinator | — |
| GET | `/api/donors` | administrator, coordinator, donor | Common list options, isActive |
| POST | `/api/donors` | administrator | — |
| GET | `/api/donors/:id` | administrator, coordinator, donor | — |
| PATCH | `/api/donors/:id` | administrator | — |
| GET | `/api/funding` | coordinator, accountant, donor | Common list options, centerId, projectId, donorId, resourceId, decision |
| GET | `/api/funding/:id` | coordinator, accountant, donor | — |
| POST | `/api/funding/:id/decision` | donor | — |
| GET | `/api/resources` | administrator, coordinator, accountant | Common list options, isActive, type |
| POST | `/api/resources` | administrator | — |
| GET | `/api/resources/:id` | administrator, coordinator, accountant | — |
| PATCH | `/api/resources/:id` | administrator | — |
| GET | `/api/receipts` | accountant, donor | Common list options, centerId, fundingId, projectId |
| POST | `/api/receipts` | accountant | — |
| GET | `/api/receipts/:id` | accountant, donor | — |
| GET | `/api/financial-requests` | manager, coordinator, accountant | Common list options, centerId, activityId, status |
| POST | `/api/financial-requests` | coordinator | — |
| GET | `/api/financial-requests/:id` | manager, coordinator, accountant | — |
| POST | `/api/financial-requests/:id/approve` | manager | — |
| POST | `/api/financial-requests/:id/reject` | manager | — |
| GET | `/api/expenses` | accountant | Common list options, centerId, projectId, currency |
| POST | `/api/expenses` | accountant | — |
| GET | `/api/expenses/:id` | accountant | — |
| GET | `/api/enrollments` | manager, coordinator, registration_officer, beneficiary | Common list options, centerId, activityId, beneficiaryId, status, channel |
| POST | `/api/enrollments` | coordinator, registration_officer | — |
| GET | `/api/enrollments/:id` | manager, coordinator, registration_officer, beneficiary | — |
| POST | `/api/enrollments/:id/approve` | coordinator | — |
| POST | `/api/enrollments/:id/reject` | coordinator | — |
| POST | `/api/enrollments/:id/cancel` | coordinator, beneficiary | — |
| GET | `/api/exceptions` | manager, coordinator | Common list options, centerId, enrollmentId, decision |
| POST | `/api/exceptions` | coordinator | — |
| GET | `/api/exceptions/:id` | manager, coordinator | — |
| POST | `/api/exceptions/:id/decision` | manager | — |
| GET | `/api/deliveries` | coordinator, beneficiary | Common list options, centerId, projectId, activityId, beneficiaryId |
| POST | `/api/deliveries` | coordinator | — |
| GET | `/api/deliveries/:id` | coordinator, beneficiary | — |
| GET | `/api/employment` | coordinator, beneficiary | Common list options, centerId, beneficiaryId, status |
| POST | `/api/employment` | coordinator | — |
| GET | `/api/employment/:id` | coordinator, beneficiary | — |
| PATCH | `/api/employment/:id` | coordinator | — |
| GET | `/api/reports/dashboard` | administrator, manager, coordinator | centerId, view |
| GET | `/api/reports/financial` | administrator, manager, accountant | centerId |
| GET | `/api/audit-events` | administrator | Common list options, centerId, entityType, entityId |
| GET | `/api/audit-events/:id` | administrator | — |
