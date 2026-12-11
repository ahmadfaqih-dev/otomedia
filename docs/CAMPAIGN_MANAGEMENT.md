# Campaign Management

Open Campaigns at `/campaigns`. Project defaults to ALL and shows unarchived campaigns across the projects available to the signed-in member. Select New campaign and choose a project where you have campaign management permission. With an eligible project already selected, New campaign opens the form directly. Search by name, description, type or channel and filter by owner or status. Grid, Table and Timeline share the filters. Select Archived in the status filter to review archived campaigns.

## Campaign setup

Project managers can create, edit, duplicate and archive campaigns. The strategy form includes brand awareness, lead generation and launch brief templates. Marketing channels are configurable labels. Team members come from the project directory. Enter a landing page and optional UTM values to generate a tracked URL.

Duplicate creates a draft with the strategy, dates, planned budget, asset links, active team members and KPI targets. The copy starts with blank actual spending, manual KPI actuals, evidence notes, the UTM campaign value and operational relationships. Archiving preserves related records and makes the campaign unavailable for new operational assignments. The existing database key `active` is displayed as Live to preserve compatibility with campaign reminders.

## Relationships

Content Plan links existing social posts and SEO articles through the shared campaign/content relationship. Linking a record already assigned to an active campaign returns a conflict. Tasks links existing Kanban tasks or starts a new task from the campaign. Unlink removes the association. Meetings and monthly marketing targets use their existing campaign references and are edited in Meetings and Project Configuration respectively.

The Timeline tab combines campaign dates, linked task deadlines, meeting dates, content deadlines and publication dates in Asia/Jakarta. The linked content and tasks retain their own workflow statuses.

## Reporting rules

- Production progress is Done tasks divided by visible, non-archived linked Kanban tasks. Approved tasks remain open. An empty task set displays N/A. Task-level permissions can restrict which tasks a member sees and counts.
- Published content counts distinct linked content records with a recorded Published publication date. No linked content displays N/A. A linked set with no recorded publication displays zero.
- Planned budget and cumulative actual spending are entered in whole IDR. Remaining budget is plan minus actual. Utilization is actual divided by plan, multiplied by 100. Missing inputs and a zero denominator display N/A.
- Manual KPI actuals may include an evidence note. Conversion rate uses manually recorded Leads divided by Website traffic, multiplied by 100. Cost per lead uses actual spending divided by Leads. Enter Leads and Website traffic as count metrics measured over the same period.
- Target achievement uses the configured minimum or maximum. The percentage-of-target column shows actual divided by target. With a zero target, achievement is still evaluated and percentage-of-target shows N/A.
- Monthly marketing targets are planning records from Project Configuration. They appear separately from campaign KPIs. Analytics and CSV use the same campaign calculations and display N/A when data is unavailable. Campaigns contains no prefilled performance values.
