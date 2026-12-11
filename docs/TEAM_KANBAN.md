# Team Kanban

Open **Kanban Board** from the sidebar and select a project. Use **Team Board** to move cards across Backlog, To Do, In Progress, In Review, Revision, Approved and Done. The status menu also moves cards by keyboard. **My Tasks** filters to tasks assigned to the current user. **List** shows accessible tasks in a table. Search matches title, description and labels. Filters include status, assignee, priority, category, label and overdue deadlines.

Managers create tasks and manage assignments, reporter, reviewer, dependencies and record links. Assigned members, reporters and reviewers can work on accessible tasks. Managers and assigned reviewers can move a task to Approved. Viewers have read-only access. Task status is independent of publication status.

The detail drawer shows editable task properties, separate checklist and subtask progress, comments, linked records, private attachments and activity. New date-only deadlines expire at the end of the chosen day in Asia/Jakarta. Existing timestamped deadlines keep their time when the selected date stays the same. Done records the completion instant and reopening clears it. An unsaved or conflicting move restores the prior position. Team workload counts shared tasks for each assigned person.

Create a task from a campaign, social content item or SEO article to preselect its relationship. A retry or another task from the same source with the same normalized title returns the existing task. In **Meetings**, add action items to an existing meeting and use **Create linked task**. This keeps the item linked to one task and uses that task's status. See the [Meetings and Marketing Calendar guide](MEETINGS_CALENDAR.md) for scheduling and follow-up.

Attachments accept JPEG, PNG, WebP, PDF and MP4 up to 20 MB. Uploads use an authenticated reservation in the existing private bucket. The drawer links to short-lived signed downloads after verifying task access.

## Local checks

- Run `node --test supabase/tests/team_kanban_model.test.mjs` for WIB deadlines, search, compound filters, My Tasks, progress and workload.
- Apply the Kanban migration and run `supabase/tests/team_kanban.sql` with PostgreSQL owner access on an isolated local Supabase stack. The test rolls back.
- Run `npm run typecheck` followed by `npm run build`.
