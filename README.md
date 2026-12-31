# Sharing Surplus 2.0

**Local-only social-impact platform** for donor, recipient organization, volunteer, and coordinator workflows. Original hackathon repository and D-drive copy are preserved. Do not use this demonstration to coordinate real food distribution.

## Run the existing local preview

Open http://127.0.0.1:4310/ or double-click `Open-Preview.cmd`. API health: http://127.0.0.1:4311/api/health. PostgreSQL is isolated at 127.0.0.1:55435, database sharing_surplus. The local generated secret is in ignored .env, never Git.

## Fresh local setup

- Node.js 22 LTS is recommended. A project-local Node 22 runtime is installed by npm; no system Node changes.
- Provide PostgreSQL server/client binaries via `PG_BIN` (on this laptop the existing portable PostgreSQL binary directory is reused read-only, with a completely separate data directory).
- Run `powershell -ExecutionPolicy Bypass -File scripts/Initialize-Local.ps1` to initialize the isolated DB, install dependencies, apply migrations, and seed fictional users. Does not reuse another app's database or credentials.
- Run `Open-Preview.cmd` thereafter. Use separate application data if changing the port.
- Alternative DB-only Docker Compose is provided; it was not executed on this laptop. Create .env from .env.example and use appropriate database configuration.

## Demo accounts

On the Sign in page choose Donor, Individual, Recipient A/B/C, Volunteer, or Coordinator. These prefill fictional accounts; then press Sign in. They do not send any mail. All approvals are local demo approvals, not official verification. Do not enter actual personal data or documents.

Suggested demo:

1. Sign in as donor, publish a fictional 100-serving listing with valid collection window and declarations.
2. Recipient A reserves 40, B 35, C 25. Remaining becomes zero.
3. Volunteer accepts one pickup and opens donor directions. Volunteer generates a one-time QR/code; donor scans or enters it and confirms collection. Volunteer opens recipient directions, starts transit and marks arrival; recipient scans a new delivery QR/code, verifies actual received servings and confirms.
4. Check contribution counts, delivery timeline, messages and downloadable CSV acknowledgement. Repeat with other allocations.
5. Coordinator reviews new pending accounts and incident reports.

## Test

Run the preview first, then:

```powershell
npm run typecheck
npm run lint
npm run test
npm run e2e
npm run build
```

Unit and integration tests create and remove isolated fictional QA records; browser test uses demo accounts temporarily, then clears its own listing and related updates. See docs/FEATURES.md and docs/TESTING.md. Final local demo review: docs/FINAL-REVIEW.md. Review-only deployment plan: docs/DEPLOYMENT-PLAN.md.

## Architecture and safety

See docs/ARCHITECTURE.md (audit, ER diagram and design), docs/FOOD-SAFETY.md (FSSAI reference, launch gates), docs/PHOTO-CREDITS.md (visual licensing).

- Next.js App Router, Tailwind/CSS, NestJS modular API, Prisma PostgreSQL.
- Same-origin cookie sessions, CSRF origin checks, hashed opaque session tokens, scrypt passwords, role-scoped endpoints and transaction-protected reservations.
- Coordinates optional, rounded before storage; public discovery excludes coordinates and private addresses.
- Photos locally resized/re-encoded; private proof of safety is never inferred.
- No paid services, external notifications, public deployment or remote Git push. The optional PWA caches only its offline notice and logo. External email, Google OAuth, distributed queues, street routing, actual document review and other production dependencies remain launch gates; see FEATURES.md.
