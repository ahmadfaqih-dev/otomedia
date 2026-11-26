# Changelog

## Unreleased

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
