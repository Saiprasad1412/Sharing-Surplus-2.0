# Sharing Surplus 2.0 — research and architecture

## Original source audit (2026-12-31)

- GitHub repository snapshot 335d003 (read-only clone in ignored .reference): static HTML/CSS, Express 4, MongoDB, donor/receiver contact and organization registration, unprotected routes, plain text password comparisons and storage, hardcoded Mongo connection/session configuration, static serving of the repository root, no tests. Treat old DB/session credentials as exposed if still valid; rotate separately. No values are copied or printed.
- D-drive source: Express 5/EJS/Mongoose, bcrypt + Passport; only user model persists. Donor/receiver views exist but no backend donation lifecycle; middleware uses incompatible session shape and overwrites exports, logout is GET, no CSRF or rate limits. No changes to either source.
- Retain mission, donor/receiver/volunteer concepts, regional focus. New brand and software, not a reskin.

## Product research

- Too Good To Go discovery and reserved collection windows: https://www.toogoodtogo.com/en-us/how-does-the-app-work (free donation here, not resale).
- OLIO volunteer pickups and trusted redistribution: https://olioapp.com/en/become-an-olio-volunteer/
- Food safety: https://www.fssai.gov.in/docs/food-law/regulations/Gazette_Notification_Surplus_Food_06_08_2019.pdf (regulations 4–7, Schedules I–II). See FOOD-SAFETY.md.

## Decisions

Next App Router + TS, Tailwind + locally authored components, NestJS API, Prisma 6.x PostgreSQL (compatible with present Node 20.18). Existing portable PostgreSQL binaries can initialize a **separate** DB cluster, never use other apps' data. Browser/API same-origin through Next rewrite, API bound to loopback in demo. PostgreSQL handles durable balances, database transactions, and concurrent claims. No Redis/BullMQ/Socket.IO/paid service until workloads justify them; polling/manual refresh for on-demand updates during preview. No production public deploy. Design: warm ivory, forest green, emerald, editorial photo, calm compact dashboards. Use explicit DEMO labels for all fabricated data.

## User journeys

Donor registers -> drafts or publishes one listing with declared handling/time window/quantity -> recipient verified by admin discovers and reserves some or all -> verified volunteer claims assignment -> donor confirms pickup -> volunteer marks arrival -> recipient confirms receipt -> contribution counted; allocation and delivery separate. Approved recipient can create food request. Admin verifies accounts and resolves incident reports. Account role never chosen by a client for admin.

## ER diagram

```mermaid
erDiagram
 USER ||--o{ SESSION : owns
 USER ||--o{ DONATION : posts
 USER ||--o{ FOODREQUEST : requests
 DONATION ||--o{ ALLOCATION : split
 USER ||--o{ ALLOCATION : receives
 ALLOCATION ||--|| DELIVERY : tracks
 USER ||--o{ DELIVERY : volunteers
 ALLOCATION ||--o{ TRACKINGEVENT : records
 USER ||--o{ NOTIFICATION : receives
 USER ||--o{ INCIDENT : reports
 USER ||--o{ AUDITLOG : performs
```

## Phase order

1. Audit and domain boundaries (complete with this document and schema).
2. Branding and responsive public/auth/workspace UI.
3. Accounts, DB, validation, permissions and core operations.
4. Transactional allocations, volunteer custody and delivery confirmation, audit, notifications.
5. Maps and advanced features only after core end-to-end verification; no real mail or third-party account.
6. Unit, integration, browser, security, accessibility and production build.
7. Local preview, operational documentation, deployment preparation only. Public deployment requires explicit approval.
