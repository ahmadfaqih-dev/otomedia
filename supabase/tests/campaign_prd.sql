begin;
insert into auth.users(id,aud,role,email) values
 ('7d000000-0000-0000-0000-000000000001','authenticated','authenticated','campaign-manager@example.invalid'),
 ('7d000000-0000-0000-0000-000000000002','authenticated','authenticated','campaign-viewer@example.invalid'),
 ('7d000000-0000-0000-0000-000000000003','authenticated','authenticated','campaign-outsider@example.invalid');
insert into public.workspaces(id,slug,name) values
 ('7d100000-0000-0000-0000-000000000001','campaign-test','Campaign Test'),
 ('7d100000-0000-0000-0000-000000000002','campaign-private','Campaign Private');
insert into public.workspace_members(workspace_id,user_id,role_code) values
 ('7d100000-0000-0000-0000-000000000001','7d000000-0000-0000-0000-000000000001','marketing_manager'),
 ('7d100000-0000-0000-0000-000000000001','7d000000-0000-0000-0000-000000000002','viewer'),
 ('7d100000-0000-0000-0000-000000000002','7d000000-0000-0000-0000-000000000003','marketing_manager');
insert into public.contents(id,workspace_id,owner_id,title,kind) values
 ('7d200000-0000-0000-0000-000000000001','7d100000-0000-0000-0000-000000000001','7d000000-0000-0000-0000-000000000001','Social fixture','social'),
 ('7d200000-0000-0000-0000-000000000002','7d100000-0000-0000-0000-000000000001','7d000000-0000-0000-0000-000000000001','SEO fixture','seo'),
 ('7d200000-0000-0000-0000-000000000003','7d100000-0000-0000-0000-000000000002','7d000000-0000-0000-0000-000000000003','Private fixture','social');
insert into public.tasks(id,workspace_id,title) values
 ('7d300000-0000-0000-0000-000000000001','7d100000-0000-0000-0000-000000000001','Campaign task');

set local role authenticated;
set local request.jwt.claim.sub='7d000000-0000-0000-0000-000000000001';
do $$
declare
  tenant constant uuid := '7d100000-0000-0000-0000-000000000001';
  private_tenant constant uuid := '7d100000-0000-0000-0000-000000000002';
  manager constant uuid := '7d000000-0000-0000-0000-000000000001';
  viewer constant uuid := '7d000000-0000-0000-0000-000000000002';
  outsider constant uuid := '7d000000-0000-0000-0000-000000000003';
  social constant uuid := '7d200000-0000-0000-0000-000000000001';
  seo constant uuid := '7d200000-0000-0000-0000-000000000002';
  private_content constant uuid := '7d200000-0000-0000-0000-000000000003';
  task_id constant uuid := '7d300000-0000-0000-0000-000000000001';
  campaign uuid;
  copied uuid;
  saved public.campaigns;
  payload jsonb := jsonb_build_object('name','Campaign fixture','status','planning','owner_id',manager,
    'starts_on','2030-01-01','ends_on','2030-01-31','description','Description','objective','Objective',
    'campaign_type','Brand Awareness','audience','Audience','key_message','Message','brief','Brief',
    'landing_page','https://example.invalid/landing','planned_budget',3000,'actual_spending',2000,
    'team_ids',jsonb_build_array(viewer),'channels','["Social","Website"]'::jsonb,
    'utm','{"source":"campaign","campaign":"fixture"}'::jsonb,
    'asset_links','[{"name":"Brief","url":"https://example.invalid/brief"}]'::jsonb,
    'kpis','[{"name":"Leads","unit":"count","source":"manual","direction":"at_least","target":10,"actual":3,"evidence":"Synthetic CRM"}]'::jsonb);
begin
  campaign := public.campaign_write(tenant,null,'create',payload);
  select * into strict saved from public.campaigns where id=campaign and workspace_id=tenant;
  if saved.status<>'planning' or saved.actual_spending<>2000 or not saved.kpis_configured or saved.team_ids<>array[viewer] then
    raise exception 'Campaign creation failed';
  end if;
  begin
    perform public.campaign_write(tenant,campaign,'edit',payload || '{"version":"2020-01-01","name":"Stale"}');
    raise exception 'Stale edit was accepted';
  exception when serialization_failure then null;
  end;
  perform public.campaign_write(tenant,campaign,'edit',payload || jsonb_build_object('version',saved.updated_at,'status','active'));
  if (select status from public.campaigns where id=campaign) is distinct from 'active' then raise exception 'Edit did not persist'; end if;
  begin
    perform public.campaign_write(tenant,null,'create',payload || jsonb_build_object('team_ids',jsonb_build_array(outsider)));
    raise exception 'Cross-project team member was accepted';
  exception when check_violation then null;
  end;
  begin
    perform public.campaign_write(tenant,null,'create',payload || '{"asset_links":[{"name":"Unsafe","url":"javascript:alert(1)"}]}');
    raise exception 'Invalid asset was accepted';
  exception when check_violation then null;
  end;
  perform public.campaign_write(tenant,campaign,'link_content',jsonb_build_object('record',social));
  perform public.campaign_write(tenant,campaign,'link_content',jsonb_build_object('record',social));
  perform public.campaign_write(tenant,campaign,'link_content',jsonb_build_object('record',seo));
  perform public.campaign_write(tenant,campaign,'link_task',jsonb_build_object('record',task_id));
  if (select cardinality(content_ids) from public.campaign_attribution(tenant,campaign)) is distinct from 2
    or (select campaign_id from public.tasks where id=task_id) is distinct from campaign then
    raise exception 'Relationships were not saved';
  end if;
  begin
    perform public.campaign_write(tenant,campaign,'link_content',jsonb_build_object('record',private_content));
    raise exception 'Private content linked across projects';
  exception when insufficient_privilege then null;
  end;
  copied := public.campaign_write(tenant,campaign,'duplicate','{}');
  select * into strict saved from public.campaigns where id=copied and workspace_id=tenant;
  if saved.status<>'draft' or saved.actual_spending is not null or (saved.kpis->0) ? 'actual'
    or saved.kpis->0->>'target' <> '10' or jsonb_array_length(saved.asset_links)<>1 or saved.utm ? 'campaign'
    or (select cardinality(content_ids) from public.campaign_attribution(tenant,copied))<>0 then
    raise exception 'Campaign duplicate used incorrect scope';
  end if;
  begin
    perform public.campaign_write(tenant,copied,'link_content',jsonb_build_object('record',social));
    raise exception 'Content linked to two active campaigns';
  exception when unique_violation then null;
  end;
  perform public.campaign_write(tenant,campaign,'unlink_content',jsonb_build_object('record',seo));
  perform public.campaign_write(tenant,campaign,'unlink_task',jsonb_build_object('record',task_id));
  if (select cardinality(content_ids) from public.campaign_attribution(tenant,campaign)) is distinct from 1
    or (select campaign_id from public.tasks where id=task_id) is not null then
    raise exception 'Relationships were not unlinked';
  end if;
  perform public.campaign_write(tenant,campaign,'link_content',jsonb_build_object('record',seo));

  -- Existing Meetings and administrative targets retain their campaign foreign keys.
  perform public.meeting_write(tenant,null,'save',jsonb_build_object('request_id',gen_random_uuid(),
    'organizer_id',manager,'campaign_id',campaign,'participants','[]'::jsonb,'title','Campaign briefing','category','review',
    'status','scheduled','reminder_minutes',0,'starts_at','2030-01-03 09:00+07','ends_at','2030-01-03 09:30+07'));
  perform public.catalog_write(tenant,'target',null,'save',jsonb_build_object('campaign_id',campaign,
    'month_start','2030-01-01','metric_code','social_posts','target_value',8));
  if not exists(select 1 from public.meetings where campaign_id=campaign)
    or (select targets->0->>'target_value' from public.campaign_attribution(tenant,campaign)) is distinct from '8' then
    raise exception 'Campaign meeting or monthly target unavailable';
  end if;
  if not public.archive_campaign(tenant,campaign) then raise exception 'Archive failed'; end if;
  if exists(select 1 from public.campaigns where id=campaign)
    or not exists(select 1 from public.archived_campaigns(tenant,campaign) where status='archived')
    or (select cardinality(content_ids) from public.campaign_attribution(tenant,campaign)) is distinct from 2 then
    raise exception 'Archive did not preserve historical data';
  end if;
  perform set_config('request.jwt.claim.sub',viewer::text,true);
  if not exists(select 1 from public.campaigns where id=copied) then raise exception 'Viewer cannot read'; end if;
  begin
    perform public.campaign_write(tenant,copied,'duplicate','{}');
    raise exception 'Viewer duplicated campaign';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.archive_campaign(tenant,copied);
    raise exception 'Viewer archived campaign';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub',outsider::text,true);
  if exists(select 1 from public.campaigns where id=copied)
    or exists(select 1 from public.archived_campaigns(tenant,campaign))
    or exists(select 1 from public.campaign_attribution(tenant,campaign)) then
    raise exception 'Cross-project data leaked';
  end if;
  begin
    perform public.campaign_write(private_tenant,copied,'duplicate','{}');
    raise exception 'Cross-project campaign copied';
  exception when no_data_found then null;
  end;
end $$;
rollback;
