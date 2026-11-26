# OTOMEDIA Marketing Workspace

Internal digital marketing management system for OTOMEDIA, an Indonesian out-of-home advertising company. Overview still uses deterministic simulated data in Asia/Jakarta (WIB), with a fixed snapshot on 24 November 2026. The authenticated workspace includes account settings, administrative membership management and the Social Media Content Plan.

## Prerequisites and installation

Use Node.js 22 or later and npm. From the existing project directory run:

```sh
npm ci
npm run dev
```

Open [the local dashboard](http://localhost:3000). The demo needs no environment variables or database.

## Environment and database setup

### Local development

1. Install the Supabase CLI and start Docker. Run `supabase start` from this directory to launch the local stack and apply the migrations to the new database. Use `supabase migration up --local` for pending migrations on an existing compatible local database.
2. Copy `.env.example` to `.env.local`. Use the API URL and publishable key shown by `supabase status`. Set `OTOMEDIA_REQUIRE_AUTH=true` and `OTOMEDIA_AUTH_ORIGIN=http://localhost:3000`. Keep service and secret keys out of the app. Restart Next.js after environment changes.
3. Use the Studio and email inbox URLs shown by `supabase status` to provision users and inspect local invitations or resets. The checked-in CLI config disables public signup and installs local Auth email templates.
4. Optional synthetic records can be loaded with `psql -X -v ON_ERROR_STOP=1 -v local_demo=1 -f supabase/seed.local.sql` against the local database connection shown by `supabase status`. Seed users are synthetic identities without login passwords. Seed loading is disabled by default.

### Hosted development project

Apply the versioned migrations in order to the designated development project using the reviewed Supabase CLI migration workflow. Use the project's URL and publishable key, set `OTOMEDIA_REQUIRE_AUTH=true`, and use the HTTPS application origin for `OTOMEDIA_AUTH_ORIGIN`. The app serves the fixture demo when both public settings are absent and auth is not required. Partial configuration shows a setup error.

In Supabase Auth, keep the **Email** provider enabled and turn off **Allow new users to sign up**. Set the application **Site URL**, allowlist the exact `<app-origin>/reset-password` URL, and configure the recovery and invitation templates from [supabase/templates](supabase/templates). App routes accept token hashes and consume them only on password submission. Review Auth email delivery and rate limits for the development environment. Supabase sessions are kept in HTTP-only cookies and refreshed by the Next.js proxy. Use server actions for workspace writes.

### Provision the first workspace

An authorized Supabase project administrator invites or provisions the first user through Auth. Once the user has an Auth ID, create the workspace and first membership in a trusted SQL owner session:

```sql
with created as (
  insert into public.workspaces (slug, name) values ('otomedia', 'OTOMEDIA')
  returning id
)
insert into public.workspace_members (workspace_id, user_id, role_code)
select id, '<provisioned-auth-user-uuid>'::uuid, 'super_admin' from created;
```

Send further invites from Supabase Auth and assign their Auth user IDs in **Team Management** as a workspace Super Admin. Select an active role to grant access. An invited-only or revoked membership cannot open the workspace. The app has no public registration route and needs no service-role key for membership changes.

Run `psql -X -v ON_ERROR_STOP=1 -f supabase/tests/phase3_security.sql` against a disposable migrated database to repeat the rollback-only RLS test. For end-to-end verification, sign in as an invited user, refresh and revisit a protected URL, update the display name, sign out and confirm redirect to login. Request a reset, complete it through the test email inbox, and confirm that the old password fails and the replacement works. Repeat with a user lacking membership and a revoked member.

The local HTTP smoke test in [phase3_auth_smoke.mjs](supabase/tests/phase3_auth_smoke.mjs) requires a production build and the local CLI stack, including the default Mailpit inbox. Set `OTOMEDIA_TEST_PUBLISHABLE_KEY` and `OTOMEDIA_TEST_SERVICE_KEY` in the test process from local CLI status, then run `node supabase/tests/phase3_auth_smoke.mjs`. The script only targets loopback and creates disposable local Auth and workspace records. Never save the test service key in application settings.

For Social Media verification, apply pending migrations and run `node supabase/tests/phase4_social_smoke.mjs` with the same local test keys and a production build. To include browser drag-and-drop and reload, set `OTOMEDIA_TEST_PLAYWRIGHT` to the installed Playwright Core module entry point and `OTOMEDIA_TEST_CHROMIUM` to a Chromium executable. The module is available under **Content Plan → Social Media** after sign-in.

Official references include the [Supabase Next.js SSR guide](https://supabase.com/docs/guides/auth/server-side/creating-a-client) and [Supabase Auth OTP verification](https://supabase.com/docs/reference/javascript/auth-verifyotp).

## Development commands

| Command | Purpose |
| --- | --- |
| `npm ci` | Install dependencies from the lockfile |
| `npm run dev` | Start the Webpack development server |
| `npm run typecheck` | Run strict TypeScript checks |
| `npm run build` | Create the production build after type checking |
| `npm start` | Serve the completed production build |

Run typecheck and build sequentially. This checkout exposes no lint or automated test command. Use the starter kit for interactive verification scenarios.

## Deployment

On approved Node.js hosting, configure the project directory as the root, install with `npm ci`, build with `npm run build` and start with `npm start`. Serve behind HTTPS and smoke-test Overview and direct routes. The demo can be deployed without Supabase. For production data, require reviewed migrations, authentication, workspace RLS, private Storage policies and separate deployment credentials before rollout. See the stack document for hosting constraints.

## Project documentation

- [Product requirements](docs/PRD.md)
- [Design system](docs/DESIGN_SYSTEM.md)
- [Database schema and migrations](docs/DATABASE_SCHEMA.md)
- [Technology stack](docs/TECH_STACK.md)
- [Architecture review](docs/ARCHITECTURE_REVIEW.md)
- [Implementation roadmap](docs/ROADMAP.md)
- [Vibe Coding Starter Kit](docs/vibe-coding-starter-kit.md)
- [Agent instructions](AGENTS.md)
- [Changelog](CHANGELOG.md)
- [Environment template](.env.example)
