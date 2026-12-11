import type { Approval, ApprovalDecision, AuditRecord, MarketingTarget, MemberRow, Notice, NotificationPreference, Pillar, Platform } from '@/lib/collaboration/model'
import type { CalendarEvent, MarketingEvent, Meeting, MeetingHistory, MeetingParticipant, MeetingReminder } from '@/lib/calendar/model'
import type { MeetingItem, Task, TaskAssignee, TaskAttachment, TaskChild, TaskComment, TaskDependency, TaskEvent } from '@/lib/tasks/model'
import type { Keyword, KeywordLink, Rank, SeoArticle, SeoContent, SeoSettings } from '@/lib/seo/model'
import type { permissionRoles, specializations } from './roles'
import type { SocialResult } from '@/lib/social-plan'
import type { Campaign } from '@/lib/campaigns'

type Role = keyof typeof permissionRoles
type Specialization = (typeof specializations)[number]
type MembershipStatus = 'active' | 'invited' | 'revoked'

type Table<Row, Update = never, Relationships = [], Insert = never> = {
  Row: Row
  Insert: Insert
  Update: Update
  Relationships: Relationships
}

// Account features use this subset until full database types can be generated from applied migrations.
export type AccountDatabase = {
  public: {
    Tables: {
      profiles: Table<{ user_id: string; display_name: string }, { display_name: string }>
      workspaces: Table<{ id: string; name: string }>
      workspace_members: Table<{
        workspace_id: string
        user_id: string
        role_code: Role
        specialization: Specialization | null
        status: MembershipStatus
      }>
      campaigns: Table<Campaign>
      campaign_contents: Table<{ id:string; workspace_id:string; campaign_id:string; content_id:string; deleted_at:string | null }>
      contents: Table<SeoContent & { production_deadline: string | null; approval_deadline: string | null; status:string; social_stage:string; updated_at:string }>
      tasks: Table<Task>
      task_assignees: Table<TaskAssignee>
      subtasks: Table<TaskChild>
      task_dependencies: Table<TaskDependency>
      comments: Table<TaskComment>
      attachments: Table<TaskAttachment>
      meetings: Table<Meeting>
      meeting_participants: Table<MeetingParticipant>
      marketing_events: Table<MarketingEvent>
      meeting_action_items: Table<MeetingItem>
      keywords: Table<Keyword>
      seo_articles: Table<SeoArticle, never, [{
        foreignKeyName: 'seo_articles_workspace_id_content_id_fkey'
        columns: ['workspace_id','content_id']
        referencedRelation: 'contents'
        referencedColumns: ['workspace_id','id']
      }]>
      article_keywords: Table<KeywordLink & { id: string }>
      keyword_rankings: Table<Rank>
      seo_settings: Table<SeoSettings>
      content_publications: Table<{
        id: string; workspace_id: string; content_id: string; platform_id: string
        scheduled_at: string | null; published_at: string | null; published_url: string | null; status: 'planned'|'scheduled'|'published'|'cancelled'; deleted_at: string | null
      }, never, [{
        foreignKeyName: 'content_publications_workspace_id_content_id_fkey'
        columns: ['workspace_id','content_id']
        referencedRelation: 'contents'
        referencedColumns: ['workspace_id','id']
      }]>
      content_approvals: Table<Approval>
      notifications: Table<Notice,{ read_at?:string | null; archived_at?:string | null }>
      notification_preferences: Table<NotificationPreference,Partial<NotificationPreference>,[],NotificationPreference>
      activity_logs: Table<AuditRecord>
      content_pillars: Table<Pillar>
      platforms: Table<Platform>
      marketing_targets: Table<MarketingTarget>
    }
    Views: Record<never, never>
    Functions: {
      team_directory: { Args:{ tenant:string }; Returns:MemberRow[] }
      invite_workspace_member: { Args:{ tenant:string; address:string; permission_role:Role; job:Specialization | null }; Returns:boolean }
      accept_workspace_invitations: { Args:Record<never,never>; Returns:undefined }
      catalog_write: { Args:{ tenant:string; area:string; item:string | null; operation:string; payload:Record<string,unknown> }; Returns:string }
      approval_assign: { Args:{ tenant:string; item:string; reviewer:string | null; expected:string }; Returns:undefined }
      approval_decide: { Args:{ tenant:string; item:string; outcome:ApprovalDecision; note:string; expected:string }; Returns:string }
      collaboration_reminders_enabled: { Args:Record<never,never>; Returns:boolean }
      meeting_write: { Args: { tenant:string; item:string | null; operation:string; payload:Record<string,unknown> }; Returns:string }
      meeting_history: { Args: { tenant:string; item:string }; Returns:MeetingHistory[] }
      meeting_reminders: { Args: { tenant:string }; Returns:MeetingReminder[] }
      marketing_calendar: { Args: { tenant:string; window_start:string; window_end:string; category:string | null;
        campaign:string | null; member:string | null }; Returns:CalendarEvent[] }
      calendar_write: { Args: { tenant:string; item:string | null; operation:string; payload:Record<string,unknown> }; Returns:string }
      task_write: { Args: { tenant: string; operation: string; item: string | null; input: Record<string, unknown> }; Returns: Task | null }
      task_activity: { Args: { tenant: string; item: string }; Returns: TaskEvent[] }
      task_attachment: { Args: { tenant: string; item: string; operation: string; payload: Record<string, unknown> }; Returns: TaskAttachment }
      seo_write: { Args: { tenant: string; operation: string; item: string | null; input: Record<string, unknown> }; Returns: string | null }
      campaign_owners: { Args: { tenant: string }; Returns: { id: string; label: string; active: boolean }[] }
      archive_campaign: { Args: { tenant: string; campaign: string }; Returns: boolean }
      archived_campaigns: { Args: { tenant: string; item?: string }; Returns: Campaign[] }
      campaign_write: { Args: { tenant:string; item:string | null; operation:string; payload:Record<string,unknown> }; Returns:string }
      campaign_attribution: { Args: { tenant:string; item:string }; Returns: {
        content_ids: string[]; targets: Pick<MarketingTarget,'id'|'month_start'|'metric_code'|'target_value'>[]
      }[] }
      social_create: { Args: { tenant: string; input: Record<string,unknown> }; Returns: string }
      social_plan: { Args: { tenant: string; filters: Record<string,string|number> }; Returns: SocialResult }
      social_mutation: { Args: { tenant: string; operation: string; input: Record<string,unknown> }; Returns: string | null }
      set_workspace_member: {
        Args: { tenant: string; member: string; permission_role: Role; job: Specialization | null; membership_status: MembershipStatus }
        Returns: undefined
      }
    }
    Enums: Record<never, never>
    CompositeTypes: Record<never, never>
  }
}
