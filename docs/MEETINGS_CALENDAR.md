# Meetings and Marketing Calendar

## Meetings

Open **Meetings**, choose a project, and use **New meeting**. Managers can create, edit, complete, and cancel meetings. The start time is entered in Asia/Jakarta (WIB) and the end time is calculated from the duration. Add participants, location or meeting link, agenda, supporting document links, minutes, discussion summary, and decisions. Planning, review and client templates insert headings into the minutes field and preserve existing text.

Choose a weekly, biweekly, or monthly recurrence and the number of occurrences when creating a meeting. A weekly or biweekly series supports 2–52 occurrences and a monthly series supports 2–12. Monthly occurrences use the original day when possible and the last day of a shorter month otherwise. Edit, reschedule, complete and cancel one occurrence at a time. The searchable list retains completed and cancelled meetings. The detail page shows activity from the meeting editor and calendar.

Reminders appear on Meetings and Calendar for the organizer and participants when a scheduled meeting enters its configured lead time. The page refreshes the reminder list while visible. Cancelled meetings and meetings whose start time has passed leave the list.

Add action items with an assignee and follow-up date. **Create linked task** uses the existing Kanban conversion. Retrying returns the same task. Once linked, the task provides the displayed status and deadline. Cancelling a meeting retains its earlier action items and linked tasks in history.

## Calendar

Use Day, Week or Month and the date picker, period arrows or Today button. Weeks start Monday. Filters select a category, linked campaign or team member in the active project. Filtered results respect the permissions of each source record.

The calendar reads scheduled and published Social Media and Website publications, campaign boundaries, meetings, task due dates, production deadlines, approval deadlines and marketing events. Select an event for its time, people and source link. Drag a movable event onto another date or use **Move to date** in the preview. A move retains local time and duration. If the record changed concurrently or the source rejects the new date, the original event remains. Published schedules, completed meetings and completed task deadlines are historical. Social schedules can only move to today or later in WIB.

Managers can create a standalone marketing event, open the meeting editor with a date preselected, or set an approval deadline on an existing content record. Marketing events are the only standalone records in Calendar. Rescheduling requires project management permission for marketing, meetings, campaigns and content, and existing task edit access for task deadlines.

## Future Google Calendar adapter

The calendar projection in `marketing_calendar` returns a stable source key composed of workspace, event kind and source record ID. It includes the current source version, UTC timestamps and all-day semantics. Existing source writes are centralized in `calendar_write`. An adapter can use these contracts for provider-independent reads and authorized writeback.

A later integration should maintain a separate provider binding per workspace, calendar and source key. Store provider event IDs, versions and incremental sync cursors in that integration layer. Reconcile provider changes against current source versions and use explicit deletion or cancellation semantics. Keep credentials on the server and authorize sync separately. This phase has no OAuth flow, provider binding storage or external sync jobs.

## Local checks

- `node --test supabase/tests/marketing_calendar_model.test.mjs` checks WIB boundaries, week and month windows, overlap and move eligibility.
- Apply the migration on the local Supabase stack. Run `supabase/tests/meetings_calendar.sql` with a PostgreSQL owner connection. It uses synthetic data and rolls back.
- `npm run typecheck` and `npm run build` check the application.
