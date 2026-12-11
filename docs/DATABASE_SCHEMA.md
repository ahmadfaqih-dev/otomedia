# Supabase database schema

Phase 3 implements the 27 public tables below. `auth.users` is Supabase-managed. The two SQL migrations are the authoritative column, constraint and index definitions. Both migrations were applied to the isolated local Supabase stack. The connected hosted project was used only for rollback verification.

- [20261125000100_workspace_schema.sql](../supabase/migrations/20261125000100_workspace_schema.sql) creates tables, keys, indexes, lookup roles and deny-by-default RLS.
- [20261125000200_workspace_security.sql](../supabase/migrations/20261125000200_workspace_security.sql) adds role policies, triggers, restricted write functions and the private assets bucket.

## Phase 4 collaboration

[The collaboration migration](../supabase/migrations/20261209084010_collaboration.sql) adds notification preferences and typed source IDs to `notifications`, extends `content_approvals` with rejection, and provides scoped membership, catalog and review RPCs. Database triggers record consequential events and enqueue immediate notifications, while a conditional pg_cron job runs the private reminder function. See the [Team Collaboration guide](TEAM_COLLABORATION.md).

## Phase 4 meetings and calendar

[The meetings and calendar migration](../supabase/migrations/20261209081508_meetings_and_marketing_calendar.sql) extends `meetings` with recurrence, notes, supporting links and reminders. Each recurring occurrence is an existing-format meeting row with independent participants and action items. `contents.approval_deadline` supplies the approval deadline. `marketing_events` stores only standalone events.

The RLS-scoped `marketing_calendar` function reads a date window from authoritative tables. `calendar_write` checks project rights and source versions before updating the source. See the [Meetings and Marketing Calendar guide](MEETINGS_CALENDAR.md).

## Phase 4 SEO planning and keywords

[The SEO migration](../supabase/migrations/20261209072724_seo_content_and_keywords.sql) extends `seo_articles`, `keywords`, and `keyword_rankings`. Articles share the `contents` record and use existing website `content_publications`. The existing `article_keywords` relation permits multiple article mappings per keyword and enforces one active primary keyword per article. Preferred targets belong to the keyword. Workspace-owned `seo_settings` stores cluster and checklist configuration. The ranking key includes source, date, location, device and URL. Manual integer ranks and Search Console decimal averages use separate columns.

The authenticated SEO RPC validates workspace roles and active assignments, checks article versions, and applies article edits, mapping, publication and CSV writes in transactions. RLS scopes reads to workspace membership, and archived parents disappear from the operational catalog. See the [SEO workflow guide](SEO_WORKFLOWS.md).

## Phase 4 social content

- [20261125094558_social_content_plan.sql](../supabase/migrations/20261125094558_social_content_plan.sql) adds production details, priority, deadline, assignments and social workflow to `contents`. Channel captions and draft schedules extend `content_publications`.
- [20261125095434_harden_social_content_workflow.sql](../supabase/migrations/20261125095434_harden_social_content_workflow.sql) hardens title handling, reviewer permissions, platform uniqueness and draft duplication.
- [20261125095553_bulk_social_duplication.sql](../supabase/migrations/20261125095553_bulk_social_duplication.sql) adds atomic bulk duplication.
- [20261125095753_allow_custom_platform_codes.sql](../supabase/migrations/20261125095753_allow_custom_platform_codes.sql) allows stable generated identifiers for custom platforms.
- [20261125095958_optimize_content_policy_lookup.sql](../supabase/migrations/20261125095958_optimize_content_policy_lookup.sql) resolves the current user once per statement in the existing content policies.

Social writes use scoped RPCs and lock the content row during workflow or publication changes. SEO planning uses the SEO transaction described below. Marketing management roles can approve, assign, schedule and confirm publication. When a reviewer is assigned, only that reviewer makes the decision. Team Members can advance content they own or collaborate on through production. Revision requests require feedback. A content item reaches Published when every active channel publication is confirmed and at least one is published. Every confirmation needs a live HTTP(S) URL and an actual publish time at or before confirmation.

```mermaid
erDiagram
    AUTH_USERS ||--o| PROFILES : owns
    PROFILES ||--o{ WORKSPACE_MEMBERS : joins
    WORKSPACES ||--o{ WORKSPACE_MEMBERS : contains
    ROLES ||--o{ WORKSPACE_MEMBERS : authorizes
    WORKSPACES ||--o{ PLATFORMS : configures
    WORKSPACES ||--o{ CONTENT_PILLARS : configures
    CONTENT_PILLARS o|--o{ CONTENTS : groups
    WORKSPACE_MEMBERS ||--o{ CONTENTS : owns
    CONTENTS ||--o{ CONTENT_PUBLICATIONS : schedules
    PLATFORMS ||--o{ CONTENT_PUBLICATIONS : hosts
    CONTENTS ||--o{ CONTENT_APPROVALS : reviewed
    CONTENTS ||--o| SEO_ARTICLES : extends
    SEO_ARTICLES ||--o{ ARTICLE_KEYWORDS : targets
    KEYWORDS ||--o{ ARTICLE_KEYWORDS : links
    KEYWORDS ||--o{ KEYWORD_RANKINGS : measures
    CAMPAIGNS ||--o{ CAMPAIGN_CONTENTS : groups
    CONTENTS ||--o{ CAMPAIGN_CONTENTS : links
    CAMPAIGNS o|--o{ CAMPAIGN_METRICS : measures
    PLATFORMS o|--o{ CAMPAIGN_METRICS : attributes
    CAMPAIGNS ||--o{ MARKETING_TARGETS : sets
    CAMPAIGNS o|--o{ TASKS : groups
    CONTENTS o|--o{ TASKS : links
    TASKS ||--o{ TASK_ASSIGNEES : assigns
    WORKSPACE_MEMBERS ||--o{ TASK_ASSIGNEES : receives
    TASKS ||--o{ SUBTASKS : contains
    CAMPAIGNS o|--o{ MEETINGS : groups
    MEETINGS ||--o{ MEETING_PARTICIPANTS : invites
    WORKSPACE_MEMBERS ||--o{ MEETING_PARTICIPANTS : attends
    MEETINGS ||--o{ MEETING_ACTION_ITEMS : creates
    TASKS o|--o| MEETING_ACTION_ITEMS : tracks
    CONTENTS o|--o{ COMMENTS : receives
    TASKS o|--o{ COMMENTS : receives
    CONTENTS o|--o{ ATTACHMENTS : uses
    TASKS o|--o{ ATTACHMENTS : uses
    WORKSPACE_MEMBERS ||--o{ NOTIFICATIONS : receives
    WORKSPACES ||--o{ ACTIVITY_LOGS : records
```

## Tables and invariants

Operational tables have a UUID primary key, workspace UUID, unique `(workspace_id, id)`, timestamp and actor audit columns, and soft-delete timestamps and actors. Tenant parent FKs include `workspace_id`. Assignees, actors and owners use composite membership keys. Identity tables use their stated keys. Activity logs have their own append-only timestamp and actor.

| Table | Domain columns and key rules |
| --- | --- |
| `profiles` | Auth user UUID PK/FK, display name, creation and update timestamps. Provisioned by an Auth user insert trigger and backfilled for existing users. |
| `roles` | Text code PK, unique label. Seeds Super Admin, Marketing Manager, Digital Marketing Lead, Team Member and Viewer. |
| `workspaces` | UUID PK, unique slug, name, Asia/Jakarta reporting timezone, timestamps and archive marker. |
| `workspace_members` | Workspace and user UUIDs form the PK. Role FK, active/invited/revoked status, independent job specialization and timestamps. |
| `platforms`, `content_pillars` | Workspace-unique platform code and label, or pillar name and description. Platform code `website` identifies the SEO publishing channel. |
| `contents` | Owner member, optional pillar, title, brief, social/SEO kind and editorial status. |
| `content_publications` | Content and platform UUIDs, schedule and actual timestamps, status, HTTP(S) publication URL and optional external reference. Unique active content/platform/slot and platform/external reference. Enforces approved parent and compatible platform. |
| `content_approvals` | Content, reviewer, decision and feedback. Created together with the content status transition. |
| `seo_articles` | Unique content extension for SEO only, workspace-unique active slug, outline, SEO metadata and optional canonical URL. |
| `keywords`, `article_keywords`, `keyword_rankings` | Locale, normalized term, topic cluster and tracking flag. Unique active term/locale, unique article/keyword and at most one active primary keyword. Rankings are unique per keyword/source/date, with positive positions or null. |
| `campaigns`, `campaign_contents` | Campaign strategy, lifecycle, owner, team, dates, channel labels, UTM, IDR budget, configurable KPI inputs and asset links. Campaign/content pairs are unique and reuse the same social and SEO records. The campaign RPC guards mutations by project role and validates the payload. Archived campaigns are read through a scoped RPC. |
| `campaign_metrics` | Optional campaign and platform, day, source, supported metric code and nonnegative count. Unique dimension tuple treats null dimensions as equal. |
| `tasks`, `task_assignees`, `subtasks` | Optional campaign/content, title, description, category, status, priority, decimal sort key, version, due and completion times. Assignments are unique per user/task. Status updates stamp completion and bump version. |
| `meetings`, `meeting_participants`, `meeting_action_items` | Campaign, organizer, ordered time range, notes, agenda and lifecycle. Participants are unique per meeting. Action items have active assignee and due time. Linked tasks are unique and provide completion state. |
| `comments`, `attachments` | Comments require exactly one content/task parent. Attachments may stand alone or have one such parent. Private file keys are `workspace UUID/attachment UUID` and unique, with MIME and size bounds. |
| `notifications` | Recipient, kind, message, safe internal path, per-recipient event key and read/archive timestamps. |
| `marketing_targets` | Campaign, first day of month, publishing metric code and nonnegative target. Unique active campaign/month/metric. |
| `activity_logs` | Workspace, optional actor, action, entity type and ID, timestamp, and object metadata. Application clients cannot edit the log. |

Foreign key indexes support tenant parent joins. Additional indexes support membership lookup, content status, task board order, publication and meeting calendars, daily campaign metrics, unread notifications and activity timelines.

## Enforcement and role decisions

- RLS is enabled on all 27 application tables. Private policies resolve active membership through `auth.uid()`. Anonymous data access and direct role assignment are denied. A Super Admin is scoped to the workspace where they hold that role.
- Super Admins manage membership using `set_workspace_member`. The function locks the workspace, checks authorization, prevents removing the last active Super Admin and writes an activity event. Bootstrap the first Super Admin from a trusted database owner session.
- Marketing Managers and Digital Marketing Leads share operational approval and reporting privileges. Team Members can edit owned drafts, submit for review, and work on assigned tasks and their subtasks. Viewers can read workspace work without mutating operational records. Every user can edit their own profile and manage their own inbox read state.
- Direct writes are scoped by operation and column. `submit_content` and `review_content` check allowed transitions. Managers and Leads can create and assign tasks. Archived records are excluded by active-row policies, with parent visibility enforced for task and content discussions, assets and key child data.
- Private Storage reads require an accessible attachment row. Upload, removal, archive/restore UI, notifications delivery and reporting ingestion workflows remain future work. RLS does not grant direct file writes.
- SQL coverage lives in [phase3_security.sql](../supabase/tests/phase3_security.sql). Optional synthetic data lives in [seed.local.sql](../supabase/seed.local.sql).
