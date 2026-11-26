-- Phase 3 tenant schema. Auth identities are managed by Supabase Auth.
create schema if not exists private;
revoke all on schema private from public;

create table public.roles (
  code text primary key,
  label text not null unique
);
insert into public.roles values
  ('super_admin','Super Admin'), ('marketing_manager','Marketing Manager'),
  ('digital_marketing_lead','Digital Marketing Lead'), ('team_member','Team Member'), ('viewer','Viewer');

create table public.profiles (
  user_id uuid primary key references auth.users(id),
  display_name text not null default 'New team member' check (length(btrim(display_name)) between 1 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (length(btrim(name)) between 1 and 200),
  timezone text not null default 'Asia/Jakarta' check (timezone='Asia/Jakarta'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create table public.workspace_members (
  workspace_id uuid not null references public.workspaces(id),
  user_id uuid not null references public.profiles(user_id),
  role_code text not null references public.roles(code),
  specialization text check (specialization in (
    'Social Media Specialist','SEO Specialist','Content Writer','Graphic Designer','Video Editor'
  )),
  status text not null default 'active' check (status in ('invited','active','revoked')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (workspace_id,user_id)
);
create index workspace_members_user_status_idx on public.workspace_members(user_id,status,workspace_id);

create table public.platforms (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz,
  deleted_by uuid,
  unique(workspace_id,id),
  foreign key (workspace_id,created_by) references public.workspace_members(workspace_id,user_id),
  foreign key (workspace_id,updated_by) references public.workspace_members(workspace_id,user_id),
  foreign key (workspace_id,deleted_by) references public.workspace_members(workspace_id,user_id),
  code text not null check (code ~ '^[a-z][a-z0-9_-]{1,39}$'), label text not null check (length(btrim(label)) between 1 and 200), unique(workspace_id, code)
);

create table public.content_pillars (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz,
  deleted_by uuid,
  unique(workspace_id,id),
  foreign key (workspace_id,created_by) references public.workspace_members(workspace_id,user_id),
  foreign key (workspace_id,updated_by) references public.workspace_members(workspace_id,user_id),
  foreign key (workspace_id,deleted_by) references public.workspace_members(workspace_id,user_id),
  name text not null check (length(btrim(name)) between 1 and 200), description text not null default '', unique(workspace_id, name)
);

create table public.campaigns (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz,
  deleted_by uuid,
  unique(workspace_id,id),
  foreign key (workspace_id,created_by) references public.workspace_members(workspace_id,user_id),
  foreign key (workspace_id,updated_by) references public.workspace_members(workspace_id,user_id),
  foreign key (workspace_id,deleted_by) references public.workspace_members(workspace_id,user_id),
  name text not null check (length(btrim(name)) between 1 and 200), slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'), owner_id uuid not null, starts_on date not null, ends_on date, status text not null default 'draft' check (status in ('draft','active','completed','cancelled')), check (ends_on >= starts_on),
  foreign key (workspace_id,owner_id) references public.workspace_members(workspace_id,user_id)
);
create index campaigns_owner_id_idx on public.campaigns(workspace_id,owner_id);

create table public.contents (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz,
  deleted_by uuid,
  unique(workspace_id,id),
  foreign key (workspace_id,created_by) references public.workspace_members(workspace_id,user_id),
  foreign key (workspace_id,updated_by) references public.workspace_members(workspace_id,user_id),
  foreign key (workspace_id,deleted_by) references public.workspace_members(workspace_id,user_id),
  owner_id uuid not null, pillar_id uuid, title text not null check (length(btrim(title)) between 1 and 200), brief text not null default '', kind text not null check (kind in ('social','seo')), status text not null default 'draft' check (status in ('draft','in_review','changes_requested','approved')),
  foreign key (workspace_id,owner_id) references public.workspace_members(workspace_id,user_id),
  foreign key (workspace_id,pillar_id) references public.content_pillars(workspace_id,id)
);
create index contents_owner_id_idx on public.contents(workspace_id,owner_id);
create index contents_pillar_id_idx on public.contents(workspace_id,pillar_id);

create table public.content_publications (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz,
  deleted_by uuid,
  unique(workspace_id,id),
  foreign key (workspace_id,created_by) references public.workspace_members(workspace_id,user_id),
  foreign key (workspace_id,updated_by) references public.workspace_members(workspace_id,user_id),
  foreign key (workspace_id,deleted_by) references public.workspace_members(workspace_id,user_id),
  content_id uuid not null, platform_id uuid not null, scheduled_at timestamptz not null, status text not null default 'scheduled' check (status in ('scheduled','published','cancelled')), published_at timestamptz, published_url text, external_ref text, check (published_url is null or published_url ~ '^https?://[^[:space:]]+$'), check (status <> 'published' or (published_at is not null and published_url is not null)), unique (workspace_id, platform_id, external_ref),
  foreign key (workspace_id,content_id) references public.contents(workspace_id,id),
  foreign key (workspace_id,platform_id) references public.platforms(workspace_id,id)
);
create index content_publications_content_id_idx on public.content_publications(workspace_id,content_id);
create index content_publications_platform_id_idx on public.content_publications(workspace_id,platform_id);

create table public.content_approvals (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz,
  deleted_by uuid,
  unique(workspace_id,id),
  foreign key (workspace_id,created_by) references public.workspace_members(workspace_id,user_id),
  foreign key (workspace_id,updated_by) references public.workspace_members(workspace_id,user_id),
  foreign key (workspace_id,deleted_by) references public.workspace_members(workspace_id,user_id),
  content_id uuid not null, reviewer_id uuid not null, decision text not null check (decision in ('approved','changes_requested')), feedback text not null default '' check (length(feedback) <= 5000),
  foreign key (workspace_id,content_id) references public.contents(workspace_id,id),
  foreign key (workspace_id,reviewer_id) references public.workspace_members(workspace_id,user_id)
);
create index content_approvals_content_id_idx on public.content_approvals(workspace_id,content_id);
create index content_approvals_reviewer_id_idx on public.content_approvals(workspace_id,reviewer_id);

create table public.keywords (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz,
  deleted_by uuid,
  unique(workspace_id,id),
  foreign key (workspace_id,created_by) references public.workspace_members(workspace_id,user_id),
  foreign key (workspace_id,updated_by) references public.workspace_members(workspace_id,user_id),
  foreign key (workspace_id,deleted_by) references public.workspace_members(workspace_id,user_id),
  term text not null check (length(btrim(term)) between 1 and 200), normalized_term text generated always as (lower(btrim(term))) stored, locale text not null default 'id-ID' check (locale ~ '^[a-z]{2,3}(-[A-Z]{2})?$'), cluster text, tracked boolean not null default true
);

create table public.seo_articles (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz,
  deleted_by uuid,
  unique(workspace_id,id),
  foreign key (workspace_id,created_by) references public.workspace_members(workspace_id,user_id),
  foreign key (workspace_id,updated_by) references public.workspace_members(workspace_id,user_id),
  foreign key (workspace_id,deleted_by) references public.workspace_members(workspace_id,user_id),
  content_id uuid not null, slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'), outline text, meta_title text, meta_description text, canonical_url text check (canonical_url is null or canonical_url ~ '^https?://[^[:space:]]+$'), unique(workspace_id, content_id),
  foreign key (workspace_id,content_id) references public.contents(workspace_id,id)
);
create index seo_articles_content_id_idx on public.seo_articles(workspace_id,content_id);

create table public.article_keywords (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz,
  deleted_by uuid,
  unique(workspace_id,id),
  foreign key (workspace_id,created_by) references public.workspace_members(workspace_id,user_id),
  foreign key (workspace_id,updated_by) references public.workspace_members(workspace_id,user_id),
  foreign key (workspace_id,deleted_by) references public.workspace_members(workspace_id,user_id),
  article_id uuid not null, keyword_id uuid not null, is_primary boolean not null default false, unique(workspace_id, article_id, keyword_id),
  foreign key (workspace_id,article_id) references public.seo_articles(workspace_id,id),
  foreign key (workspace_id,keyword_id) references public.keywords(workspace_id,id)
);
create index article_keywords_article_id_idx on public.article_keywords(workspace_id,article_id);
create index article_keywords_keyword_id_idx on public.article_keywords(workspace_id,keyword_id);

create table public.keyword_rankings (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz,
  deleted_by uuid,
  unique(workspace_id,id),
  foreign key (workspace_id,created_by) references public.workspace_members(workspace_id,user_id),
  foreign key (workspace_id,updated_by) references public.workspace_members(workspace_id,user_id),
  foreign key (workspace_id,deleted_by) references public.workspace_members(workspace_id,user_id),
  keyword_id uuid not null, observed_on date not null, source text not null check (length(btrim(source)) between 1 and 200), position integer check (position > 0), unique(workspace_id, keyword_id, source, observed_on),
  foreign key (workspace_id,keyword_id) references public.keywords(workspace_id,id)
);
create index keyword_rankings_keyword_id_idx on public.keyword_rankings(workspace_id,keyword_id);

create table public.campaign_contents (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz,
  deleted_by uuid,
  unique(workspace_id,id),
  foreign key (workspace_id,created_by) references public.workspace_members(workspace_id,user_id),
  foreign key (workspace_id,updated_by) references public.workspace_members(workspace_id,user_id),
  foreign key (workspace_id,deleted_by) references public.workspace_members(workspace_id,user_id),
  campaign_id uuid not null, content_id uuid not null, unique(workspace_id, campaign_id, content_id),
  foreign key (workspace_id,campaign_id) references public.campaigns(workspace_id,id),
  foreign key (workspace_id,content_id) references public.contents(workspace_id,id)
);
create index campaign_contents_campaign_id_idx on public.campaign_contents(workspace_id,campaign_id);
create index campaign_contents_content_id_idx on public.campaign_contents(workspace_id,content_id);

create table public.campaign_metrics (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz,
  deleted_by uuid,
  unique(workspace_id,id),
  foreign key (workspace_id,created_by) references public.workspace_members(workspace_id,user_id),
  foreign key (workspace_id,updated_by) references public.workspace_members(workspace_id,user_id),
  foreign key (workspace_id,deleted_by) references public.workspace_members(workspace_id,user_id),
  campaign_id uuid, platform_id uuid, observed_on date not null, source text not null check (length(btrim(source)) between 1 and 200), metric_code text not null check (metric_code in ('organic_sessions','leads','engagements','impressions','clicks','social_posts','website_articles')), value bigint not null check (value >= 0), unique nulls not distinct(workspace_id,campaign_id,platform_id,observed_on,source,metric_code),
  foreign key (workspace_id,campaign_id) references public.campaigns(workspace_id,id),
  foreign key (workspace_id,platform_id) references public.platforms(workspace_id,id)
);
create index campaign_metrics_campaign_id_idx on public.campaign_metrics(workspace_id,campaign_id);
create index campaign_metrics_platform_id_idx on public.campaign_metrics(workspace_id,platform_id);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz,
  deleted_by uuid,
  unique(workspace_id,id),
  foreign key (workspace_id,created_by) references public.workspace_members(workspace_id,user_id),
  foreign key (workspace_id,updated_by) references public.workspace_members(workspace_id,user_id),
  foreign key (workspace_id,deleted_by) references public.workspace_members(workspace_id,user_id),
  campaign_id uuid, content_id uuid, title text not null check (length(btrim(title)) between 1 and 200), description text not null default '', category text not null default 'general' check (category in ('general','competitor','audit')), status text not null default 'backlog' check (status in ('backlog','todo','in_progress','review','done')), priority smallint not null default 2 check (priority between 1 and 4), sort_key numeric(20,8) not null default 0, version integer not null default 1 check (version > 0), due_at timestamptz, completed_at timestamptz, check ((status = 'done') = (completed_at is not null)),
  foreign key (workspace_id,campaign_id) references public.campaigns(workspace_id,id),
  foreign key (workspace_id,content_id) references public.contents(workspace_id,id)
);
create index tasks_campaign_id_idx on public.tasks(workspace_id,campaign_id);
create index tasks_content_id_idx on public.tasks(workspace_id,content_id);

create table public.task_assignees (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz,
  deleted_by uuid,
  unique(workspace_id,id),
  foreign key (workspace_id,created_by) references public.workspace_members(workspace_id,user_id),
  foreign key (workspace_id,updated_by) references public.workspace_members(workspace_id,user_id),
  foreign key (workspace_id,deleted_by) references public.workspace_members(workspace_id,user_id),
  task_id uuid not null, user_id uuid not null, unique(workspace_id,task_id,user_id),
  foreign key (workspace_id,task_id) references public.tasks(workspace_id,id),
  foreign key (workspace_id,user_id) references public.workspace_members(workspace_id,user_id)
);
create index task_assignees_task_id_idx on public.task_assignees(workspace_id,task_id);
create index task_assignees_user_id_idx on public.task_assignees(workspace_id,user_id);

create table public.subtasks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz,
  deleted_by uuid,
  unique(workspace_id,id),
  foreign key (workspace_id,created_by) references public.workspace_members(workspace_id,user_id),
  foreign key (workspace_id,updated_by) references public.workspace_members(workspace_id,user_id),
  foreign key (workspace_id,deleted_by) references public.workspace_members(workspace_id,user_id),
  task_id uuid not null, title text not null check (length(btrim(title)) between 1 and 200), completed_at timestamptz,
  foreign key (workspace_id,task_id) references public.tasks(workspace_id,id)
);
create index subtasks_task_id_idx on public.subtasks(workspace_id,task_id);

create table public.meetings (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz,
  deleted_by uuid,
  unique(workspace_id,id),
  foreign key (workspace_id,created_by) references public.workspace_members(workspace_id,user_id),
  foreign key (workspace_id,updated_by) references public.workspace_members(workspace_id,user_id),
  foreign key (workspace_id,deleted_by) references public.workspace_members(workspace_id,user_id),
  campaign_id uuid, organizer_id uuid not null, title text not null check (length(btrim(title)) between 1 and 200), starts_at timestamptz not null, ends_at timestamptz not null, status text not null default 'scheduled' check (status in ('scheduled','completed','cancelled')), agenda text, notes text, check (ends_at > starts_at),
  foreign key (workspace_id,campaign_id) references public.campaigns(workspace_id,id),
  foreign key (workspace_id,organizer_id) references public.workspace_members(workspace_id,user_id)
);
create index meetings_campaign_id_idx on public.meetings(workspace_id,campaign_id);
create index meetings_organizer_id_idx on public.meetings(workspace_id,organizer_id);

create table public.meeting_participants (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz,
  deleted_by uuid,
  unique(workspace_id,id),
  foreign key (workspace_id,created_by) references public.workspace_members(workspace_id,user_id),
  foreign key (workspace_id,updated_by) references public.workspace_members(workspace_id,user_id),
  foreign key (workspace_id,deleted_by) references public.workspace_members(workspace_id,user_id),
  meeting_id uuid not null, user_id uuid not null, unique(workspace_id,meeting_id,user_id),
  foreign key (workspace_id,meeting_id) references public.meetings(workspace_id,id),
  foreign key (workspace_id,user_id) references public.workspace_members(workspace_id,user_id)
);
create index meeting_participants_meeting_id_idx on public.meeting_participants(workspace_id,meeting_id);
create index meeting_participants_user_id_idx on public.meeting_participants(workspace_id,user_id);

create table public.meeting_action_items (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz,
  deleted_by uuid,
  unique(workspace_id,id),
  foreign key (workspace_id,created_by) references public.workspace_members(workspace_id,user_id),
  foreign key (workspace_id,updated_by) references public.workspace_members(workspace_id,user_id),
  foreign key (workspace_id,deleted_by) references public.workspace_members(workspace_id,user_id),
  meeting_id uuid not null, task_id uuid, assignee_id uuid not null, title text not null check (length(btrim(title)) between 1 and 200), due_at timestamptz not null, completed_at timestamptz, check (task_id is null or completed_at is null), unique(workspace_id,task_id),
  foreign key (workspace_id,meeting_id) references public.meetings(workspace_id,id),
  foreign key (workspace_id,task_id) references public.tasks(workspace_id,id),
  foreign key (workspace_id,assignee_id) references public.workspace_members(workspace_id,user_id)
);
create index meeting_action_items_meeting_id_idx on public.meeting_action_items(workspace_id,meeting_id);
create index meeting_action_items_task_id_idx on public.meeting_action_items(workspace_id,task_id);
create index meeting_action_items_assignee_id_idx on public.meeting_action_items(workspace_id,assignee_id);

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz,
  deleted_by uuid,
  unique(workspace_id,id),
  foreign key (workspace_id,created_by) references public.workspace_members(workspace_id,user_id),
  foreign key (workspace_id,updated_by) references public.workspace_members(workspace_id,user_id),
  foreign key (workspace_id,deleted_by) references public.workspace_members(workspace_id,user_id),
  content_id uuid, task_id uuid, author_id uuid not null, body text not null check (length(btrim(body)) between 1 and 10000), check (num_nonnulls(content_id,task_id)=1),
  foreign key (workspace_id,content_id) references public.contents(workspace_id,id),
  foreign key (workspace_id,task_id) references public.tasks(workspace_id,id),
  foreign key (workspace_id,author_id) references public.workspace_members(workspace_id,user_id)
);
create index comments_content_id_idx on public.comments(workspace_id,content_id);
create index comments_task_id_idx on public.comments(workspace_id,task_id);
create index comments_author_id_idx on public.comments(workspace_id,author_id);

create table public.attachments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz,
  deleted_by uuid,
  unique(workspace_id,id),
  foreign key (workspace_id,created_by) references public.workspace_members(workspace_id,user_id),
  foreign key (workspace_id,updated_by) references public.workspace_members(workspace_id,user_id),
  foreign key (workspace_id,deleted_by) references public.workspace_members(workspace_id,user_id),
  content_id uuid, task_id uuid, uploader_id uuid not null, object_path text not null unique check (split_part(object_path,'/',1) = workspace_id::text and split_part(object_path,'/',2) = id::text and array_length(string_to_array(object_path,'/'),1)=2), file_name text not null check (length(btrim(file_name)) between 1 and 200), mime_type text not null check (mime_type in ('image/jpeg','image/png','image/webp','application/pdf','video/mp4')), byte_size bigint not null check (byte_size between 1 and 20971520), check (num_nonnulls(content_id,task_id)<=1),
  foreign key (workspace_id,content_id) references public.contents(workspace_id,id),
  foreign key (workspace_id,task_id) references public.tasks(workspace_id,id),
  foreign key (workspace_id,uploader_id) references public.workspace_members(workspace_id,user_id)
);
create index attachments_content_id_idx on public.attachments(workspace_id,content_id);
create index attachments_task_id_idx on public.attachments(workspace_id,task_id);
create index attachments_uploader_id_idx on public.attachments(workspace_id,uploader_id);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz,
  deleted_by uuid,
  unique(workspace_id,id),
  foreign key (workspace_id,created_by) references public.workspace_members(workspace_id,user_id),
  foreign key (workspace_id,updated_by) references public.workspace_members(workspace_id,user_id),
  foreign key (workspace_id,deleted_by) references public.workspace_members(workspace_id,user_id),
  recipient_id uuid not null, kind text not null check (length(btrim(kind)) between 1 and 200), message text not null check (length(btrim(message)) between 1 and 1000), target_path text check (target_path ~ '^/[a-zA-Z0-9][a-zA-Z0-9/_-]*$'), event_key text not null, read_at timestamptz, archived_at timestamptz, unique(workspace_id,recipient_id,event_key),
  foreign key (workspace_id,recipient_id) references public.workspace_members(workspace_id,user_id)
);
create index notifications_recipient_id_idx on public.notifications(workspace_id,recipient_id);

create table public.marketing_targets (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz,
  deleted_by uuid,
  unique(workspace_id,id),
  foreign key (workspace_id,created_by) references public.workspace_members(workspace_id,user_id),
  foreign key (workspace_id,updated_by) references public.workspace_members(workspace_id,user_id),
  foreign key (workspace_id,deleted_by) references public.workspace_members(workspace_id,user_id),
  campaign_id uuid not null, month_start date not null check (extract(day from month_start)=1), metric_code text not null check (metric_code in ('social_posts','website_articles')), target_value bigint not null check (target_value >= 0),
  foreign key (workspace_id,campaign_id) references public.campaigns(workspace_id,id)
);
create index marketing_targets_campaign_id_idx on public.marketing_targets(workspace_id,campaign_id);

create table public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id),
  actor_id uuid,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  occurred_at timestamptz not null default now(),
  details jsonb not null default '{}' check (jsonb_typeof(details) = 'object'),
  foreign key (workspace_id,actor_id) references public.workspace_members(workspace_id,user_id)
);

create unique index campaigns_active_slug_idx on public.campaigns(workspace_id,slug) where deleted_at is null;
create unique index seo_articles_active_slug_idx on public.seo_articles(workspace_id,slug) where deleted_at is null;
create unique index article_keywords_primary_idx on public.article_keywords(workspace_id,article_id) where is_primary and deleted_at is null;
create unique index keywords_active_term_idx on public.keywords(workspace_id,normalized_term,locale) where deleted_at is null;
create unique index publication_slot_idx on public.content_publications(workspace_id,content_id,platform_id,scheduled_at) where deleted_at is null;
create unique index targets_active_metric_idx on public.marketing_targets(workspace_id,campaign_id,month_start,metric_code) where deleted_at is null;
create index tasks_board_idx on public.tasks(workspace_id,status,sort_key,id) where deleted_at is null;
create index contents_status_idx on public.contents(workspace_id,status,updated_at) where deleted_at is null;
create index publications_schedule_idx on public.content_publications(workspace_id,scheduled_at) where deleted_at is null;
create index meetings_calendar_idx on public.meetings(workspace_id,starts_at) where deleted_at is null;
create index metrics_reporting_idx on public.campaign_metrics(workspace_id,metric_code,observed_on) where deleted_at is null;
create index notifications_inbox_idx on public.notifications(workspace_id,recipient_id,created_at desc) where archived_at is null and deleted_at is null;
create index activity_timeline_idx on public.activity_logs(workspace_id,occurred_at desc,id);

-- Close API access even when the schema migration is applied on its own.
do $$
declare name text;
begin
  foreach name in array array['roles', 'profiles', 'workspaces', 'workspace_members', 'activity_logs', 'platforms', 'content_pillars', 'campaigns', 'contents', 'content_publications', 'content_approvals', 'keywords', 'seo_articles', 'article_keywords', 'keyword_rankings', 'campaign_contents', 'campaign_metrics', 'tasks', 'task_assignees', 'subtasks', 'meetings', 'meeting_participants', 'meeting_action_items', 'comments', 'attachments', 'notifications', 'marketing_targets'] loop
    execute format('alter table public.%I enable row level security',name);
    execute format('revoke all on public.%I from public, anon, authenticated',name);
  end loop;
end
$$;
