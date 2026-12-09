# Implementation roadmap

Statuses used here are **Not Started**, **In Progress**, **Implemented**, **Verified**, and **Blocked**. Use Implemented when work exists and its acceptance tests are pending. Use Verified only when the relevant scenarios ran and evidence is recorded. Use Blocked for an identified dependency that prevents progress.

| Phase | Priority and dependencies | Status | Implementation checklist and acceptance |
| --- | --- | --- | --- |
| 1. Demo foundation | P0 baseline | Implemented | Shell, fixture filters and charts, placeholder routes and Supabase factories exist. Retain credential-free operation. Full interactive acceptance remains pending. |
| 2. Documentation and architecture | P0, depends on foundation | Implemented | PRD, UI standards, schema, stack, architecture review, roadmap, contributor docs and environment template exist. Acceptance requires consistency with the code and a build check. |
| 3. Database and authentication | P0, depends on Phase 2 review | Verified | Local checks passed. Hosted migrations, closed signup, password sign-in and workspace access were verified for the production deployment. |
| 4. Operational workflows | P0, depends on Phase 3 | In Progress | Social Media Content Plan is implemented at `/content-plan/social-media`. Campaign management is implemented at `/campaigns`. The remaining SEO, meeting, board, calendar, backlog and collaboration modules are tracked separately. |
| 5. Reporting | P1, depends on operational records and approved KPI definitions | Not Started | Add validated imports, analytics, SEO management views, target comparisons, production Overview read model and reports. Accept when seeded totals, time boundaries, missing data and exports reconcile. |
| 6. Release readiness | P1, depends on MVP workflows | Not Started | Validate usability, query performance, deployment and recovery. Accept when role-based end-to-end flows, accessibility, restore checks and production smoke tests pass. |

## Status by capability

- **Verified** — Campaigns opens with Project set to ALL. Chrome displayed campaigns from OTOMEDIA and BEBO with their project names, filtered to BEBO on Apply, and restored the combined list when ALL was selected again.

- **Implemented** — Campaigns supports adding and archiving workspace campaigns. The Social Media plan shares the campaign catalog and existing content links. A rollback-only Supabase test verified creation, appearance in the Social Media campaign options, archive, preservation of linked content, and viewer and cross-workspace restrictions. The migration was applied to local Supabase. The authenticated Campaigns page loaded in Chrome with the workspace selector, owner options, creation form, and empty list. Browser submission and deletion, hosted migration, monthly targets and external social publishing remain pending.

- **Verified** — On 26 November 2026, Vercel production was connected to hosted Supabase. The authenticated Social Media plan showed both migrated records in ALL and the correct record in each project.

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

- **Social Media detail** opens in read-only mode from Table, Calendar, and Kanban. Edit and Cancel control access to the content form, and Back to content plan restores the original list context.

- **Social Media Kanban** supports drag-and-drop between visible columns for permitted workflow transitions. Records in Revision, Approved, and Evaluated remain accessible from Table and detail. Interactive testing with signed-in roles remains pending.

- **Social Media table and Kanban** include per-record Edit and Delete actions, improved card dragging, and overdue production deadlines in WIB.

- **Social Media Kanban** uses Idea, Planned, Production, Review, Scheduled, and Published as its primary workflow. The migration moves previously Approved cards to Scheduled when they have a scheduled or published channel, and to Review otherwise. The migration was applied to local Supabase.

- **Kanban drag interaction** uses a visible grip. The integration smoke suite covers dragging Production to Review and reloading the board when Chromium and local Supabase are available.

- **Social Media details** omit the Comments and Activity history panels. The underlying audit and comment records are retained.

- **Social Media scheduling** uses a publish dialog in Review. Saving the platform schedule moves the card to Scheduled and makes it visible in Calendar. Calendar hides unscheduled content and past dates cannot be selected as drop targets. Both workflow migrations are applied to local Supabase. The authenticated integration test verified that submitting Move to Scheduled saves the selected platform schedule, moves the card out of Review, and makes the publication visible in Calendar. Hosted rollout and interactive browser verification remain pending.

- **Scheduling follow-up** aligns publish dates across views and applies project permissions when rescheduling from the ALL calendar.

- **Social Media overdue notifications** appear on the module page for visible projects when a scheduled publication passes its publish time. Published, cancelled and archived records are excluded. The Status filter uses the same six stages as Kanban.

- **Social Media publish dates** come from platform schedules in the Kanban. Create, edit and detail no longer show Content Pillar or manual Publish fields. Existing saved values are preserved during edits.

## Testing checklist

- [x] Run strict type checking and then the production build.
- [x] Check documentation links and inspect the generated Overview and nested placeholder HTML.
- [ ] Exercise all four date presets, campaign filtering, invalid and empty ranges, and the demo cutoff.
- [ ] Verify direct links, unknown URLs, mobile sidebar, keyboard focus, theme and chart data alternatives.
- [ ] Add lint and focused automated checks as future modules need them.
- [x] Test local migrations, scoped role permissions, anonymous and cross-tenant denials, direct database operations, and private Storage policies.
- [x] Execute Phase 3 migrations and SQL policy checks in a rollback-only transaction.
- [x] Verify login, logout, session persistence and invitation and recovery email flows against the local Auth project.
- [x] Verify hosted password sign-in, closed public signup and protected production routes.
- [ ] Verify hosted password recovery, refresh after natural JWT expiry, and private file downloads.
- [x] Verify the Social Media workflow, shared views, and drag-and-drop reload persistence on the local stack.
- [ ] Apply and verify the Phase 4 migrations in the designated hosted development environment.
- [ ] Test concurrent edits, duplicate imports, failed uploads, archived records, WIB boundaries and zero versus unavailable metrics.
- [ ] Run end-to-end MVP workflows and an approved deployment and restore rehearsal.

Update status and evidence after each phase.
