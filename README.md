# Women's Affairs Center Management System — Backend

This REST API supports the Women's Affairs Center Management System, a Software Engineering semester project for coordinating humanitarian assistance across service centers in Gaza.

## Problem and solution

Repeated trips to service centers can expose women seeking humanitarian assistance to safety risks. Separate records also make it harder for staff to share information, identify duplicate registrations, and coordinate deliveries across centers.

WAC centralizes beneficiary, application, and assistance records. Registered beneficiaries with accounts can browse activities, apply, and follow their application status remotely. Staff can register women in person and coordinate eligibility checks, approvals, and deliveries with a shared record of each case.

## Main features

- Center-scoped access, bearer-token sessions, and audit history.
- Beneficiary registration, identity matching, and online or in-person enrollment.
- Project and activity management, eligibility checks, humanitarian exceptions, and delivery records.
- Donor commitments, actual receipts, expenses, resource balances, and financial reporting.

| Role | Responsibilities |
| --- | --- |
| Administrator | Manage centers, registration points, staff accounts, donors, resources, and organization-wide oversight. |
| Manager | Manage authorized center staff and review projects, financial requests, and exceptions. |
| Coordinator | Manage projects and activities, review or nominate applicants, and record authorized assistance and employment changes. |
| Registration officer | Match identities, register and update eligible profiles, create optional beneficiary accounts, and enroll women in person. |
| Accountant | Record receipts and expenses and review commitments and balances. |
| Donor | Review invitations, decide commitments, and view receipt history for their organization. |
| Beneficiary | Browse available activities, apply online, and follow applications, eligibility, and assistance. |

## Technology and structure

Node.js 22 or newer, Express, TypeScript, Mongoose, MongoDB Atlas, and Zod.

```text
api/           Serverless entry wrapper
src/config/    Environment validation and database connection
src/routes/    API routing and permission policies
src/controllers/
src/services/  Domain rules and workflows
src/models/    MongoDB models grouped by domain
src/validators/
src/views/     API response serialization
src/scripts/   Database checks and optional demo setup
test/          API integration tests with disposable MongoDB
docs/          API and database documentation
postman/       API collection
```

## Local setup

```powershell
npm.cmd ci
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

Create `.env` from the example only when setting up a new local environment. Use a MongoDB Atlas deployment or a local MongoDB replica set for transaction support.

| Variable | Local configuration |
| --- | --- |
| `PORT` | Defaults to `3000`. |
| `NODE_ENV` | Set to `development` locally. |
| `MONGODB_URI` | Connection URI for an authorized MongoDB user. The application uses `wac_db`. |
| `SESSION_SECRET` | A private random value of at least 32 characters. |
| `SESSION_EXPIRES_IN` | Session lifetime, such as `7d`. |
| `CORS_ORIGINS` | Comma-separated browser origins. Use `http://localhost:5173` for the local frontend. |

```powershell
npm.cmd run dev
npm.cmd run db:ping
npm.cmd run typecheck
npm.cmd run build
npm.cmd test
```

The API runs at `http://localhost:3000/api`. Tests use a disposable MongoDB replica set and may download the MongoDB test binary on the first run. The optional `npm.cmd run seed` command prepares fictional example data in a dedicated development database and writes credentials to an ignored local file.

See the [API guide](docs/api.md), [OpenAPI specification](docs/openapi.json), and [Postman collection](postman/WAC-Backend.postman_collection.json) for endpoint details.

## Deployment

The API runs on Vercel as an Express function with its production settings managed in Vercel. The frontend is maintained in a separate repository. [Live frontend](https://wac-frontend-two.vercel.app) · [Backend origin](https://wac-backend-ruddy.vercel.app) · [Health check](https://wac-backend-ruddy.vercel.app/api/health) · [Frontend source](https://github.com/itse07/WAC-Frontend)

## Author

**Abdelrahman Nasser**, SAP ID 71582

Software Engineering, Riphah International University
