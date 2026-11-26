-- Optional synthetic records. Supabase CLI seed is disabled by default.
-- Run only with psql on the isolated local CLI stack and pass -v local_demo=1.
\if :{?local_demo}
\else
  \echo 'Pass -v local_demo=1 for an isolated local Supabase database.'
  \quit
\endif

begin;
insert into auth.users(id,aud,role,email,email_confirmed_at,created_at,updated_at)
values
 ('d0000000-0000-0000-0000-000000000001','authenticated','authenticated','lead@example.invalid',now(),now(),now()),
 ('d0000000-0000-0000-0000-000000000002','authenticated','authenticated','writer@example.invalid',now(),now(),now())
on conflict (id) do nothing;

update public.profiles set display_name='Demo Marketing Lead' where user_id='d0000000-0000-0000-0000-000000000001';
update public.profiles set display_name='Demo Content Writer' where user_id='d0000000-0000-0000-0000-000000000002';

insert into public.workspaces(id,slug,name) values
 ('d1000000-0000-0000-0000-000000000001','local-demo','Local Demo Workspace')
on conflict (id) do nothing;

insert into public.workspace_members(workspace_id,user_id,role_code,specialization) values
 ('d1000000-0000-0000-0000-000000000001','d0000000-0000-0000-0000-000000000001','super_admin','Social Media Specialist'),
 ('d1000000-0000-0000-0000-000000000001','d0000000-0000-0000-0000-000000000002','team_member','Content Writer')
on conflict do nothing;

insert into public.campaigns(id,workspace_id,slug,name,owner_id,starts_on,status) values
 ('d2000000-0000-0000-0000-000000000001','d1000000-0000-0000-0000-000000000001','jakarta-in-motion','Jakarta in Motion','d0000000-0000-0000-0000-000000000001','2026-11-01','active')
on conflict (id) do nothing;
insert into public.contents(id,workspace_id,owner_id,title,kind) values
 ('d3000000-0000-0000-0000-000000000001','d1000000-0000-0000-0000-000000000001','d0000000-0000-0000-0000-000000000001','Sudirman LED network carousel','social'),
 ('d3000000-0000-0000-0000-000000000002','d1000000-0000-0000-0000-000000000001','d0000000-0000-0000-0000-000000000002','Panduan iklan billboard Jakarta','seo')
on conflict (id) do nothing;
insert into public.campaign_contents(workspace_id,campaign_id,content_id) values
 ('d1000000-0000-0000-0000-000000000001','d2000000-0000-0000-0000-000000000001','d3000000-0000-0000-0000-000000000001')
on conflict do nothing;
insert into public.seo_articles(id,workspace_id,content_id,slug) values
 ('d4000000-0000-0000-0000-000000000001','d1000000-0000-0000-0000-000000000001','d3000000-0000-0000-0000-000000000002','panduan-iklan-billboard-jakarta')
on conflict (id) do nothing;
insert into public.keywords(id,workspace_id,term) values
 ('d5000000-0000-0000-0000-000000000001','d1000000-0000-0000-0000-000000000001','iklan billboard Jakarta')
on conflict (id) do nothing;
insert into public.article_keywords(workspace_id,article_id,keyword_id,is_primary) values
 ('d1000000-0000-0000-0000-000000000001','d4000000-0000-0000-0000-000000000001','d5000000-0000-0000-0000-000000000001',true)
on conflict do nothing;
insert into public.tasks(id,workspace_id,campaign_id,title,due_at) values
 ('d6000000-0000-0000-0000-000000000001','d1000000-0000-0000-0000-000000000001','d2000000-0000-0000-0000-000000000001','Review campaign creative','2026-11-25T14:00:00+07:00')
on conflict (id) do nothing;
insert into public.task_assignees(workspace_id,task_id,user_id) values
 ('d1000000-0000-0000-0000-000000000001','d6000000-0000-0000-0000-000000000001','d0000000-0000-0000-0000-000000000002')
on conflict do nothing;
insert into public.meetings(id,workspace_id,campaign_id,organizer_id,title,starts_at,ends_at) values
 ('d7000000-0000-0000-0000-000000000001','d1000000-0000-0000-0000-000000000001','d2000000-0000-0000-0000-000000000001','d0000000-0000-0000-0000-000000000001','OOH content kickoff','2026-11-26T10:00:00+07:00','2026-11-26T11:00:00+07:00')
on conflict (id) do nothing;
commit;
