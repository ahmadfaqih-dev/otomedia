-- Extend the existing SEO records and keep observations distinct by source and search scope.
alter table public.keywords
  add column search_volume integer check (search_volume >= 0),
  add column difficulty numeric check (difficulty between 0 and 100),
  add column search_intent text check (search_intent in ('informational','navigational','commercial','transactional')),
  add column cpc numeric check (cpc between 0 and 100000000000),
  add column target_url text check (target_url ~ '^https?://[^[:space:]]+$' and length(target_url) <= 2048),
  add column keyword_group text check (length(keyword_group) <= 150),
  add column tags text[] not null default '{}',
  add column priority text not null default 'normal' check (priority in ('low','normal','high','urgent')),
  add column location text check (length(location) <= 150),
  add column device text not null default 'all' check (device in ('all','desktop','mobile','tablet')),
  add column specialist_id uuid,
  add column gap_note text check (length(gap_note) <= 5000),
  add foreign key (workspace_id,specialist_id) references public.workspace_members(workspace_id,user_id);

alter table public.keyword_rankings
  add column average_position numeric check (average_position between 1 and 1000000),
  add column impressions bigint check (impressions between 0 and 9007199254740991),
  add column clicks bigint check (clicks between 0 and 9007199254740991),
  add column ranking_url text check (ranking_url ~ '^https?://[^[:space:]]+$' and length(ranking_url) <= 2048),
  add column location text check (length(location) <= 150),
  add column device text not null default 'all' check (device in ('all','desktop','mobile','tablet')),
  add check (source <> 'gsc' or position is null),
  add check (source = 'gsc' or (average_position is null and impressions is null and clicks is null)),
  add check (clicks <= impressions);

-- The old key allowed only one result per source/day. GSC can include several URLs.
do $$
declare old_key text;
begin
  select conname into strict old_key from pg_constraint
  where conrelid = 'public.keyword_rankings'::regclass and contype = 'u'
    and pg_get_constraintdef(oid) = 'UNIQUE (workspace_id, keyword_id, source, observed_on)';
  execute format('alter table public.keyword_rankings drop constraint %I', old_key);
end
$$;
drop policy keyword_rankings_read on public.keyword_rankings;
create policy keyword_rankings_read on public.keyword_rankings for select to authenticated
  using (deleted_at is null and exists (
    select 1 from public.keywords k where k.workspace_id=keyword_rankings.workspace_id
      and k.id=keyword_rankings.keyword_id
  ));

create unique index keyword_rankings_scope_key on public.keyword_rankings
  (workspace_id,keyword_id,source,observed_on,location,device,ranking_url) nulls not distinct;

alter table public.seo_articles
  add column stage text not null default 'keyword_research' check (stage in
    ('keyword_research','content_brief','writing','editing','seo_review','revision',
     'approved','scheduled','published','monitoring','content_update')),
  add column search_intent text check (search_intent in ('informational','navigational','commercial','transactional')),
  add column cluster text check (length(cluster) <= 150),
  add column pillar_url text check (pillar_url ~ '^https?://[^[:space:]]+$' and length(pillar_url) <= 2048),
  add column article_type text check (length(article_type) <= 150),
  add column target_word_count integer check (target_word_count between 1 and 100000),
  add column competitor_refs text[] not null default '{}',
  add column internal_links text[] not null default '{}',
  add column external_refs text[] not null default '{}',
  add column featured_image text check (featured_image ~ '^https?://[^[:space:]]+$' and length(featured_image) <= 2048),
  add column indexing_status text check (indexing_status in ('indexed','not_indexed','excluded')),
  add column checklist_done text[] not null default '{}',
  add column schema_applicable boolean not null default false;

update public.seo_articles a set stage = case
  when exists (select 1 from public.content_publications p where p.workspace_id=a.workspace_id and p.content_id=a.content_id and p.status='published' and p.deleted_at is null) then 'published'
  when exists (select 1 from public.content_publications p where p.workspace_id=a.workspace_id and p.content_id=a.content_id and p.status='scheduled' and p.deleted_at is null) then 'scheduled'
  when c.status='approved' then 'approved'
  when c.status='in_review' then 'seo_review'
  when c.status='changes_requested' then 'revision'
  else 'keyword_research' end
from public.contents c where c.workspace_id=a.workspace_id and c.id=a.content_id and c.deleted_at is null and a.deleted_at is null;

-- Preserve legacy mappings while enforcing one active primary keyword.
with ranked as (
  select id, row_number() over (partition by workspace_id,article_id order by created_at,id) as n
  from public.article_keywords where is_primary and deleted_at is null
)
update public.article_keywords a set is_primary=false from ranked r where a.id=r.id and r.n>1;
create unique index article_keywords_one_primary on public.article_keywords(workspace_id,article_id)
  where is_primary and deleted_at is null;

create table public.seo_settings (
  workspace_id uuid primary key references public.workspaces(id),
  clusters text[] not null default '{}',
  checklist jsonb check (checklist is null or jsonb_typeof(checklist)='array')
);
alter table public.seo_settings enable row level security;
revoke all on public.seo_settings from public, anon, authenticated;
grant select on public.seo_settings to authenticated;
create policy seo_settings_read on public.seo_settings for select to authenticated
  using (private.workspace_role(workspace_id) is not null);

-- The SEO module writes through checked transactions. Legacy read policies stay in force.
revoke insert(workspace_id,term,locale,cluster,tracked), update(cluster,tracked)
  on public.keywords from authenticated;
revoke insert(workspace_id,keyword_id,observed_on,source,position), update(position)
  on public.keyword_rankings from authenticated;
revoke insert(workspace_id,content_id,slug,outline,meta_title,meta_description,canonical_url),
  update(slug,outline,meta_title,meta_description,canonical_url) on public.seo_articles from authenticated;
revoke insert(workspace_id,article_id,keyword_id,is_primary) on public.article_keywords from authenticated;

create function private.seo_member(tenant uuid, member uuid) returns boolean
language sql stable set search_path='' as $$
  select member is null or exists (
    select 1 from public.workspace_members m where m.workspace_id=tenant and m.user_id=member and m.status='active'
  )
$$;

create function private.seo_strings(value jsonb, max_items integer, max_length integer) returns text[]
language plpgsql immutable set search_path='' as $$
declare result text[];
begin
  if value is null then return '{}'; end if;
  if jsonb_typeof(value) <> 'array' or jsonb_array_length(value)>max_items or exists (
    select 1 from jsonb_array_elements(value) v where jsonb_typeof(v)<>'string' or length(v #>> '{}') not between 1 and max_length
  ) then raise exception 'Invalid list' using errcode='22023'; end if;
  select coalesce(array_agg(distinct v), '{}') into result from jsonb_array_elements_text(value) v;
  return result;
end
$$;

create function private.seo_links(value jsonb) returns text[]
language plpgsql immutable set search_path='' as $$
declare result text[] := private.seo_strings(value,50,2048);
begin
  if exists (select 1 from unnest(result) u where u !~ '^https?://[^[:space:]]+$') then
    raise exception 'Invalid URL' using errcode='22023';
  end if;
  return result;
end
$$;

create function private.seo_keyword_save(tenant uuid, item uuid, input jsonb) returns uuid
language plpgsql set search_path='' as $$
declare k public.keywords%rowtype;
begin
  if not private.can_manage(tenant) then raise exception 'Keyword management is restricted' using errcode='42501'; end if;
  k := jsonb_populate_record(null::public.keywords, input);
  if k.term is null or k.locale is null or k.tracked is null or not private.seo_member(tenant,k.specialist_id)
    or length(k.cluster)>150 then raise exception 'Invalid keyword' using errcode='22023'; end if;
  k.tags := private.seo_strings(input->'tags',30,60);
  if item is null then
    insert into public.keywords(workspace_id,term,locale,cluster,tracked,search_volume,difficulty,search_intent,cpc,
      target_url,keyword_group,tags,priority,location,device,specialist_id,gap_note)
    values(tenant,btrim(k.term),k.locale,k.cluster,k.tracked,k.search_volume,k.difficulty,k.search_intent,k.cpc,
      k.target_url,k.keyword_group,k.tags,k.priority,k.location,k.device,k.specialist_id,k.gap_note)
    returning id into item;
  else
    update public.keywords set term=btrim(k.term),locale=k.locale,cluster=k.cluster,tracked=k.tracked,
      search_volume=k.search_volume,difficulty=k.difficulty,search_intent=k.search_intent,cpc=k.cpc,target_url=k.target_url,
      keyword_group=k.keyword_group,tags=k.tags,priority=k.priority,location=k.location,device=k.device,
      specialist_id=k.specialist_id,gap_note=k.gap_note
    where workspace_id=tenant and id=item and deleted_at is null;
    if not found then raise exception 'Keyword unavailable' using errcode='22023'; end if;
  end if;
  return item;
end
$$;

create function private.seo_observe(tenant uuid, item uuid, input jsonb) returns void
language plpgsql set search_path='' as $$
declare r public.keyword_rankings%rowtype;
begin
  if not private.can_manage(tenant) then raise exception 'Ranking entry is restricted' using errcode='42501'; end if;
  perform 1 from public.keywords where workspace_id=tenant and id=item and deleted_at is null for share;
  if not found then raise exception 'Keyword unavailable' using errcode='22023'; end if;
  r := jsonb_populate_record(null::public.keyword_rankings,input);
  if r.source is null or r.source not in ('manual','gsc') or r.observed_on is null
    or r.observed_on > (now() at time zone 'Asia/Jakarta')::date
    or (r.source='manual' and r.position is null)
    or (r.source='gsc' and r.average_position is null and r.impressions is null and r.clicks is null)
    or (r.clicks is not null and r.impressions is null) then
    raise exception 'Invalid ranking observation' using errcode='22023';
  end if;
  insert into public.keyword_rankings(workspace_id,keyword_id,observed_on,source,position,average_position,
    impressions,clicks,ranking_url,location,device)
  values(tenant,item,r.observed_on,r.source,r.position,r.average_position,r.impressions,r.clicks,r.ranking_url,r.location,r.device)
  on conflict (workspace_id,keyword_id,source,observed_on,location,device,ranking_url)
  do update set position=excluded.position,average_position=excluded.average_position,impressions=excluded.impressions,
    clicks=excluded.clicks,deleted_at=null;
end
$$;

create function private.seo_article_save(tenant uuid, item uuid, input jsonb) returns uuid
language plpgsql set search_path='' as $$
declare
  article public.seo_articles%rowtype;
  content public.contents%rowtype;
  detail public.seo_articles%rowtype;
  manager boolean := private.can_manage(tenant);
  actor uuid := auth.uid();
  next_stage text;
  article_title text := btrim(input->>'title');
  article_brief text := coalesce(input->>'brief','');
  writer uuid := nullif(input->>'writer_id','')::uuid;
  reviewer uuid := nullif(input->>'reviewer_id','')::uuid;
  deadline date := nullif(input->>'production_deadline','')::date;
  primary_id uuid := nullif(input->>'primary_id','')::uuid;
  secondary_ids uuid[];
  scheduled timestamptz := nullif(input->>'scheduled_at','')::timestamptz;
  actual timestamptz := nullif(input->>'published_at','')::timestamptz;
  live_url text := nullif(input->>'published_url','');
  website uuid;
  publication public.content_publications%rowtype;
begin
  if not private.can_edit(tenant) then raise exception 'Article editing is restricted' using errcode='42501'; end if;
  if item is not null then
    select a.* into article from public.seo_articles a
      where a.workspace_id=tenant and a.id=item and a.deleted_at is null for update;
    select c.* into content from public.contents c
      where c.workspace_id=tenant and c.id=article.content_id and c.kind='seo' and c.deleted_at is null for update;
    if content.id is null or (not manager and actor is distinct from content.owner_id
      and actor is distinct from content.writer_id and actor is distinct from content.reviewer_id) then
      raise exception 'Article editing is restricted' using errcode='42501';
    end if;
    if article.updated_at is distinct from nullif(input->>'version','')::timestamptz then
      raise exception 'Article changed. Reload before saving' using errcode='40001';
    end if;
  end if;

  detail := jsonb_populate_record(null::public.seo_articles,input);
  next_stage := coalesce(detail.stage,article.stage,'keyword_research');
  if not manager and item is not null and not (
    (article.stage='seo_review' and actor=content.reviewer_id) or
    (article.stage in ('keyword_research','content_brief','writing','editing','revision','content_update')
      and (actor=content.owner_id or actor=content.writer_id))
  ) is true then
    raise exception 'Article editing is restricted in this stage' using errcode='42501';
  end if;
  if not manager and (item is null or actor is distinct from content.reviewer_id) then
    writer := coalesce(content.writer_id,content.owner_id,actor);
    reviewer := content.reviewer_id;
  elsif not manager then
    writer := content.writer_id;
    reviewer := content.reviewer_id;
  end if;
  if not private.seo_member(tenant,writer) and writer is distinct from content.writer_id
    or not private.seo_member(tenant,reviewer) and reviewer is distinct from content.reviewer_id then
    raise exception 'Assignments require active members' using errcode='22023';
  end if;

  if item is null and next_stage <> 'keyword_research' then
    raise exception 'Start at Keyword Research' using errcode='22023';
  elsif item is not null and next_stage <> article.stage then
    if not (case article.stage
      when 'keyword_research' then next_stage='content_brief'
      when 'content_brief' then next_stage='writing'
      when 'writing' then next_stage='editing'
      when 'editing' then next_stage='seo_review'
      when 'seo_review' then (manager or actor=content.reviewer_id) and
        (next_stage='revision' or next_stage='approved' and manager)
      when 'revision' then next_stage='seo_review'
      when 'approved' then manager and next_stage='scheduled'
      when 'scheduled' then manager and next_stage='published'
      when 'published' then next_stage='monitoring'
      when 'monitoring' then next_stage='content_update'
      when 'content_update' then next_stage='writing'
      else false end) is true then
      raise exception 'Invalid stage or insufficient permission' using errcode='42501';
    end if;
  end if;

  select coalesce(array_agg(v::uuid),'{}') into secondary_ids
    from unnest(private.seo_strings(input->'secondary_ids',200,36)) v;
  if primary_id=any(secondary_ids) or exists (
    select 1 from unnest(secondary_ids || array_remove(array[primary_id],null)) selected(keyword_id)
    where not exists (select 1 from public.keywords k where k.workspace_id=tenant and k.id=selected.keyword_id and k.deleted_at is null)
  ) then raise exception 'Invalid or unavailable keyword selection' using errcode='22023'; end if;
  if article_title is null or length(article_brief)>30000 or length(detail.outline)>30000 or length(detail.slug)>200
    or length(detail.meta_title)>200 or length(detail.meta_description)>500 then
    raise exception 'Article text exceeds allowed length' using errcode='22023';
  end if;

  if item is null then
    insert into public.contents(workspace_id,owner_id,kind,title,brief,writer_id,reviewer_id,production_deadline)
      values(tenant,actor,'seo',article_title,article_brief,writer,reviewer,deadline) returning * into content;
    insert into public.seo_articles(workspace_id,content_id,slug)
      values(tenant,content.id,detail.slug) returning id into item;
  end if;

  update public.contents set title=article_title,brief=article_brief,writer_id=writer,reviewer_id=reviewer,
    production_deadline=deadline,status=case next_stage
      when 'seo_review' then 'in_review' when 'revision' then 'changes_requested'
      when 'approved' then 'approved' when 'scheduled' then 'approved' when 'published' then 'approved'
      when 'monitoring' then 'approved' when 'content_update' then 'approved' else 'draft' end
    where workspace_id=tenant and id=content.id;

  if manager and next_stage in ('scheduled','published') then
    select id into website from public.platforms where workspace_id=tenant and code='website' and deleted_at is null;
    if website is null then
      insert into public.platforms(workspace_id,code,label) values(tenant,'website','Website') on conflict do nothing;
      select id into website from public.platforms where workspace_id=tenant and code='website' and deleted_at is null;
    end if;
    if article.stage='published' then
      select p.* into publication from public.content_publications p
        where p.workspace_id=tenant and p.content_id=content.id and p.platform_id=website
          and p.status='published' and p.deleted_at is null order by p.published_at desc,p.id limit 1;
    else
      select p.* into publication from public.content_publications p
        where p.workspace_id=tenant and p.content_id=content.id and p.platform_id=website
          and p.status='scheduled' and p.deleted_at is null order by p.scheduled_at desc,p.id limit 1;
    end if;
    if scheduled is null or (next_stage='published' and
      (actual is null or actual>now() or live_url is null or length(live_url)>2048)) then
      raise exception 'Provide valid website publication dates and URL' using errcode='22023';
    end if;
    if publication.id is null then
      insert into public.content_publications(workspace_id,content_id,platform_id,scheduled_at,status,published_at,published_url)
        values(tenant,content.id,website,scheduled,next_stage,case when next_stage='published' then actual end,
          case when next_stage='published' then live_url end);
    else
      update public.content_publications set scheduled_at=scheduled,status=next_stage,
        published_at=case when next_stage='published' then actual end,
        published_url=case when next_stage='published' then live_url end
      where id=publication.id;
    end if;
  end if;

  update public.seo_articles set slug=detail.slug,outline=detail.outline,meta_title=detail.meta_title,
    meta_description=detail.meta_description,canonical_url=detail.canonical_url,stage=next_stage,
    search_intent=detail.search_intent,cluster=detail.cluster,pillar_url=detail.pillar_url,article_type=detail.article_type,
    target_word_count=detail.target_word_count,competitor_refs=private.seo_links(input->'competitor_refs'),
    internal_links=private.seo_links(input->'internal_links'),external_refs=private.seo_links(input->'external_refs'),
    featured_image=detail.featured_image,indexing_status=detail.indexing_status,
    checklist_done=private.seo_strings(input->'checklist_done',100,100),schema_applicable=coalesce(detail.schema_applicable,false)
    where id=item and workspace_id=tenant;

  update public.article_keywords set deleted_at=now() where workspace_id=tenant and article_id=item
    and deleted_at is null and (keyword_id is distinct from primary_id and not keyword_id=any(secondary_ids)
      or is_primary and keyword_id is distinct from primary_id);
  insert into public.article_keywords(workspace_id,article_id,keyword_id,is_primary)
    select tenant,item,id,id is not distinct from primary_id
    from unnest(secondary_ids || array_remove(array[primary_id],null)) id
  on conflict(workspace_id,article_id,keyword_id) do update set deleted_at=null,is_primary=excluded.is_primary
    where article_keywords.deleted_at is not null or article_keywords.is_primary is distinct from excluded.is_primary;
  return item;
end
$$;

create function private.seo_keyword_map(tenant uuid, item uuid, input jsonb) returns void
language plpgsql set search_path='' as $$
declare ids uuid[];
begin
  if not private.can_manage(tenant) then raise exception 'Keyword mapping is restricted' using errcode='42501'; end if;
  perform 1 from public.keywords where workspace_id=tenant and id=item and deleted_at is null;
  if not found then raise exception 'Keyword unavailable' using errcode='22023'; end if;
  select coalesce(array_agg(v::uuid),'{}') into ids from unnest(private.seo_strings(input->'articles',500,36)) v;
  perform 1 from public.seo_articles a join public.contents c on c.workspace_id=a.workspace_id and c.id=a.content_id
    where a.workspace_id=tenant and a.deleted_at is null and c.deleted_at is null and
      (a.id=any(ids) or exists(select 1 from public.article_keywords x
        where x.workspace_id=tenant and x.article_id=a.id and x.keyword_id=item and x.deleted_at is null))
    order by a.id for update of a;
  if exists(select 1 from unnest(ids) selected(article_id) where not exists (
    select 1 from public.seo_articles a join public.contents c on c.workspace_id=a.workspace_id and c.id=a.content_id
    where a.workspace_id=tenant and a.id=selected.article_id and a.deleted_at is null and c.deleted_at is null
  )) then raise exception 'Article unavailable' using errcode='22023'; end if;
  if exists(select 1 from public.article_keywords x join public.seo_articles a on a.workspace_id=x.workspace_id and a.id=x.article_id
    where x.workspace_id=tenant and x.keyword_id=item and x.deleted_at is null and x.is_primary
      and a.deleted_at is null and not x.article_id=any(ids)) then
    raise exception 'Change the primary keyword in its article before unlinking' using errcode='22023';
  end if;
  with removed as (
    update public.article_keywords set deleted_at=now() where workspace_id=tenant and keyword_id=item
      and deleted_at is null and not is_primary and not article_id=any(ids) returning article_id
  ), added as (
    insert into public.article_keywords(workspace_id,article_id,keyword_id)
      select tenant,id,item from unnest(ids) id
    on conflict (workspace_id,article_id,keyword_id) do update set deleted_at=null,is_primary=false
      where article_keywords.deleted_at is not null returning article_id
  )
  update public.seo_articles set updated_at=now() where workspace_id=tenant and deleted_at is null
    and id in (select article_id from removed union select article_id from added);
end
$$;

create function private.seo_write(tenant uuid, operation text, item uuid, input jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare row_data jsonb; new_id uuid; content uuid; row_number integer := 1;
begin
  if operation is null or tenant is null or jsonb_typeof(input) is distinct from 'object' then
    raise exception 'Invalid SEO request' using errcode='22023';
  end if;
  if operation='article' then return private.seo_article_save(tenant,item,input); end if;
  if not private.can_manage(tenant) then raise exception 'Management permission required' using errcode='42501'; end if;
  case operation
    when 'keyword' then return private.seo_keyword_save(tenant,item,input);
    when 'rank' then perform private.seo_observe(tenant,item,input);
    when 'map' then perform private.seo_keyword_map(tenant,item,input);
    when 'archive_keyword' then
      update public.keywords set deleted_at=now() where workspace_id=tenant and id=item and deleted_at is null;
      if not found then raise exception 'Keyword unavailable' using errcode='22023'; end if;
    when 'archive_article' then
      update public.seo_articles set deleted_at=now() where workspace_id=tenant and id=item and deleted_at is null
        returning content_id into content;
      if not found then raise exception 'Article unavailable' using errcode='22023'; end if;
      update public.contents set deleted_at=now() where workspace_id=tenant and id=content;
    when 'settings' then
      if jsonb_typeof(input->'checklist') is distinct from 'array' or jsonb_array_length(input->'checklist')>100
        or exists(select 1 from jsonb_array_elements(input->'checklist') v where
          jsonb_typeof(v) is distinct from 'object' or coalesce(v->>'id','') !~ '^[a-z0-9_-]{1,100}$'
          or length(coalesce(v->>'label','')) not between 1 and 150) or
        (select count(distinct v->>'id') from jsonb_array_elements(input->'checklist') v) <> jsonb_array_length(input->'checklist')
      then raise exception 'Invalid checklist configuration' using errcode='22023'; end if;
      insert into public.seo_settings(workspace_id,clusters,checklist)
        values(tenant,private.seo_strings(input->'clusters',100,150),input->'checklist')
        on conflict(workspace_id) do update set clusters=excluded.clusters,checklist=excluded.checklist;
    when 'import' then
      if jsonb_typeof(input->'rows') is distinct from 'array' or jsonb_array_length(input->'rows') not between 1 and 500 then
        raise exception 'Import 1–500 rows' using errcode='22023';
      end if;
      for row_data in select value from jsonb_array_elements(input->'rows') loop
        row_number := row_number + 1;
        begin
          new_id := private.seo_keyword_save(tenant,null,row_data->'keyword');
          if row_data ? 'ranking' then perform private.seo_observe(tenant,new_id,row_data->'ranking'); end if;
        exception when unique_violation or check_violation or invalid_parameter_value or data_exception then
          raise exception 'CSV row % is invalid or already exists',row_number using errcode='22023';
        end;
      end loop;
    else raise exception 'Invalid SEO operation' using errcode='22023';
  end case;
  return item;
end
$$;

create function public.seo_write(tenant uuid, operation text, item uuid, input jsonb) returns uuid
language sql security invoker set search_path='' as $$
  select private.seo_write(tenant,operation,item,input)
$$;

revoke all on function private.seo_member(uuid,uuid),private.seo_strings(jsonb,integer,integer),private.seo_links(jsonb),
  private.seo_keyword_save(uuid,uuid,jsonb),private.seo_observe(uuid,uuid,jsonb),private.seo_article_save(uuid,uuid,jsonb),
  private.seo_keyword_map(uuid,uuid,jsonb),private.seo_write(uuid,text,uuid,jsonb),public.seo_write(uuid,text,uuid,jsonb)
  from public,anon,authenticated;
grant execute on function private.seo_write(uuid,text,uuid,jsonb),public.seo_write(uuid,text,uuid,jsonb) to authenticated;
