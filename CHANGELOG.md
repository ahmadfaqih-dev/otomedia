# Changelog

## Unreleased

- Focused Keywords on related articles and ranking observations. Removed preferred target URL, location, tags, and CPC from the interface while preserving existing values and CSV compatibility.

- Opened existing SEO articles in a read-only detail view with an explicit Edit action and spaced the article filters away from the list.

- Removed the production deadline from SEO article forms and the article list. Existing Calendar deadlines are preserved when an article is edited.

- Fixed SEO draft saves being blocked by a future actual publication date entered for Publish.

- Made SEO Content Plan default to ALL accessible projects and simplified New article with a two-column title and slug row, fewer fields, and Idea, Content brief, and Publish starting statuses.

- Made New campaign available from Project ALL, with a project picker that lists only projects the signed-in user can manage.

- Expanded Campaigns with Grid, Table and Timeline, a nine-tab detail view, strategy templates, duplication and archive history, linked social and SEO content, Kanban tasks, meetings and monthly targets, IDR budget and KPI tracking, and CSV reporting.

- Added team directory metrics and invitations, project configuration, Approval Center, private notification inbox, pg_cron reminders, and protected project activity history.

- Added recurring meetings, minutes templates, participant reminders, and a unified WIB marketing calendar with daily, weekly and monthly views, quick event creation, filters and direct rescheduling of source records.

- Added Team Kanban with drag-and-drop and keyboard status moves, My Tasks and List views, a task detail drawer, multi-assignee workload, checklist and subtasks, dependencies, timeline, comments and private attachments. Campaigns, Social Media, SEO and meeting action items can create linked tasks.

- Added SEO Content Plan and Keywords with article workflows, a configurable checklist, keyword mapping, CSV, source-specific ranking history, and content-gap and potential cannibalization signals.

- Campaigns defaults to ALL projects and shows the project for each campaign. Selecting one project filters the list and enables creation for authorized roles.

- Activated Campaigns in the sidebar with workspace-scoped creation and archival, plus direct links to the filtered Social Media Content Plan.

- Removed Content Pillar and manual Publish fields from the Social Media interface. Kanban dates come from platform publication schedules.

- Aligned the Social Media Status filter with Kanban and added in-app notifications for overdue scheduled publications.

- Social Media keeps Calendar on the newly saved publish month, supports rescheduling by project permissions in ALL, and displays the saved publish date in Table, Kanban and details.

- Social Media shows Calendar after Kanban and lists scheduled publications only. Scheduling from Review requires a platform and a publish date in WIB before moving the card to Scheduled. Past dates are unavailable for scheduling and rescheduling.

- Removed the Comments and Activity history panels from Social Media content details.

- Added a visible drag grip to Social Media Kanban and made the drop target use the active drag immediately.

- Social Media Kanban advances directly from Review to Scheduled and then Published. Platform publication records continue to track actual publish details independently.

- Added permission-aware Edit and Delete actions to the Social Media table. Kanban shows production deadlines and highlights overdue cards using WIB dates.

- Added drag-and-drop to Social Media Kanban for permitted workflow transitions. The board shows Idea, Planned, Production, Review, Scheduled, and Published.

- Social Media records open in a focused, read-only detail view. Authorized users can select Edit to change content and publication fields.

- Connected the Vercel production deployment to hosted Supabase and migrated the OTOMEDIA and BEBO social content and channel publications. Verified production sign-in and project filtering.

- Added an ALL project view to Social Media, with project labels, project-specific detail links and combined CSV export.

- Create content now saves multiple platform selections as planned publications. The Social Media plan uses compact platform labels and a Project selector.

- Removed Gallery and the Briefing and Copywriting stages from Social Media. Existing items in those stages move to Design/Production. Calendar now shows production deadlines and dated publications as separate entries.

- Simplified the Social Media editor with a read-only Author, a Publish assignee label, a Content format dropdown and a Caption field. Hidden legacy editorial fields retain their saved values.

### Phase 4 — Social Media Content Plan

- Activated the existing Social Media route with table, calendar, Kanban and gallery views over the same workspace records.
- Added editorial fields, campaign and team assignments, draft duplication, bulk archive and duplication, comments, review feedback, activity history, and filtered CSV export.
- Added platform-specific captions, schedule and confirmation details, plus default content pillars and configurable workspace options. Publication confirmation records actual timing and a live URL.

### Phase 3 — Database, authentication and authorization

- Added two Supabase migrations for workspace data, permission roles, job specializations, audit history, RLS and private Storage access.
- Added login, email recovery and invitation password setup, logout, cookie refresh, protected workspace routes, profile settings and Super Admin membership controls.
- Added opt-in local fixtures, Auth templates and a rollback-only SQL security test. The dashboard continues to use the existing Overview fixture data.
- Applied both migrations locally and verified role and tenant isolation, protected routes, session persistence, invitations and password recovery. Hosted database checks were rolled back.

### Phase 2 — Documentation and architecture

- Documented product requirements, existing design conventions, the proposed Supabase data model, dependencies, architecture findings and the implementation roadmap.
- Updated setup guidance, persistent coding-agent instructions and the placeholder-only environment template.
- Verified strict TypeScript and production static generation. No application code, dependency or database changes.

## 1.0.0 — Initial foundation

- Established the Next.js marketing workspace shell, responsive sidebar, theme preference and registered placeholder routes.
- Added the deterministic WIB Overview with campaign and date filters, KPI cards, charts and work lists.
- Added Supabase client factories for future integration and the project starter kit.
