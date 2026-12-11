# Product requirements

## Background and objectives

OTOMEDIA markets out-of-home advertising in Indonesia. The internal workspace gives its team a shared record of campaign delivery, publication, SEO work and performance. The MVP should make ownership and review status visible, coordinate deadlines in WIB, and let managers reconcile performance with targets.

Users include marketing leads, social media and SEO specialists, designers and coordinators, reporting analysts, and workspace administrators. Read-only stakeholders need access to progress and reports.

## Module requirements

| Module and route | MVP behavior |
| --- | --- |
| Overview `/` | Filter KPIs, charts, campaign progress and work summaries by date and campaign. The current implementation uses simulated data. |
| Content Plan `/content-plan` | Link to the social and SEO plans and show their shared work status. |
| Social Media `/content-plan/social-media` | Create briefs, assign owners, submit for review, schedule channel publications and record actual publish time and URL. |
| SEO Content Plan `/content-plan/seo` | Plan articles and map primary and secondary keywords. Manage briefs, the SEO workflow, a configurable checklist and website publications. |
| Marketing Calendar `/calendar` | Show daily, weekly and monthly WIB views for publications, campaigns, meetings, task and content deadlines, and marketing events. Reschedule source-backed events and filter by category, campaign or team member. |
| Meetings `/meetings` | Schedule single or recurring meetings, notify participants in the app, record minutes and decisions, and convert action items to linked tasks. |
| Campaigns `/campaigns` | Plan strategy, track IDR budgets and configurable KPIs, link work across modules, and report results. See [Campaign Management](CAMPAIGN_MANAGEMENT.md). |
| Kanban Board `/kanban` | Manage seven status columns, multiple assignees, task details and dependencies. Persist drag-and-drop and keyboard status moves. Link tasks to campaigns, content and meeting action items. |
| Keywords `/keywords` | Manage localized terms, clusters, groups, tags, article mappings, and manually entered or CSV-imported keyword data and ranking observations. |
| SEO Management `/topical-authority`, `/competitor-analysis`, `/seo-audit` | Use keyword clusters and linked articles for topical coverage. Track competitor findings and audit follow-ups as categorized tasks. Automated crawling and rank acquisition are deferred. |
| Analytics `/social-media-analytics`, `/website-analytics`, `/seo-analytics` | Display daily metrics with source, coverage and last update. Use validated manual entry or controlled CSV imports in the MVP. |
| Reports `/reports` | Generate campaign and date summaries and CSV exports from the same KPI definitions. |
| Asset Library `/asset-library` | Upload, find and download workspace assets with permission checks and private storage. |
| Ideas & Backlog `/ideas` | Present draft content and backlog tasks from their existing records. |
| Team `/team` | Directory, profiles, workspace roles, specializations, invitations and task workload. |
| Project Configuration `/team/catalog` | Manage content pillars, platforms and monthly campaign targets. |
| Approval Center `/approvals` | Review Social Media and SEO submissions, assign reviewers and record decisions and notes. |
| Notifications `/notifications` | Persistent inbox, unread count, preferences, source links and pg_cron reminders where supported. |
| Activity Log `/activity` | Show who performed significant changes and when, with restricted access to audit details. |
| Settings `/settings` | Admin-managed workspace settings and user-managed profile preferences. Workspace reporting uses Asia/Jakarta. |

## Workflows and business rules

- An editor creates a draft, sets its owner and campaign, and submits it for review. For Social Media, a manager can return it with feedback or schedule it from Review by choosing a platform and a publish date and time in WIB. Record each publication once per channel and slot, with an actual timestamp and URL when published. Rescheduling retains the work item and records an audit event.
- A coordinator schedules a meeting, records decisions, and assigns due dates to action items. Linking an item to a task makes task completion authoritative for that item.
- A manager creates a campaign, sets monthly output targets and reviews progress. An analyst imports validated metrics, checks reporting coverage and exports the filtered results.
- All operational records are workspace-scoped. Assignments require active members. Archived records are excluded from operational lists. Preserve historical attribution and audit entries.
- Use inclusive WIB date filters, translated to half-open timestamp intervals where applicable. Report historical actuals through the report cutoff and allow future dates in scheduled work.

## Role permissions

| Capability | Super Admin | Marketing Manager | Digital Marketing Lead | Team Member | Viewer |
| --- | --- | --- | --- | --- | --- |
| Read active work and reports | Yes | Yes | Yes | Yes | Yes |
| Create and update operational records | Yes | Yes | Yes | Own or assigned permitted records | Read |
| Approve content, manage campaigns and targets | Yes | Yes | Yes | Submit for review | Read |
| Import metrics and export reports | Yes | Yes | Yes | Read reports | Read reports |
| Archive operational records | Yes | Yes | Yes | No | No |
| Administer membership and settings | Yes | No | No | No | No |
| Read activity log | Yes | Yes | Yes | No | No |

Active membership gates workspace access. Super Admin is workspace-scoped. Job specialization is independent of permission roles. Notifications belong to their recipients. Team Members can create comments, edit their own comments and upload authorized assets when that workflow is available. The application and database both enforce permissions, including ownership and workflow transitions.

See the [SEO workflow and CSV guide](SEO_WORKFLOWS.md) for article stages, permissions, checklist rules and ranking source definitions.

See the [Team Kanban guide](TEAM_KANBAN.md) for task permissions, deadlines and source links.

See the [Meetings and Marketing Calendar guide](MEETINGS_CALENDAR.md) for recurrence, reminders, source permissions and the future calendar provider boundary.

See the [Team Collaboration guide](TEAM_COLLABORATION.md) for membership, approval, inbox, scheduling and audit rules.

## KPI calculations

| KPI | Production definition |
| --- | --- |
| Total social posts and website articles | Count published channel records by actual publish date. One social post cross-posted to two channels counts twice. Count website publications for SEO articles separately. |
| Active campaigns | Count active campaigns overlapping the filtered dates at the report cutoff. |
| Completed tasks and campaign progress | Count distinct completed task IDs by completion date. Progress is period completions divided by eligible campaign task scope at the cutoff, with scope zero shown as unavailable. |
| Pending approvals and overdue tasks | Count records awaiting review and open tasks with due time before the cutoff, respectively. Include current queue counts when a historical state cannot be reconstructed, and label the queue as current. |
| Upcoming meetings | Count scheduled meetings starting at or after the reporting instant and inside the selected range. |
| Tracked keywords and ranking distribution | Count tracked keyword IDs as of the cutoff. Use the latest in-range observation per keyword and report positions 1–3, 4–10, 11–20 and 21+. Show missing observations separately. |
| Organic traffic and leads | Sum covered daily organic sessions and deduplicated daily lead counts for the selected canonical source and dimensions. Show unavailable data separately from observed zero. |
| Platform share and publishing trend | Divide channel publication count by total social publications. Sum publishing counts across nonoverlapping date buckets. |
| Target vs actual | Compare filtered actuals with full WIB calendar-month targets per selected campaign and metric. Keep partial coverage visible. Achievement percentage is actual divided by target times 100 when target is positive. |

The demo sums simulated historical daily counters through `DEMO_DATE`, counts campaigns with fixture coverage, uses the latest keyword snapshot per campaign, and applies fixed monthly goals of 16 social posts and 6 articles per campaign. Demo campaign scope and work lists are fixture values. See the [architecture review](ARCHITECTURE_REVIEW.md) for differences that affect interpretation.

## Integrations and MVP acceptance

Supabase Auth, PostgreSQL and private Storage are planned. Validate import schema, provenance and duplicate handling before accepting data. Social publishing, GA4, Search Console and CRM synchronization are deferred for separate authorization and integration design.

- Invited users can sign in and exercise their role. Cross-workspace records, files and mutations are denied in both application and database tests.
- The team can run a campaign from brief to published record and task completion, with changes reflected in its calendar, overview and activity history.
- Seeded scenarios reconcile filtered and exported numbers against known inputs, including missing data, duplicates and WIB boundaries.
- All module screens support loading, empty, validation and retry states, with responsive navigation and keyboard-accessible primary workflows.
- Keep production secrets server-only. Capture sanitized operational errors and auditable writes. Paginate growing datasets and benchmark representative queries before rollout. Design to WCAG 2.2 AA and confirm backup and recovery procedures before storing production data.
