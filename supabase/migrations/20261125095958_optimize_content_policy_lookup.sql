-- Cache the current user per statement in the legacy SEO policies.
alter policy contents_insert on public.contents with check (
  kind='seo' and private.can_edit(workspace_id)
  and (owner_id=(select auth.uid()) or private.can_manage(workspace_id))
);
alter policy contents_update on public.contents using (
  kind='seo' and deleted_at is null and status in ('draft','changes_requested')
  and (private.can_manage(workspace_id) or (private.can_edit(workspace_id) and owner_id=(select auth.uid())))
);
