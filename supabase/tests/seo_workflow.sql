-- Execute against an isolated local database after applying the SEO migration.
begin;
insert into auth.users(id,aud,role,email) values
 ('5e000000-0000-0000-0000-000000000001','authenticated','authenticated','seo-manager@example.invalid'),
 ('5e000000-0000-0000-0000-000000000002','authenticated','authenticated','seo-writer@example.invalid'),
 ('5e000000-0000-0000-0000-000000000003','authenticated','authenticated','seo-viewer@example.invalid');
insert into public.workspaces(id,slug,name) values
 ('5e100000-0000-0000-0000-000000000001','seo-test','SEO Test'),
 ('5e100000-0000-0000-0000-000000000002','seo-private','Private SEO');
insert into public.workspace_members(workspace_id,user_id,role_code) values
 ('5e100000-0000-0000-0000-000000000001','5e000000-0000-0000-0000-000000000001','marketing_manager'),
 ('5e100000-0000-0000-0000-000000000001','5e000000-0000-0000-0000-000000000002','team_member'),
 ('5e100000-0000-0000-0000-000000000001','5e000000-0000-0000-0000-000000000003','viewer'),
 ('5e100000-0000-0000-0000-000000000002','5e000000-0000-0000-0000-000000000001','marketing_manager');

set local role authenticated;
set local request.jwt.claim.sub = '5e000000-0000-0000-0000-000000000001';
do $$
declare
  tenant constant uuid := '5e100000-0000-0000-0000-000000000001';
  other constant uuid := '5e100000-0000-0000-0000-000000000002';
  manager constant uuid := '5e000000-0000-0000-0000-000000000001';
  writer constant uuid := '5e000000-0000-0000-0000-000000000002';
  viewer constant uuid := '5e000000-0000-0000-0000-000000000003';
  kw jsonb := '{"term":"Bus branding","locale":"id-ID","priority":"normal","device":"desktop","location":"Jakarta","tracked":true,"target_url":"https://example.invalid/bus","tags":["bus"]}';
  article jsonb;
  stages text[] := array['content_brief','writing','editing','seo_review','revision','seo_review','approved','scheduled','published','monitoring','content_update','writing'];
  stage text;
  first_article uuid;
  second_id uuid;
  published_id uuid;
  keyword uuid;
  external_keyword uuid;
  prior timestamptz;
begin
  keyword := public.seo_write(tenant,'keyword',null,kw);
  external_keyword := public.seo_write(other,'keyword',null,kw);
  perform public.seo_write(tenant,'keyword',keyword,kw || '{"difficulty":53.5,"term":"Bus advertising"}');
  if not exists (select 1 from public.keywords k where k.id=keyword and k.difficulty=53.5 and k.search_volume is null) then
    raise exception 'Keyword edit fabricated or lost metrics';
  end if;
  perform public.seo_write(tenant,'rank',keyword,'{"source":"manual","observed_on":"2026-01-01","position":8,"location":"Jakarta","device":"desktop"}');
  perform public.seo_write(tenant,'rank',keyword,'{"source":"gsc","observed_on":"2026-01-01","average_position":6.7,"location":"Jakarta","device":"desktop","impressions":100,"clicks":5}');
  if (select count(*) from public.keyword_rankings where keyword_id=keyword)<>2 then raise exception 'Sources merged'; end if;
  begin
    perform public.seo_write(tenant,'rank',keyword,'{"source":"gsc","observed_on":"2026-01-02","position":2,"device":"desktop","impressions":1,"clicks":3}');
    raise exception 'Invalid ranking accepted';
  exception when check_violation then null;
  end;

  article := jsonb_build_object('title','Bus advertising guide','slug','bus-advertising-guide','primary_id',keyword,
    'secondary_ids',jsonb_build_array(),'writer_id',writer,'reviewer_id',manager,'checklist_done',jsonb_build_array('keyword','meta_title'));
  first_article := public.seo_write(tenant,'article',null,article);
  second_id := public.seo_write(tenant,'article',null,article || '{"title":"Bus examples","slug":"bus-examples","primary_id":null}');
  published_id := public.seo_write(tenant,'article',null,'{"title":"Already live","slug":"already-live","stage":"published","published_at":"2026-01-01T10:00:00+07:00","published_url":"https://example.invalid/live"}');
  if not exists (select 1 from public.seo_articles a join public.content_publications p on p.content_id=a.content_id
    where a.id=published_id and a.stage='published' and p.status='published'
      and p.scheduled_at=p.published_at and p.published_url='https://example.invalid/live') then
    raise exception 'Starting at Publish did not create a website publication';
  end if;
  begin
    perform public.seo_write(tenant,'article',null,'{"title":"Missing publication","slug":"missing-publication","stage":"published"}');
    raise exception 'An initial publication was accepted without its date and URL';
  exception when invalid_parameter_value then null;
  end;
  perform public.seo_write(tenant,'map',keyword,jsonb_build_object('articles',jsonb_build_array(first_article,second_id)));
  if (select count(*) from public.article_keywords where keyword_id=keyword)<>2
    or not exists(select 1 from public.article_keywords where article_id=first_article and keyword_id=keyword and is_primary) then
    raise exception 'Keyword mapping lost primary or related article';
  end if;
  begin
    perform public.seo_write(tenant,'map',external_keyword,jsonb_build_object('articles',jsonb_build_array(first_article)));
    raise exception 'Cross-workspace relation accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.seo_write(tenant,'map',keyword,jsonb_build_object('articles',jsonb_build_array(second_id)));
    raise exception 'Primary relationship removed outside its article';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.seo_write(tenant,'article',first_article,article || '{"version":"2000-01-01T00:00:00Z"}');
    raise exception 'Stale version accepted';
  exception when serialization_failure then null;
  end;

  foreach stage in array stages loop
    select a.updated_at into prior from public.seo_articles a where a.id=first_article;
    article := article || jsonb_build_object('version',prior,'stage',stage,
      'scheduled_at','2026-01-01T09:00:00+07:00','published_at','2026-01-01T10:00:00+07:00',
      'published_url','https://example.invalid/bus');
    perform public.seo_write(tenant,'article',first_article,article);
  end loop;

  if not exists(select 1 from public.seo_articles a join public.content_publications p on p.content_id=a.content_id
    where a.id=first_article and a.stage='writing' and a.checklist_done @> array['keyword','meta_title']
      and p.status='published' and p.published_url='https://example.invalid/bus') then
    raise exception 'Workflow lost publication or checklist';
  end if;

  perform public.seo_write(tenant,'settings',null,'{"clusters":["Transport Advertising"],"checklist":[{"id":"keyword","label":"Primary keyword"}]}');
  if not exists(select 1 from public.seo_settings where workspace_id=tenant and clusters=array['Transport Advertising']) then
    raise exception 'Settings did not persist';
  end if;

  begin
    perform public.seo_write(tenant,'import',null,jsonb_build_object('rows',jsonb_build_array(
      jsonb_build_object('keyword',kw || '{"term":"Atomic import test"}'),
      jsonb_build_object('keyword',kw || '{"term":"Bus advertising"}'))));
    raise exception 'Duplicate CSV accepted';
  exception when invalid_parameter_value then
    if sqlerrm not like 'CSV row 3%' then raise; end if;
  end;
  if exists (select 1 from public.keywords where term='Atomic import test') then raise exception 'Partial import persisted'; end if;
  perform public.seo_write(tenant,'import',null,jsonb_build_object('rows',jsonb_build_array(
    jsonb_build_object('keyword',kw || '{"term":"Valid import test"}'))));
  if not exists(select 1 from public.keywords where term='Valid import test' and workspace_id=tenant) then raise exception 'Import did not persist'; end if;

  perform set_config('request.jwt.claim.sub',viewer::text,true);
  if exists(select 1 from public.keywords where workspace_id=other) then raise exception 'Foreign workspace visible'; end if;
  begin
    perform public.seo_write(tenant,'article',null,article);
    raise exception 'Viewer can write articles';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.seo_write(tenant,'archive_keyword',keyword,'{}');
    raise exception 'Viewer can archive keywords';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub',writer::text,true);
  published_id := public.seo_write(tenant,'article',null,'{"title":"Writer brief","slug":"writer-brief","stage":"content_brief"}');
  if not exists (select 1 from public.seo_articles a where a.id=published_id and a.stage='content_brief') then
    raise exception 'Writer could not start at Content brief';
  end if;
  begin
    perform public.seo_write(tenant,'article',null,'{"title":"Writer publication","slug":"writer-publication","stage":"published","published_at":"2026-01-01T10:00:00+07:00","published_url":"https://example.invalid/writer"}');
    raise exception 'Writer can create published articles';
  exception when insufficient_privilege then null;
  end;
  select a.updated_at into prior from public.seo_articles a where a.id=first_article;
  perform public.seo_write(tenant,'article',first_article,article || jsonb_build_object('version',prior,'stage','editing'));
  begin
    perform public.seo_write(tenant,'keyword',null,kw);
    raise exception 'Writer can manage keywords';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub',manager::text,true);
  perform public.seo_write(tenant,'archive_keyword',keyword,'{}');
  perform public.seo_write(tenant,'archive_article',first_article,'{}');
  if exists(select 1 from public.keywords k where k.id=keyword) or exists(select 1 from public.seo_articles a where a.id=first_article) then
    raise exception 'Archived SEO record visible';
  end if;
end
$$;
rollback;
