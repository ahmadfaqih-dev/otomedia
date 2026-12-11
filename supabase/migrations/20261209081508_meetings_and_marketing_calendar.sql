alter table public.meetings
  add column category text not null default 'general' check (category in ('general','planning','review','client','production')),
  add column location text check (length(location)<=500),
  add column online_url text check (length(online_url)<=2048 and online_url ~ '^https?://[^[:space:]]+$'),
  add column supporting_documents text[] not null default '{}',
  add column discussion_summary text,
  add column key_decisions text,
  add column reminder_minutes integer not null default 30 check (reminder_minutes in (0,10,15,30,60,1440)),
  add column series_id uuid,
  add column occurrence_index integer check (occurrence_index between 0 and 51),
  add column recurrence text check (recurrence in ('weekly','biweekly','monthly')),
  add check (num_nonnulls(series_id,occurrence_index) in (0,2));
create unique index meetings_occurrence_idx on public.meetings(workspace_id,series_id,occurrence_index)
  where series_id is not null;

alter table public.contents add column approval_deadline date;
create index content_production_calendar on public.contents(workspace_id,production_deadline)
  where deleted_at is null and production_deadline is not null;
create index content_approval_calendar on public.contents(workspace_id,approval_deadline)
  where deleted_at is null and approval_deadline is not null;

create table public.marketing_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id),
  title text not null check (length(btrim(title)) between 1 and 200),
  description text not null default '' check (length(description)<=10000),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  campaign_id uuid,
  owner_id uuid,
  request_id uuid not null,
  cancelled_at timestamptz,
  updated_at timestamptz not null default now(),
  check (ends_at>starts_at and ends_at-starts_at<=interval '7 days'),
  unique(workspace_id,request_id),
  foreign key (workspace_id,campaign_id) references public.campaigns(workspace_id,id),
  foreign key (workspace_id,owner_id) references public.workspace_members(workspace_id,user_id)
);
create index marketing_events_range on public.marketing_events(workspace_id,starts_at) where cancelled_at is null;
alter table public.marketing_events enable row level security;
revoke all on public.marketing_events from public,anon,authenticated;
grant select on public.marketing_events to authenticated;
create policy marketing_events_read on public.marketing_events for select to authenticated
  using (private.workspace_role(workspace_id) is not null);
create trigger marketing_events_touch before update on public.marketing_events
  for each row execute function private.touch_updated_at();

create function private.meeting_log(tenant uuid, item uuid, event text, detail jsonb default '{}')
returns void language sql set search_path='' as $$
  insert into public.activity_logs(workspace_id,actor_id,action,entity_type,entity_id,details)
  values(tenant,auth.uid(),event,'meetings',item,detail)
$$;

create function private.meeting_write(tenant uuid, item uuid, operation text, payload jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  saved public.meetings%rowtype;
  draft public.meetings%rowtype;
  request_key uuid := nullif(payload->>'request_id','')::uuid;
  repeat_kind text := nullif(payload->>'recurrence','');
  occurrences integer := coalesce((payload->>'occurrences')::integer,1);
  offset_index integer;
  period interval;
  first_id uuid;
  starts timestamptz;
  duration interval;
  people uuid[];
  docs text[];
begin
  if not private.can_manage(tenant) then raise exception 'Meeting management requires a manager' using errcode='42501'; end if;
  if jsonb_typeof(payload) is distinct from 'object' then raise exception 'Invalid request' using errcode='22023'; end if;
  if item is not null then
    select * into saved from public.meetings where workspace_id=tenant and id=item and deleted_at is null for update;
    if not found then raise exception 'Meeting unavailable' using errcode='22023'; end if;
    if saved.updated_at is distinct from nullif(payload->>'version','')::timestamptz then
      raise exception 'Meeting changed. Refresh and try again' using errcode='40001';
    end if;
    if operation='cancel' then
      if saved.status='completed' then raise exception 'A completed meeting cannot be cancelled' using errcode='22023'; end if;
      if saved.status<>'cancelled' then
        update public.meetings set status='cancelled' where workspace_id=tenant and id=item;
        perform private.meeting_log(tenant,item,'meeting_cancelled');
      end if;
      return item;
    end if;
  end if;
  if operation is distinct from 'save' or (item is null and request_key is null) then
    raise exception 'Invalid meeting operation' using errcode='22023';
  end if;
  draft := jsonb_populate_record(null::public.meetings,payload);
  duration := draft.ends_at-draft.starts_at;
  if draft.title is null or draft.starts_at is null or draft.ends_at is null or duration not between interval '5 minutes' and interval '24 hours'
    or length(draft.agenda)>20000 or length(draft.notes)>30000 or length(draft.discussion_summary)>20000
    or length(draft.key_decisions)>20000 or draft.status is null or (item is null and draft.status<>'scheduled') then
    raise exception 'Enter a title and a valid start and duration' using errcode='22023';
  end if;
  if saved.status='cancelled' and draft.status<>'cancelled' then
    raise exception 'Cancelled meetings remain in history' using errcode='22023';
  end if;
  if not private.seo_member(tenant,draft.organizer_id) and draft.organizer_id is distinct from saved.organizer_id
    or (draft.campaign_id is not null and draft.campaign_id is distinct from saved.campaign_id and not exists (
      select 1 from public.campaigns c where c.workspace_id=tenant and c.id=draft.campaign_id and c.deleted_at is null
    )) then raise exception 'Organizer or campaign unavailable' using errcode='22023'; end if;
  select coalesce(array_agg(v::uuid),'{}') into people
    from unnest(private.seo_strings(payload->'participants',100,36)) v;
  if exists(select 1 from unnest(people) u(id) where not private.seo_member(tenant,u.id)
    and not exists(select 1 from public.meeting_participants mp where mp.workspace_id=tenant and mp.meeting_id=item
      and mp.user_id=u.id and mp.deleted_at is null)) then
    raise exception 'Participants must be active project members' using errcode='22023';
  end if;
  docs := private.seo_links(payload->'supporting_documents');

  if item is null then
    perform pg_advisory_xact_lock(hashtextextended('meeting:'||tenant::text||':'||request_key::text,0));
    select id into first_id from public.meetings where workspace_id=tenant and series_id=request_key and occurrence_index=0;
    if found then return first_id; end if;
    period := case repeat_kind when 'weekly' then interval '7 days' when 'biweekly' then interval '14 days'
      when 'monthly' then interval '1 month' end;
    if (repeat_kind is null and occurrences<>1) or (repeat_kind is not null and
      (period is null or occurrences not between 2 and case when repeat_kind='monthly' then 12 else 52 end)) then
      raise exception 'Choose a valid recurrence and occurrence count' using errcode='22023';
    end if;
    for offset_index in 0..occurrences-1 loop
      starts := ((draft.starts_at at time zone 'Asia/Jakarta')+coalesce(period*offset_index,interval '0')) at time zone 'Asia/Jakarta';
      insert into public.meetings(workspace_id,campaign_id,organizer_id,title,starts_at,ends_at,status,agenda,notes,
        category,location,online_url,supporting_documents,discussion_summary,key_decisions,reminder_minutes,series_id,occurrence_index,recurrence)
      values(tenant,draft.campaign_id,draft.organizer_id,btrim(draft.title),starts,starts+duration,draft.status,draft.agenda,
        draft.notes,draft.category,draft.location,draft.online_url,docs,draft.discussion_summary,draft.key_decisions,
        draft.reminder_minutes,request_key,offset_index,repeat_kind) returning id into item;
      first_id := coalesce(first_id,item);
      insert into public.meeting_participants(workspace_id,meeting_id,user_id) select tenant,item,unnest(people);
      perform private.meeting_log(tenant,item,'meeting_created');
    end loop;
    return first_id;
  end if;

  update public.meetings set campaign_id=draft.campaign_id,organizer_id=draft.organizer_id,title=btrim(draft.title),
    starts_at=draft.starts_at,ends_at=draft.ends_at,status=draft.status,agenda=draft.agenda,notes=draft.notes,
    category=draft.category,location=draft.location,online_url=draft.online_url,supporting_documents=docs,
    discussion_summary=draft.discussion_summary,key_decisions=draft.key_decisions,reminder_minutes=draft.reminder_minutes
  where workspace_id=tenant and id=item;
  update public.meeting_participants set deleted_at=now() where workspace_id=tenant and meeting_id=item
    and deleted_at is null and not user_id=any(people);
  insert into public.meeting_participants(workspace_id,meeting_id,user_id)
    select tenant,item,unnest(people)
    on conflict(workspace_id,meeting_id,user_id) do update set deleted_at=null where meeting_participants.deleted_at is not null;
  perform private.meeting_log(tenant,item,case when draft.status='cancelled' and saved.status<>'cancelled' then 'meeting_cancelled'
    when (draft.starts_at,draft.ends_at) is distinct from (saved.starts_at,saved.ends_at) then 'meeting_rescheduled'
    when draft.status='completed' and saved.status<>'completed' then 'meeting_completed' else 'meeting_updated' end);
  return item;
end
$$;

create function private.meeting_history(tenant uuid,item uuid)
returns table(id uuid,actor text,action text,occurred_at timestamptz)
language sql stable security definer set search_path='' as $$
  select a.id,coalesce(p.display_name,'System'),a.action,a.occurred_at from public.activity_logs a
  left join public.profiles p on p.user_id=a.actor_id
  where a.workspace_id=tenant and a.entity_id=item and a.entity_type='meetings'
    and a.action like 'meeting\_%' and private.workspace_role(tenant) is not null
    and exists(select 1 from public.meetings m where m.workspace_id=tenant and m.id=item and m.deleted_at is null)
  order by a.occurred_at desc,a.id desc limit 100
$$;

create function public.meeting_write(tenant uuid,item uuid,operation text,payload jsonb) returns uuid
language sql security invoker set search_path='' as $$ select private.meeting_write(tenant,item,operation,payload) $$;
create function public.meeting_history(tenant uuid,item uuid)
returns table(id uuid,actor text,action text,occurred_at timestamptz)
language sql stable security invoker set search_path='' as $$ select * from private.meeting_history(tenant,item) $$;

revoke all on function private.meeting_log(uuid,uuid,text,jsonb),private.meeting_write(uuid,uuid,text,jsonb),
  private.meeting_history(uuid,uuid),public.meeting_write(uuid,uuid,text,jsonb),public.meeting_history(uuid,uuid)
  from public,anon,authenticated;
grant execute on function private.meeting_write(uuid,uuid,text,jsonb),private.meeting_history(uuid,uuid),
  public.meeting_write(uuid,uuid,text,jsonb),public.meeting_history(uuid,uuid) to authenticated;

create function public.meeting_reminders(tenant uuid)
returns table(id uuid,title text,starts_at timestamptz,location text,online_url text)
language sql stable security invoker set search_path='' as $$
  select m.id,m.title,m.starts_at,m.location,m.online_url from public.meetings m
  where m.workspace_id=tenant and m.deleted_at is null and m.status='scheduled' and m.reminder_minutes>0
    and m.starts_at>now() and m.starts_at<=now()+make_interval(mins=>m.reminder_minutes)
    and (m.organizer_id=(select auth.uid()) or exists(
      select 1 from public.meeting_participants p where p.workspace_id=tenant and p.meeting_id=m.id
        and p.user_id=(select auth.uid()) and p.deleted_at is null))
  order by m.starts_at,m.id
$$;

create function public.marketing_calendar(tenant uuid, window_start timestamptz, window_end timestamptz,
  category text default null, campaign uuid default null, member uuid default null)
returns table(kind text,id uuid,reference_id uuid,title text,subtitle text,starts_at timestamptz,ends_at timestamptz,
  all_day boolean,status text,version timestamptz,movable boolean,campaign_ids uuid[],member_ids uuid[])
language sql stable security invoker set search_path='' as $$
  with scope as (
    select private.can_manage(tenant) as manager
    where private.workspace_role(tenant) is not null
      and window_start<window_end and window_end-window_start<=interval '45 days'
  ), content_details as (
    select c.*, coalesce(a.id,c.id) as ref,
      coalesce((select array_agg(cc.campaign_id) from public.campaign_contents cc
        where cc.workspace_id=tenant and cc.content_id=c.id and cc.deleted_at is null),'{}') as campaigns,
      array_remove(array[c.owner_id,c.writer_id,c.designer_id,c.editor_id,c.reviewer_id],null) as staff
    from public.contents c left join public.seo_articles a on a.workspace_id=c.workspace_id and a.content_id=c.id and a.deleted_at is null
    where c.workspace_id=tenant and c.deleted_at is null and (c.kind='social' or a.id is not null)
  ), records as (
    select case c.kind when 'seo' then 'website' else 'social' end as kind,p.id,c.ref as reference_id,c.title,
      pl.label as subtitle,p.scheduled_at as starts_at,null::timestamptz as ends_at,false as all_day,p.status,p.updated_at as version,
      s.manager and p.status='scheduled' as movable,c.campaigns as campaign_ids,c.staff as member_ids
    from content_details c join public.content_publications p on p.workspace_id=tenant and p.content_id=c.id
    join public.platforms pl on pl.workspace_id=tenant and pl.id=p.platform_id cross join scope s
    where p.deleted_at is null and pl.deleted_at is null and p.status in ('scheduled','published') and p.scheduled_at is not null
      and p.scheduled_at>=window_start and p.scheduled_at<window_end
    union all
    select bounds.kind,c.id,c.id,c.name,null, bounds.day::timestamp at time zone 'Asia/Jakarta',null,true,c.status,c.updated_at,
      s.manager,array[c.id],array[c.owner_id]
    from public.campaigns c cross join scope s cross join lateral
      (values('campaign_start',c.starts_on),('campaign_end',c.ends_on)) bounds(kind,day)
    where c.workspace_id=tenant and c.deleted_at is null and c.status<>'cancelled' and bounds.day is not null
    union all
    select 'meeting',m.id,m.id,m.title,coalesce(m.location,m.category),m.starts_at,m.ends_at,false,m.status,m.updated_at,
      s.manager and m.status='scheduled',array_remove(array[m.campaign_id],null),
      array[m.organizer_id]||coalesce((select array_agg(mp.user_id) from public.meeting_participants mp
        where mp.workspace_id=tenant and mp.meeting_id=m.id and mp.deleted_at is null),'{}')
    from public.meetings m cross join scope s where m.workspace_id=tenant and m.deleted_at is null and m.status<>'cancelled'
      and m.starts_at<window_end and m.ends_at>window_start
    union all
    select 'task',t.id,t.id,t.title,null,t.due_at,null,true,t.status,t.updated_at,
      t.status<>'done' and private.can_work_task(tenant,t.id),array_remove(array[t.campaign_id],null),
      array_remove(array[t.reporter_id,t.reviewer_id],null)||coalesce((select array_agg(ta.user_id) from public.task_assignees ta
        where ta.workspace_id=tenant and ta.task_id=t.id and ta.deleted_at is null),'{}')
    from public.tasks t cross join scope where t.workspace_id=tenant and t.deleted_at is null
      and t.due_at>=window_start and t.due_at<window_end
    union all
    select deadlines.kind,c.id,c.ref,c.title,c.kind,deadlines.day::timestamp at time zone 'Asia/Jakarta',null,true,
      c.status,c.updated_at,s.manager,c.campaigns,
      case when deadlines.kind='approval' then array_remove(array[c.owner_id,c.reviewer_id],null) else c.staff end
    from content_details c cross join scope s cross join lateral
      (values('production',c.production_deadline),('approval',c.approval_deadline)) deadlines(kind,day)
    where deadlines.day is not null
    union all
    select 'marketing',e.id,e.id,e.title,nullif(e.description,''),e.starts_at,e.ends_at,false,'scheduled',e.updated_at,
      s.manager,array_remove(array[e.campaign_id],null),array_remove(array[e.owner_id],null)
    from public.marketing_events e cross join scope s where e.workspace_id=tenant and e.cancelled_at is null
      and e.starts_at<window_end and e.ends_at>window_start
  )
  select r.* from records r
  where r.starts_at<window_end and
    (case when r.ends_at is null then r.starts_at>=window_start else r.ends_at>window_start end)
    and (category is null or r.kind=category or category='campaign' and r.kind in ('campaign_start','campaign_end'))
    and (campaign is null or campaign=any(r.campaign_ids))
    and (member is null or member=any(r.member_ids))
  order by r.starts_at,r.kind,r.id
$$;

create function private.calendar_write(tenant uuid, item uuid, operation text, payload jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  source_kind text := payload->>'kind';
  target_day date := nullif(payload->>'day','')::date;
  expected timestamptz := nullif(payload->>'version','')::timestamptz;
  moved_at timestamptz;
  draft public.marketing_events%rowtype;
  p public.content_publications%rowtype;
  content public.contents%rowtype;
  changed integer;
begin
  if operation='move' and source_kind='task' then
    if not private.can_work_task(tenant,item) then raise exception 'Task rescheduling is restricted' using errcode='42501'; end if;
  elsif not private.can_manage(tenant) then
    raise exception 'Calendar changes require a manager' using errcode='42501';
  end if;
  if jsonb_typeof(payload) is distinct from 'object' then raise exception 'Invalid calendar request' using errcode='22023'; end if;

  if operation='create' then
    draft := jsonb_populate_record(null::public.marketing_events,payload);
    if not private.seo_member(tenant,draft.owner_id) or draft.request_id is null or
      (draft.campaign_id is not null and not exists(select 1 from public.campaigns c
        where c.workspace_id=tenant and c.id=draft.campaign_id and c.deleted_at is null)) then
      raise exception 'Owner or campaign unavailable' using errcode='22023';
    end if;
    insert into public.marketing_events(workspace_id,title,description,starts_at,ends_at,owner_id,campaign_id,request_id)
      values(tenant,btrim(draft.title),coalesce(draft.description,''),draft.starts_at,draft.ends_at,draft.owner_id,draft.campaign_id,draft.request_id)
      on conflict(workspace_id,request_id) do nothing returning id into item;
    if item is null then select id into item from public.marketing_events where workspace_id=tenant and request_id=draft.request_id; end if;
    return item;
  elsif operation='approval' then
    if item is null or target_day is null then raise exception 'Choose content and a deadline' using errcode='22023'; end if;
    update public.contents set approval_deadline=target_day where workspace_id=tenant and id=item
      and deleted_at is null and approval_deadline is null;
    if not found then raise exception 'Content unavailable or already has a deadline' using errcode='22023'; end if;
    return item;
  elsif operation='cancel_event' then
    update public.marketing_events set cancelled_at=now() where workspace_id=tenant and id=item
      and cancelled_at is null and updated_at=expected;
    if not found then raise exception 'Event changed or is unavailable' using errcode='40001'; end if;
    return item;
  end if;
  if operation is distinct from 'move' or target_day is null or item is null or expected is null then
    raise exception 'Choose an event and a valid date' using errcode='22023';
  end if;

  case source_kind
    when 'social','website' then
      select row.* into p from public.content_publications row where row.workspace_id=tenant and row.id=item and row.deleted_at is null;
      if p.id is null then raise exception 'Publication unavailable' using errcode='22023'; end if;
      -- Use the same parent lock order as the Social and SEO writers.
      if source_kind='website' then
        perform 1 from public.seo_articles where workspace_id=tenant and content_id=p.content_id and deleted_at is null for update;
        if not found then raise exception 'SEO article unavailable' using errcode='22023'; end if;
      end if;
      select * into content from public.contents c where c.workspace_id=tenant and c.id=p.content_id and c.deleted_at is null for update;
      if content.id is null or content.kind is distinct from (case when source_kind='website' then 'seo' else 'social' end) then
        raise exception 'Publication source unavailable' using errcode='22023';
      end if;
      select * into p from public.content_publications row where row.workspace_id=tenant and row.id=item and row.deleted_at is null for update;
      if p.updated_at is distinct from expected or p.status is distinct from 'scheduled' or p.scheduled_at is null then
        raise exception 'Publication changed or is unavailable' using errcode='40001';
      end if;
      moved_at := (target_day+(p.scheduled_at at time zone 'Asia/Jakarta')::time) at time zone 'Asia/Jakarta';
      if source_kind='social' then
        if target_day<(now() at time zone 'Asia/Jakarta')::date then
          raise exception 'Choose a social publish date on or after today (WIB)' using errcode='22023';
        end if;
        perform private.social_write(tenant,'reschedule',jsonb_build_object('id',p.content_id,'publication',item,'schedule',moved_at));
      else
        update public.content_publications set scheduled_at=moved_at where workspace_id=tenant and id=item;
        -- SEO editors use the article timestamp for concurrency checks.
        update public.seo_articles set updated_at=now() where workspace_id=tenant and content_id=p.content_id and deleted_at is null;
      end if;
      return item;
    when 'meeting' then
      update public.meetings m set
        starts_at=(target_day+(m.starts_at at time zone 'Asia/Jakarta')::time) at time zone 'Asia/Jakarta',
        ends_at=((target_day+(m.starts_at at time zone 'Asia/Jakarta')::time) at time zone 'Asia/Jakarta')+(m.ends_at-m.starts_at)
      where m.workspace_id=tenant and m.id=item and m.deleted_at is null and m.status='scheduled' and m.updated_at=expected;
      get diagnostics changed = row_count;
      if changed=1 then perform private.meeting_log(tenant,item,'meeting_rescheduled',jsonb_build_object('day',target_day)); end if;
    when 'task' then
      update public.tasks t set due_at=(target_day+(t.due_at at time zone 'Asia/Jakarta')::time) at time zone 'Asia/Jakarta'
      where t.workspace_id=tenant and t.id=item and t.deleted_at is null and t.status<>'done' and t.due_at is not null and t.updated_at=expected;
      get diagnostics changed = row_count;
      if changed=1 then perform private.task_log(tenant,item,'task_rescheduled',jsonb_build_object('day',target_day)); end if;
    when 'campaign_start','campaign_end' then
      update public.campaigns c set starts_on=case when source_kind='campaign_start' then target_day else c.starts_on end,
        ends_on=case when source_kind='campaign_end' then target_day else c.ends_on end
      where c.workspace_id=tenant and c.id=item and c.deleted_at is null and c.status<>'cancelled' and c.updated_at=expected
        and (source_kind='campaign_start' or c.ends_on is not null);
      get diagnostics changed = row_count;
    when 'production','approval' then
      if source_kind='production' then
        -- A deadline edit updates the SEO editor's optimistic version as well.
        perform 1 from public.seo_articles a where a.workspace_id=tenant and a.content_id=item and a.deleted_at is null for update;
      end if;
      update public.contents c set production_deadline=case when source_kind='production' then target_day else c.production_deadline end,
        approval_deadline=case when source_kind='approval' then target_day else c.approval_deadline end
      where c.workspace_id=tenant and c.id=item and c.deleted_at is null and c.updated_at=expected
        and (case when source_kind='production' then c.production_deadline else c.approval_deadline end) is not null;
      get diagnostics changed = row_count;
      if changed=1 and source_kind='production' then
        update public.seo_articles set updated_at=now() where workspace_id=tenant and content_id=item and deleted_at is null;
      end if;
    when 'marketing' then
      update public.marketing_events e set
        starts_at=(target_day+(e.starts_at at time zone 'Asia/Jakarta')::time) at time zone 'Asia/Jakarta',
        ends_at=((target_day+(e.starts_at at time zone 'Asia/Jakarta')::time) at time zone 'Asia/Jakarta')+(e.ends_at-e.starts_at)
      where e.workspace_id=tenant and e.id=item and e.cancelled_at is null and e.updated_at=expected;
      get diagnostics changed = row_count;
    else raise exception 'Unsupported calendar event' using errcode='22023';
  end case;
  if changed<>1 then raise exception 'Event changed or is unavailable' using errcode='40001'; end if;
  return item;
end
$$;
create function public.calendar_write(tenant uuid,item uuid,operation text,payload jsonb) returns uuid
language sql security invoker set search_path='' as $$ select private.calendar_write(tenant,item,operation,payload) $$;
revoke all on function private.calendar_write(uuid,uuid,text,jsonb),public.calendar_write(uuid,uuid,text,jsonb),
  public.meeting_reminders(uuid),public.marketing_calendar(uuid,timestamptz,timestamptz,text,uuid,uuid)
  from public,anon,authenticated;
grant execute on function private.calendar_write(uuid,uuid,text,jsonb),public.calendar_write(uuid,uuid,text,jsonb),
  public.meeting_reminders(uuid),public.marketing_calendar(uuid,timestamptz,timestamptz,text,uuid,uuid)
  to authenticated;

create function private.meeting_action_guard() returns trigger
language plpgsql security definer set search_path='' as $$
declare meeting_status text;
begin
  if tg_op='INSERT' or new.task_id is distinct from old.task_id then
    select m.status into meeting_status from public.meetings m where m.workspace_id=new.workspace_id
      and m.id=new.meeting_id and m.deleted_at is null for share;
    if meeting_status is null or meeting_status='cancelled' then
      raise exception 'Action items require an available meeting' using errcode='22023';
    end if;
  end if;
  return new;
end
$$;
create trigger meeting_action_guard before insert or update of task_id on public.meeting_action_items
  for each row execute function private.meeting_action_guard();
revoke all on function private.meeting_action_guard() from public,anon,authenticated;
