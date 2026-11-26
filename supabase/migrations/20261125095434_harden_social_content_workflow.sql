-- Keep deployed migration history intact while adding the review and duplicate guards.
do $migration$
declare
  source text := pg_get_functiondef('private.social_write(uuid,text,jsonb)'::regprocedure);
begin
  if position('social_write.title' in source)=0 or position(E'declare\n  actor uuid' in source)=0 then
    raise exception 'Unexpected Social Media workflow definition';
  end if;
  source := replace(source,E'declare\n  actor uuid',E'<<mutation>>\ndeclare\n  actor uuid');
  source := replace(source,'social_write.title','mutation.title');
  source := replace(source,'    perform pg_advisory_xact_lock(hashtextextended(tenant::text', $review$
    if reviewer is not null and not exists (
      select 1 from public.workspace_members m where m.workspace_id=tenant and m.user_id=reviewer
        and m.status='active' and m.role_code in ('super_admin','marketing_manager','digital_marketing_lead')
    ) then raise exception 'Choose a reviewer with approval permissions'; end if;
    perform pg_advisory_xact_lock(hashtextextended(tenant::text$review$);
  source := replace(source,$original$      insert into public.platforms(workspace_id,code,label) values(tenant,'custom-'||gen_random_uuid(),title) returning id into item_id;$original$,$platform$
      perform pg_advisory_xact_lock(hashtextextended(tenant::text||':platform:'||lower(title),0));
      if exists (select 1 from public.platforms p where p.workspace_id=tenant and p.deleted_at is null
        and lower(btrim(p.label))=lower(title)) then raise exception 'A platform with this name exists' using errcode='23505'; end if;
      insert into public.platforms(workspace_id,code,label) values(tenant,'custom-'||gen_random_uuid(),title) returning id into item_id;
$platform$);
  source := replace(source,$original$select tenant,item_id,p.platform_id,p.caption,'planned' from public.content_publications p$original$,
    $copy$select distinct on (p.platform_id) tenant,item_id,p.platform_id,p.caption,'planned' from public.content_publications p$copy$);
  source := replace(source,$original$where p.content_id=item.id and p.workspace_id=tenant and p.deleted_at is null and p.status<>'cancelled';$original$,
    $copy$where p.content_id=item.id and p.workspace_id=tenant and p.deleted_at is null and p.status<>'cancelled'
        order by p.platform_id,p.updated_at desc,p.id;$copy$);
  execute source;
end
$migration$;
