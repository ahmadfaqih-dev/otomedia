-- Save a platform schedule and move the content in the same transaction.
do $migration$
declare
  source text := pg_get_functiondef('private.social_write(uuid,text,jsonb)'::regprocedure);
  transition_start constant text := $old$  elsif operation='transition' then
    if not coalesce(case item.social_stage$old$;
  schedule_branch constant text := $new$  elsif operation='schedule' then
    if not manager then
      raise exception 'Management role required to schedule content' using errcode='42501';
    end if;
    if item.social_stage<>'review' or platform is null or slot is null
      or (slot at time zone 'Asia/Jakarta')::date < (now() at time zone 'Asia/Jakarta')::date then
      raise exception 'Choose a platform and a publish date on or after today (WIB)' using errcode='23514';
    end if;

    select * into publication from public.content_publications p
      where p.workspace_id=tenant and p.content_id=item_id and p.platform_id=platform
        and p.deleted_at is null and p.status in ('planned','scheduled')
      order by (p.status='planned') desc, p.scheduled_at, p.id limit 1 for update;

    update public.contents set social_stage='scheduled',status='approved' where id=item_id;
    perform private.social_write(tenant,'publication',jsonb_build_object(
      'id',item_id,'publication',publication.id,'version',publication.updated_at,
      'platform',platform,'status','scheduled','schedule',slot,
      'caption',coalesce(publication.caption,item.social_details->>'caption')
    ));
    operation := 'transition';
    next_stage := 'scheduled';
  elsif operation='transition' then
    if not coalesce(case item.social_stage$new$;
  review_transition constant text := $old$      when 'review' then manager and (next_stage='scheduled' or
        (next_stage='revision' and (item.reviewer_id is null or item.reviewer_id=actor)))$old$;
  slot_guard constant text := $old$        or outcome='scheduled' and slot is null$old$;
  reschedule_guard constant text := $old$      update public.content_publications set scheduled_at=slot where id=publication.id;$old$;
begin
  if strpos(source,transition_start)=0 or strpos(source,review_transition)=0
    or strpos(source,slot_guard)=0 or strpos(source,reschedule_guard)=0 then
    raise exception 'Expected Social Media scheduling definition was not found';
  end if;

  source := replace(source,transition_start,schedule_branch);
  source := replace(source,review_transition,
    $new$      when 'review' then next_stage='revision' and manager and (item.reviewer_id is null or item.reviewer_id=actor)$new$);
  source := replace(source,slot_guard,$new$        or outcome='scheduled' and (slot is null or (slot is distinct from publication.scheduled_at
          and (slot at time zone 'Asia/Jakarta')::date < (now() at time zone 'Asia/Jakarta')::date))$new$);
  source := replace(source,reschedule_guard,$new$      if (slot at time zone 'Asia/Jakarta')::date < (now() at time zone 'Asia/Jakarta')::date then
        raise exception 'Choose a publish date on or after today (WIB)' using errcode='23514';
      end if;
      update public.content_publications set scheduled_at=slot where id=publication.id;$new$);
  execute source;
end
$migration$;
