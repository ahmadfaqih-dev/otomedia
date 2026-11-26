# Application architecture and review

This review records the Phase 2 baseline. See the [roadmap](ROADMAP.md) and [database schema](DATABASE_SCHEMA.md) for Phase 3 changes and verification.

## Current coverage

Overview is the only implemented business screen. It has a responsive shell, ten KPIs, charts, campaign/date filters and fixture work lists. The remaining registered routes render a generic placeholder with route-specific metadata. Notifications has no route. Team identity and activity are simulated. Supabase client factories exist but the demo has no authentication, policies, database queries or external integration.

## Findings from code inspection

| Area | Evidence and recommended action |
| --- | --- |
| Reuse and duplication | `Panel`, `FilterSelect`, `Empty`, `WorkList` and chart legends already cover common patterns. No duplicate module implementations were found. Chart wrappers, data table markup and series colors recur across `charts.tsx` and `dashboard.ts`. Reuse chart frame, color definitions, fields, status badges and table controls once additional consumers exist. |
| Inconsistent patterns | Chart values are formatted through separate local helpers. Target chart combines actual and target series inside presentation code. Move shared formatting and aggregation rules to the domain/data layer as more reports reuse them. |
| Fixtures and semantics | `overview.tsx` fixes month-end to 30 November 2026 and imports lists and campaigns directly alongside the repository. Active Campaigns is fixture coverage, approvals and overdue are generated daily counters, and My Tasks uses a generic fixture list. List semantics and counters can differ from production definitions. The Upcoming Content Calendar filters by range and campaign but does not require dates on or after the snapshot. |
| Navigation | Exact-path lookup works for registered overview/placeholder pages. Future detail routes need parent breadcrumb and active-link resolution. Child styling currently relies on the `/content-plan/` prefix. Notifications needs registration on activation. Preserve the existing URL map. |
| Types | Strict mode is configured. `Filters.campaign` and `WorkItem.status` allow arbitrary strings. The repository accepts sync or async reads but the current component consumes the concrete synchronous mock. Introduce validated input types and an explicitly async server query on production integration. |
| Security | The public mock has no real records. Before adding private data, require an authenticated route boundary, server-side authorization, RLS, private storage policies and a tested cookie refresh flow. The server client cookie setter requires a writable context. Never treat hidden navigation or a workspace ID from the client as authorization. |
| Scale | Fixture aggregation scans the in-memory rows repeatedly and ships fixture definitions into the Overview client. Keep production data server-side, use indexed queries and server-side aggregates, and paginate lists. Include workspace, permissions, filters and reporting cutoff in any private caching design. |
| States and accessibility | Route skeleton, segment retry, not-found, filter validation and widget empty states exist. Future async features need local pending, unavailable, unauthorized and mutation-failure states. The mobile drawer handles Escape and scrim dismissal without explicit focus containment or restoration. Work list keys are titles, which can collide when repeated. |
| Tooling | The package exposes strict type checking and a production build. There are no configured lint or automated test scripts in this checkout. |

## Recommended application architecture

- Keep the existing shell and central route metadata. Give activated modules dedicated App Router pages with server components as the data boundary. Keep interactive controls, charts, editors and drag-and-drop as client components with serialized typed inputs.
- Validate request and mutation payloads, resolve current user and membership on the server, and invoke a use case that applies workflow and permission rules. Keep repository implementations server-only for production. Continue to support the deterministic credential-free demo.
- Use typed repository results for the entire Overview read model, including lists, campaign options, coverage and labels. Database queries or authorized SQL functions aggregate metrics once for Overview, analytics and reports. Use generated database types at the persistence boundary.
- Use Server Actions for internal forms and Route Handlers for exports, upload handshakes or eventual callbacks. Derive calendar entries from source records. Keep multi-record writes, notifications and audit events transactional. Use idempotent imports and version checks for concurrent edits.
- Use Auth and workspace membership for identity, PostgreSQL constraints and RLS for tenant isolation, and signed URLs for private assets. Apply migrations through reviewed source control. Keep deployments and fixture environments separate from production credentials.
