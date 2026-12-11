alter table public.tasks drop constraint tasks_status_check;
alter table public.tasks add constraint tasks_status_check
  check (status in ('backlog','todo','in_progress','review','revision','approved','done'));
alter table public.tasks
  add column reporter_id uuid,
  add column reviewer_id uuid,
  add column starts_on date,
  add column estimated_hours numeric(8,2) check (estimated_hours between 0 and 10000),
  add column actual_hours numeric(8,2) check (actual_hours between 0 and 10000),
  add column labels text[] not null default '{}',
  add column seo_content_id uuid,
  add column creation_key uuid,
  add column generation_key text,
  add foreign key (workspace_id,reporter_id) references public.workspace_members(workspace_id,user_id),
  add foreign key (workspace_id,reviewer_id) references public.workspace_members(workspace_id,user_id),
  add foreign key (workspace_id,seo_content_id) references public.contents(workspace_id,id),
  add check (starts_on is null or due_at is null or starts_on <= (due_at at time zone 'Asia/Jakarta')::date);
update public.tasks t set seo_content_id=t.content_id,content_id=null
  from public.contents c where c.workspace_id=t.workspace_id and t.content_id=c.id and c.kind='seo';
create unique index tasks_creation_key on public.tasks(workspace_id,creation_key) where creation_key is not null;
create unique index tasks_generation_key on public.tasks(workspace_id,generation_key) where generation_key is not null;
alter table public.subtasks add column kind text not null default 'subtask' check (kind in ('subtask','checklist'));
alter table public.attachments add column upload_pending boolean not null default false;

create function private.can_work_task(tenant uuid, item uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select private.can_edit(tenant) and private.can_read_task(tenant,item)
$$;

create or replace function private.can_read_task(tenant uuid, task uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select private.workspace_role(tenant) is not null and exists (
    select 1 from public.tasks t where t.workspace_id=tenant and t.id=task and t.deleted_at is null
      and (private.can_manage(tenant) or private.workspace_role(tenant)='viewer'
        or (select auth.uid()) in (t.reporter_id,t.reviewer_id)
        or exists(select 1 from public.task_assignees a where a.workspace_id=tenant and a.task_id=task
          and a.user_id=(select auth.uid()) and a.deleted_at is null))
  )
$$;

create table public.task_dependencies (
  workspace_id uuid not null,
  task_id uuid not null,
  depends_on_id uuid not null,
  primary key (workspace_id,task_id,depends_on_id),
  check (task_id<>depends_on_id),
  foreign key (workspace_id,task_id) references public.tasks(workspace_id,id),
  foreign key (workspace_id,depends_on_id) references public.tasks(workspace_id,id)
);
create index task_dependencies_reverse_idx on public.task_dependencies(workspace_id,depends_on_id);
alter table public.task_dependencies enable row level security;
revoke all on public.task_dependencies from public,anon,authenticated;
grant select on public.task_dependencies to authenticated;
create policy task_dependencies_read on public.task_dependencies for select to authenticated
  using (private.can_read_task(workspace_id,task_id) and private.can_read_task(workspace_id,depends_on_id));

create function private.task_log(tenant uuid, item uuid, event text, payload jsonb default '{}') returns void
language sql set search_path='' as $$
  insert into public.activity_logs(workspace_id,actor_id,action,entity_type,entity_id,details)
  values(tenant,auth.uid(),event,'tasks',item,payload)
$$;

create function private.task_status_guard() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is not null and new.status='approved'
    and (tg_op='INSERT' or old.status is distinct from new.status)
    and not private.can_manage(new.workspace_id)
    and auth.uid() is distinct from new.reviewer_id then
    raise exception 'Only managers or the reviewer can approve a task' using errcode='42501';
  end if;
  return new;
end
$$;
create trigger task_status_guard before insert or update of status on public.tasks
  for each row execute function private.task_status_guard();

create function private.task_status_history() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_op='INSERT' then
    perform private.task_log(new.workspace_id,new.id,'task_created',jsonb_build_object('to',new.status));
  elsif old.status is distinct from new.status then
    perform private.task_log(new.workspace_id,new.id,'task_moved',jsonb_build_object('from',old.status,'to',new.status));
  end if;
  return new;
end
$$;
create trigger task_status_history after insert or update of status on public.tasks
  for each row execute function private.task_status_history();

create function private.task_activity(tenant uuid, item uuid)
returns table(id uuid, label text, action text, occurred_at timestamptz, details jsonb)
language sql stable security definer set search_path='' as $$
  select log.id,coalesce(p.display_name,'System'),log.action,log.occurred_at,log.details
  from public.activity_logs log left join public.profiles p on p.user_id=log.actor_id
  where log.workspace_id=tenant and log.entity_id=item and log.entity_type='tasks'
    and log.action like 'task\_%' and private.can_read_task(tenant,item)
  order by log.occurred_at desc,log.id desc limit 100
$$;

create function private.task_replace_dependencies(tenant uuid, item uuid, ids uuid[]) returns void
language plpgsql set search_path='' as $$
begin
  -- Writes to the graph are serialized per workspace so simultaneous edits cannot create a cycle.
  if exists (select 1 from unnest(ids) as dep(id) where dep.id=item or not exists (
    select 1 from public.tasks t where t.workspace_id=tenant and t.id=dep.id and t.deleted_at is null
  )) then raise exception 'Invalid dependency' using errcode='22023'; end if;
  if exists (
    with recursive reachable(id) as (
      select unnest(ids)
      union
      select d.depends_on_id from public.task_dependencies d join reachable r on d.task_id=r.id
      where d.workspace_id=tenant
    ) select 1 from reachable where id=item
  ) then raise exception 'This dependency would create a cycle' using errcode='22023'; end if;
  delete from public.task_dependencies where workspace_id=tenant and task_id=item and not depends_on_id=any(ids);
  insert into public.task_dependencies(workspace_id,task_id,depends_on_id)
    select tenant,item,dependency.id from unnest(ids) dependency(id) on conflict do nothing;
end
$$;

create function private.task_set_assignees(tenant uuid, item uuid, ids uuid[]) returns void
language plpgsql set search_path='' as $$
begin
  if exists(select 1 from unnest(ids) member(id) where not private.seo_member(tenant,member.id)
    and not exists(select 1 from public.task_assignees a where a.workspace_id=tenant and a.task_id=item
      and a.user_id=member.id and a.deleted_at is null)) then
    raise exception 'Assignees must be active project members' using errcode='22023';
  end if;
  update public.task_assignees set deleted_at=now() where workspace_id=tenant and task_id=item
    and deleted_at is null and not user_id=any(ids);
  insert into public.task_assignees(workspace_id,task_id,user_id)
    select tenant,item,member.id from unnest(ids) member(id)
    on conflict(workspace_id,task_id,user_id) do update set deleted_at=null
    where task_assignees.deleted_at is not null;
end
$$;

create function private.task_source(tenant uuid, kind text, source uuid)
returns table(title text,campaign_id uuid,content_id uuid,seo_content_id uuid)
language plpgsql stable set search_path='' as $$
begin
  case kind
    when 'campaign' then return query select c.name,c.id,null::uuid,null::uuid
      from public.campaigns c where c.workspace_id=tenant and c.id=source and c.deleted_at is null;
    when 'social' then return query select c.title,null::uuid,c.id,null::uuid
      from public.contents c where c.workspace_id=tenant and c.id=source and c.kind='social' and c.deleted_at is null;
    when 'seo' then return query select c.title,null::uuid,null::uuid,c.id
      from public.seo_articles a join public.contents c on c.workspace_id=a.workspace_id and c.id=a.content_id
      where a.workspace_id=tenant and a.id=source and a.deleted_at is null and c.deleted_at is null;
    else return;
  end case;
end
$$;

create function private.task_write(tenant uuid, operation text, item uuid, input jsonb) returns public.tasks
language plpgsql security definer set search_path='' as $$
declare
  task public.tasks%rowtype;
  existing public.tasks%rowtype;
  meeting_item public.meeting_action_items%rowtype;
  source_row record;
  actor uuid := auth.uid();
  manager boolean := private.can_manage(tenant);
  editor boolean := private.can_edit(tenant);
  creation_id uuid := nullif(input->>'creation_key','')::uuid;
  source_id uuid := nullif(input->>'source','')::uuid;
  source_kind text := nullif(input->>'source_kind','');
  child_id uuid := nullif(input->>'child_id','')::uuid;
  title_value text := btrim(input->>'title');
  note text := btrim(input->>'body');
  status_value text := input->>'status';
  actor_ids uuid[];
  dependency_ids uuid[];
  due_date date;
  order_value numeric;
begin
  if not editor then raise exception 'Task editing is restricted' using errcode='42501'; end if;
  if jsonb_typeof(input) is distinct from 'object' then raise exception 'Invalid request' using errcode='22023'; end if;

  if operation='meeting_item' then
    if not manager then raise exception 'Action item management is restricted' using errcode='42501'; end if;
    if not exists(select 1 from public.meetings m where m.workspace_id=tenant and m.id=source_id and m.deleted_at is null) then
      raise exception 'Meeting unavailable' using errcode='22023';
    end if;
    due_date := nullif(input->>'due_on','')::date;
    insert into public.meeting_action_items(workspace_id,meeting_id,assignee_id,title,due_at)
    values(tenant,source_id,(input->>'assignee_id')::uuid,title_value,
      ((due_date+1)::timestamp at time zone 'Asia/Jakarta')-interval '1 millisecond');
    return null;
  end if;

  if operation in ('save','move','meeting') then
    perform pg_advisory_xact_lock(hashtextextended('kanban:'||tenant::text,0));
  end if;
  if operation='meeting' then
    if not manager then raise exception 'Task generation is restricted' using errcode='42501'; end if;
    select a.* into meeting_item from public.meeting_action_items a
      join public.meetings m on m.workspace_id=a.workspace_id and m.id=a.meeting_id
      where a.workspace_id=tenant and a.id=source_id and a.deleted_at is null and m.deleted_at is null for update of a;
    if not found then raise exception 'Action item unavailable' using errcode='22023'; end if;
    if meeting_item.task_id is not null then
      select * into task from public.tasks where workspace_id=tenant and id=meeting_item.task_id and deleted_at is null;
      if not found then raise exception 'The linked task is archived' using errcode='22023'; end if;
      return task;
    end if;
    if meeting_item.completed_at is not null then raise exception 'Action item is already complete' using errcode='22023'; end if;
    select coalesce(max(sort_key),0)+1 into order_value from public.tasks
      where workspace_id=tenant and status='backlog' and deleted_at is null;
    insert into public.tasks(workspace_id,title,reporter_id,category,campaign_id,due_at,sort_key)
      select tenant,meeting_item.title,actor,'meeting',c.id,meeting_item.due_at,order_value
      from public.meetings m left join public.campaigns c on c.workspace_id=m.workspace_id and c.id=m.campaign_id and c.deleted_at is null
      where m.workspace_id=tenant and m.id=meeting_item.meeting_id returning * into task;
    perform private.task_set_assignees(tenant,task.id,array[meeting_item.assignee_id]);
    update public.meeting_action_items set task_id=task.id where workspace_id=tenant and id=meeting_item.id;
    perform private.task_log(tenant,task.id,'task_linked_meeting');
    return task;
  end if;

  if item is not null then
    select * into existing from public.tasks where workspace_id=tenant and id=item and deleted_at is null for update;
    if not found or not private.can_work_task(tenant,item) then raise exception 'Task unavailable' using errcode='42501'; end if;
  elsif operation is distinct from 'save' or not manager then
    raise exception 'Only managers can create tasks' using errcode='42501';
  end if;

  if operation in ('save','move') and item is not null
    and existing.version is distinct from nullif(input->>'version','')::integer then
    raise exception 'Task has changed. Reload and try again' using errcode='40001';
  end if;

  if operation='move' then
    if status_value is null then raise exception 'Select a status' using errcode='22023'; end if;
    if status_value=existing.status then return existing; end if;
    select coalesce(max(sort_key),0)+1 into order_value from public.tasks
      where workspace_id=tenant and status=status_value and deleted_at is null;
    update public.tasks set status=status_value,sort_key=order_value
      where workspace_id=tenant and id=item returning * into task;
    return task;
  end if;

  if operation='save' then
    if title_value is null or length(coalesce(input->>'description',''))>20000 then
      raise exception 'Invalid task title or description' using errcode='22023';
    end if;
    task := jsonb_populate_record(null::public.tasks,input);
    task.labels := private.seo_strings(input->'labels',25,40);
    due_date := nullif(input->>'due_on','')::date;
    task.due_at := case when due_date is null then null
      when due_date=(existing.due_at at time zone 'Asia/Jakarta')::date then existing.due_at
      else ((due_date+1)::timestamp at time zone 'Asia/Jakarta')-interval '1 millisecond' end;

    if manager then
      if item is null and creation_id is null then raise exception 'Missing creation key' using errcode='22023'; end if;
      if item is null and source_kind is not null then
        select * into source_row from private.task_source(tenant,source_kind,source_id);
        if not found then raise exception 'Related record unavailable' using errcode='22023'; end if;
        task.campaign_id := coalesce(source_row.campaign_id,task.campaign_id);
        task.content_id := coalesce(source_row.content_id,task.content_id);
        task.seo_content_id := coalesce(source_row.seo_content_id,task.seo_content_id);
        task.generation_key := source_kind||':'||source_id::text||':'||lower(title_value);
      else
        task.generation_key := null;
      end if;
      if item is null then
        select * into existing from public.tasks where workspace_id=tenant and deleted_at is null
          and ((creation_key=creation_id and reporter_id=actor) or generation_key=task.generation_key)
          order by id limit 1;
        if found then return existing; end if;
      end if;
      task.reporter_id := coalesce(task.reporter_id,existing.reporter_id,existing.created_by,actor);
      if (not private.seo_member(tenant,task.reporter_id) and task.reporter_id is distinct from existing.reporter_id
          and task.reporter_id is distinct from existing.created_by)
        or (not private.seo_member(tenant,task.reviewer_id) and task.reviewer_id is distinct from existing.reviewer_id) then
        raise exception 'Reporter and reviewer must be active project members' using errcode='22023';
      end if;
      if (task.campaign_id is distinct from existing.campaign_id and task.campaign_id is not null and not exists (
          select 1 from public.campaigns c where c.workspace_id=tenant and c.id=task.campaign_id and c.deleted_at is null))
        or (task.content_id is distinct from existing.content_id and task.content_id is not null and not exists (
          select 1 from public.contents c where c.workspace_id=tenant and c.id=task.content_id and c.kind='social' and c.deleted_at is null))
        or (task.seo_content_id is distinct from existing.seo_content_id and task.seo_content_id is not null and not exists (
          select 1 from public.contents c join public.seo_articles a on a.workspace_id=c.workspace_id and a.content_id=c.id
          where c.workspace_id=tenant and c.id=task.seo_content_id and c.kind='seo' and c.deleted_at is null and a.deleted_at is null)) then
        raise exception 'Related record unavailable' using errcode='22023';
      end if;
      select coalesce(array_agg(v::uuid),'{}') into actor_ids from unnest(private.seo_strings(input->'assignees',100,36)) v;
      select coalesce(array_agg(v::uuid),'{}') into dependency_ids from unnest(private.seo_strings(input->'dependencies',100,36)) v;
    else
      task.reporter_id := existing.reporter_id;
      task.reviewer_id := existing.reviewer_id;
      task.campaign_id := existing.campaign_id;
      task.content_id := existing.content_id;
      task.seo_content_id := existing.seo_content_id;
      task.priority := existing.priority;
      task.category := existing.category;
    end if;
    if item is null then
      select coalesce(max(sort_key),0)+1 into order_value from public.tasks
        where workspace_id=tenant and status='backlog' and deleted_at is null;
      insert into public.tasks(workspace_id,title,description,category,priority,reporter_id,reviewer_id,starts_on,due_at,
        estimated_hours,actual_hours,labels,campaign_id,content_id,seo_content_id,creation_key,generation_key,sort_key)
      values(tenant,title_value,coalesce(task.description,''),task.category,task.priority,task.reporter_id,task.reviewer_id,
        task.starts_on,task.due_at,task.estimated_hours,task.actual_hours,task.labels,task.campaign_id,task.content_id,
        task.seo_content_id,creation_id,task.generation_key,order_value) returning * into task;
    else
      update public.tasks set title=title_value,description=coalesce(task.description,''),category=task.category,
        priority=task.priority,reporter_id=task.reporter_id,reviewer_id=task.reviewer_id,starts_on=task.starts_on,
        due_at=task.due_at,estimated_hours=task.estimated_hours,actual_hours=task.actual_hours,labels=task.labels,
        campaign_id=task.campaign_id,content_id=task.content_id,seo_content_id=task.seo_content_id
      where workspace_id=tenant and id=item returning * into task;
      perform private.task_log(tenant,item,'task_updated');
    end if;
    if manager then
      perform private.task_set_assignees(tenant,task.id,actor_ids);
      perform private.task_replace_dependencies(tenant,task.id,dependency_ids);
    end if;
    return task;
  elsif operation='comment' then
    insert into public.comments(workspace_id,task_id,author_id,body) values(tenant,item,actor,note);
    perform private.task_log(tenant,item,'task_commented');
  elsif operation='child_add' then
    if input->>'kind' is null then raise exception 'Select an item type' using errcode='22023'; end if;
    insert into public.subtasks(workspace_id,task_id,title,kind) values(tenant,item,title_value,input->>'kind');
    perform private.task_log(tenant,item,'task_item_added');
  elsif operation='child_toggle' then
    update public.subtasks set completed_at=case when (input->>'completed')::boolean
      then coalesce(completed_at,now()) else null end
    where workspace_id=tenant and task_id=item and id=child_id and deleted_at is null;
    if not found then raise exception 'Item unavailable' using errcode='22023'; end if;
    perform private.task_log(tenant,item,'task_item_updated');
  elsif operation='child_archive' then
    update public.subtasks set deleted_at=now() where workspace_id=tenant and task_id=item and id=child_id and deleted_at is null;
    if not found then raise exception 'Item unavailable' using errcode='22023'; end if;
    perform private.task_log(tenant,item,'task_item_removed');
  else raise exception 'Invalid task operation' using errcode='22023';
  end if;
  return existing;
end
$$;

alter table public.tasks drop constraint tasks_category_check;
alter table public.tasks add constraint tasks_category_check
  check (category in ('general','competitor','audit','social','seo','campaign','meeting'));

drop policy attachments_read on public.attachments;
create policy attachments_read on public.attachments for select to authenticated using (
  private.workspace_role(workspace_id) is not null and deleted_at is null and
  (not upload_pending or uploader_id=(select auth.uid())) and
  ((content_id is null and task_id is null) or private.can_read_task(workspace_id,task_id)
    or private.can_read_content(workspace_id,content_id))
);
-- Only the uploader can write into their reserved private object path.
create policy task_asset_upload on storage.objects for insert to authenticated with check (
  bucket_id='workspace-assets' and exists (
    select 1 from public.attachments a where a.object_path=storage.objects.name and a.upload_pending
      and a.uploader_id=(select auth.uid()) and a.task_id is not null and private.can_work_task(a.workspace_id,a.task_id)
  )
);
create policy task_pending_asset_delete on storage.objects for delete to authenticated using (
  bucket_id='workspace-assets' and exists (
    select 1 from public.attachments a where a.object_path=storage.objects.name and a.upload_pending
      and a.uploader_id=(select auth.uid()) and a.task_id is not null and private.can_work_task(a.workspace_id,a.task_id)
  )
);

create function private.task_attachment(tenant uuid, item uuid, operation text, payload jsonb)
returns public.attachments
language plpgsql security definer set search_path='' as $$
declare entry public.attachments%rowtype; file_id uuid; object_meta jsonb;
begin
  if not private.can_work_task(tenant,item) then raise exception 'Attachment access denied' using errcode='42501'; end if;
  if operation='reserve' then
    file_id := gen_random_uuid();
    insert into public.attachments(id,workspace_id,task_id,uploader_id,object_path,file_name,mime_type,byte_size,upload_pending)
    values(file_id,tenant,item,auth.uid(),tenant::text||'/'||file_id::text,
      payload->>'name',payload->>'mime',(payload->>'size')::bigint,true) returning * into entry;
  elsif operation in ('confirm','cancel') then
    select * into entry from public.attachments a where a.workspace_id=tenant and a.task_id=item
      and a.id=(payload->>'id')::uuid and a.uploader_id=auth.uid() and a.deleted_at is null for update;
    if not found then raise exception 'Attachment unavailable' using errcode='22023'; end if;
    if not entry.upload_pending then return entry; end if;
    select metadata into object_meta from storage.objects where bucket_id='workspace-assets' and name=entry.object_path;
    if operation='confirm' then
      if (object_meta->>'size')::bigint is distinct from entry.byte_size or object_meta->>'mimetype' is distinct from entry.mime_type then
        raise exception 'Uploaded file metadata does not match its reservation' using errcode='22023';
      end if;
      update public.attachments set upload_pending=false where id=entry.id returning * into entry;
      perform private.task_log(tenant,item,'task_attachment_added');
    elsif object_meta is null then
      delete from public.attachments where id=entry.id;
    end if;
  else raise exception 'Invalid attachment request' using errcode='22023';
  end if;
  return entry;
end
$$;

create function public.task_write(tenant uuid, operation text, item uuid, input jsonb) returns jsonb
language sql security invoker set search_path='' as $$ select to_jsonb(private.task_write(tenant,operation,item,input)) $$;
create function public.task_activity(tenant uuid, item uuid)
returns table(id uuid,label text,action text,occurred_at timestamptz,details jsonb)
language sql stable security invoker set search_path='' as $$ select * from private.task_activity(tenant,item) $$;
create function public.task_attachment(tenant uuid, item uuid, operation text, payload jsonb) returns jsonb
language sql security invoker set search_path='' as $$ select to_jsonb(private.task_attachment(tenant,item,operation,payload)) $$;

revoke all on function private.can_work_task(uuid,uuid),private.task_log(uuid,uuid,text,jsonb),
  private.task_status_guard(),private.task_status_history(),private.task_activity(uuid,uuid),
  private.task_replace_dependencies(uuid,uuid,uuid[]),private.task_set_assignees(uuid,uuid,uuid[]),private.task_source(uuid,text,uuid),
  private.task_write(uuid,text,uuid,jsonb),private.task_attachment(uuid,uuid,text,jsonb),
  public.task_write(uuid,text,uuid,jsonb),public.task_activity(uuid,uuid),public.task_attachment(uuid,uuid,text,jsonb)
  from public,anon,authenticated;
grant execute on function private.can_work_task(uuid,uuid),private.task_activity(uuid,uuid),
  private.task_write(uuid,text,uuid,jsonb),private.task_attachment(uuid,uuid,text,jsonb),
  public.task_write(uuid,text,uuid,jsonb),public.task_activity(uuid,uuid),public.task_attachment(uuid,uuid,text,jsonb)
  to authenticated;
