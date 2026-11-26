-- Deny direct writes by default. Grant only operations needed by Phase 3 and the scoped workflows below.
grant usage on schema private to authenticated;
create function private.workspace_role(target uuid) returns text
language sql stable security definer set search_path = ''
as $$
  select m.role_code from public.workspace_members m
  join public.workspaces w on w.id=m.workspace_id
  where m.workspace_id=target and m.user_id=(select auth.uid())
    and m.status='active' and w.deleted_at is null
$$;

create function private.can_manage(target uuid) returns boolean
language sql stable security definer set search_path = ''
as $$ select coalesce(private.workspace_role(target) in ('super_admin','marketing_manager','digital_marketing_lead'),false) $$;

create function private.can_edit(target uuid) returns boolean
language sql stable security definer set search_path = ''
as $$ select coalesce(private.workspace_role(target) <> 'viewer',false) $$;

create function private.can_read_task(tenant uuid, task uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.tasks t where t.workspace_id=tenant and t.id=task and t.deleted_at is null
      and (private.can_manage(tenant) or private.workspace_role(tenant)='viewer' or
        (private.workspace_role(tenant)='team_member' and exists (
          select 1 from public.task_assignees a where a.workspace_id=tenant and a.task_id=task
            and a.user_id=(select auth.uid()) and a.deleted_at is null
        )))
  )
$$;

create function private.can_read_content(tenant uuid, content uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.workspace_role(tenant) is not null and exists (
    select 1 from public.contents c where c.workspace_id=tenant and c.id=content and c.deleted_at is null
  )
$$;

create function private.can_edit_content(tenant uuid, content uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.can_read_content(tenant,content) and (private.can_manage(tenant) or
    (private.can_edit(tenant) and exists (
      select 1 from public.contents c where c.workspace_id=tenant and c.id=content
        and c.owner_id=(select auth.uid()) and c.status in ('draft','changes_requested')
    )))
$$;

create function private.create_profile() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles(user_id) values(new.id) on conflict do nothing;
  return new;
end
$$;
create trigger otomedia_profile_for_auth_user after insert on auth.users
for each row execute function private.create_profile();
insert into public.profiles(user_id) select id from auth.users on conflict do nothing;

create function private.stamp_record() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op='INSERT' then
    new.created_at := now();
    new.created_by := auth.uid();
  end if;
  new.updated_at := now();
  new.updated_by := auth.uid();
  if tg_op='UPDATE' and new.deleted_at is distinct from old.deleted_at then
    new.deleted_by := case when new.deleted_at is not null then auth.uid() end;
  end if;
  return new;
end
$$;

create function private.touch_updated_at() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end
$$;

create function private.audit_record() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.activity_logs(workspace_id,actor_id,action,entity_type,entity_id)
  values(new.workspace_id,auth.uid(),lower(tg_op),tg_table_name,new.id);
  return new;
end
$$;

create function private.validate_workflow() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  parent_kind text;
  parent_status text;
  platform_code text;
  member uuid;
begin
  if tg_table_name in ('contents','campaigns') then
    member := new.owner_id;
  elsif tg_table_name in ('task_assignees','meeting_participants') then
    member := new.user_id;
  elsif tg_table_name='meetings' then
    member := new.organizer_id;
  elsif tg_table_name='meeting_action_items' then
    member := new.assignee_id;
  end if;
  if member is not null and (tg_op='INSERT' or
    to_jsonb(new)->'owner_id' is distinct from to_jsonb(old)->'owner_id' or
    to_jsonb(new)->'user_id' is distinct from to_jsonb(old)->'user_id' or
    to_jsonb(new)->'organizer_id' is distinct from to_jsonb(old)->'organizer_id' or
    to_jsonb(new)->'assignee_id' is distinct from to_jsonb(old)->'assignee_id') then
    if not exists (select 1 from public.workspace_members
      where workspace_id=new.workspace_id and user_id=member and status='active') then
      raise exception 'Assignment requires an active workspace member' using errcode='23514';
    end if;
  end if;
  if tg_table_name in ('content_publications','seo_articles') then
    select kind,status into parent_kind,parent_status from public.contents
      where workspace_id=new.workspace_id and id=new.content_id and deleted_at is null for share;
    if parent_kind is null then
      raise exception 'Content is unavailable' using errcode='23514';
    end if;
    if tg_table_name='seo_articles' then
      if parent_kind <> 'seo' then
        raise exception 'Article must extend SEO content' using errcode='23514';
      end if;
    else
      select code into platform_code from public.platforms
        where id=new.platform_id and workspace_id=new.workspace_id and deleted_at is null for share;
      if platform_code is null or ((parent_kind='seo') <> (platform_code='website'))
        or (new.status <> 'cancelled' and parent_status <> 'approved') then
        raise exception 'Publication requires approved content and a compatible platform' using errcode='23514';
      end if;
    end if;
  end if;
  if tg_table_name='tasks' then
    if new.status='done' then
      if tg_op='INSERT' then
        new.completed_at := now();
      else
        new.completed_at := coalesce(old.completed_at,now());
      end if;
    else
      new.completed_at := null;
    end if;
    if tg_op='UPDATE' then new.version := old.version + 1; end if;
  end if;
  return new;
end
$$;

do $$
declare
  name text;
begin
  foreach name in array array['roles', 'profiles', 'workspaces', 'workspace_members', 'activity_logs', 'platforms', 'content_pillars', 'campaigns', 'contents', 'content_publications', 'content_approvals', 'keywords', 'seo_articles', 'article_keywords', 'keyword_rankings', 'campaign_contents', 'campaign_metrics', 'tasks', 'task_assignees', 'subtasks', 'meetings', 'meeting_participants', 'meeting_action_items', 'comments', 'attachments', 'notifications', 'marketing_targets'] loop
    execute format('alter table public.%I enable row level security',name);
    execute format('revoke all on public.%I from public, anon, authenticated',name);
    execute format('grant select on public.%I to authenticated',name);
  end loop;
  foreach name in array array['platforms', 'content_pillars', 'campaigns', 'contents', 'content_publications', 'content_approvals', 'keywords', 'seo_articles', 'article_keywords', 'keyword_rankings', 'campaign_contents', 'campaign_metrics', 'tasks', 'task_assignees', 'subtasks', 'meetings', 'meeting_participants', 'meeting_action_items', 'comments', 'attachments', 'notifications', 'marketing_targets'] loop
    execute format('create trigger stamp_record before insert or update on public.%I for each row execute function private.stamp_record()',name);
    if name <> 'notifications' then
      execute format('create trigger audit_record after insert or update on public.%I for each row execute function private.audit_record()',name);
    end if;
  end loop;
  foreach name in array array['profiles','workspaces','workspace_members'] loop
    execute format('create trigger touch_updated_at before update on public.%I for each row execute function private.touch_updated_at()',name);
  end loop;
  foreach name in array array['contents','campaigns','task_assignees','meetings','meeting_participants','meeting_action_items','content_publications','seo_articles','tasks'] loop
    execute format('create trigger validate_workflow before insert or update on public.%I for each row execute function private.validate_workflow()',name);
  end loop;
end
$$;

create policy roles_read on public.roles for select to authenticated using (true);
create policy profiles_self_read on public.profiles for select to authenticated using (user_id=(select auth.uid()));
create policy profiles_self_update on public.profiles for update to authenticated
  using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));
grant update(display_name) on public.profiles to authenticated;

create policy workspaces_read on public.workspaces for select to authenticated
  using (private.workspace_role(id) is not null);
create policy memberships_read on public.workspace_members for select to authenticated
  using (private.workspace_role(workspace_id) is not null and
    (user_id=(select auth.uid()) or private.can_manage(workspace_id)));
create policy audit_read on public.activity_logs for select to authenticated
  using (private.can_manage(workspace_id));

create policy notifications_read on public.notifications for select to authenticated using (
  private.workspace_role(workspace_id) is not null and recipient_id=(select auth.uid()) and deleted_at is null
);
create policy notifications_update on public.notifications for update to authenticated using (
  private.workspace_role(workspace_id) is not null and recipient_id=(select auth.uid()) and deleted_at is null
) with check (
  private.workspace_role(workspace_id) is not null and recipient_id=(select auth.uid()) and deleted_at is null
);
grant update(read_at,archived_at) on public.notifications to authenticated;

create policy contents_read on public.contents for select to authenticated using (
  private.workspace_role(workspace_id) is not null and deleted_at is null
);
create policy contents_insert on public.contents for insert to authenticated with check (
  private.can_edit(workspace_id) and (owner_id=(select auth.uid()) or private.can_manage(workspace_id))
);
grant insert(workspace_id,owner_id,pillar_id,title,brief,kind) on public.contents to authenticated;
create policy contents_update on public.contents for update to authenticated using (
  deleted_at is null and status in ('draft','changes_requested') and
  (private.can_manage(workspace_id) or (private.can_edit(workspace_id) and owner_id=(select auth.uid())))
) with check (
  deleted_at is null and (private.can_manage(workspace_id) or (private.can_edit(workspace_id) and owner_id=(select auth.uid())))
);
grant update(title,brief,pillar_id) on public.contents to authenticated;

create policy tasks_read on public.tasks for select to authenticated using (private.can_read_task(workspace_id,id));
create policy tasks_insert on public.tasks for insert to authenticated with check (private.can_manage(workspace_id));
grant insert(workspace_id,campaign_id,content_id,title,description,category,status,priority,sort_key,due_at)
  on public.tasks to authenticated;
create policy tasks_update on public.tasks for update to authenticated
  using (private.can_edit(workspace_id) and private.can_read_task(workspace_id,id))
  with check (private.can_edit(workspace_id) and private.can_read_task(workspace_id,id));
grant update(status,sort_key) on public.tasks to authenticated;

create policy task_assignees_read on public.task_assignees for select to authenticated
  using (deleted_at is null and private.can_read_task(workspace_id,task_id));
create policy task_assignees_insert on public.task_assignees for insert to authenticated
  with check (private.can_manage(workspace_id) and private.can_read_task(workspace_id,task_id));
grant insert(workspace_id,task_id,user_id) on public.task_assignees to authenticated;

create policy subtasks_read on public.subtasks for select to authenticated
  using (deleted_at is null and private.can_read_task(workspace_id,task_id));
create policy subtasks_insert on public.subtasks for insert to authenticated
  with check (private.can_edit(workspace_id) and private.can_read_task(workspace_id,task_id));
create policy subtasks_update on public.subtasks for update to authenticated
  using (deleted_at is null and private.can_edit(workspace_id) and private.can_read_task(workspace_id,task_id))
  with check (deleted_at is null and private.can_edit(workspace_id) and private.can_read_task(workspace_id,task_id));
grant insert(workspace_id,task_id,title), update(title,completed_at) on public.subtasks to authenticated;

create policy comments_read on public.comments for select to authenticated using (
  deleted_at is null and (private.can_read_task(workspace_id,task_id) or private.can_read_content(workspace_id,content_id))
);
create policy comments_insert on public.comments for insert to authenticated with check (
  private.can_edit(workspace_id) and author_id=(select auth.uid()) and
  (private.can_read_task(workspace_id,task_id) or private.can_read_content(workspace_id,content_id))
);
create policy comments_update on public.comments for update to authenticated using (
  deleted_at is null and author_id=(select auth.uid()) and private.can_edit(workspace_id) and
  (private.can_read_task(workspace_id,task_id) or private.can_read_content(workspace_id,content_id))
) with check (author_id=(select auth.uid()) and private.can_edit(workspace_id));
grant insert(workspace_id,author_id,content_id,task_id,body), update(body) on public.comments to authenticated;

create policy attachments_read on public.attachments for select to authenticated using (
  deleted_at is null and private.workspace_role(workspace_id) is not null and
  (task_id is null or private.can_read_task(workspace_id,task_id)) and
  (content_id is null or private.can_read_content(workspace_id,content_id))
);

create policy platforms_read on public.platforms for select to authenticated
  using (private.workspace_role(workspace_id) is not null and deleted_at is null);

create policy content_pillars_read on public.content_pillars for select to authenticated
  using (private.workspace_role(workspace_id) is not null and deleted_at is null);

create policy campaigns_read on public.campaigns for select to authenticated
  using (private.workspace_role(workspace_id) is not null and deleted_at is null);

create policy keywords_read on public.keywords for select to authenticated
  using (private.workspace_role(workspace_id) is not null and deleted_at is null);

create policy keyword_rankings_read on public.keyword_rankings for select to authenticated
  using (private.workspace_role(workspace_id) is not null and deleted_at is null);

create policy meetings_read on public.meetings for select to authenticated
  using (private.workspace_role(workspace_id) is not null and deleted_at is null);

create policy meeting_participants_read on public.meeting_participants for select to authenticated
  using (private.workspace_role(workspace_id) is not null and deleted_at is null and (exists (select 1 from public.meetings m where m.workspace_id=meeting_participants.workspace_id and m.id=meeting_participants.meeting_id)));

create policy meeting_action_items_read on public.meeting_action_items for select to authenticated
  using (private.workspace_role(workspace_id) is not null and deleted_at is null and ((task_id is null or private.can_read_task(workspace_id,task_id)) and exists (select 1 from public.meetings m where m.workspace_id=meeting_action_items.workspace_id and m.id=meeting_action_items.meeting_id)));

create policy campaign_metrics_read on public.campaign_metrics for select to authenticated
  using (private.workspace_role(workspace_id) is not null and deleted_at is null and (campaign_id is null or exists (select 1 from public.campaigns c where c.workspace_id=campaign_metrics.workspace_id and c.id=campaign_metrics.campaign_id)));

create policy campaign_contents_read on public.campaign_contents for select to authenticated
  using (private.workspace_role(workspace_id) is not null and deleted_at is null and (private.can_read_content(workspace_id,content_id) and exists (select 1 from public.campaigns c where c.workspace_id=campaign_contents.workspace_id and c.id=campaign_contents.campaign_id)));

create policy marketing_targets_read on public.marketing_targets for select to authenticated
  using (private.workspace_role(workspace_id) is not null and deleted_at is null and (exists (select 1 from public.campaigns c where c.workspace_id=marketing_targets.workspace_id and c.id=marketing_targets.campaign_id)));

create policy content_publications_read on public.content_publications for select to authenticated
  using (private.workspace_role(workspace_id) is not null and deleted_at is null and (private.can_read_content(workspace_id,content_id)));

create policy content_approvals_read on public.content_approvals for select to authenticated
  using (private.workspace_role(workspace_id) is not null and deleted_at is null and (private.can_read_content(workspace_id,content_id)));

create policy seo_articles_read on public.seo_articles for select to authenticated
  using (private.workspace_role(workspace_id) is not null and deleted_at is null and (private.can_read_content(workspace_id,content_id)));

create policy article_keywords_read on public.article_keywords for select to authenticated
  using (private.workspace_role(workspace_id) is not null and deleted_at is null and (exists (select 1 from public.seo_articles a where a.workspace_id=article_keywords.workspace_id and a.id=article_keywords.article_id)));

create policy platforms_insert on public.platforms for insert to authenticated
  with check (private.can_manage(workspace_id));
grant insert(workspace_id,code,label) on public.platforms to authenticated;
create policy platforms_update on public.platforms for update to authenticated
  using (deleted_at is null and private.can_manage(workspace_id))
  with check (deleted_at is null and private.can_manage(workspace_id));
grant update(label) on public.platforms to authenticated;

create policy content_pillars_insert on public.content_pillars for insert to authenticated
  with check (private.can_manage(workspace_id));
grant insert(workspace_id,name,description) on public.content_pillars to authenticated;
create policy content_pillars_update on public.content_pillars for update to authenticated
  using (deleted_at is null and private.can_manage(workspace_id))
  with check (deleted_at is null and private.can_manage(workspace_id));
grant update(name,description) on public.content_pillars to authenticated;

create policy campaigns_insert on public.campaigns for insert to authenticated
  with check (private.can_manage(workspace_id));
grant insert(workspace_id,name,slug,owner_id,starts_on,ends_on,status) on public.campaigns to authenticated;
create policy campaigns_update on public.campaigns for update to authenticated
  using (deleted_at is null and private.can_manage(workspace_id))
  with check (deleted_at is null and private.can_manage(workspace_id));
grant update(name,slug,starts_on,ends_on,status) on public.campaigns to authenticated;

create policy keywords_insert on public.keywords for insert to authenticated
  with check (private.can_manage(workspace_id));
grant insert(workspace_id,term,locale,cluster,tracked) on public.keywords to authenticated;
create policy keywords_update on public.keywords for update to authenticated
  using (deleted_at is null and private.can_manage(workspace_id))
  with check (deleted_at is null and private.can_manage(workspace_id));
grant update(cluster,tracked) on public.keywords to authenticated;

create policy keyword_rankings_insert on public.keyword_rankings for insert to authenticated
  with check (private.can_manage(workspace_id));
grant insert(workspace_id,keyword_id,observed_on,source,position) on public.keyword_rankings to authenticated;
create policy keyword_rankings_update on public.keyword_rankings for update to authenticated
  using (deleted_at is null and private.can_manage(workspace_id))
  with check (deleted_at is null and private.can_manage(workspace_id));
grant update(position) on public.keyword_rankings to authenticated;

create policy campaign_contents_insert on public.campaign_contents for insert to authenticated
  with check (private.can_manage(workspace_id));
grant insert(workspace_id,campaign_id,content_id) on public.campaign_contents to authenticated;

create policy campaign_metrics_insert on public.campaign_metrics for insert to authenticated
  with check (private.can_manage(workspace_id));
grant insert(workspace_id,campaign_id,platform_id,observed_on,source,metric_code,value) on public.campaign_metrics to authenticated;
create policy campaign_metrics_update on public.campaign_metrics for update to authenticated
  using (deleted_at is null and private.can_manage(workspace_id))
  with check (deleted_at is null and private.can_manage(workspace_id));
grant update(value) on public.campaign_metrics to authenticated;

create policy meetings_insert on public.meetings for insert to authenticated
  with check (private.can_manage(workspace_id));
grant insert(workspace_id,campaign_id,organizer_id,title,starts_at,ends_at,status,agenda,notes) on public.meetings to authenticated;
create policy meetings_update on public.meetings for update to authenticated
  using (deleted_at is null and private.can_manage(workspace_id))
  with check (deleted_at is null and private.can_manage(workspace_id));
grant update(title,starts_at,ends_at,status,agenda,notes) on public.meetings to authenticated;

create policy meeting_participants_insert on public.meeting_participants for insert to authenticated
  with check (private.can_manage(workspace_id));
grant insert(workspace_id,meeting_id,user_id) on public.meeting_participants to authenticated;

create policy meeting_action_items_insert on public.meeting_action_items for insert to authenticated
  with check (private.can_manage(workspace_id));
grant insert(workspace_id,meeting_id,task_id,assignee_id,title,due_at,completed_at) on public.meeting_action_items to authenticated;
create policy meeting_action_items_update on public.meeting_action_items for update to authenticated
  using (deleted_at is null and private.can_manage(workspace_id))
  with check (deleted_at is null and private.can_manage(workspace_id));
grant update(title,due_at,completed_at) on public.meeting_action_items to authenticated;

create policy marketing_targets_insert on public.marketing_targets for insert to authenticated
  with check (private.can_manage(workspace_id));
grant insert(workspace_id,campaign_id,month_start,metric_code,target_value) on public.marketing_targets to authenticated;
create policy marketing_targets_update on public.marketing_targets for update to authenticated
  using (deleted_at is null and private.can_manage(workspace_id))
  with check (deleted_at is null and private.can_manage(workspace_id));
grant update(target_value) on public.marketing_targets to authenticated;

create policy content_publications_insert on public.content_publications for insert to authenticated
  with check (private.can_manage(workspace_id));
grant insert(workspace_id,content_id,platform_id,scheduled_at,status,published_at,published_url,external_ref) on public.content_publications to authenticated;
create policy content_publications_update on public.content_publications for update to authenticated
  using (deleted_at is null and private.can_manage(workspace_id))
  with check (deleted_at is null and private.can_manage(workspace_id));
grant update(scheduled_at,status,published_at,published_url,external_ref) on public.content_publications to authenticated;

create policy seo_articles_insert on public.seo_articles for insert to authenticated
  with check (private.can_edit_content(workspace_id,content_id));
create policy seo_articles_update on public.seo_articles for update to authenticated
  using (deleted_at is null and private.can_edit_content(workspace_id,content_id))
  with check (deleted_at is null and private.can_edit_content(workspace_id,content_id));
grant insert(workspace_id,content_id,slug,outline,meta_title,meta_description,canonical_url),
  update(slug,outline,meta_title,meta_description,canonical_url) on public.seo_articles to authenticated;

create policy article_keywords_insert on public.article_keywords for insert to authenticated with check (
  exists (select 1 from public.seo_articles a where a.workspace_id=article_keywords.workspace_id
    and a.id=article_keywords.article_id and private.can_edit_content(a.workspace_id,a.content_id))
);
grant insert(workspace_id,article_id,keyword_id,is_primary) on public.article_keywords to authenticated;

create function public.submit_content(tenant uuid, content uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.contents set status='in_review'
    where workspace_id=tenant and id=content and deleted_at is null
      and status in ('draft','changes_requested') and private.can_edit_content(tenant,content);
  if not found then raise exception 'Content cannot be submitted' using errcode='42501'; end if;
end
$$;

create function public.review_content(tenant uuid, content uuid, outcome text, notes text default '') returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.can_manage(tenant) then raise exception 'Review not authorized' using errcode='42501'; end if;
  if outcome is null or outcome not in ('approved','changes_requested') then
    raise exception 'Invalid review decision' using errcode='23514';
  end if;
  update public.contents set status=outcome
    where workspace_id=tenant and id=content and deleted_at is null and status='in_review';
  if not found then raise exception 'Content is not awaiting review' using errcode='23514'; end if;
  insert into public.content_approvals(workspace_id,content_id,reviewer_id,decision,feedback)
    values(tenant,content,auth.uid(),outcome,notes);
end
$$;

create function public.set_workspace_member(tenant uuid, member uuid, permission_role text, job text, membership_status text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  -- Serialize potentially conflicting last-admin changes and re-check authorization after locking.
  perform 1 from public.workspaces where id=tenant and deleted_at is null for update;
  if private.workspace_role(tenant) is distinct from 'super_admin' then
    raise exception 'Membership management not authorized' using errcode='42501';
  end if;
  if exists (select 1 from public.workspace_members where workspace_id=tenant and user_id=member
      and status='active' and role_code='super_admin') and
    (permission_role is distinct from 'super_admin' or membership_status is distinct from 'active') and not exists (
      select 1 from public.workspace_members where workspace_id=tenant and user_id<>member
        and status='active' and role_code='super_admin'
    ) then
    raise exception 'Workspace requires an active Super Admin' using errcode='23514';
  end if;
  insert into public.workspace_members(workspace_id,user_id,role_code,specialization,status)
    values(tenant,member,permission_role,job,membership_status)
    on conflict(workspace_id,user_id) do update set role_code=excluded.role_code,
      specialization=excluded.specialization,status=excluded.status;
  insert into public.activity_logs(workspace_id,actor_id,action,entity_type,entity_id,details)
    values(tenant,auth.uid(),'membership_changed','workspace_members',member,
      jsonb_build_object('role',permission_role,'status',membership_status));
end
$$;

revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.workspace_role(uuid), private.can_manage(uuid), private.can_edit(uuid),
  private.can_read_task(uuid,uuid), private.can_read_content(uuid,uuid), private.can_edit_content(uuid,uuid) to authenticated;
revoke execute on function public.submit_content(uuid,uuid), public.review_content(uuid,uuid,text,text),
  public.set_workspace_member(uuid,uuid,text,text,text) from public, anon, authenticated;
grant execute on function public.submit_content(uuid,uuid), public.review_content(uuid,uuid,text,text),
  public.set_workspace_member(uuid,uuid,text,text,text) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('workspace-assets','workspace-assets',false,20971520,
  array['image/jpeg','image/png','image/webp','application/pdf','video/mp4']);

create policy otomedia_assets_read on storage.objects for select to authenticated using (
  bucket_id='workspace-assets' and exists (
    select 1 from public.attachments a where a.object_path=storage.objects.name
  )
);
-- Upload and deletion stay closed pending the authorized asset workflow.
