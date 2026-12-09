-- Campaign removal preserves campaign attribution and the linked content records.
create function private.archive_campaign(tenant uuid, campaign uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not private.can_manage(tenant) then
    raise exception 'Campaign management is not authorized' using errcode = '42501';
  end if;

  update public.campaigns
  set deleted_at = now()
  where workspace_id = tenant and id = campaign and deleted_at is null;
  return found;
end;
$$;

create function private.campaign_owners(tenant uuid)
returns table (id uuid, label text, active boolean)
language sql stable security definer set search_path = '' as $$
  select member.user_id, profile.display_name, member.status = 'active'
  from public.workspace_members member
  join public.profiles profile on profile.user_id = member.user_id
  where member.workspace_id = tenant
    and private.workspace_role(tenant) is not null
    and (
      member.status = 'active'
      or exists (
        select 1 from public.campaigns campaign
        where campaign.workspace_id = tenant and campaign.owner_id = member.user_id
          and campaign.deleted_at is null
      )
    )
  order by profile.display_name, member.user_id
$$;

create function public.archive_campaign(tenant uuid, campaign uuid) returns boolean
language sql security invoker set search_path = '' as $$
  select private.archive_campaign(tenant, campaign)
$$;

create function public.campaign_owners(tenant uuid)
returns table (id uuid, label text, active boolean)
language sql stable security invoker set search_path = '' as $$
  select * from private.campaign_owners(tenant)
$$;

revoke all on function private.archive_campaign(uuid, uuid), private.campaign_owners(uuid),
  public.archive_campaign(uuid, uuid), public.campaign_owners(uuid) from public, anon, authenticated;
grant execute on function private.archive_campaign(uuid, uuid), private.campaign_owners(uuid),
  public.archive_campaign(uuid, uuid), public.campaign_owners(uuid) to authenticated;
