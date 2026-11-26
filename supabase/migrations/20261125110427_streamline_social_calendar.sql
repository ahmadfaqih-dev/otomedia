-- Keep existing work visible when retiring the Briefing and Copywriting stages.
do $migration$
declare
  write_source text := pg_get_functiondef('private.social_write(uuid,text,jsonb)'::regprocedure);
  read_source text := pg_get_functiondef('private.social_read(uuid,jsonb)'::regprocedure);
begin
  if position('when ''planned'' then next_stage=''briefing''' in write_source)=0
    or position('or exists(select 1 from public.content_publications p' in read_source)=0 then
    raise exception 'Expected Social Media workflow definitions were not found';
  end if;

  write_source := replace(write_source,
    'when ''planned'' then next_stage=''briefing''', 'when ''planned'' then next_stage=''production''');
  write_source := replace(write_source,
    'when ''briefing'' then next_stage=''copywriting'' when ''copywriting'' then next_stage=''production''', '');
  write_source := replace(write_source, ',''briefing'',''copywriting''', '');
  execute write_source;

  read_source := replace(read_source,
    'coalesce(filters->>''month'','''')='''' or exists(select 1 from public.content_publications p',
    $filter$coalesce(filters->>'month','')='' or
      (coalesce(filters->>'platform','')='' and to_char(c.production_deadline,'YYYY-MM')=filters->>'month')
      or exists(select 1 from public.content_publications p$filter$);
  execute read_source;
end
$migration$;

update public.contents set social_stage='production'
where kind='social' and social_stage in ('briefing','copywriting');

alter table public.contents drop constraint contents_social_stage_check,
  add constraint contents_social_stage_check check (social_stage in
    ('idea','planned','production','review','revision','approved','scheduled','published','evaluated'));
