-- Run with an owner connection against a disposable database with both migrations applied.
begin;
insert into auth.users(id,aud,role,email) values
 ('e0000000-0000-0000-0000-000000000001','authenticated','authenticated','phase3-admin@example.invalid'),
 ('e0000000-0000-0000-0000-000000000002','authenticated','authenticated','phase3-member@example.invalid'),
 ('e0000000-0000-0000-0000-000000000003','authenticated','authenticated','phase3-viewer@example.invalid'),
 ('e0000000-0000-0000-0000-000000000004','authenticated','authenticated','phase3-manager@example.invalid'),
 ('e0000000-0000-0000-0000-000000000005','authenticated','authenticated','phase3-lead@example.invalid');

insert into public.workspaces(id,slug,name) values
 ('e1000000-0000-0000-0000-000000000001','test-alpha','Test Alpha'),
 ('e1000000-0000-0000-0000-000000000002','test-beta','Test Beta');

insert into public.workspace_members(workspace_id,user_id,role_code) values
 ('e1000000-0000-0000-0000-000000000001','e0000000-0000-0000-0000-000000000001','super_admin'),
 ('e1000000-0000-0000-0000-000000000001','e0000000-0000-0000-0000-000000000002','team_member'),
 ('e1000000-0000-0000-0000-000000000001','e0000000-0000-0000-0000-000000000003','viewer'),
 ('e1000000-0000-0000-0000-000000000001','e0000000-0000-0000-0000-000000000004','marketing_manager'),
 ('e1000000-0000-0000-0000-000000000001','e0000000-0000-0000-0000-000000000005','digital_marketing_lead'),
 ('e1000000-0000-0000-0000-000000000002','e0000000-0000-0000-0000-000000000001','super_admin');

insert into public.contents(id,workspace_id,owner_id,title,kind) values
 ('e2000000-0000-0000-0000-000000000001','e1000000-0000-0000-0000-000000000001','e0000000-0000-0000-0000-000000000002','Phase 3 test draft','seo'),
 ('e2000000-0000-0000-0000-000000000002','e1000000-0000-0000-0000-000000000002','e0000000-0000-0000-0000-000000000001','Other workspace','social');

insert into public.tasks(id,workspace_id,title) values
 ('e3000000-0000-0000-0000-000000000001','e1000000-0000-0000-0000-000000000001','Assigned task'),
 ('e3000000-0000-0000-0000-000000000002','e1000000-0000-0000-0000-000000000001','Unassigned task');

insert into public.task_assignees(workspace_id,task_id,user_id) values
 ('e1000000-0000-0000-0000-000000000001','e3000000-0000-0000-0000-000000000001','e0000000-0000-0000-0000-000000000002');

insert into public.attachments(id,workspace_id,task_id,uploader_id,object_path,file_name,mime_type,byte_size) values
 ('e4000000-0000-0000-0000-000000000001','e1000000-0000-0000-0000-000000000001','e3000000-0000-0000-0000-000000000001',
  'e0000000-0000-0000-0000-000000000001','e1000000-0000-0000-0000-000000000001/e4000000-0000-0000-0000-000000000001',
  'assigned.pdf','application/pdf',100),
 ('e4000000-0000-0000-0000-000000000002','e1000000-0000-0000-0000-000000000001','e3000000-0000-0000-0000-000000000002',
  'e0000000-0000-0000-0000-000000000001','e1000000-0000-0000-0000-000000000001/e4000000-0000-0000-0000-000000000002',
  'unassigned.pdf','application/pdf',100);
insert into storage.objects(bucket_id,name)
select 'workspace-assets',object_path from public.attachments where id::text like 'e4000000-%';

do $$
begin
  if not exists (select 1 from storage.buckets where id='workspace-assets' and not public) then
    raise exception 'Workspace assets bucket is not private';
  end if;
  if (select count(*) from public.profiles where user_id::text like 'e0000000-%') <> 5 then
    raise exception 'Profile trigger did not create all profiles';
  end if;
  begin
    insert into public.tasks(workspace_id,content_id,title) values
      ('e1000000-0000-0000-0000-000000000001','e2000000-0000-0000-0000-000000000002','Invalid relationship');
    raise exception 'Cross-workspace FK allowed';
  exception when foreign_key_violation then null;
  end;
end
$$;

set local role anon;
do $$
begin
  begin
    perform id from public.contents;
    raise exception 'Anonymous SELECT allowed';
  exception when insufficient_privilege then null;
  end;
end
$$;
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','e0000000-0000-0000-0000-000000000002',true);
do $$
begin
  if (select count(*) from public.contents) <> 1 or (select count(*) from public.tasks) <> 1 then
    raise exception 'Unexpected member content or task visibility';
  end if;
  if (select count(*) from storage.objects where bucket_id='workspace-assets' and name like 'e1000000-%') <> 1 then
    raise exception 'Task attachment visibility is not scoped to the assigned task';
  end if;
  begin
    insert into storage.objects(bucket_id,name) values ('workspace-assets','forbidden');
    raise exception 'Authenticated user uploaded directly to the workspace bucket';
  exception when insufficient_privilege then null;
  end;
  update public.profiles set display_name='Verified member' where user_id=auth.uid();
  if not found then raise exception 'Self profile edit denied'; end if;
  update public.contents set title='Updated draft' where id='e2000000-0000-0000-0000-000000000001';
  if not found then raise exception 'Owned draft edit denied'; end if;
  update public.tasks set status='done' where id='e3000000-0000-0000-0000-000000000001';
  if not found or not exists (select 1 from public.tasks where completed_at is not null and version=2) then
    raise exception 'Assigned task update or audit fields failed';
  end if;
  update public.tasks set status='done' where id='e3000000-0000-0000-0000-000000000002';
  if found then raise exception 'Unassigned task updated'; end if;
  begin
    perform public.set_workspace_member('e1000000-0000-0000-0000-000000000001',auth.uid(),'super_admin',null,'active');
    raise exception 'Member escalated permissions';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.contents set status='approved';
    raise exception 'Direct approval bypassed the workflow';
  exception when insufficient_privilege then null;
  end;
  perform public.submit_content('e1000000-0000-0000-0000-000000000001','e2000000-0000-0000-0000-000000000001');
  begin
    perform public.review_content('e1000000-0000-0000-0000-000000000001','e2000000-0000-0000-0000-000000000001','approved');
    raise exception 'Member bypassed review permission';
  exception when insufficient_privilege then null;
  end;
end
$$;

select set_config('request.jwt.claim.sub','e0000000-0000-0000-0000-000000000003',true);
do $$
begin
  if (select count(*) from public.tasks) <> 2 then raise exception 'Viewer cannot read workspace tasks'; end if;
  update public.tasks set status='done';
  if found then raise exception 'Viewer wrote a task'; end if;
  begin
    insert into public.contents(workspace_id,owner_id,title,kind)
      values ('e1000000-0000-0000-0000-000000000001',auth.uid(),'Viewer attempt','social');
    raise exception 'Viewer created content';
  exception when insufficient_privilege then null;
  end;
end
$$;

select set_config('request.jwt.claim.sub','e0000000-0000-0000-0000-000000000004',true);
do $$
begin
  perform public.review_content('e1000000-0000-0000-0000-000000000001','e2000000-0000-0000-0000-000000000001','approved');
  if (select count(*) from public.content_approvals) <> 1 or not exists (
    select 1 from public.activity_logs where entity_type='content_approvals'
  ) then raise exception 'Review or audit event missing'; end if;
  begin
    perform public.set_workspace_member('e1000000-0000-0000-0000-000000000001',auth.uid(),'super_admin',null,'active');
    raise exception 'Manager escalated permissions';
  exception when insufficient_privilege then null;
  end;
end
$$;

select set_config('request.jwt.claim.sub','e0000000-0000-0000-0000-000000000005',true);
do $$
begin
  if (select count(*) from public.tasks) <> 2 then raise exception 'Lead cannot see manager-level tasks'; end if;
  update public.tasks set status='review' where id='e3000000-0000-0000-0000-000000000002';
  if not found then raise exception 'Lead cannot edit manager-level tasks'; end if;
end
$$;

select set_config('request.jwt.claim.sub','e0000000-0000-0000-0000-000000000001',true);
do $$
begin
  perform public.set_workspace_member('e1000000-0000-0000-0000-000000000001',
    'e0000000-0000-0000-0000-000000000003','viewer','SEO Specialist','revoked');
  begin
    perform public.set_workspace_member('e1000000-0000-0000-0000-000000000001',auth.uid(),'viewer',null,'active');
    raise exception 'Last Super Admin could be removed';
  exception when check_violation then null;
  end;
end
$$;

select set_config('request.jwt.claim.sub','e0000000-0000-0000-0000-000000000003',true);
do $$
begin
  if exists (select 1 from public.contents) or exists (select 1 from public.workspaces) then
    raise exception 'Revoked viewer retains workspace access';
  end if;
end
$$;
reset role;
rollback;
