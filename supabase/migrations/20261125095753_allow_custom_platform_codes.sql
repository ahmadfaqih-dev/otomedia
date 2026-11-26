-- A generated custom platform code includes a UUID and the custom- prefix.
alter table public.platforms
  drop constraint platforms_code_check,
  add constraint platforms_code_check check (code ~ '^[a-z][a-z0-9_-]{1,63}$');
