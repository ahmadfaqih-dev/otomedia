# Implementation roadmap

Statuses used here are **Not Started**, **In Progress**, **Implemented**, **Verified**, and **Blocked**. Use Implemented when work exists and its acceptance tests are pending. Use Verified only when the relevant scenarios ran and evidence is recorded. Use Blocked for an identified dependency that prevents progress.

| Phase | Priority and dependencies | Status | Implementation checklist and acceptance |
| --- | --- | --- | --- |
| 1. Demo foundation | P0 baseline | Implemented | Shell, fixture filters and charts, placeholder routes and Supabase factories exist. Retain credential-free operation. Full interactive acceptance remains pending. |
| 2. Documentation and architecture | P0, depends on foundation | Implemented | PRD, UI standards, schema, stack, architecture review, roadmap, contributor docs and environment template exist. Acceptance requires consistency with the code and a build check. |
| 3. Database and authentication | P0, depends on Phase 2 review | Verified | Both migrations applied to the local stack. SQL and end-to-end checks passed for the local database, authentication and authorization foundation. Hosted migration and Auth setup are pending selection of a development target. |
| 4. Operational workflows | P0, depends on Phase 3 | In Progress | Social Media Content Plan is implemented at `/content-plan/social-media`. The remaining campaign, SEO, meeting, board, calendar, backlog and collaboration modules are tracked separately. |
| 5. Reporting | P1, depends on operational records and approved KPI definitions | Not Started | Add validated imports, analytics, SEO management views, target comparisons, production Overview read model and reports. Accept when seeded totals, time boundaries, missing data and exports reconcile. |
| 6. Release readiness | P1, depends on MVP workflows | Not Started | Validate usability, query performance, deployment and recovery. Accept when role-based end-to-end flows, accessibility, restore checks and production smoke tests pass. |

## Status by capability

- **Verified** — Social Media creation saves multiple planned platform publications atomically and shows their short labels in the table. The local OTOMEDIA and BEBO projects have separate content and platform records.

- **Verified** — Social Media Calendar now includes production deadlines and per-platform publication dates. Kanban advances from Planned to Design/Production, and Gallery is retired. Verified the local build, workflow and Chromium calendar reload.

- **Implemented** — fixture Overview, browser and server Supabase clients, sign-in and recovery flows, logout, protected workspace, account settings and Super Admin membership management.
- **Not Started** — production Overview data, provider integrations, operational placeholder screens, notifications delivery and asset-upload workflow.
- **Verified** — `npm run typecheck` followed by `npm run build` on Node 24.18.0. Build prerendered Overview and 20 registered placeholder paths. This confirms compilation and static generation.
- **Verified** — Documentation files and relative links, the prerendered Overview snapshot, the nested SEO placeholder, and the 20 placeholder routes in the build manifest.
- **Verified** — Both Phase 3 migrations and the synthetic seed executed in a rolled-back Supabase PostgreSQL 17 transaction. SQL checks exercised anonymous denial, cross-workspace foreign keys, member and viewer restrictions, manager and lead access, approval auditing, Super Admin management, revocation and scoped Storage reads. No hosted migration was applied.
- **Verified** — The Phase 3 build and loopback HTTP checks passed. These covered the fixture Overview, a nested placeholder, an unknown route returning 404, incomplete configuration, recovery page rendering and redirects for anonymous access to protected routes.
- **Verified** — The local Auth and Mailpit smoke suite exercised disabled public signup, login, HTTP-only session cookies across requests, refresh after expiring the stored session, profile update, logout, password recovery, invitation, role and specialization assignment, and access denial after membership revocation. The Storage API served a private file to an active member and denied anonymous and revoked access.
- **Verified** — Social Media Content Plan on local Supabase. The integration test exercised content creation and editing, assignment, role and workspace restrictions, revision, approval, channel scheduling, confirmed publication, comments, history, all four views, filtered CSV, custom platforms and pillars, duplication and archive. Chromium verified calendar drag-and-drop and persistence after reload. The Phase 4 migrations were applied locally.
- Lint has no package script. Browser interaction and accessibility testing remain pending.

## Testing checklist

- [x] Run strict type checking and then the production build.
- [x] Check documentation links and inspect the generated Overview and nested placeholder HTML.
- [ ] Exercise all four date presets, campaign filtering, invalid and empty ranges, and the demo cutoff.
- [ ] Verify direct links, unknown URLs, mobile sidebar, keyboard focus, theme and chart data alternatives.
- [ ] Add lint and focused automated checks as future modules need them.
- [x] Test local migrations, scoped role permissions, anonymous and cross-tenant denials, direct database operations, and private Storage policies.
- [x] Execute Phase 3 migrations and SQL policy checks in a rollback-only transaction.
- [x] Verify login, logout, session persistence and invitation and recovery email flows against the local Auth project.
- [ ] Verify hosted Auth configuration, refresh after natural JWT expiry, and hosted private file downloads.
- [x] Verify the Social Media workflow, shared views, and drag-and-drop reload persistence on the local stack.
- [ ] Apply and verify the Phase 4 migrations in the designated hosted development environment.
- [ ] Test concurrent edits, duplicate imports, failed uploads, archived records, WIB boundaries and zero versus unavailable metrics.
- [ ] Run end-to-end MVP workflows and an approved deployment and restore rehearsal.

Update status and evidence after each phase.
