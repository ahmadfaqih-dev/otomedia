-- Campaign strategy, reporting inputs, and guarded cross-module changes.
alter table public.campaigns
  drop constraint campaigns_status_check,
  add constraint campaigns_status_check check (status in
    ('draft','planning','approved','in_progress','active','completed','evaluated','archived','on_hold','cancelled')),
  add constraint campaigns_archive_state check (status <> 'archived' or deleted_at is not null),
  add column description text not null default '' check (length(description) <= 10000),
  add column objective text not null default '' check (length(objective) <= 5000),
  add column campaign_type text not null default '' check (length(campaign_type) <= 100),
  add column audience text not null default '' check (length(audience) <= 5000),
  add column key_message text not null default '' check (length(key_message) <= 5000),
  add column brief text not null default '' check (length(brief) <= 20000),
  add column landing_page text check (length(landing_page) <= 2048 and landing_page ~ '^https?://[^/@[:space:]]+([/?#][^[:space:]]*)?$'),
  add column planned_budget numeric(15,0) check (planned_budget between 0 and 999999999999999),
  add column actual_spending numeric(15,0) check (actual_spending between 0 and 999999999999999),
  add column team_ids uuid[] not null default '{}' check (cardinality(team_ids) <= 100),
  add column channels text[] not null default '{}' check (cardinality(channels) <= 30),
  add column utm jsonb not null default '{}',
  add column asset_links jsonb not null default '[]',
  add column kpis jsonb not null default '[]',
  add column kpis_configured boolean not null default false;

-- Keep the legacy active key for Live so existing calendar/reminder logic remains compatible.
create or replace function private.archive_campaign(tenant uuid, campaign uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not private.can_manage(tenant) then
    raise exception 'Campaign management is not authorized' using errcode = '42501';
  end if;
  update public.campaigns set deleted_at = now(), status = 'archived'
    where workspace_id = tenant and id = campaign and deleted_at is null;
  return found;
end;
$$;

-- Normal operational queries keep their existing RLS and omit archived campaigns.
create function private.archived_campaigns(tenant uuid, item uuid) returns setof public.campaigns
language sql stable security definer set search_path = '' as $$
  select c.* from public.campaigns c
  where c.workspace_id = tenant and c.deleted_at is not null
    and (item is null or c.id = item) and private.workspace_role(tenant) is not null
  order by c.name, c.id
$$;

create function private.campaign_write(tenant uuid, item uuid, operation text, payload jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  current_row public.campaigns;
  changes public.campaigns;
  entry jsonb;
  linked uuid;
  copied_kpis jsonb;
begin
  if not private.can_manage(tenant) then
    raise exception 'Campaign management is not authorized' using errcode = '42501';
  end if;
  if operation <> 'create' then
    select * into strict current_row from public.campaigns c
      where c.workspace_id = tenant and c.id = item and c.deleted_at is null for update;
  end if;

  if operation in ('create','edit') then
    changes := jsonb_populate_record(null::public.campaigns, payload);
    if changes.status = 'archived' or changes.team_ids is null or changes.channels is null
      or (changes.owner_id is distinct from current_row.owner_id and not private.seo_member(tenant, changes.owner_id))
      or exists (select 1 from unnest(changes.team_ids) member
        where member is null or (not coalesce(member = any(current_row.team_ids), false)
          and not private.seo_member(tenant, member)))
      or exists (select 1 from unnest(changes.channels) channel
        where channel is null or length(btrim(channel)) not between 1 and 80)
      or jsonb_typeof(changes.utm) is distinct from 'object'
      or jsonb_typeof(changes.kpis) is distinct from 'array'
      or jsonb_typeof(changes.asset_links) is distinct from 'array'
    then raise exception 'Invalid campaign fields' using errcode = '23514'; end if;

    if jsonb_array_length(changes.kpis) > 50 or jsonb_array_length(changes.asset_links) > 50
      or exists (select 1 from jsonb_each(changes.utm) u
        where u.key not in ('source','medium','campaign','term','content')
          or jsonb_typeof(u.value) <> 'string' or length(u.value #>> '{}') > 200)
      or (select count(*) <> count(distinct lower(k->>'name')) from jsonb_array_elements(changes.kpis) k)
    then raise exception 'Invalid campaign tracking fields' using errcode = '23514'; end if;

    for entry in select value from jsonb_array_elements(changes.kpis) loop
      if jsonb_typeof(entry) <> 'object' or jsonb_typeof(entry->'name') is distinct from 'string'
        or length(btrim(entry->>'name')) not between 1 and 100
        or coalesce(entry->>'unit','') not in ('count','percent','idr')
        or coalesce(entry->>'direction','') not in ('at_least','at_most')
        or coalesce(entry->>'source','') not in ('manual','published','budget','conversion','cpl')
        or (entry->>'source' in ('budget','conversion') and entry->>'unit' <> 'percent')
        or (entry->>'source' = 'cpl' and entry->>'unit' <> 'idr')
        or (entry->>'source' = 'published' and entry->>'unit' <> 'count')
        or (entry->>'source' <> 'manual' and entry->>'actual' is not null)
        or coalesce(jsonb_typeof(entry->'target'),'null') not in ('null','number')
        or coalesce(jsonb_typeof(entry->'actual'),'null') not in ('null','number')
        or coalesce((entry->>'target')::numeric,0) not between 0 and 999999999999999
        or coalesce((entry->>'actual')::numeric,0) not between 0 and 999999999999999
        or coalesce(length(entry->>'evidence'),0) > 200
      then raise exception 'Invalid campaign KPI' using errcode = '23514'; end if;
    end loop;
    for entry in select value from jsonb_array_elements(changes.asset_links) loop
      if jsonb_typeof(entry) <> 'object' or jsonb_typeof(entry->'name') is distinct from 'string'
        or length(btrim(entry->>'name')) not between 1 and 150
        or coalesce(entry->>'url','') !~ '^https?://[^/@[:space:]]+([/?#][^[:space:]]*)?$'
        or length(entry->>'url') > 2048
      then raise exception 'Invalid campaign asset' using errcode = '23514'; end if;
    end loop;

    if operation = 'create' then
      insert into public.campaigns(workspace_id, slug, name, status, owner_id, starts_on, ends_on,
        description, objective, campaign_type, audience, key_message, brief, landing_page,
        planned_budget, actual_spending, team_ids, channels, utm, asset_links, kpis, kpis_configured)
      values (tenant, gen_random_uuid()::text, changes.name, changes.status, changes.owner_id, changes.starts_on, changes.ends_on,
        changes.description, changes.objective, changes.campaign_type, changes.audience, changes.key_message, changes.brief,
        changes.landing_page, changes.planned_budget, changes.actual_spending, changes.team_ids, changes.channels,
        changes.utm, changes.asset_links, changes.kpis, true) returning id into item;
    else
      if current_row.updated_at is distinct from (payload->>'version')::timestamptz then
        raise exception 'Campaign changed. Reload before saving.' using errcode = '40001';
      end if;
      update public.campaigns set name=changes.name, status=changes.status, owner_id=changes.owner_id,
        starts_on=changes.starts_on, ends_on=changes.ends_on, description=changes.description, objective=changes.objective,
        campaign_type=changes.campaign_type, audience=changes.audience, key_message=changes.key_message, brief=changes.brief,
        landing_page=changes.landing_page, planned_budget=changes.planned_budget, actual_spending=changes.actual_spending,
        team_ids=changes.team_ids, channels=changes.channels, utm=changes.utm, asset_links=changes.asset_links,
        kpis=changes.kpis, kpis_configured=true
      where workspace_id=tenant and id=item;
    end if;
  elsif operation = 'duplicate' then
    if not private.seo_member(tenant, current_row.owner_id) then
      raise exception 'Select an active owner before duplicating' using errcode = '23514';
    end if;
    select coalesce(jsonb_agg(k - 'actual' - 'evidence' order by ordinality), '[]') into copied_kpis
      from jsonb_array_elements(current_row.kpis) with ordinality as metrics(k, ordinality);
    insert into public.campaigns(workspace_id, slug, name, status, owner_id, starts_on, ends_on,
      description, objective, campaign_type, audience, key_message, brief, landing_page,
      planned_budget, team_ids, channels, utm, asset_links, kpis, kpis_configured)
    values (tenant, gen_random_uuid()::text, left(current_row.name,193)||' (copy)', 'draft',
      current_row.owner_id, current_row.starts_on, current_row.ends_on, current_row.description, current_row.objective,
      current_row.campaign_type, current_row.audience, current_row.key_message, current_row.brief,
      current_row.landing_page, current_row.planned_budget,
      array(select member from unnest(current_row.team_ids) member where private.seo_member(tenant, member)),
      current_row.channels, current_row.utm - 'campaign', current_row.asset_links, copied_kpis,
      current_row.kpis_configured) returning id into item;
  elsif operation in ('link_content','unlink_content','link_task','unlink_task') then
    linked := (payload->>'record')::uuid;
    if operation in ('link_content','unlink_content') then
      perform 1 from public.contents c where c.workspace_id=tenant and c.id=linked and c.deleted_at is null
        and private.can_read_content(tenant, linked) for update;
      if not found then raise exception 'Content unavailable' using errcode = '42501'; end if;
      if operation = 'link_content' then
        if exists (select 1 from public.campaign_contents cc join public.campaigns other
          on other.workspace_id=cc.workspace_id and other.id=cc.campaign_id and other.deleted_at is null
          where cc.workspace_id=tenant and cc.content_id=linked and cc.deleted_at is null and cc.campaign_id<>item)
        then raise exception 'Content is already assigned to another active campaign' using errcode = '23505'; end if;
        insert into public.campaign_contents(workspace_id,campaign_id,content_id) values (tenant,item,linked)
          on conflict (workspace_id,campaign_id,content_id) do update set deleted_at=null, deleted_by=null
          where campaign_contents.deleted_at is not null;
      else
        update public.campaign_contents set deleted_at=now()
          where workspace_id=tenant and campaign_id=item and content_id=linked and deleted_at is null;
      end if;
    else
      update public.tasks t set campaign_id=case when operation='link_task' then item else null end, version=version+1
        where t.workspace_id=tenant and t.id=linked and t.deleted_at is null and private.can_read_task(tenant,linked)
          and (t.campaign_id=item or (operation='link_task' and (t.campaign_id is null or exists (
            select 1 from public.campaigns old where old.workspace_id=tenant and old.id=t.campaign_id and old.deleted_at is not null
          ))));
      if not found then raise exception 'Task unavailable or assigned to another campaign' using errcode = '23505'; end if;
    end if;
  else
    raise exception 'Invalid campaign operation' using errcode = '22023';
  end if;
  return item;
end;
$$;

create function public.archived_campaigns(tenant uuid, item uuid default null) returns setof public.campaigns
language sql stable security invoker set search_path = '' as $$
  select * from private.archived_campaigns(tenant,item)
$$;
create function public.campaign_write(tenant uuid, item uuid, operation text, payload jsonb) returns uuid
language sql security invoker set search_path = '' as $$
  select private.campaign_write(tenant,item,operation,payload)
$$;

create function private.campaign_attribution(tenant uuid, item uuid)
returns table(content_ids uuid[], targets jsonb)
language sql stable security definer set search_path = '' as $$
  select array(select cc.content_id from public.campaign_contents cc
    where cc.workspace_id=tenant and cc.campaign_id=item and cc.deleted_at is null
      and private.can_read_content(tenant,cc.content_id)),
    coalesce((select jsonb_agg(jsonb_build_object('id', mt.id, 'month_start', mt.month_start,
      'metric_code', mt.metric_code, 'target_value', mt.target_value) order by mt.month_start,mt.metric_code)
    from public.marketing_targets mt
    where mt.workspace_id=tenant and mt.campaign_id=item and mt.deleted_at is null), '[]')
  where private.workspace_role(tenant) is not null
    and exists (select 1 from public.campaigns c where c.workspace_id=tenant and c.id=item)
$$;
create function public.campaign_attribution(tenant uuid, item uuid)
returns table(content_ids uuid[], targets jsonb)
language sql stable security invoker set search_path = '' as $$
  select * from private.campaign_attribution(tenant,item)
$$;

revoke all on function private.archived_campaigns(uuid,uuid), public.archived_campaigns(uuid,uuid),
  private.campaign_write(uuid,uuid,text,jsonb), public.campaign_write(uuid,uuid,text,jsonb),
  private.campaign_attribution(uuid,uuid), public.campaign_attribution(uuid,uuid) from public, anon, authenticated;
grant execute on function private.archived_campaigns(uuid,uuid), public.archived_campaigns(uuid,uuid),
  private.campaign_write(uuid,uuid,text,jsonb), public.campaign_write(uuid,uuid,text,jsonb),
  private.campaign_attribution(uuid,uuid), public.campaign_attribution(uuid,uuid) to authenticated;
