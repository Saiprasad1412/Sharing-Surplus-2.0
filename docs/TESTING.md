# Local verification — 31 December 2026
Environment: user's D-drive checkout, Node 22.24, Next 16.5.3, NestJS 11, Prisma 6.19.3 and dedicated PostgreSQL on loopback port 55435. Four schema migrations.
## Actual results
- TypeScript: both apps passed.
- ESLint: zero errors and zero warnings.
- API and Next production builds passed.
- 15 Node unit/integration assertions passed on the dedicated running API (including nested test cases).
- 4 real Microsoft Edge Playwright workflows passed against the local production-mode app: public pages/themes/mobile; donor→recipient→volunteer→confirmed delivery with photo, optional coarse location and private messaging; new recipient/coordinator verification/request/incident review; offline manifest and no private cache.
- App restart preserved the same three seeded listing IDs. Browser re-login and refreshed history persisted.
- 100-serving split 40/35/25, concurrent 70/40 attempt accepted exactly one, duplicate reservation idempotency, cancellation release, expired-food rejection, unauthorized access and invalid status blocked.
- Session revoke, password change, reversible deactivation and administrator restore tested with synthetic users. QA-created listings/allocations/users/incident records removed.
- No paid integration, external send, production data, public deploy or new remote.
- Initial npm runtime audit identified two transitive Prisma config tooling advisories (deepmerge-ts and effect), propagated to Prisma/config; targeted patched dependency validation underway. See subsequent dependency verification. This is not a penetration test.
- Actual food safety and identity are not certified by these checks. Docker template and CI workflow are prepared but not exercised on this laptop.
