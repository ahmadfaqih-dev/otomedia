create or replace function public.social_mutation(tenant uuid, operation text, input jsonb) returns uuid
language plpgsql security invoker set search_path='' as $$
declare
  item uuid;
begin
  if operation <> 'bulk_duplicate' then
    return private.social_write(tenant,operation,input);
  end if;
  if not private.can_manage(tenant) then
    raise exception 'Bulk duplication requires a management role' using errcode='42501';
  end if;
  if jsonb_typeof(input->'ids') is distinct from 'array' or coalesce(jsonb_array_length(input->'ids'),0) not between 1 and 100 then
    raise exception 'Select between 1 and 100 items' using errcode='23514';
  end if;
  for item in select distinct value::uuid from jsonb_array_elements_text(input->'ids') order by 1 loop
    perform private.social_write(tenant,'duplicate',jsonb_build_object('id',item));
  end loop;
  return null;
end $$;
