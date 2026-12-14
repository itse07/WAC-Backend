# API workflows and permissions

[Endpoint index](endpoints.md) · [OpenAPI contracts](openapi.json) · [Postman collection](../postman/WAC-Backend.postman_collection.json)

## Authentication and request conventions

Send JSON with `Content-Type: application/json`. Login returns a random token plus the UTC expiration timestamp and account. Send `Authorization: Bearer <token>` to protected endpoints. Login rate limiting uses a shared 30-attempt fixed window per IP per 15 minutes. The application also applies a general per-instance request limit. Logout revokes the presented session. Logout-all and password changes revoke all sessions for the account, including sessions being created concurrently with an old session version.

```http
POST /api/auth/login
Content-Type: application/json

{"email":"coordinator.gaza@demo.wac.test","password":"<value from DEMO_CREDENTIALS.local.md>"}
```

```json
{
  "success": true,
  "message": "Signed in.",
  "data": {
    "token": "<opaque token>",
    "expiresAt": "2026-07-17T12:00:00.000Z",
    "account": {
      "_id": "694d2963a93a0c11353a8e22",
      "fullName": "لينا زياد أبو رحمة",
      "email": "coordinator.gaza@demo.wac.test",
      "role": "coordinator"
    }
  }
}
```

List results return `data.items` and `data.pagination` with `page`, `limit`, `total` and `totalPages`. Lists accept literal search text with `search`, `page` starting at 1, `limit` from 1 to 100, and `sort=newest|oldest`. The endpoint index lists additional filters such as `centerId`, `status`, `resourceId`, and `categoryId`. Dates in requests use ISO 8601, with an explicit timezone for timestamps. Date-only values are accepted in date fields and interpreted at midnight UTC, while eligibility applies the Gaza calendar.

| Status | Meaning |
| --- | --- |
| 200 | Read or action completed |
| 201 | Record created or an identical financial operation safely replayed |
| 204 | Successful CORS preflight |
| 400 or 413 | Malformed JSON or request too large |
| 401 | Invalid credentials, inactive account, expired or revoked session |
| 403 | Role, ownership, center or origin restriction |
| 404 | Record, route or registration link unavailable |
| 409 | Duplicate, state conflict, ineligibility, exceeded capacity or insufficient balance |
| 422 | Field or relationship validation failed |
| 429 | Rate limit |
| 503 | Database unavailable |

```json
{"success":false,"message":"A beneficiary with that national ID already exists.","code":"DUPLICATE_NATIONAL_ID"}
```

## Role and permission matrix

| Role | Main permissions |
| --- | --- |
| Administrator | Manage staff, centers, points, donors, categories and resources across the organization. View organization-wide reports and audit |
| Manager | Manage own center details, points and staff. Review center projects, exceptions and financial requests. Correct beneficiary national IDs or change profile status in the home center. Read center reports and replace the center coordinator |
| Coordinator | Manage own center programs and donor invitations. Nominate home-center beneficiaries and review applications received by the center. Request exceptions and funds, read project balances, and record deliveries and employment |
| Registration officer | Search and maintain the home-center registry, create beneficiary logins, and submit in-person applications for own center activities. Use exact identity matching for cross-center intake |
| Accountant | Record actual receipts and expenses for own center. Read approved financial requests, project balances and financial reports |
| Donor | Read own organization profile, invited projects, commitments and associated receipts. Decide own invitations |
| Beneficiary | Read own profile, application and exception status, employment and assistance history. Browse open activities, check eligibility, apply online, and cancel an unfulfilled application |

`GET /api/auth/me` includes the account’s action permissions. The server also enforces record scope and workflow rules for each request.

The login response includes the same action permissions in `data.account`. The workspace can use them immediately after sign-in and still restores sessions with `GET /api/auth/me` on reload.

A new center is initialized inactive. An administrator activates it once it has one active manager and one active coordinator. Use the account replacement action to replace a lead in a staffed active center. Staff roles and links are fixed at account creation. The optional beneficiary account endpoint links to an existing profile. A beneficiary can use another center's activity through the same profile.

Registration staff can send a full national ID in the JSON body of `POST /api/beneficiaries/identity-lookup`. The API returns a masked name and beneficiary code when it finds an exact match. Use `nationalId` in the in-person enrollment body for cross-center intake. Use `beneficiaryId` for a record from the same center.

## Project and activity lifecycle

1. A coordinator creates a draft project, sets categories, target count and budget, then submits it. The center manager reviews it. Rejected projects can be revised and resubmitted.
2. Forward an approved project to a donor with one requested resource and pledged quantity. A donor decides the invitation. The accountant records each actual installment by reference. Approving the invitation by itself leaves the balance unchanged.
3. Create draft activities under an approved project. Schedule an activity, then activate the project and the activity. An activity may open applications when scheduled or active. A project can complete once its activities are completed or cancelled.
4. Use `PATCH /api/activities/:id/registration` to manage the registration link. `GET /api/activities/registration/:key` returns public activity details when the window and capacity allow applications. A signed-in beneficiary uses `POST /api/activities/registration/:key/enroll` with an empty body.

A staff enrollment identifies an existing beneficiary and the activity. Enrollment validates the activity's registration window, capacity, target categories, and eligibility. Repeated enrollment for a beneficiary/activity always conflicts. If an assistance applicant has a temporary restriction, staff can create an application for humanitarian review.

```json
{
  "beneficiaryId": "694d2963a93a0c11353a8e22",
  "activityId": "694d2963a93a0c11353a8e23",
  "channel": "in_person"
}
```

## Eligibility, delivery and employment

Use `GET /api/beneficiaries/:id/eligibility?activityId=...` to check an application scenario. After actual cash or in-kind delivery, the next ordinary assistance day is six calendar months later in `Asia/Gaza`. Month-end dates clamp to the last day of the destination month. The rule follows the same beneficiary across both centers, both resource types, and all categories. Employment referral alone leaves assistance eligibility unchanged. Confirmed employment restricts assistance from the employing center until it ends. Employment applications themselves have no assistance wait.

```json
{
  "success": true,
  "message": "Request completed.",
  "data": {
    "eligible": false,
    "lastDeliveryDate": "2026-01-10",
    "nextEligibleDate": "2026-07-10",
    "reason": "Previous assistance received within six months",
    "exceptionRequired": true,
    "employmentRestriction": false
  }
}
```

A coordinator may document an exception for a pending or approved enrollment. The activity’s center manager reviews it independently. The approved exception covers only that enrollment. The beneficiary’s own enrollment details include the exception status. If approved and funding is available, the coordinator records actual delivery. The server verifies eligibility again and deducts the distributed resource only when the transaction commits. Activity target categories and active beneficiary status remain required.

## Financial recording and dashboard

Record receipts against a funding commitment, with a positive quantity and a reference unique within that commitment. For example:

```json
{"fundingId":"694d2963a93a0c11353a8e26","quantity":"100.00","referenceNumber":"REC-2026-0121"}
```

Expenses include a currency and a center-scoped reference. Supply a project ID for a project-funded expense. The accountant’s home center is used for a general center expense. The accountant can optionally link an approved financial request for the same project and currency, up to the remaining approved amount. A financial request approves planned spending. Project balances reflect the actual expense or delivery once recorded. Assistance delivery has its own accounting entry, and a center reference already used for delivery cannot be reused for a general or project expense.

Replay an identical validated payload with the original reference for a safe retry. Reusing that reference with changed data returns a conflict. Balances and financial reports group resources and currencies separately. Dashboard beneficiary counts are attributed through registration points. Assistance activity and delivery counts are attributed through project and delivery centers. In an organization-wide dashboard, a beneficiary under an employment restriction remains eligible if another active center can serve her and the calendar restriction has passed. Category eligibility is checked per activity.

`GET /api/reports/dashboard?view=overview` returns the workspace counts, beneficiary breakdowns and up to six recent events. Existing clients can omit `view` for the full report. The workspace loads financial details separately through `GET /api/reports/financial` when needed.
