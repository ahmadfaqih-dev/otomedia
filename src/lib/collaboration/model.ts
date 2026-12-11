import type { permissionRoles, specializations } from '@/lib/supabase/roles'

export const membershipStatuses = { active:'Active',invited:'Invited',revoked:'Deactivated' } as const
export const decisionLabels = { approved:'Approved',changes_requested:'Revisions requested',rejected:'Rejected' } as const
export const notificationKinds = {
  task_assignment:'Task assignments',approval_request:'Approval requests',approval_decision:'Approval decisions',
  revision_request:'Revision requests',deadline:'Upcoming deadlines',overdue_task:'Overdue tasks',
  meeting_reminder:'Meeting reminders',mention:'Mentions',campaign_deadline:'Campaign deadlines',
} as const
export const targetMetrics = { social_posts:'Social posts',website_articles:'Website articles' } as const

export type MemberRow = {
  user_id:string; display_name:string; email:string | null; role_code:keyof typeof permissionRoles
  specialization:(typeof specializations)[number] | null; status:keyof typeof membershipStatuses
  assigned:number; active:number; completed:number; overdue:number; on_time:number; completed_with_deadline:number
}
export type ApprovalDecision = keyof typeof decisionLabels
export type Approval = {
  id:string; workspace_id:string; content_id:string; reviewer_id:string; decision:ApprovalDecision
  feedback:string; created_at:string; deleted_at:string | null
}
export type Notice = {
  id:string; workspace_id:string; recipient_id:string; kind:string; message:string
  target_path:string | null; target_id:string | null; read_at:string | null; archived_at:string | null
  created_at:string; deleted_at:string | null
}
export type NotificationPreference = { workspace_id:string; user_id:string; disabled:(keyof typeof notificationKinds)[] }
export type AuditRecord = {
  id:string; workspace_id:string; actor_id:string | null; action:string; entity_type:string
  entity_id:string | null; occurred_at:string; details:Record<string,string | null>
}
export type Pillar = { id:string; workspace_id:string; name:string; description:string; deleted_at:string | null }
export type Platform = { id:string; workspace_id:string; code:string; label:string; deleted_at:string | null }
export type MarketingTarget = {
  id:string; workspace_id:string; campaign_id:string; month_start:string; metric_code:keyof typeof targetMetrics
  target_value:number; deleted_at:string | null
}

export function collaborationHref(path: string,workspace: string,fields: Record<string,string>={}) {
  return path+'?'+new URLSearchParams({ workspace,...fields })
}

const targetParameters: Record<string,string> = {
  '/kanban':'task','/meetings':'meeting','/approvals':'item',
  '/content-plan/social-media':'edit','/content-plan/seo':'edit','/campaigns':'campaign',
}
const idPattern=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i

export function noticeLink(notice: Pick<Notice,'target_path'|'target_id'|'workspace_id'>) {
  const path=notice.target_path
  const id=notice.target_id
  if (!path || !id || !idPattern.test(id) || !idPattern.test(notice.workspace_id)) return null
  const parameter=Object.hasOwn(targetParameters,path) ? targetParameters[path] : undefined
  return parameter ? collaborationHref(path,notice.workspace_id,{ [parameter]:id }) : null
}

export function mentionText(body:string,names:Record<string,string>) {
  return body.replace(/@\{([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\}/gi,(_,id:string)=>'@'+(names[id.toLowerCase()] ?? 'Former member'))
}

export function onTimeSummary(onTime:number,completedWithDeadline:number) {
  return completedWithDeadline ? {
    label:onTime+'/'+completedWithDeadline,rate:Math.round(100*onTime/completedWithDeadline),
  } : null
}
