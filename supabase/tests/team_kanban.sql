-- Run against an isolated local database with the Kanban migration applied.
begin;
insert into auth.users(id,aud,role,email) values
  ('7a000000-0000-0000-0000-000000000001','authenticated','authenticated','kanban-manager@example.invalid'),
  ('7a000000-0000-0000-0000-000000000002','authenticated','authenticated','kanban-assignee@example.invalid'),
  ('7a000000-0000-0000-0000-000000000003','authenticated','authenticated','kanban-viewer@example.invalid');
insert into public.workspaces(id,slug,name) values
  ('7a100000-0000-0000-0000-000000000001','kanban-test','Kanban Test'),
  ('7a100000-0000-0000-0000-000000000002','kanban-private','Kanban Private');
insert into public.workspace_members(workspace_id,user_id,role_code) values
  ('7a100000-0000-0000-0000-000000000001','7a000000-0000-0000-0000-000000000001','marketing_manager'),
  ('7a100000-0000-0000-0000-000000000001','7a000000-0000-0000-0000-000000000002','team_member'),
  ('7a100000-0000-0000-0000-000000000001','7a000000-0000-0000-0000-000000000003','viewer'),
  ('7a100000-0000-0000-0000-000000000002','7a000000-0000-0000-0000-000000000001','marketing_manager');
insert into public.campaigns(id,workspace_id,slug,name,owner_id,starts_on)
values('7a200000-0000-0000-0000-000000000001','7a100000-0000-0000-0000-000000000001','kanban-campaign','Kanban Campaign',
  '7a000000-0000-0000-0000-000000000001','2026-12-01');
insert into public.meetings(id,workspace_id,organizer_id,title,starts_at,ends_at)
values('7a300000-0000-0000-0000-000000000001','7a100000-0000-0000-0000-000000000001',
  '7a000000-0000-0000-0000-000000000001','Kanban Meeting','2026-12-01 09:00+07','2026-12-01 10:00+07');

insert into public.contents(id,workspace_id,owner_id,title,kind) values
  ('7a400000-0000-0000-0000-000000000001','7a100000-0000-0000-0000-000000000001',
    '7a000000-0000-0000-0000-000000000001','Social fixture','social'),
  ('7a400000-0000-0000-0000-000000000002','7a100000-0000-0000-0000-000000000001',
    '7a000000-0000-0000-0000-000000000001','SEO fixture','seo');
insert into public.seo_articles(id,workspace_id,content_id,slug) values
  ('7a500000-0000-0000-0000-000000000001','7a100000-0000-0000-0000-000000000001',
    '7a400000-0000-0000-0000-000000000002','kanban-seo-fixture');

set local role authenticated;
set local request.jwt.claim.sub='7a000000-0000-0000-0000-000000000001';
do $$
declare
  tenant constant uuid := '7a100000-0000-0000-0000-000000000001';
  other constant uuid := '7a100000-0000-0000-0000-000000000002';
  manager constant uuid := '7a000000-0000-0000-0000-000000000001';
  member constant uuid := '7a000000-0000-0000-0000-000000000002';
  viewer constant uuid := '7a000000-0000-0000-0000-000000000003';
  campaign constant uuid := '7a200000-0000-0000-0000-000000000001';
  meeting constant uuid := '7a300000-0000-0000-0000-000000000001';
  actions jsonb;
  first_task public.tasks%rowtype;
  second_task public.tasks%rowtype;
  linked_task public.tasks%rowtype;
  retry uuid;
  child uuid;
  action_id uuid;
begin
  actions := jsonb_build_object('title','Campaign follow-up','category','campaign','priority',2,'creation_key',gen_random_uuid(),
    'assignees',jsonb_build_array(manager,member),'due_on','2026-12-09','starts_on','2026-12-08',
    'source_kind','campaign','source',campaign,'labels',jsonb_build_array('launch'),'estimated_hours',2.5);
  first_task := jsonb_populate_record(null::public.tasks,public.task_write(tenant,'save',null,actions));
  retry := (public.task_write(tenant,'save',null,actions || jsonb_build_object('creation_key',gen_random_uuid()))->>'id')::uuid;
  if first_task.id is null or first_task.id is distinct from retry then raise exception 'Generated task duplicated'; end if;
  if first_task.campaign_id is distinct from campaign or first_task.due_at is distinct from '2026-12-09 16:59:59.999+00'::timestamptz then
    raise exception 'Campaign association or WIB date did not persist';
  end if;
  if (select count(*) from public.task_assignees where task_id=first_task.id)<>2 then raise exception 'Assignments missing'; end if;
  linked_task := jsonb_populate_record(null::public.tasks,public.task_write(tenant,'save',null,actions ||
    jsonb_build_object('title','Social task','creation_key',gen_random_uuid(),'source_kind','social',
      'source','7a400000-0000-0000-0000-000000000001')));
  if linked_task.content_id is distinct from '7a400000-0000-0000-0000-000000000001'::uuid then
    raise exception 'Social content link not persisted';
  end if;
  perform public.task_write(tenant,'move',linked_task.id,jsonb_build_object('version',linked_task.version,'status','done'));
  linked_task := jsonb_populate_record(null::public.tasks,public.task_write(tenant,'save',null,actions ||
    jsonb_build_object('title','SEO task','creation_key',gen_random_uuid(),'source_kind','seo',
      'source','7a500000-0000-0000-0000-000000000001')));
  if linked_task.seo_content_id is distinct from '7a400000-0000-0000-0000-000000000002'::uuid then
    raise exception 'SEO article link not persisted';
  end if;
  perform public.task_write(tenant,'move',linked_task.id,jsonb_build_object('version',linked_task.version,'status','done'));
  if exists(select 1 from public.contents c where c.workspace_id=tenant and c.status<>'draft') then
    raise exception 'Task completion changed related content status';
  end if;
  actions := actions - 'source_kind' - 'source' || jsonb_build_object('title','Dependent task','creation_key',gen_random_uuid(),
    'assignees','[]'::jsonb,'dependencies',jsonb_build_array(first_task.id));
  second_task := jsonb_populate_record(null::public.tasks,public.task_write(tenant,'save',null,actions));
  begin
    perform public.task_write(tenant,'save',first_task.id,actions || jsonb_build_object('version',first_task.version,
      'dependencies',jsonb_build_array(second_task.id)));
    raise exception 'Circular dependency accepted';
  exception when invalid_parameter_value then
    if sqlerrm not like '%cycle%' then raise; end if;
  end;
  begin
    perform public.task_write(tenant,'move',first_task.id,'{"version":999,"status":"done"}');
    raise exception 'Stale move accepted';
  exception when serialization_failure then null;
  end;
  perform public.task_write(tenant,'meeting_item',null,jsonb_build_object('source',meeting,'title','Follow up with team',
    'assignee_id',member,'due_on','2026-12-10'));
  select id into strict action_id from public.meeting_action_items where workspace_id=tenant and meeting_id=meeting;
  linked_task := jsonb_populate_record(null::public.tasks,public.task_write(tenant,'meeting',null,jsonb_build_object('source',action_id)));
  retry := (public.task_write(tenant,'meeting',null,jsonb_build_object('source',action_id))->>'id')::uuid;
  if linked_task.id is null or linked_task.id is distinct from retry
    or not exists(select 1 from public.task_assignees where task_id=linked_task.id and user_id=member) then
    raise exception 'Meeting generation lost assignment or duplicated';
  end if;

  perform set_config('request.jwt.claim.sub',member::text,true);
  if exists(select 1 from public.tasks where id=second_task.id) then raise exception 'Unassigned task exposed'; end if;
  first_task := jsonb_populate_record(null::public.tasks,public.task_write(tenant,'save',first_task.id,
    jsonb_build_object('title','Edited by assigned member','version',first_task.version,'assignees',jsonb_build_array(viewer))));
  if not exists(select 1 from public.task_assignees where task_id=first_task.id and user_id=manager) or
    exists(select 1 from public.task_assignees where task_id=first_task.id and user_id=viewer) then
    raise exception 'Assigned member changed privileged assignees';
  end if;
  perform public.task_write(tenant,'child_add',first_task.id,'{"kind":"subtask","title":"Write draft"}');
  perform public.task_write(tenant,'child_add',first_task.id,'{"kind":"checklist","title":"Verify sources"}');
  select id into strict child from public.subtasks where task_id=first_task.id and kind='checklist';
  perform public.task_write(tenant,'child_toggle',first_task.id,jsonb_build_object('child_id',child,'completed',true));
  if not exists(select 1 from public.subtasks where id=child and completed_at is not null) then raise exception 'Checklist not completed'; end if;
  perform public.task_write(tenant,'comment',first_task.id,'{"body":"Test comment"}');
  begin
    perform public.task_write(tenant,'move',first_task.id,jsonb_build_object('version',first_task.version,'status','approved'));
    raise exception 'Unassigned approval accepted';
  exception when insufficient_privilege then null;
  end;
  first_task := jsonb_populate_record(null::public.tasks,public.task_write(tenant,'move',first_task.id,
    jsonb_build_object('version',first_task.version,'status','done')));
  if first_task.completed_at is null then raise exception 'Completion timestamp missing'; end if;
  if not exists(select 1 from public.task_activity(tenant,first_task.id) where action='task_moved' and details->>'to'='done') then
    raise exception 'Task status history missing';
  end if;
  first_task := jsonb_populate_record(null::public.tasks,public.task_write(tenant,'move',first_task.id,
    jsonb_build_object('version',first_task.version,'status','revision')));
  if first_task.completed_at is not null then raise exception 'Reopened task retained completion'; end if;
  begin
    perform public.task_write(tenant,'save',null,actions);
    raise exception 'Team member created a task';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.task_write(other,'move',first_task.id,jsonb_build_object('version',first_task.version,'status','done'));
    raise exception 'Cross-workspace write accepted';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub',viewer::text,true);
  begin
    perform public.task_write(tenant,'move',first_task.id,jsonb_build_object('version',first_task.version,'status','done'));
    raise exception 'Viewer move accepted';
  exception when insufficient_privilege then null;
  end;
end
$$;
rollback;
