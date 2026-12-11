-- Execute against local Supabase after applying the calendar migration.
begin;
insert into auth.users(id,aud,role,email) values
 ('7b000000-0000-0000-0000-000000000001','authenticated','authenticated','calendar-manager@example.invalid'),
 ('7b000000-0000-0000-0000-000000000002','authenticated','authenticated','calendar-member@example.invalid'),
 ('7b000000-0000-0000-0000-000000000003','authenticated','authenticated','calendar-viewer@example.invalid');
insert into public.workspaces(id,slug,name) values
 ('7b100000-0000-0000-0000-000000000001','calendar-test','Calendar Test'),
 ('7b100000-0000-0000-0000-000000000002','calendar-private','Calendar Private');
insert into public.workspace_members(workspace_id,user_id,role_code) values
 ('7b100000-0000-0000-0000-000000000001','7b000000-0000-0000-0000-000000000001','marketing_manager'),
 ('7b100000-0000-0000-0000-000000000001','7b000000-0000-0000-0000-000000000002','team_member'),
 ('7b100000-0000-0000-0000-000000000001','7b000000-0000-0000-0000-000000000003','viewer');
insert into public.campaigns(id,workspace_id,slug,name,owner_id,starts_on,ends_on,status) values
 ('7b200000-0000-0000-0000-000000000001','7b100000-0000-0000-0000-000000000001','cal-campaign','Calendar campaign',
  '7b000000-0000-0000-0000-000000000001','2030-01-03','2030-01-26','active');
insert into public.contents(id,workspace_id,owner_id,title,kind,status,social_stage,production_deadline) values
 ('7b300000-0000-0000-0000-000000000001','7b100000-0000-0000-0000-000000000001','7b000000-0000-0000-0000-000000000001',
  'Social calendar fixture','social','approved','scheduled','2030-01-04'),
 ('7b300000-0000-0000-0000-000000000002','7b100000-0000-0000-0000-000000000001','7b000000-0000-0000-0000-000000000001',
  'Website calendar fixture','seo','approved','scheduled','2030-01-05');
insert into public.seo_articles(id,workspace_id,content_id,slug,stage) values
 ('7b400000-0000-0000-0000-000000000001','7b100000-0000-0000-0000-000000000001','7b300000-0000-0000-0000-000000000002',
  'marketing-calendar-seo','scheduled');
insert into public.campaign_contents(workspace_id,campaign_id,content_id)
values('7b100000-0000-0000-0000-000000000001','7b200000-0000-0000-0000-000000000001','7b300000-0000-0000-0000-000000000001');
insert into public.platforms(workspace_id,code,label)
values('7b100000-0000-0000-0000-000000000001','website','Website') on conflict do nothing;
insert into public.content_publications(id,workspace_id,content_id,platform_id,scheduled_at,status)
select '7b500000-0000-0000-0000-000000000001'::uuid,workspace_id,'7b300000-0000-0000-0000-000000000001'::uuid,id,'2030-01-07 09:00+07'::timestamptz,'scheduled'
from public.platforms where workspace_id='7b100000-0000-0000-0000-000000000001' and code='facebook' and deleted_at is null
union all
select '7b500000-0000-0000-0000-000000000002'::uuid,workspace_id,'7b300000-0000-0000-0000-000000000002'::uuid,id,'2030-01-08 13:30+07'::timestamptz,'scheduled'
from public.platforms where workspace_id='7b100000-0000-0000-0000-000000000001' and code='website' and deleted_at is null;
insert into public.tasks(id,workspace_id,title,due_at) values
 ('7b600000-0000-0000-0000-000000000001','7b100000-0000-0000-0000-000000000001','Assigned calendar task','2030-01-09 23:59:59.999+07'),
 ('7b600000-0000-0000-0000-000000000002','7b100000-0000-0000-0000-000000000001','Unassigned calendar task','2030-01-10 14:30+07');
insert into public.task_assignees(workspace_id,task_id,user_id)
values('7b100000-0000-0000-0000-000000000001','7b600000-0000-0000-0000-000000000001','7b000000-0000-0000-0000-000000000002');

set local role authenticated;
set local request.jwt.claim.sub='7b000000-0000-0000-0000-000000000001';
do $$
declare
  tenant constant uuid := '7b100000-0000-0000-0000-000000000001';
  other constant uuid := '7b100000-0000-0000-0000-000000000002';
  actor constant uuid := '7b000000-0000-0000-0000-000000000001';
  participant constant uuid := '7b000000-0000-0000-0000-000000000002';
  viewer constant uuid := '7b000000-0000-0000-0000-000000000003';
  campaign constant uuid := '7b200000-0000-0000-0000-000000000001';
  social constant uuid := '7b300000-0000-0000-0000-000000000001';
  task_id constant uuid := '7b600000-0000-0000-0000-000000000001';
  payload jsonb;
  action_id uuid;
  first_meeting uuid;
  reminder_id uuid;
  event_id uuid;
  generated uuid;
  saved_at timestamptz;
  actual_days date[];
  source_row record;
begin
  payload := jsonb_build_object('request_id',gen_random_uuid(),'organizer_id',actor,'campaign_id',campaign,
    'participants',jsonb_build_array(participant),'title','Recurring review','category','review','status','scheduled',
    'starts_at','2030-01-31 09:00+07','ends_at','2030-01-31 10:00+07','recurrence','monthly','occurrences',3,
    'reminder_minutes',30,'supporting_documents',jsonb_build_array('https://example.invalid/brief'),'notes','Minutes');
  first_meeting:=public.meeting_write(tenant,null,'save',payload);
  if first_meeting is distinct from public.meeting_write(tenant,null,'save',payload) then raise exception 'Meeting retry duplicated'; end if;
  select array_agg((m.starts_at at time zone 'Asia/Jakarta')::date order by occurrence_index)
    into actual_days from public.meetings m where m.workspace_id=tenant and m.series_id=(payload->>'request_id')::uuid;
  if actual_days is distinct from array['2030-01-31'::date,'2030-02-28','2030-03-31'] then raise exception 'Monthly recurrence dates are wrong'; end if;
  if (select count(*) from public.meeting_participants where workspace_id=tenant and user_id=participant)<>3 then
    raise exception 'Recurring participants were not persisted';
  end if;
  reminder_id:=public.meeting_write(tenant,null,'save',payload || jsonb_build_object('request_id',gen_random_uuid(),
    'recurrence',null,'occurrences',1,'title','Reminder test','starts_at',now()+interval '5 minutes','ends_at',now()+interval '35 minutes'));
  if not exists(select 1 from public.meeting_reminders(tenant) where id=reminder_id) then raise exception 'Upcoming reminder missing'; end if;

  perform public.task_write(tenant,'meeting_item',null,jsonb_build_object('source',first_meeting,'title','Send minutes',
    'assignee_id',participant,'due_on','2030-01-31'));
  select a.id into strict action_id from public.meeting_action_items a where a.meeting_id=first_meeting;
  generated:=(public.task_write(tenant,'meeting',null,jsonb_build_object('source',action_id))->>'id')::uuid;
  if generated is null or generated is distinct from (public.task_write(tenant,'meeting',null,jsonb_build_object('source',action_id))->>'id')::uuid then
    raise exception 'Action item conversion was not idempotent';
  end if;

  perform public.calendar_write(tenant,social,'approval','{"day":"2030-01-06"}');
  payload:=jsonb_build_object('request_id',gen_random_uuid(),'title','Marketing fixture','description','Event details',
    'starts_at','2030-01-11 10:00+07','ends_at','2030-01-11 12:00+07','owner_id',participant,'campaign_id',campaign);
  event_id:=public.calendar_write(tenant,null,'create',payload);
  if event_id is distinct from public.calendar_write(tenant,null,'create',payload) then raise exception 'Quick event retry duplicated'; end if;
  if (select count(distinct kind) from public.marketing_calendar(tenant,'2030-01-01 00:00+07','2030-02-01 00:00+07'))<>9 then
    raise exception 'Calendar did not return every requested source type';
  end if;
  if (select count(*) from public.marketing_calendar(tenant,'2030-01-01 00:00+07','2030-02-01 00:00+07','social',campaign,null))<>1
    or (select count(*) from public.marketing_calendar(tenant,'2030-01-01 00:00+07','2030-02-01 00:00+07','meeting',campaign,participant))<>1
    or exists(select 1 from public.marketing_calendar(other,'2030-01-01 00:00+07','2030-02-01 00:00+07')) then
    raise exception 'Category, campaign, team member or tenancy filter is incorrect';
  end if;

  for source_row in select * from public.marketing_calendar(tenant,'2030-01-01 00:00+07','2030-02-01 00:00+07')
      where kind in ('social','website','meeting','production','approval','marketing','campaign_start')
  loop
    perform public.calendar_write(tenant,source_row.id,'move',jsonb_build_object(
      'kind',source_row.kind,'day','2030-01-20','version',source_row.version));
  end loop;
  if (select scheduled_at from public.content_publications where id='7b500000-0000-0000-0000-000000000001')
      is distinct from '2030-01-20 09:00+07'::timestamptz
    or (select scheduled_at from public.content_publications where id='7b500000-0000-0000-0000-000000000002')
      is distinct from '2030-01-20 13:30+07'::timestamptz then raise exception 'Publication times were not moved at their source'; end if;
  if (select ends_at-starts_at from public.meetings where id=first_meeting) is distinct from interval '1 hour'
    or (select starts_at from public.meetings where id=first_meeting) is distinct from '2030-01-20 09:00+07'::timestamptz then
    raise exception 'Meeting move lost local time or duration';
  end if;
  if not exists(select 1 from public.meeting_history(tenant,first_meeting) where action='meeting_rescheduled') then
    raise exception 'Reschedule missing from meeting history';
  end if;
  if (select approval_deadline from public.contents where id=social) is distinct from '2030-01-20'::date
    or (select production_deadline from public.contents where id=social) is distinct from '2030-01-20'::date
    or (select starts_on from public.campaigns where id=campaign) is distinct from '2030-01-20'::date
    or (select starts_at from public.marketing_events where id=event_id) is distinct from '2030-01-20 10:00+07'::timestamptz then
    raise exception 'Calendar move did not reach its authoritative record';
  end if;
  begin
    perform public.calendar_write(tenant,event_id,'move','{"kind":"marketing","day":"2030-01-22","version":"2000-01-01T00:00:00Z"}');
    raise exception 'Stale calendar move accepted';
  exception when serialization_failure then null;
  end;

  perform set_config('request.jwt.claim.sub',participant::text,true);
  if not exists(select 1 from public.meeting_reminders(tenant) where id=reminder_id)
    or exists(select 1 from public.marketing_calendar(tenant,'2030-01-10 00:00+07','2030-01-11 00:00+07','task',null,null)) then
    raise exception 'Participant reminders or task visibility violated';
  end if;
  select updated_at into saved_at from public.tasks where id=task_id;
  perform public.calendar_write(tenant,task_id,'move',jsonb_build_object('kind','task','day','2030-01-13','version',saved_at));
  if (select due_at from public.tasks where id=task_id) is distinct from '2030-01-13 23:59:59.999+07'::timestamptz then
    raise exception 'Task deadline did not preserve time of day';
  end if;
  begin
    perform public.calendar_write(tenant,event_id,'move',jsonb_build_object('kind','marketing','day','2030-01-23','version',saved_at));
    raise exception 'Team member moved marketing event';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claim.sub',viewer::text,true);
  if exists(select 1 from public.meeting_reminders(tenant)) then raise exception 'Reminder leaked to uninvited viewer'; end if;
  begin
    perform public.meeting_write(tenant,null,'save',payload);
    raise exception 'Viewer can create meetings';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub',actor::text,true);
  select updated_at into saved_at from public.meetings where id=first_meeting;
  perform public.meeting_write(tenant,first_meeting,'cancel',jsonb_build_object('version',saved_at));
  if exists(select 1 from public.marketing_calendar(tenant,'2030-01-01 00:00+07','2030-02-01 00:00+07') where id=first_meeting) then
    raise exception 'Cancelled meeting remains on calendar';
  end if;
  begin
    perform public.task_write(tenant,'meeting_item',null,jsonb_build_object('source',first_meeting,'title','Invalid item',
      'assignee_id',participant,'due_on','2030-01-31'));
    raise exception 'Cancelled meeting accepted new action item';
  exception when invalid_parameter_value then null;
  end;
end $$;
rollback;
