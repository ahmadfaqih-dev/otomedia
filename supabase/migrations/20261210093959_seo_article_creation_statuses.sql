-- Allow new SEO articles to start at Content brief or record an existing publication.
create or replace function private.seo_article_save(tenant uuid, item uuid, input jsonb) returns uuid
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

  if item is null then
    if next_stage not in ('keyword_research','content_brief','published') then
      raise exception 'Choose Idea, Content brief or Publish for a new article' using errcode='22023';
    end if;
    if next_stage='published' then
      if not manager then
        raise exception 'Recording a publication requires a project manager' using errcode='42501';
      end if;
      scheduled := coalesce(scheduled,actual);
    end if;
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
