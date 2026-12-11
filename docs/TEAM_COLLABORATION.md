# Team, Approvals, Notifications, and Activity

## Team Management

The directory shows project membership, display name, role, specialization, membership status, and task counts. A member has one role and one optional specialization per workspace. Directory email addresses are visible to the member and the workspace Super Admin. Assigned task details continue to use Kanban access rules.

Active workload counts assigned open tasks. The on-time rate uses completed tasks with a due date and counts completions at or before their deadline. Reopened tasks count as open. Shared tasks count toward each assignee's workload.

Only a workspace Super Admin can invite, change roles or deactivate memberships. The database locks the workspace and prevents removal of its last active Super Admin. Setting a membership to Deactivated revokes workspace access without deleting the Auth user or their history. A verified account accepts invited memberships at sign-in.

For new accounts, set `OTOMEDIA_SUPABASE_SECRET_KEY` in the server environment and configure Supabase Auth SMTP and the trusted `OTOMEDIA_AUTH_ORIGIN` redirect. Local Supabase uses its development mail catcher. Existing Auth accounts can be invited without the server key and accept at their next sign-in. The browser receives neither the secret key nor the privileged client.

Project managers can configure pillars, platform labels, and monthly campaign targets under **Project Configuration**. Target metrics are social posts and website articles, with whole nonnegative values. Archives preserve linked records. Website is a required platform and remains available for SEO publications.

## Approval Center

Open **Approval Center** for separate Social Media and SEO queues, content awaiting revisions, recent approvals, and review history. Managers can assign or change the reviewer on pending content. An active assigned Social Media manager owns the decision. SEO managers can decide, and an assigned SEO Team Member can request revisions. Notes are required for rejection and revision requests. Rejection is recorded as a separate decision and returns the item for editorial changes.

Social Media approval records a decision while the existing Review column remains the scheduling entry point. SEO follows its Approved step. Approving either type leaves publication scheduling and publishing as separate actions. Existing module-local review actions retain their workflow and write to the shared history.

## Notifications

The inbox is private to the recipient and scoped to the selected project. The bell counts unread items across accessible projects, and the inbox can mark one item read or unread or mark all items read in the selected project. Preferences are per project and control future delivery. Links open the referenced Kanban task, approval, article, social item, meeting or campaign. Task comments can mention assignees, the reporter or the reviewer. A mention only produces a notification if the recipient can read the source.

Task assignments, review requests, decisions, revision requests and mentions create notifications in the same transaction as the source change. The reminder function uses deterministic event keys so repeated runs cannot create duplicate messages.

The migration registers the job `otomedia-collaboration-reminders` when pg_cron is available in the target database. It runs every minute and covers tasks due in 24 hours, overdue tasks, production and approval deadlines today or tomorrow in WIB, meeting lead times, and active campaigns ending within three WIB calendar days. The inbox shows scheduled reminders as pending when the database has no active job. Supabase Cron runs entirely inside PostgreSQL without an external webhook. [Supabase Cron documentation](https://supabase.com/docs/guides/cron)

## Activity Log

Project managers can review significant changes by action, source type and date. Database triggers and scoped transactions record creation, edits, status changes, approvals, assignments, membership changes and archival. Authenticated roles have read access where permitted and no write grants on the audit table.

## Verification

- Run `node --test supabase/tests/collaboration_model.test.mjs` for deep links, mentions and completion rates.
- Run `supabase/tests/collaboration.sql` against local Supabase with an owner connection after applying the migration. The integration scenarios use synthetic records in a rollback transaction.
- Check the scheduled job in `cron.job` and successful execution in `cron.job_run_details` where pg_cron is enabled.
- Run `npm run typecheck` followed by `npm run build`.
