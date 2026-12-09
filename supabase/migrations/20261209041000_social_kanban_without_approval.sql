-- Advance the editorial board independently of per-platform publication records.
do $migration$
declare
  source text := pg_get_functiondef('private.social_write(uuid,text,jsonb)'::regprocedure);
  old_transitions constant text := $old$      when 'review' then next_stage in ('revision','approved') and manager and (item.reviewer_id is null or item.reviewer_id=actor)
      when 'approved' then next_stage='scheduled' and manager and exists(select 1 from public.content_publications
        where workspace_id=tenant and content_id=item_id and deleted_at is null and status='scheduled')
      when 'scheduled' then next_stage='published' and manager and exists(select 1 from public.content_publications
        where workspace_id=tenant and content_id=item_id and deleted_at is null and status='published')
        and not exists(select 1 from public.content_publications where workspace_id=tenant and content_id=item_id and deleted_at is null and status in ('planned','scheduled'))
      when 'published' then next_stage='evaluated' and manager else false end,false) then$old$;
  new_transitions constant text := $new$      when 'review' then manager and (next_stage='scheduled' or
        (next_stage='revision' and (item.reviewer_id is null or item.reviewer_id=actor)))
      when 'scheduled' then next_stage='published' and manager
      else false end,false) then$new$;
  old_publication_guard constant text := $old$        or outcome='scheduled' and slot is null
        or outcome in ('planned','scheduled') and item.social_stage in ('published','evaluated')$old$;
  new_publication_guard constant text := $new$        or outcome='scheduled' and slot is null
        or outcome in ('planned','scheduled') and item.social_stage='evaluated'$new$;
begin
  if strpos(source, old_transitions)=0 or strpos(source, old_publication_guard)=0 then
    raise exception 'Expected Social Media workflow definition was not found';
  end if;

  source := replace(source, old_transitions, new_transitions);
  source := replace(source, old_publication_guard, new_publication_guard);
  execute source;
end
$migration$;

-- Promote previously approved records with a channel schedule, and return the rest to Review.
with legacy as (
  select c.id, exists (
    select 1 from public.content_publications p
    where p.workspace_id=c.workspace_id and p.content_id=c.id
      and p.deleted_at is null and p.status in ('scheduled','published')
  ) as has_schedule
  from public.contents c
  where c.kind='social' and c.social_stage='approved'
)
update public.contents c
set social_stage=case when legacy.has_schedule then 'scheduled' else 'review' end,
    status=case when legacy.has_schedule then 'approved' else 'in_review' end
from legacy where c.id=legacy.id;
