-- Social workflow extends the shared content and publication records.
alter table public.contents
  add column social_stage text not null default 'idea' check (social_stage in
    ('idea','planned','briefing','copywriting','production','review','revision','approved','scheduled','published','evaluated')),
  add column social_details jsonb not null default '{}' check (jsonb_typeof(social_details) = 'object'),
  add column priority text not null default 'normal' check (priority in ('low','normal','high','urgent')),
  add column production_deadline date,
  add column writer_id uuid,
  add column designer_id uuid,
  add column editor_id uuid,
  add column reviewer_id uuid,
  add foreign key (workspace_id,writer_id) references public.workspace_members(workspace_id,user_id),
  add foreign key (workspace_id,designer_id) references public.workspace_members(workspace_id,user_id),
  add foreign key (workspace_id,editor_id) references public.workspace_members(workspace_id,user_id),
  add foreign key (workspace_id,reviewer_id) references public.workspace_members(workspace_id,user_id);

update public.contents set social_stage=case status
  when 'in_review' then 'review' when 'approved' then 'approved'
  when 'changes_requested' then 'revision' else 'idea' end where kind='social';

-- Existing entries may share titles. Preserve them and enforce the rule on future writes.
create index social_title_lookup on public.contents(workspace_id,lower(btrim(title))) where kind='social' and deleted_at is null;
create index social_by_stage on public.contents(workspace_id,social_stage,updated_at desc,id) where kind='social' and deleted_at is null;
create index social_writer_idx on public.contents(workspace_id,writer_id) where writer_id is not null;
create index social_designer_idx on public.contents(workspace_id,designer_id) where designer_id is not null;
create index social_editor_idx on public.contents(workspace_id,editor_id) where editor_id is not null;
create index social_reviewer_idx on public.contents(workspace_id,reviewer_id) where reviewer_id is not null;

alter table public.content_publications add column caption text not null default '' check (length(caption)<=6000),
  alter column scheduled_at drop not null,
  drop constraint content_publications_status_check,
  add check (status in ('planned','scheduled','published','cancelled')),
  add check (status <> 'scheduled' or scheduled_at is not null);
drop index public.publication_slot_idx;
create unique index publication_slot_idx on public.content_publications(workspace_id,content_id,platform_id,scheduled_at)
  where deleted_at is null and status<>'cancelled';

create function private.seed_social_options(tenant uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
  insert into public.platforms(workspace_id,code,label)
  select tenant,code,label from (values ('instagram','Instagram'),('facebook','Facebook'),('linkedin','LinkedIn'),
    ('tiktok','TikTok'),('youtube','YouTube'),('threads','Threads')) as defaults(code,label)
  on conflict(workspace_id,code) do nothing;
  insert into public.content_pillars(workspace_id,name)
  select tenant,name from unnest(array['OOH Education','Product Knowledge','Transit Advertising','Industry Insights',
    'Data & Research','Portfolio & Case Study','Client Testimonials','Brand Awareness','Seasonal Campaign','Lead Generation']) as name
  on conflict(workspace_id,name) do nothing;
end $$;
create function private.seed_social_workspace() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  perform private.seed_social_options(new.id);
  return new;
end $$;
create trigger workspace_social_defaults after insert on public.workspaces
for each row execute function private.seed_social_workspace();
select private.seed_social_options(id) from public.workspaces where deleted_at is null;
revoke all on function private.seed_social_options(uuid),private.seed_social_workspace() from public,anon,authenticated;

-- Keep Phase 3 SEO behavior and protect the new social publication workflow from legacy direct writes.
drop policy contents_insert on public.contents;
create policy contents_insert on public.contents for insert to authenticated with check (
  kind='seo' and private.can_edit(workspace_id) and (owner_id=auth.uid() or private.can_manage(workspace_id))
);
drop policy contents_update on public.contents;
create policy contents_update on public.contents for update to authenticated using (
  kind='seo' and deleted_at is null and status in ('draft','changes_requested')
  and (private.can_manage(workspace_id) or (private.can_edit(workspace_id) and owner_id=auth.uid()))
) with check (kind='seo' and deleted_at is null);
drop policy content_publications_insert on public.content_publications;
create policy content_publications_insert on public.content_publications for insert to authenticated with check (
  private.can_manage(workspace_id) and exists(select 1 from public.contents where id=content_id and kind='seo')
);
drop policy content_publications_update on public.content_publications;
create policy content_publications_update on public.content_publications for update to authenticated using (
  deleted_at is null and private.can_manage(workspace_id) and exists(select 1 from public.contents where id=content_id and kind='seo')
) with check (deleted_at is null and private.can_manage(workspace_id) and exists(select 1 from public.contents where id=content_id and kind='seo'));

-- Preserve older review RPCs for SEO. Social status is advanced by the new RPC only.
create or replace function public.submit_content(tenant uuid, content uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
  update public.contents set status='in_review' where workspace_id=tenant and id=content and kind='seo'
    and deleted_at is null and status in ('draft','changes_requested') and private.can_edit_content(tenant,content);
  if not found then raise exception 'Content cannot be submitted' using errcode='42501'; end if;
end $$;
create or replace function public.review_content(tenant uuid, content uuid, outcome text, notes text default '') returns void
language plpgsql security definer set search_path='' as $$
begin
  if not private.can_manage(tenant) then raise exception 'Review not authorized' using errcode='42501'; end if;
  if outcome is null or outcome not in ('approved','changes_requested') then
    raise exception 'Invalid review decision' using errcode='23514';
  end if;
  update public.contents set status=outcome where workspace_id=tenant and id=content and kind='seo'
    and deleted_at is null and status='in_review';
  if not found then raise exception 'Content is not awaiting review' using errcode='23514'; end if;
  insert into public.content_approvals(workspace_id,content_id,reviewer_id,decision,feedback)
    values(tenant,content,auth.uid(),outcome,notes);
end $$;

-- The existing trigger still validates the parent and platform for planned publications.
-- Temporarily store planned rows as cancelled only inside the check by using a separate
-- social trigger path in the existing workflow function.
do $$
declare source text;
begin
  select pg_get_functiondef('private.validate_workflow()'::regprocedure) into source;
  execute replace(source, 'new.status <> ''cancelled'' and parent_status <> ''approved''',
    'new.status not in (''cancelled'',''planned'') and parent_status <> ''approved''');
end $$;

create function private.social_read(tenant uuid, filters jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  result jsonb;
  requested uuid := nullif(filters->>'id','')::uuid;
  size integer := least(100,greatest(1,coalesce((filters->>'size')::integer,20)));
  page integer := least(100000,greatest(1,coalesce((filters->>'page')::integer,1)));
  sorting text := filters->>'sort';
begin
  if private.workspace_role(tenant) is null then raise exception 'Workspace access denied' using errcode='42501'; end if;
  with matching as materialized (
    select c.*, link.campaign_id from public.contents c
    left join lateral (select min(cc.campaign_id::text)::uuid campaign_id from public.campaign_contents cc
      join public.campaigns ca on ca.id=cc.campaign_id and ca.workspace_id=tenant and ca.deleted_at is null
      where cc.content_id=c.id and cc.workspace_id=tenant and cc.deleted_at is null) link on true
    where c.workspace_id=tenant and c.kind='social' and c.deleted_at is null
      and (requested is null or c.id=requested)
      and (coalesce(filters->>'q','')='' or position(lower(left(filters->>'q',150)) in lower(c.title||' '||c.brief))>0)
      and (coalesce(filters->>'stage','')='' or c.social_stage=filters->>'stage')
      and (coalesce(filters->>'campaign','')='' or link.campaign_id=nullif(filters->>'campaign','')::uuid)
      and (coalesce(filters->>'month','')='' or exists(select 1 from public.content_publications p
        where p.workspace_id=tenant and p.content_id=c.id and p.deleted_at is null and p.status<>'cancelled'
          and (p.platform_id=nullif(filters->>'platform','')::uuid or coalesce(filters->>'platform','')='')
          and to_char(coalesce(p.scheduled_at,p.published_at) at time zone 'Asia/Jakarta','YYYY-MM')=filters->>'month'))
      and (coalesce(filters->>'platform','')='' or exists(select 1 from public.content_publications p
        where p.workspace_id=tenant and p.content_id=c.id and p.deleted_at is null and p.status<>'cancelled'
          and p.platform_id=nullif(filters->>'platform','')::uuid))
  ), paged as (
    select * from matching order by case when sorting='title' then lower(title) end,
      case when sorting='deadline' then production_deadline end nulls last, updated_at desc,id
    limit size offset (page-1)*size
  )
  select jsonb_build_object('count',(select count(*) from matching),'items',coalesce(jsonb_agg(
    to_jsonb(paged) || jsonb_build_object('publications',coalesce((select jsonb_agg(to_jsonb(p) order by p.scheduled_at,p.id)
      from public.content_publications p where p.workspace_id=tenant and p.content_id=paged.id and p.deleted_at is null),'[]'),
      'history',case when requested is not null then coalesce((select jsonb_agg(to_jsonb(h)) from (
        select a.action,a.occurred_at,coalesce(pr.display_name,'System') as author
        from public.activity_logs a left join public.profiles pr on pr.user_id=a.actor_id
        where a.workspace_id=tenant and a.entity_type='contents' and a.entity_id=paged.id
        order by a.occurred_at desc,a.id desc limit 50) h),'[]') else '[]' end,
      'comments',case when requested is not null then coalesce((select jsonb_agg(to_jsonb(m)) from (
        select cm.body,cm.created_at,pr.display_name as author from public.comments cm
        join public.profiles pr on pr.user_id=cm.author_id where cm.workspace_id=tenant and cm.content_id=paged.id
        and cm.deleted_at is null order by cm.created_at desc,cm.id desc limit 100) m),'[]') else '[]' end
    )),'[]')) into result from paged;
  return result || jsonb_build_object(
    'platforms',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'label',label) order by label),'[]') from public.platforms where workspace_id=tenant and deleted_at is null and code<>'website'),
    'pillars',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'label',name) order by name),'[]') from public.content_pillars where workspace_id=tenant and deleted_at is null),
    'campaigns',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'label',name) order by name),'[]') from public.campaigns where workspace_id=tenant and deleted_at is null),
    'members',(select coalesce(jsonb_agg(jsonb_build_object('id',m.user_id,'label',p.display_name) order by p.display_name,m.user_id),'[]')
      from public.workspace_members m join public.profiles p on p.user_id=m.user_id where m.workspace_id=tenant and m.status='active')
  );
end $$;

create function private.social_write(tenant uuid, operation text, input jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  manager boolean := private.can_manage(tenant);
  item public.contents%rowtype;
  publication public.content_publications%rowtype;
  item_id uuid := nullif(input->>'id','')::uuid;
  title text := btrim(input->>'title');
  next_stage text := input->>'stage';
  slot timestamptz := nullif(input->>'schedule','')::timestamptz;
  actual timestamptz := nullif(input->>'actual','')::timestamptz;
  entry_url text := nullif(btrim(input->>'url'),'');
  platform uuid := nullif(input->>'platform','')::uuid;
  pillar uuid := nullif(input->>'pillar','')::uuid;
  campaign uuid := nullif(input->>'campaign','')::uuid;
  writer uuid := nullif(input->>'writer','')::uuid;
  designer uuid := nullif(input->>'designer','')::uuid;
  editor uuid := nullif(input->>'editor','')::uuid;
  reviewer uuid := nullif(input->>'reviewer','')::uuid;
  member_id uuid;
  details jsonb := coalesce(input->'details','{}');
  field record;
  outcome text;
begin
  if actor is null or not private.can_edit(tenant) then raise exception 'Editing is not authorized' using errcode='42501'; end if;
  if operation in ('pillar','platform') then
    if not manager then raise exception 'Management role required' using errcode='42501'; end if;
    if length(coalesce(title,'')) not between 1 and 100 then raise exception 'Enter a name up to 100 characters'; end if;
    if operation='pillar' then
      if item_id is null then insert into public.content_pillars(workspace_id,name) values(tenant,title) returning id into item_id;
      else update public.content_pillars set name=title where id=item_id and workspace_id=tenant and deleted_at is null; end if;
    else
      insert into public.platforms(workspace_id,code,label) values(tenant,'custom-'||gen_random_uuid(),title) returning id into item_id;
    end if;
    return item_id;
  end if;

  if operation='bulk_archive' then
    if jsonb_typeof(input->'ids')<>'array' or coalesce(jsonb_array_length(input->'ids'),0) not between 1 and 100 then
      raise exception 'Select between 1 and 100 items';
    end if;
    for item_id in select distinct value::uuid from jsonb_array_elements_text(input->'ids') order by 1 loop
      perform private.social_write(tenant,'archive',jsonb_build_object('id',item_id));
    end loop;
    return null;
  end if;

  if operation<>'create' then
    select * into item from public.contents where id=item_id and workspace_id=tenant and kind='social' and deleted_at is null for update;
    if not found then raise exception 'Content unavailable' using errcode='42501'; end if;
    if operation='comment' then
      insert into public.comments(workspace_id,content_id,author_id,body) values(tenant,item_id,actor,btrim(input->>'body'));
      insert into public.activity_logs(workspace_id,actor_id,action,entity_type,entity_id) values(tenant,actor,'commented','contents',item_id);
      return item_id;
    end if;
    if not manager and actor is distinct from item.owner_id and actor is distinct from item.writer_id
      and actor is distinct from item.designer_id and actor is distinct from item.editor_id then
      raise exception 'Only assigned collaborators can edit this content' using errcode='42501';
    end if;
  end if;

  if operation in ('create','update','duplicate') then
    if operation='duplicate' then
      title := left(item.title,175)||' (Copy '||left(gen_random_uuid()::text,8)||')';
      details := item.social_details;
      pillar := item.pillar_id;
      select cc.campaign_id into campaign from public.campaign_contents cc join public.campaigns ca on ca.id=cc.campaign_id
        where cc.workspace_id=tenant and cc.content_id=item_id and cc.deleted_at is null and ca.deleted_at is null order by cc.campaign_id limit 1;
    end if;
    if length(coalesce(title,'')) not between 1 and 200 or length(coalesce(input->>'brief',''))>10000
      or jsonb_typeof(details)<>'object' or octet_length(details::text)>60000 then raise exception 'Invalid content fields'; end if;
    for field in select key,value from jsonb_each_text(details) loop
      if field.key not in ('format','funnel','objective','audience','hook','copywriting','caption','cta','hashtags','reference','assets','notes')
        or length(field.value)>6000 or (field.key='reference' and field.value<>'' and field.value !~ '^https?://[^[:space:]]+$')
        or (field.key='assets' and exists(select 1 from regexp_split_to_table(field.value,'\r?\n') as link where btrim(link)<>'' and btrim(link) !~ '^https?://[^[:space:]]+$')) then
        raise exception 'Invalid brief details or reference links';
      end if;
    end loop;
    if (pillar is not null and not exists(select 1 from public.content_pillars where id=pillar and workspace_id=tenant and deleted_at is null))
      or (campaign is not null and not exists(select 1 from public.campaigns where id=campaign and workspace_id=tenant and deleted_at is null)) then
      raise exception 'Campaign or content pillar unavailable';
    end if;
    if operation='update' and not manager then
      if item.social_stage not in ('idea','planned','briefing','copywriting','production','revision') then
        raise exception 'Content is locked for review or publication' using errcode='42501';
      end if;
      if row(writer,designer,editor,reviewer) is distinct from row(item.writer_id,item.designer_id,item.editor_id,item.reviewer_id) then
        raise exception 'Management role required to change assignments' using errcode='42501';
      end if;
    elsif operation='create' and not manager and num_nonnulls(writer,designer,editor,reviewer)>0 then
      raise exception 'Management role required to assign collaborators' using errcode='42501';
    end if;
    foreach member_id in array array[writer,designer,editor,reviewer] loop
      if member_id is not null and not exists(select 1 from public.workspace_members where workspace_id=tenant and user_id=member_id and status='active' and role_code<>'viewer') then
        raise exception 'Choose an active collaborator with editing access';
      end if;
    end loop;
    perform pg_advisory_xact_lock(hashtextextended(tenant::text||':'||lower(title),0));
    if exists(select 1 from public.contents where workspace_id=tenant and kind='social' and deleted_at is null
      and lower(btrim(contents.title))=lower(social_write.title) and (operation<>'update' or id<>item_id)) then
      raise exception 'A content idea with this title already exists' using errcode='23505';
    end if;
    if operation='update' then
      if input->>'version' is distinct from item.updated_at::text and (input->>'version')::timestamptz is distinct from item.updated_at then
        raise exception 'Content changed. Reload before saving' using errcode='40001';
      end if;
      update public.contents set title=social_write.title,brief=coalesce(input->>'brief',''),pillar_id=pillar,social_details=details,
        priority=coalesce(input->>'priority','normal'),production_deadline=nullif(input->>'deadline','')::date,
        writer_id=writer,designer_id=designer,editor_id=editor,reviewer_id=reviewer where id=item_id;
    else
      insert into public.contents(workspace_id,owner_id,kind,title,brief,pillar_id,social_details,priority,production_deadline,writer_id,designer_id,editor_id,reviewer_id)
      values(tenant,actor,'social',title,coalesce(case when operation='duplicate' then item.brief else input->>'brief' end,''),pillar,details,
        coalesce(case when operation='duplicate' then item.priority else input->>'priority' end,'normal'),nullif(input->>'deadline','')::date,writer,designer,editor,reviewer)
      returning id into item_id;
      if operation='duplicate' then
        insert into public.content_publications(workspace_id,content_id,platform_id,caption,status)
        select tenant,item_id,p.platform_id,p.caption,'planned' from public.content_publications p
        join public.platforms pl on pl.id=p.platform_id and pl.workspace_id=tenant and pl.deleted_at is null
        where p.content_id=item.id and p.workspace_id=tenant and p.deleted_at is null and p.status<>'cancelled';
      end if;
    end if;
    update public.campaign_contents set deleted_at=now() where workspace_id=tenant and content_id=item_id and deleted_at is null and campaign_id is distinct from campaign;
    if campaign is not null then
      insert into public.campaign_contents(workspace_id,campaign_id,content_id) values(tenant,campaign,item_id)
      on conflict(workspace_id,campaign_id,content_id) do update set deleted_at=null where campaign_contents.deleted_at is not null;
    end if;
  elsif operation='archive' then
    if not manager and (actor<>item.owner_id or item.social_stage not in ('idea','planned')) then
      raise exception 'You cannot archive this item' using errcode='42501';
    end if;
    update public.contents set deleted_at=now() where id=item_id;
  elsif operation='transition' then
    if not coalesce(case item.social_stage
      when 'idea' then next_stage='planned' when 'planned' then next_stage='briefing'
      when 'briefing' then next_stage='copywriting' when 'copywriting' then next_stage='production'
      when 'production' then next_stage='review' when 'revision' then next_stage='review'
      when 'review' then next_stage in ('revision','approved') and manager and (item.reviewer_id is null or item.reviewer_id=actor)
      when 'approved' then next_stage='scheduled' and manager and exists(select 1 from public.content_publications
        where workspace_id=tenant and content_id=item_id and deleted_at is null and status='scheduled')
      when 'scheduled' then next_stage='published' and manager and exists(select 1 from public.content_publications
        where workspace_id=tenant and content_id=item_id and deleted_at is null and status='published')
        and not exists(select 1 from public.content_publications where workspace_id=tenant and content_id=item_id and deleted_at is null and status in ('planned','scheduled'))
      when 'published' then next_stage='evaluated' and manager else false end,false) then
      raise exception 'Invalid workflow step, reviewer, or publication state' using errcode='23514';
    end if;
    outcome := case next_stage when 'revision' then 'changes_requested' when 'approved' then 'approved' end;
    if outcome is not null then
      if next_stage='revision' and length(btrim(coalesce(input->>'feedback','')))=0 then raise exception 'Enter revision feedback'; end if;
      insert into public.content_approvals(workspace_id,content_id,reviewer_id,decision,feedback)
      values(tenant,item_id,actor,outcome,coalesce(input->>'feedback',''));
    end if;
    update public.contents set social_stage=next_stage,status=case next_stage
      when 'review' then 'in_review' when 'revision' then 'changes_requested'
      when 'approved' then 'approved' when 'scheduled' then 'approved' when 'published' then 'approved'
      when 'evaluated' then 'approved' else 'draft' end where id=item_id;
  elsif operation in ('publication','reschedule') then
    if input->>'publication' is not null and input->>'publication'<>'' then
      select * into publication from public.content_publications where id=(input->>'publication')::uuid
        and workspace_id=tenant and content_id=item_id and deleted_at is null for update;
      if not found then raise exception 'Publication unavailable'; end if;
    end if;
    if operation='reschedule' then
      if not manager or publication.status is distinct from 'scheduled' or slot is null then raise exception 'Only scheduled publications can be moved by a manager'; end if;
      update public.content_publications set scheduled_at=slot where id=publication.id;
    else
      outcome := input->>'status';
      if platform is null or outcome is null or outcome not in ('planned','scheduled','published','cancelled')
        or (publication.id is not null and input->>'version' is distinct from publication.updated_at::text and
          (input->>'version')::timestamptz is distinct from publication.updated_at)
        or publication.status='published' and outcome<>'published'
        or publication.status='cancelled' and outcome<>'cancelled'
        or outcome='published' and (publication.status is null or publication.status not in ('scheduled','published')
          or actual is null or actual>now() or entry_url is null or entry_url !~ '^https?://[^[:space:]]+$')
        or outcome='scheduled' and slot is null
        or outcome in ('planned','scheduled') and item.social_stage in ('published','evaluated') then raise exception 'Invalid publication details or status'; end if;
      if not manager and (item.social_stage not in ('idea','planned','briefing','copywriting','production','revision')
        or outcome not in ('planned','cancelled') or coalesce(publication.status,'planned')<>'planned') then
        raise exception 'Management role required to schedule or confirm publication' using errcode='42501';
      end if;
      if not exists(select 1 from public.platforms where id=platform and workspace_id=tenant and code<>'website' and deleted_at is null) then
        raise exception 'Social platform unavailable';
      end if;
      if outcome<>'cancelled' and exists(select 1 from public.content_publications where workspace_id=tenant and content_id=item_id
        and platform_id=platform and status<>'cancelled' and deleted_at is null and scheduled_at is not distinct from slot and id is distinct from publication.id) then
        raise exception 'A publication already exists for this platform and time' using errcode='23505';
      end if;
      if publication.id is null then
        insert into public.content_publications(workspace_id,content_id,platform_id,caption,scheduled_at,status)
        values(tenant,item_id,platform,coalesce(input->>'caption',''),slot,outcome);
      else
        update public.content_publications set platform_id=platform,caption=coalesce(input->>'caption',''),scheduled_at=slot,status=outcome,
          published_at=case when outcome='published' then actual end,published_url=case when outcome='published' then entry_url end where id=publication.id;
      end if;
    end if;
  else raise exception 'Unsupported operation';
  end if;
  insert into public.activity_logs(workspace_id,actor_id,action,entity_type,entity_id)
    values(tenant,actor,case when operation='transition' then 'stage:'||next_stage else operation end,'contents',item_id);
  return item_id;
end $$;

create function public.social_plan(tenant uuid, filters jsonb) returns jsonb
language sql stable security invoker set search_path='' as $$ select private.social_read(tenant,filters) $$;
create function public.social_mutation(tenant uuid, operation text, input jsonb) returns uuid
language sql security invoker set search_path='' as $$ select private.social_write(tenant,operation,input) $$;
revoke all on function public.social_plan(uuid,jsonb),public.social_mutation(uuid,text,jsonb),
  private.social_read(uuid,jsonb),private.social_write(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.social_plan(uuid,jsonb),public.social_mutation(uuid,text,jsonb),
  private.social_read(uuid,jsonb),private.social_write(uuid,text,jsonb) to authenticated;
