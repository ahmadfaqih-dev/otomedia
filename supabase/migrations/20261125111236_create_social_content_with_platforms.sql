-- Reuse the tenant-checked content and publication writes in one transaction.
create function public.social_create(tenant uuid, input jsonb) returns uuid
language plpgsql security invoker set search_path='' as $$
declare
  selected jsonb := coalesce(input->'platforms','[]'::jsonb);
  platform_id uuid;
  content_id uuid;
begin
  if jsonb_typeof(selected) is distinct from 'array' then
    raise exception 'Invalid platform selection' using errcode='23514';
  end if;
  if jsonb_array_length(selected)>50 then
    raise exception 'Select up to 50 platforms' using errcode='23514';
  end if;
  content_id := private.social_write(tenant,'create',input);
  for platform_id in select distinct value::uuid from jsonb_array_elements_text(selected) loop
    perform private.social_write(tenant,'publication',jsonb_build_object(
      'id',content_id,'platform',platform_id,'status','planned','caption',input->'details'->>'caption'
    ));
  end loop;
  return content_id;
end
$$;
revoke all on function public.social_create(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.social_create(uuid,jsonb) to authenticated;
