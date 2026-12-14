# MongoDB collections and indexes

WAC is a centralized design. The home center of a beneficiary is derived from the registration point. The center of an activity is derived from its project. Staff scope and delivery history can therefore be verified independently of a beneficiary's home center. Operational history uses references to the original records and keeps the applicable resource, actor, reference number and event date.

All collections have MongoDB's unique `_id` index. The indexes below are additional indexes. The connection explicitly selects `wac_db`. Dates and timestamps are stored in UTC.

| Collection | Relationships and purpose | Additional indexes |
| --- | --- | --- |
| `centers` | Geographic centers under one central administrator | Unique `code` |
| `registrationpoints` | Center registration locations | Unique `centerId, name` |
| `accounts` | Staff belongs to a center. Donor or beneficiary accounts reference their own record | Unique normalized `email`. Partial unique administrator role, `centerId, role` for active manager/coordinator, `beneficiaryId` and `donorId` for populated refs. `centerId, createdAt` |
| `sessions` | Account bearer-token digests with versions and revocation | Unique `tokenHash`. TTL `expiresAt`. `accountId, revokedAt, sessionVersion` |
| `loginattempts` | Per-IP login windows keyed by HMAC | TTL `expiresAt` |
| `beneficiaries` | Central profile, category IDs, registration point and registering account. Stores latest actual delivery and the concurrency version | Unique `nationalId` and `beneficiaryCode`. `registrationPointId, registrationDate`, `categoryIds, isActive`, `phone`, `isActive, latestDeliveryAt` |
| `beneficiarycategories` | English and Arabic category catalog | Unique `code` |
| `projects` | Center, coordinator, category targets and review | Unique `projectCode`. `centerId, status, createdAt` |
| `activities` | Project, optional resource, capacity and registration window | Unique `activityCode` and `publicLinkKey`. `projectId, status`, `enrollmentOpen, status, registrationEndDate` |
| `donors` | Organization contact details | Unique normalized `email` |
| `fundingcommitments` | Project and donor invitation for a resource. Tracks received quantity across installments | Unique `projectId, donorId`. `donorId, decision, createdAt` |
| `resources` | Cash by currency or stock by unit | Unique `name`. Partial unique `currency` for cash |
| `receipts` | Actual contribution installment for a funding commitment | Unique `fundingId, referenceNumber` |
| `financialrequests` | Prospective spending against an activity, with review and total of linked expenses | `activityId, status, createdAt` |
| `expenses` | Actual expense for a center or project, with an optional approved financial request | Unique `centerId, referenceNumber`. `projectId, currency, expenseDate` |
| `resourcebalances` | Actual receipts, deliveries, project expenses and available quantity per project and resource | Unique `projectId, resourceId` |
| `outflowreferences` | Shared center reference registry for expenses and assistance deliveries | Unique `centerId, referenceNumber` |
| `enrollments` | Beneficiary application for an activity and review history | Unique `beneficiaryId, activityId`. `activityId, status, createdAt` |
| `exceptionreviews` | Documented and individually scoped enrollment exceptions | `enrollmentId, decision, createdAt`. Partial unique `enrollmentId` for pending or approved decisions |
| `assistancedeliveries` | Immutable fulfillment linked to its enrollment, beneficiary, activity, project, center, resource, and optional exception | Unique `enrollmentId` and `centerId, referenceNumber`. `beneficiaryId, deliveredAt`, `projectId, resourceId` |
| `employments` | Employment referral through an enrollment, with beneficiary and employing center | Unique `enrollmentId`. `beneficiaryId, employerCenterId, status`, `employerCenterId, status` |
| `auditevents` | Timestamped actor, entity ID, action and center scope | `centerId, createdAt`, `entityType, entityId, createdAt` |

## Consistency

API amounts and quantities are decimal strings in JSON responses. Inputs accept decimal strings or exact JSON numbers with up to two decimal places. For monetary values use strings to avoid client rounding. Storage uses safe integer hundredths. In-kind transactions use whole units. Reports sum in MongoDB Decimal128 and display decimal strings per currency or resource. History records keep their original links through soft deactivation.

Receipts change the commitment’s received counter and project balance in a single transaction. Deliveries and expenses reserve a shared outflow reference and debit actual resources with a conditional write. Each receipt, expense, and delivery stores a digest of its validated input for idempotent retries. Their audit event commits in the same transaction. An enrollment increments the activity seat counter transactionally. Rejection and cancellation release seats. Every delivery and employment status change writes the beneficiary profile before checking current restrictions. This serializes eligibility across projects and centers.
