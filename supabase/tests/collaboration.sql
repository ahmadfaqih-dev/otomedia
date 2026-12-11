-- Run against an isolated local Supabase database with the collaboration migration applied.
begin;
insert into auth.users(id,aud,role,email,email_confirmed_at) values
 ('7c000000-0000-0000-0000-000000000001','authenticated','authenticated','collab-admin@example.invalid',now()),
 ('7c000000-0000-0000-0000-000000000002','authenticated','authenticated','collab-reviewer@example.invalid',now()),
 ('7c000000-0000-0000-0000-000000000003','authenticated','authenticated','collab-member@example.invalid',now()),
 ('7c000000-0000-0000-0000-000000000004','authenticated','authenticated','collab-unassigned@example.invalid',now()),
 ('7c000000-0000-0000-0000-000000000005','authenticated','authenticated','collab-invite@example.invalid',now());
insert into public.workspaces(id,slug,name) values
 ('7c100000-0000-0000-0000-000000000001','collab-test','Collaboration Test'),
 ('7c100000-0000-0000-0000-000000000002','collab-private','Collaboration Private');
insert into public.workspace_members(workspace_id,user_id,role_code) values
 ('7c100000-0000-0000-0000-000000000001','7c000000-0000-0000-0000-000000000001','super_admin'),
 ('7c100000-0000-0000-0000-000000000001','7c000000-0000-0000-0000-000000000002','marketing_manager'),
 ('7c100000-0000-0000-0000-000000000001','7c000000-0000-0000-0000-000000000003','team_member'),
 ('7c100000-0000-0000-0000-000000000001','7c000000-0000-0000-0000-000000000004','team_member');
insert into public.campaigns(id,workspace_id,slug,name,owner_id,starts_on,ends_on,status) values
 ('7c200000-0000-0000-0000-000000000001','7c100000-0000-0000-0000-000000000001','collab-campaign','Collab Campaign',
  '7c000000-0000-0000-0000-000000000003','2031-01-01','2031-02-03','active');
insert into public.contents(id,workspace_id,owner_id,reviewer_id,title,kind,status,social_stage) values
 ('7c300000-0000-0000-0000-000000000001','7c100000-0000-0000-0000-000000000001','7c000000-0000-0000-0000-000000000003',
  '7c000000-0000-0000-0000-000000000002','Social review fixture','social','in_review','review'),
 ('7c300000-0000-0000-0000-000000000002','7c100000-0000-0000-0000-000000000001','7c000000-0000-0000-0000-000000000003',
  '7c000000-0000-0000-0000-000000000002','SEO review fixture','seo','in_review','review');
insert into public.seo_articles(id,workspace_id,content_id,slug,stage) values
 ('7c400000-0000-0000-0000-000000000001','7c100000-0000-0000-0000-000000000001','7c300000-0000-0000-0000-000000000002',
 'collaboration-seo','seo_review');
insert into public.tasks(id,workspace_id,title,due_at,status) values
 ('7c500000-0000-0000-0000-000000000001','7c100000-0000-0000-0000-000000000001','Upcoming test task','2031-02-02 09:00+07','todo'),
 ('7c500000-0000-0000-0000-000000000002','7c100000-0000-0000-0000-000000000001','Overdue test task','2031-02-01 08:00+07','in_progress'),
 ('7c500000-0000-0000-0000-000000000003','7c100000-0000-0000-0000-000000000001','Completed test task','2031-02-01 12:00+07','done');
insert into public.task_assignees(workspace_id,task_id,user_id)
select workspace_id,id,'7c000000-0000-0000-0000-000000000003' from public.tasks
where workspace_id='7c100000-0000-0000-0000-000000000001';
insert into public.meetings(id,workspace_id,organizer_id,title,starts_at,ends_at,reminder_minutes)
values('7c600000-0000-0000-0000-000000000001','7c100000-0000-0000-0000-000000000001',
  '7c000000-0000-0000-0000-000000000003','Reminder fixture','2031-02-01 09:10+07','2031-02-01 09:40+07',30);

set local role authenticated;
set local request.jwt.claim.sub='7c000000-0000-0000-0000-000000000001';
do $$
declare
  tenant constant uuid:='7c100000-0000-0000-0000-000000000001';
  other constant uuid:='7c100000-0000-0000-0000-000000000002';
  administrator constant uuid:='7c000000-0000-0000-0000-000000000001';
  reviewer constant uuid:='7c000000-0000-0000-0000-000000000002';
  member constant uuid:='7c000000-0000-0000-0000-000000000003';
  unassigned constant uuid:='7c000000-0000-0000-0000-000000000004';
  invited constant uuid:='7c000000-0000-0000-0000-000000000005';
  task constant uuid:='7c500000-0000-0000-0000-000000000001';
  social constant uuid:='7c300000-0000-0000-0000-000000000001';
  seo constant uuid:='7c300000-0000-0000-0000-000000000002';
  stamp timestamptz;
  config_id uuid;
begin
  if not public.invite_workspace_member(tenant,'collab-invite@example.invalid','viewer',null) then
    raise exception 'Existing account invitation failed';
  end if;
  if not exists(select 1 from public.team_directory(tenant) r where r.user_id=invited and status='invited') then
    raise exception 'Invitation not retained';
  end if;
  begin
    perform public.set_workspace_member(tenant,administrator,'viewer',null,'active');
    raise exception 'Last administrator removed';
  exception when check_violation then null;
  end;
  config_id:=public.catalog_write(tenant,'platform',null,'save','{"label":"Synthetic platform"}');
  perform public.catalog_write(tenant,'platform',config_id,'save','{"label":"Renamed platform"}');
  if not exists(select 1 from public.platforms where id=config_id and label='Renamed platform') then raise exception 'Platform update missing'; end if;
  perform public.catalog_write(tenant,'platform',config_id,'archive','{}');
  if not exists(select 1 from public.activity_logs where entity_id=config_id and action='archive') then raise exception 'Archive audit missing'; end if;
  config_id:=public.catalog_write(tenant,'pillar',null,'save','{"label":"Synthetic pillar","description":"For testing"}');
  if not exists(select 1 from public.content_pillars where id=config_id) then raise exception 'Pillar missing'; end if;
  config_id:=public.catalog_write(tenant,'target',null,'save',
    '{"campaign_id":"7c200000-0000-0000-0000-000000000001","month_start":"2031-02-01","metric_code":"social_posts","target_value":12}');
  if not exists(select 1 from public.marketing_targets where id=config_id and target_value=12) then raise exception 'Target missing'; end if;
  if exists(select 1 from public.team_directory(other)) then raise exception 'Foreign directory visible'; end if;
  if not exists(select 1 from public.team_directory(tenant) r where r.user_id=member and assigned=3
    and active=2 and completed=1 and on_time=1 and completed_with_deadline=1) then raise exception 'Team workload totals incorrect'; end if;

  select updated_at into stamp from public.contents where id=social;
  begin
    perform public.approval_decide(tenant,social,'approved','Unauthorized override',stamp);
    raise exception 'Other manager bypassed social reviewer';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub',reviewer::text,true);
  if not exists(select 1 from public.notifications where kind='approval_request'
    and target_path='/approvals' and target_id=social) then raise exception 'Review request notification missing'; end if;
  perform public.approval_decide(tenant,social,'approved','Approve the brief',stamp);
  select updated_at into stamp from public.contents where id=seo;
  perform public.approval_decide(tenant,seo,'rejected','Correct the source claims',stamp);
  if (select stage from public.seo_articles where content_id=seo)<>'revision' or
    exists(select 1 from public.content_publications where content_id in (social,seo)) then
    raise exception 'Review altered publishing or missed editorial revision state';
  end if;
  if (select count(*) from public.content_approvals where content_id=seo)<>1 then raise exception 'Approval history duplicated'; end if;
  insert into public.comments(workspace_id,task_id,author_id,body) values
    (tenant,task,reviewer,'Please check @{'||member||'} and @{'||unassigned||'}');
  perform set_config('request.jwt.claim.sub',unassigned::text,true);
  if exists(select 1 from public.notifications where kind='mention' and target_id=task) then
    raise exception 'A mention disclosed an inaccessible task';
  end if;
  perform set_config('request.jwt.claim.sub',member::text,true);
  if exists(select 1 from public.team_directory(tenant) where user_id<>member and email is not null) then raise exception 'Private email exposed'; end if;
  if (select count(*) from public.notifications where kind='approval_decision'
     and target_path in ('/content-plan/social-media','/content-plan/seo'))<>2
    or not exists(select 1 from public.notifications where kind='mention' and target_path='/kanban' and target_id=task)
    or not exists(select 1 from public.notifications where kind='task_assignment' and target_id=task) then
    raise exception 'Decision, mention, or assignment notification missing';
  end if;
  begin
    perform public.set_workspace_member(tenant,member,'super_admin',null,'active');
    raise exception 'Privilege escalation allowed';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.invite_workspace_member(tenant,'collab-invite@example.invalid','super_admin',null);
    raise exception 'Non-admin invited a member';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.activity_logs set action='tampered' where workspace_id=tenant;
    raise exception 'Activity log write available to user';
  exception when insufficient_privilege then null;
  end;
  insert into public.notification_preferences(workspace_id,user_id,disabled) values(tenant,member,array['campaign_deadline']);
  update public.notifications set read_at=now() where recipient_id=member and kind='task_assignment';
  if exists(select 1 from public.notifications where recipient_id<>member) then raise exception 'Other inbox visible'; end if;
  perform set_config('request.jwt.claim.sub',invited::text,true);
  perform public.accept_workspace_invitations();
  if not exists(select 1 from public.workspace_members where workspace_id=tenant and user_id=invited and status='active') then
    raise exception 'Verified invited account could not accept';
  end if;
end
$$;
reset role;
reset request.jwt.claim.sub;
select private.enqueue_collaboration_reminders('2031-02-01 09:00+07');
select private.enqueue_collaboration_reminders('2031-02-01 09:00+07');
do $$
declare tenant constant uuid:='7c100000-0000-0000-0000-000000000001';
begin
  if (select count(*) from public.notifications where workspace_id=tenant and kind in ('deadline','overdue_task','meeting_reminder'))<>3
    or exists(select 1 from public.notifications where workspace_id=tenant and kind='campaign_deadline') then
    raise exception 'Scheduled notification categories, deduplication or preferences incorrect';
  end if;
end $$;
rollback;
