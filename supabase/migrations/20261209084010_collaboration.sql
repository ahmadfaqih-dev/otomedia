-- Shared directory metrics come from the same task and membership records as Kanban.
create function private.team_directory(tenant uuid) returns table (
  user_id uuid, display_name text, email text, role_code text, specialization text, status text,
  assigned bigint, active bigint, completed bigint, overdue bigint, on_time bigint, completed_with_deadline bigint
) language sql stable security definer set search_path='' as $$
  with access as (select private.workspace_role(tenant) as role)
  select m.user_id,p.display_name,case when a.role='super_admin' or m.user_id=(select auth.uid()) then u.email::text end,
    m.role_code,m.specialization,m.status,coalesce(s.assigned,0),coalesce(s.active,0),coalesce(s.completed,0),
    coalesce(s.overdue,0),coalesce(s.on_time,0),coalesce(s.completed_with_deadline,0)
  from public.workspace_members m join public.profiles p on p.user_id=m.user_id
  join auth.users u on u.id=m.user_id cross join access a
  left join (
    select ta.user_id,count(*) as assigned,count(*) filter(where t.status<>'done') as active,
      count(*) filter(where t.status='done') as completed,count(*) filter(where t.status<>'done' and t.due_at<now()) as overdue,
      count(*) filter(where t.status='done' and t.completed_at<=t.due_at) as on_time,
      count(*) filter(where t.status='done' and t.due_at is not null) as completed_with_deadline
    from public.task_assignees ta join public.tasks t on t.workspace_id=ta.workspace_id and t.id=ta.task_id
    where ta.workspace_id=tenant and ta.deleted_at is null and t.deleted_at is null group by ta.user_id
  ) s on s.user_id=m.user_id
  where m.workspace_id=tenant and a.role is not null and (m.status='active' or a.role='super_admin' or m.user_id=(select auth.uid()))
  order by p.display_name,m.user_id
$$;

create function private.invite_workspace_member(tenant uuid,address text,permission_role text,job text)
returns boolean language plpgsql security definer set search_path='' as $$
declare member uuid; current_status text;
begin
  perform 1 from public.workspaces w where w.id=tenant and w.deleted_at is null for update;
  if private.workspace_role(tenant) is distinct from 'super_admin' then
    raise exception 'Membership management not authorized' using errcode='42501';
  end if;
  if length(address)>254 or address !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'Invalid email address' using errcode='22023';
  end if;
  select u.id into member from auth.users u where lower(u.email)=lower(address) and u.deleted_at is null limit 1;
  if not found then return false; end if;
  select m.status into current_status from public.workspace_members m where m.workspace_id=tenant and m.user_id=member;
  if current_status='revoked' then raise exception 'Reactivate this membership in the directory' using errcode='22023'; end if;
  if current_status is null then
    perform public.set_workspace_member(tenant,member,permission_role,job,'invited');
  end if;
  return true;
end
$$;

create function private.accept_workspace_invitations() returns void
language plpgsql security definer set search_path='' as $$
declare actor uuid := auth.uid();
begin
  if actor is null or not exists(select 1 from auth.users u where u.id=actor and u.email_confirmed_at is not null and u.deleted_at is null) then
    return;
  end if;
  with activated as (
    update public.workspace_members m set status='active'
    where m.user_id=actor and m.status='invited' and exists(
      select 1 from public.workspaces w where w.id=m.workspace_id and w.deleted_at is null)
    returning m.workspace_id,m.role_code
  )
  insert into public.activity_logs(workspace_id,actor_id,action,entity_type,entity_id,details)
  select workspace_id,actor,'invitation_accepted','workspace_members',actor,jsonb_build_object('role',role_code,'status','active') from activated;
end
$$;

create function private.catalog_write(tenant uuid, area text, item uuid, operation text,payload jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  display_label text := btrim(payload->>'label');
  campaign uuid := nullif(payload->>'campaign_id','')::uuid;
  month_date date := nullif(payload->>'month_start','')::date;
  metric text := payload->>'metric_code';
  target bigint := nullif(payload->>'target_value','')::bigint;
begin
  if not private.can_manage(tenant) then raise exception 'Configuration is restricted to project managers' using errcode='42501'; end if;
  if jsonb_typeof(payload) is distinct from 'object' then raise exception 'Invalid configuration' using errcode='22023'; end if;
  if operation='archive' then
    case area
      when 'platform' then update public.platforms set deleted_at=now() where workspace_id=tenant and id=item and code<>'website' and deleted_at is null;
      when 'pillar' then update public.content_pillars set deleted_at=now() where workspace_id=tenant and id=item and deleted_at is null;
      when 'target' then update public.marketing_targets set deleted_at=now() where workspace_id=tenant and id=item and deleted_at is null;
      else raise exception 'Invalid configuration' using errcode='22023';
    end case;
    if not found then raise exception 'Configuration is unavailable or required by the workspace' using errcode='22023'; end if;
    return item;
  end if;
  if operation is distinct from 'save' then raise exception 'Invalid operation' using errcode='22023'; end if;
  case area
    when 'platform' then
      if item is null then
        insert into public.platforms(workspace_id,code,label)
          values(tenant,'custom_'||replace(gen_random_uuid()::text,'-',''),display_label) returning id into item;
      else
        update public.platforms set label=display_label where workspace_id=tenant and id=item and deleted_at is null;
        if not found then raise exception 'Platform unavailable' using errcode='22023'; end if;
      end if;
    when 'pillar' then
      if length(payload->>'description')>5000 then raise exception 'Description is too long' using errcode='22023'; end if;
      if item is null then
        insert into public.content_pillars(workspace_id,name,description) values(tenant,display_label,coalesce(payload->>'description',''))
          on conflict(workspace_id,name) do update set deleted_at=null,description=excluded.description
          where content_pillars.deleted_at is not null returning id into item;
        if item is null then raise exception 'An active pillar already uses this name' using errcode='23505'; end if;
      else
        update public.content_pillars set name=display_label,description=coalesce(payload->>'description','')
          where workspace_id=tenant and id=item and deleted_at is null;
        if not found then raise exception 'Pillar unavailable' using errcode='22023'; end if;
      end if;
    when 'target' then
      if target is null or target not between 0 and 1000000 or month_date is null or extract(day from month_date)<>1
        or metric not in ('social_posts','website_articles') or not exists (
          select 1 from public.campaigns c where c.workspace_id=tenant and c.id=campaign and c.deleted_at is null
      ) then raise exception 'Select a valid campaign, month, metric and target' using errcode='22023'; end if;
      if item is null then
        insert into public.marketing_targets(workspace_id,campaign_id,month_start,metric_code,target_value)
        values(tenant,campaign,month_date,metric,target)
        on conflict(workspace_id,campaign_id,month_start,metric_code) where deleted_at is null
        do update set target_value=excluded.target_value returning id into item;
      else
        update public.marketing_targets set campaign_id=campaign,month_start=month_date,metric_code=metric,target_value=target
          where workspace_id=tenant and id=item and deleted_at is null;
        if not found then raise exception 'Target unavailable' using errcode='22023'; end if;
      end if;
    else raise exception 'Invalid configuration' using errcode='22023';
  end case;
  return item;
end
$$;

alter table public.content_approvals drop constraint content_approvals_decision_check;
alter table public.content_approvals add constraint content_approvals_decision_check
  check (decision in ('approved','changes_requested','rejected'));

create function private.approval_decide(tenant uuid,item uuid,outcome text,note text,expected timestamptz)
returns uuid language plpgsql security definer set search_path='' as $$
declare c public.contents%rowtype; a public.seo_articles%rowtype; written uuid; manager boolean:=private.can_manage(tenant);
begin
  if not private.can_edit(tenant) then raise exception 'Review is restricted' using errcode='42501'; end if;
  if outcome is null or outcome not in ('approved','changes_requested','rejected') or length(note)>5000
    or (outcome<>'approved' and coalesce(length(btrim(note)),0)=0) then
    raise exception 'Enter a decision and notes for revisions or rejection' using errcode='22023';
  end if;
  -- Match the SEO writer's lock order.
  select * into a from public.seo_articles row where row.workspace_id=tenant and row.content_id=item and row.deleted_at is null for update;
  select * into c from public.contents row where row.workspace_id=tenant and row.id=item and row.deleted_at is null for update;
  if c.id is null or (c.kind='seo' and a.id is null) then raise exception 'Content unavailable' using errcode='22023'; end if;
  if c.updated_at is distinct from expected or c.status<>'in_review'
    or (c.kind='social' and c.social_stage<>'review') or (c.kind='seo' and a.stage<>'seo_review') then
    raise exception 'This review changed. Refresh and try again' using errcode='40001';
  end if;
  if (c.kind='social' and c.reviewer_id is not null and c.reviewer_id is distinct from auth.uid()
      and exists(select 1 from public.workspace_members m where m.workspace_id=tenant and m.user_id=c.reviewer_id
        and m.status='active' and m.role_code in ('super_admin','marketing_manager','digital_marketing_lead')))
    or (not manager and not (c.kind='seo' and outcome='changes_requested' and c.reviewer_id is not distinct from auth.uid())) then
    raise exception 'The assigned reviewer or an authorized manager must decide' using errcode='42501';
  end if;
  insert into public.content_approvals(workspace_id,content_id,reviewer_id,decision,feedback)
    values(tenant,item,auth.uid(),outcome,coalesce(btrim(note),'')) returning id into written;
  update public.contents set status=case when outcome='approved' then 'approved' else 'changes_requested' end,
    social_stage=case when c.kind='social' and outcome<>'approved' then 'revision' else c.social_stage end
    where workspace_id=tenant and id=item;
  if c.kind='seo' then
    update public.seo_articles set stage=case when outcome='approved' then 'approved' else 'revision' end
      where workspace_id=tenant and id=a.id;
  end if;
  return written;
end
$$;

create function public.team_directory(tenant uuid) returns table (
  user_id uuid,display_name text,email text,role_code text,specialization text,status text,
  assigned bigint,active bigint,completed bigint,overdue bigint,on_time bigint,completed_with_deadline bigint
) language sql stable security invoker set search_path='' as $$ select * from private.team_directory(tenant) $$;
create function public.invite_workspace_member(tenant uuid,address text,permission_role text,job text) returns boolean
language sql security invoker set search_path='' as $$ select private.invite_workspace_member(tenant,address,permission_role,job) $$;
create function public.accept_workspace_invitations() returns void
language sql security invoker set search_path='' as $$ select private.accept_workspace_invitations() $$;
create function public.catalog_write(tenant uuid,area text,item uuid,operation text,payload jsonb) returns uuid
language sql security invoker set search_path='' as $$ select private.catalog_write(tenant,area,item,operation,payload) $$;
create function public.approval_decide(tenant uuid,item uuid,outcome text,note text,expected timestamptz) returns uuid
language sql security invoker set search_path='' as $$ select private.approval_decide(tenant,item,outcome,note,expected) $$;

revoke all on function private.team_directory(uuid),private.invite_workspace_member(uuid,text,text,text),
  private.accept_workspace_invitations(),private.catalog_write(uuid,text,uuid,text,jsonb),private.approval_decide(uuid,uuid,text,text,timestamptz),
  public.team_directory(uuid),public.invite_workspace_member(uuid,text,text,text),public.accept_workspace_invitations(),
  public.catalog_write(uuid,text,uuid,text,jsonb),public.approval_decide(uuid,uuid,text,text,timestamptz)
  from public,anon,authenticated;
grant execute on function private.team_directory(uuid),private.invite_workspace_member(uuid,text,text,text),
  private.accept_workspace_invitations(),private.catalog_write(uuid,text,uuid,text,jsonb),private.approval_decide(uuid,uuid,text,text,timestamptz),
  public.team_directory(uuid),public.invite_workspace_member(uuid,text,text,text),public.accept_workspace_invitations(),
  public.catalog_write(uuid,text,uuid,text,jsonb),public.approval_decide(uuid,uuid,text,text,timestamptz) to authenticated;

create or replace function private.audit_record() returns trigger
language plpgsql security definer set search_path='' as $$
declare current_row jsonb := to_jsonb(new); previous_row jsonb; before_status text; after_status text; action_name text; detail jsonb;
begin
  if tg_op='UPDATE' then previous_row := to_jsonb(old); end if;
  before_status:=coalesce(case when previous_row->>'kind'='social' then previous_row->>'social_stage' end,
    previous_row->>'stage',previous_row->>'status');
  after_status:=coalesce(case when current_row->>'kind'='social' then current_row->>'social_stage' end,
    current_row->>'stage',current_row->>'status');
  action_name:=case when tg_op='INSERT' then case when tg_table_name='content_approvals' then 'approval_decision'
      when tg_table_name='task_assignees' then 'task_assigned' else 'insert' end
    when previous_row->>'deleted_at' is null and current_row->>'deleted_at' is not null then 'archive'
    when tg_table_name='task_assignees' and previous_row->>'deleted_at' is not null and current_row->>'deleted_at' is null then 'task_assigned'
    when before_status is distinct from after_status then 'status_changed' else 'update' end;
  detail:=jsonb_strip_nulls(jsonb_build_object('label',coalesce(current_row->>'title',current_row->>'label',current_row->>'name'),
    'from',case when action_name='status_changed' then before_status end,
    'to',case when action_name='status_changed' then after_status end,
    'decision',current_row->>'decision','task_id',current_row->>'task_id','content_id',current_row->>'content_id',
    'user_id',case when tg_table_name='task_assignees' then current_row->>'user_id' end));
  insert into public.activity_logs(workspace_id,actor_id,action,entity_type,entity_id,details)
    values(new.workspace_id,auth.uid(),action_name,tg_table_name,new.id,detail);
  return new;
end
$$;

alter table public.notifications add column target_id uuid;
create table public.notification_preferences (
  workspace_id uuid not null,
  user_id uuid not null,
  disabled text[] not null default '{}',
  primary key(workspace_id,user_id),
  foreign key(workspace_id,user_id) references public.workspace_members(workspace_id,user_id),
  check (disabled <@ array['task_assignment','approval_request','approval_decision','revision_request','deadline',
    'overdue_task','meeting_reminder','mention','campaign_deadline']::text[])
);
alter table public.notification_preferences enable row level security;
revoke all on public.notification_preferences from public,anon,authenticated;
grant select,insert,update on public.notification_preferences to authenticated;
create policy notification_preferences_own on public.notification_preferences for all to authenticated
  using (user_id=(select auth.uid()) and private.workspace_role(workspace_id) is not null)
  with check (user_id=(select auth.uid()) and private.workspace_role(workspace_id) is not null);

create function private.notification_allowed(tenant uuid,recipient uuid,event_kind text) returns boolean
language sql stable set search_path='' as $$
  select exists(select 1 from public.workspace_members m where m.workspace_id=tenant and m.user_id=recipient and m.status='active')
    and not exists(select 1 from public.notification_preferences p where p.workspace_id=tenant and p.user_id=recipient
      and event_kind=any(p.disabled))
$$;

create function private.notify_member(tenant uuid,recipient uuid,event_kind text,body text,route text,record_id uuid,dedup text)
returns void language sql set search_path='' as $$
  insert into public.notifications(workspace_id,recipient_id,kind,message,target_path,target_id,event_key)
  select tenant,recipient,event_kind,body,route,record_id,dedup
  where private.notification_allowed(tenant,recipient,event_kind)
  on conflict(workspace_id,recipient_id,event_key) do nothing
$$;

create function private.notify_task_assignment() returns trigger
language plpgsql security definer set search_path='' as $$
declare task_title text;
begin
  if new.deleted_at is null and (tg_op='INSERT' or old.deleted_at is not null) then
    select t.title into task_title from public.tasks t where t.workspace_id=new.workspace_id and t.id=new.task_id and t.deleted_at is null;
    if found then perform private.notify_member(new.workspace_id,new.user_id,'task_assignment','Assigned to '||task_title,
      '/kanban',new.task_id,'assign:'||new.id||':'||txid_current()::text); end if;
  end if;
  return new;
end
$$;
create trigger notify_task_assignment after insert or update of deleted_at on public.task_assignees
  for each row execute function private.notify_task_assignment();

create function private.invalidate_social_review() returns trigger
language plpgsql set search_path='' as $$
begin
  if old.kind='social' and old.status='approved' and new.status='approved' and old.social_stage='review' and new.social_stage='review'
    and (new.title,new.brief,new.social_details,new.reviewer_id) is distinct from (old.title,old.brief,old.social_details,old.reviewer_id) then
    new.status:='in_review';
  end if;
  return new;
end
$$;
create trigger invalidate_social_review before update on public.contents
  for each row execute function private.invalidate_social_review();

create function private.notify_approval_request() returns trigger
language plpgsql security definer set search_path='' as $$
declare recipient uuid; eligible_reviewer uuid;
begin
  if new.status='in_review' and new.deleted_at is null and
    (tg_op='INSERT' or old.status is distinct from new.status or old.reviewer_id is distinct from new.reviewer_id) then
    select m.user_id into eligible_reviewer from public.workspace_members m
    where m.workspace_id=new.workspace_id and m.user_id=new.reviewer_id and m.status='active'
      and m.role_code<>'viewer' and (new.kind='seo' or m.role_code<>'team_member');
    for recipient in select m.user_id from public.workspace_members m where m.workspace_id=new.workspace_id and m.status='active'
      and (m.user_id=eligible_reviewer or eligible_reviewer is null and m.role_code in ('super_admin','marketing_manager','digital_marketing_lead'))
    loop
      perform private.notify_member(new.workspace_id,recipient,'approval_request','Review requested for '||new.title,
        '/approvals',new.id,'review:'||new.id||':'||txid_current()::text);
    end loop;
  end if;
  return new;
end
$$;
create trigger notify_approval_request after insert or update on public.contents
  for each row execute function private.notify_approval_request();

create function private.notify_approval_decision() returns trigger
language plpgsql security definer set search_path='' as $$
declare c public.contents%rowtype; article uuid; recipient uuid; path text; target uuid; event_kind text; prefix text;
begin
  select * into c from public.contents where workspace_id=new.workspace_id and id=new.content_id and deleted_at is null;
  if not found then return new; end if;
  if c.kind='seo' then
    select id into article from public.seo_articles a where a.workspace_id=c.workspace_id and a.content_id=c.id and a.deleted_at is null;
  end if;
  path:= case when article is not null then '/content-plan/seo' else '/content-plan/social-media' end;
  target:=coalesce(article,c.id);
  event_kind:=case when new.decision='changes_requested' then 'revision_request' else 'approval_decision' end;
  prefix:=case new.decision when 'approved' then 'Approved: ' when 'rejected' then 'Rejected: ' else 'Revisions requested: ' end;
  for recipient in select distinct unnest(array_remove(array[c.owner_id,c.writer_id,c.editor_id,c.designer_id],null))
  loop
    perform private.notify_member(c.workspace_id,recipient,event_kind,prefix||c.title,path,target,'decision:'||new.id);
  end loop;
  return new;
end
$$;
create trigger notify_approval_decision after insert on public.content_approvals
  for each row execute function private.notify_approval_decision();

create function private.record_seo_review() returns trigger
language plpgsql security definer set search_path='' as $$
declare outcome text:=case new.stage when 'approved' then 'approved' when 'revision' then 'changes_requested' end;
begin
  if old.stage='seo_review' and outcome is not null and auth.uid() is not null and not exists(
    select 1 from public.content_approvals a where a.workspace_id=new.workspace_id and a.content_id=new.content_id
      and a.reviewer_id=auth.uid() and a.created_at=now() and a.deleted_at is null
      and (a.decision=outcome or a.decision='rejected' and outcome='changes_requested')
  ) then
    insert into public.content_approvals(workspace_id,content_id,reviewer_id,decision,feedback)
      values(new.workspace_id,new.content_id,auth.uid(),outcome,'');
  end if;
  return new;
end
$$;
create trigger record_seo_review after update of stage on public.seo_articles
  for each row execute function private.record_seo_review();

create function private.notify_comment_mentions() returns trigger
language plpgsql security definer set search_path='' as $$
declare mentioned uuid; target uuid; path text; label text;
begin
  if new.task_id is not null then
    select t.id,t.title into target,label from public.tasks t where t.workspace_id=new.workspace_id and t.id=new.task_id and t.deleted_at is null;
    path:='/kanban';
  else
    select coalesce(a.id,c.id),c.title,case when a.id is not null then '/content-plan/seo' else '/content-plan/social-media' end
    into target,label,path from public.contents c left join public.seo_articles a
      on a.workspace_id=c.workspace_id and a.content_id=c.id and a.deleted_at is null
    where c.workspace_id=new.workspace_id and c.id=new.content_id and c.deleted_at is null;
  end if;
  if target is null then return new; end if;
  for mentioned in select distinct match[1]::uuid from regexp_matches(new.body,
    '@\{([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\}','gi') match
  loop
    if mentioned<>new.author_id and (new.task_id is null or exists (
      select 1 from public.workspace_members m join public.tasks t on t.workspace_id=m.workspace_id and t.id=new.task_id
      where m.workspace_id=new.workspace_id and m.user_id=mentioned and m.status='active' and t.deleted_at is null
        and (m.role_code in ('super_admin','marketing_manager','digital_marketing_lead','viewer') or mentioned in (t.reporter_id,t.reviewer_id)
          or exists(select 1 from public.task_assignees a where a.workspace_id=t.workspace_id and a.task_id=t.id and a.user_id=mentioned and a.deleted_at is null))
    )) then
      perform private.notify_member(new.workspace_id,mentioned,'mention','Mentioned in '||label,path,target,'mention:'||new.id);
    end if;
  end loop;
  return new;
end
$$;
create trigger notify_comment_mentions after insert or update of body on public.comments
  for each row execute function private.notify_comment_mentions();

create function private.enqueue_collaboration_reminders(reference_time timestamptz default now()) returns integer
language plpgsql security definer set search_path='' as $$
declare added integer;
begin
  with upcoming as (
    select t.workspace_id,a.user_id as recipient,
      case when t.due_at<reference_time then 'overdue_task' else 'deadline' end as kind,
      case when t.due_at<reference_time then 'Task overdue: ' else 'Task due soon: ' end||t.title as message,
      '/kanban' as path,t.id as item,
      'task-due:'||t.id||':'||extract(epoch from t.due_at)::text||
        case when t.due_at<reference_time then ':late' else ':soon' end as event_key
    from public.tasks t join public.task_assignees a on a.workspace_id=t.workspace_id and a.task_id=t.id and a.deleted_at is null
    where t.deleted_at is null and t.status<>'done' and t.due_at<=reference_time+interval '24 hours'
    union all
    select m.workspace_id,person.id,'meeting_reminder','Meeting soon: '||m.title,'/meetings',m.id,
      'meeting-reminder:'||m.id||':'||extract(epoch from m.starts_at)::text
    from public.meetings m cross join lateral (
      select m.organizer_id as id union select mp.user_id from public.meeting_participants mp
      where mp.workspace_id=m.workspace_id and mp.meeting_id=m.id and mp.deleted_at is null
    ) person
    where m.deleted_at is null and m.status='scheduled' and m.reminder_minutes>0 and m.starts_at>reference_time
      and m.starts_at<=reference_time+make_interval(mins=>m.reminder_minutes)
    union all
    select c.workspace_id,c.owner_id,'campaign_deadline','Campaign ends soon: '||c.name,'/campaigns',c.id,
      'campaign-end:'||c.id||':'||c.ends_on::text
    from public.campaigns c where c.deleted_at is null and c.status='active'
      and c.ends_on between (reference_time at time zone 'Asia/Jakarta')::date and (reference_time at time zone 'Asia/Jakarta')::date+3
    union all
    select c.workspace_id,person.id,'deadline',due.label||': '||c.title,
      case when sa.id is null then '/content-plan/social-media' else '/content-plan/seo' end,coalesce(sa.id,c.id),
      'content-deadline:'||c.id||':'||due.label||':'||due.day
    from public.contents c left join public.seo_articles sa on sa.workspace_id=c.workspace_id and sa.content_id=c.id and sa.deleted_at is null
    cross join lateral (values ('Approval due',c.approval_deadline),('Production due',c.production_deadline)) due(label,day)
    cross join lateral (select distinct unnest(array_remove(array[c.owner_id,c.writer_id,c.reviewer_id],null)) as id) person
    where c.deleted_at is null and c.status<>'approved'
      and due.day between (reference_time at time zone 'Asia/Jakarta')::date and (reference_time at time zone 'Asia/Jakarta')::date+1
  )
  insert into public.notifications(workspace_id,recipient_id,kind,message,target_path,target_id,event_key)
    select u.workspace_id,u.recipient,u.kind,u.message,u.path,u.item,u.event_key
    from upcoming u join public.workspaces w on w.id=u.workspace_id and w.deleted_at is null
    where private.notification_allowed(u.workspace_id,u.recipient,u.kind)
    on conflict(workspace_id,recipient_id,event_key) do nothing;
  get diagnostics added=row_count;
  return added;
end
$$;

create function public.collaboration_reminders_enabled() returns boolean
language plpgsql stable security definer set search_path='' as $$
declare enabled boolean;
begin
  if auth.uid() is null or to_regclass('cron.job') is null then return false; end if;
  execute 'select exists(select 1 from cron.job where jobname=$1 and active)'
    into enabled using 'otomedia-collaboration-reminders';
  return enabled;
end
$$;

revoke all on function private.notification_allowed(uuid,uuid,text),private.notify_member(uuid,uuid,text,text,text,uuid,text),
  private.notify_task_assignment(),private.invalidate_social_review(),private.notify_approval_request(),
  private.notify_approval_decision(),private.record_seo_review(),private.notify_comment_mentions(),
  private.enqueue_collaboration_reminders(timestamptz),public.collaboration_reminders_enabled()
  from public,anon,authenticated;
grant execute on function public.collaboration_reminders_enabled() to authenticated;

do $$
begin
  if exists(select 1 from pg_available_extensions where name='pg_cron')
    and current_setting('shared_preload_libraries') ~ '(^|,[[:space:]]*)pg_cron([[:space:]]*,|$)'
    and current_database()=coalesce(nullif(current_setting('cron.database_name',true),''),'postgres') then
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule('otomedia-collaboration-reminders','* * * * *','select private.enqueue_collaboration_reminders()');
  else
    raise notice 'Scheduled collaboration reminders pending: pg_cron is not available for this database';
  end if;
exception when insufficient_privilege or object_not_in_prerequisite_state or feature_not_supported then
  raise notice 'Scheduled collaboration reminders pending: %',sqlerrm;
end
$$;

create function private.approval_assign(tenant uuid,item uuid,reviewer uuid,expected timestamptz)
returns void language plpgsql security definer set search_path='' as $$
declare assigned_role text;
begin
  if not private.can_manage(tenant) then raise exception 'Reviewer assignment requires a manager' using errcode='42501'; end if;
  if reviewer is not null then
    select role_code into assigned_role from public.workspace_members where workspace_id=tenant and user_id=reviewer and status='active';
    if assigned_role is null or assigned_role='viewer' then raise exception 'Select an active reviewer' using errcode='22023'; end if;
  end if;
  perform 1 from public.seo_articles where workspace_id=tenant and content_id=item and deleted_at is null for update;
  update public.contents set reviewer_id=reviewer where workspace_id=tenant and id=item and deleted_at is null
    and status='in_review' and updated_at=expected and (kind='seo' or assigned_role is distinct from 'team_member');
  if not found then raise exception 'The review changed or the reviewer role is unavailable' using errcode='40001'; end if;
  update public.seo_articles set updated_at=now() where workspace_id=tenant and content_id=item and deleted_at is null;
end
$$;
create function public.approval_assign(tenant uuid,item uuid,reviewer uuid,expected timestamptz) returns void
language sql security invoker set search_path='' as $$ select private.approval_assign(tenant,item,reviewer,expected) $$;
revoke all on function private.approval_assign(uuid,uuid,uuid,timestamptz),public.approval_assign(uuid,uuid,uuid,timestamptz)
  from public,anon,authenticated;
grant execute on function private.approval_assign(uuid,uuid,uuid,timestamptz),public.approval_assign(uuid,uuid,uuid,timestamptz)
  to authenticated;

create trigger marketing_event_activity after insert or update on public.marketing_events
  for each row execute function private.audit_record();
