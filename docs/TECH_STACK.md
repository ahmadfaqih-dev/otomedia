# Technology stack

Installed versions below reflect the existing package manifest and lockfile. Keep `npm ci` reproducible. Choose compatible versions for future libraries when their modules are implemented.

| Technology | Version and role |
| --- | --- |
| Next.js App Router | 16.4.6 with React 19.3.1. Renders the shell, static fixture dashboard and statically generated placeholders. Future authenticated routes do request-scoped server reads. |
| TypeScript | 5.9.3 in strict mode. Use validated inputs, domain types and generated Supabase types when available. |
| Tailwind CSS | 4.3.5 with PostCSS. Existing globals define layout, theme and component tokens. |
| shadcn/ui | Source-owned composition pattern. Current filter uses Radix Select from `radix-ui` 1.8.1. Extend local primitives as modules need them. |
| Lucide React | 1.79.0 for shell and dashboard icons. |
| Recharts | 3.11.1 for areas, bars and donuts. Keep accessible data representations. |
| Supabase PostgreSQL, Auth and Storage | Phase 3 migrations, application sessions and private Storage reads use installed client SDK 2.119.2 and SSR helper 0.12.7. See the roadmap for verification and deployment status. |
| TanStack Table | Planned headless sortable tables with server-backed filtering and pagination when datasets grow. |
| dnd-kit | Planned Kanban movement with keyboard support and persisted ordering. |
| FullCalendar Standard | Planned calendar views over source records. Use only Standard plugins. [FullCalendar Standard and Premium](https://fullcalendar.io/docs/shadcn) |
| GitHub | Intended source control, reviewed PRs, versioned migrations and CI. The local checkout in this phase has no accessible Git metadata. |

## Deployment architecture

Build with Node.js 22 or later and the checked-in lockfile. Run Next.js as a Node service on approved hosting, behind TLS. Deploy the demo without credentials. For the authenticated deployment, use separate Supabase environments for production and disposable testing, private buckets, and a cookie refresh boundary. Run migrations through a reviewed release step before deploying features that depend on them. Do not include production credentials in preview deployments. See [application architecture](ARCHITECTURE_REVIEW.md).

## Free-tier limits

- Supabase Free includes 500 MB database space per project, 1 GB storage and 5 GB uncached egress. Low-activity projects can pause after about a week. Automatic backups and point-in-time recovery are excluded. Track usage and test recovery before a production rollout. [Supabase pricing](https://supabase.com/pricing)
- Vercel Hobby is restricted to personal, non-commercial use. Use existing approved company hosting for this internal business application, or obtain approval for a suitable plan. Check any selected host's usage, build, bandwidth and runtime limits before deployment. [Vercel Hobby plan](https://vercel.com/docs/plans/hobby)

## Configuration and security

| Variable | Exposure and use |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Public project endpoint used by both existing factories when invoked. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Public client key used under RLS. Configure only when Supabase is introduced. |
| `OTOMEDIA_REQUIRE_AUTH` | Server-side flag. Set to `true` on authenticated environments to fail closed if both Supabase values are missing. |
| `OTOMEDIA_AUTH_ORIGIN` | Canonical origin used for recovery links and secure cookie configuration. |

Use `.env.local` for local settings and host-managed variables for deployment. If a future privileged workflow needs a secret, add it only to that server environment and document its purpose. Verify sessions and permissions server-side, keep workspace RLS enabled, validate all writes and uploads, enforce safe rendering and URL handling, and redact logs. Use secure cookie handling and test session expiration, revocation and refresh. Review lockfile changes and dependency advisories in CI.
