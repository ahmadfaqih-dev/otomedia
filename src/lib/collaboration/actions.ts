'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { text, validId } from '@/lib/seo/validation'
import { getAuthOrigin } from '@/lib/supabase/auth-origin'
import { createSupabaseAdminClient } from '@/lib/supabase/admin'
import { isPermissionRole, specializations } from '@/lib/supabase/roles'
import { collaborationContext, isWorkspaceAdmin } from './data'
import { collaborationHref, decisionLabels, membershipStatuses, notificationKinds, targetMetrics, type ApprovalDecision, type NotificationPreference } from './model'

function message(error:{ code:string;message:string }) {
  if (error.code==='42501') return 'You do not have permission for this change.'
  if (error.code==='40001') return 'The record changed. Refresh and try again.'
  if (error.code==='22023' || error.code==='23514' && error.message==='Workspace requires an active Super Admin') return error.message
  if (error.code==='23505') return 'An active record already uses those values.'
  return 'The change could not be saved.'
}

export async function saveTeam(form:FormData):Promise<string> {
  let tenant:string
  let invite=false
  try {
    tenant=validId(text(form,'workspace'))
    const context=await collaborationContext(tenant)
    if (!context || !isWorkspaceAdmin(context)) return 'Only project Super Admins can manage membership.'
    const role=text(form,'role')
    const jobValue=text(form,'specialization')
    const job=specializations.find(value => value===jobValue) ?? null
    if (!isPermissionRole(role) || jobValue && !job) return 'Choose a valid permission role and specialization.'
    invite=form.get('operation')==='invite'
    if (invite) {
      const email=text(form,'email',254).toLowerCase()
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'Enter a valid email address.'
      const args={ tenant,address:email,permission_role:role,job }
      const existing=await context.client.rpc('invite_workspace_member',args)
      if (existing.error) return message(existing.error)
      if (!existing.data) {
        const admin=createSupabaseAdminClient()
        const origin=getAuthOrigin()
        if (!admin || !origin) return 'Email invitations for new accounts require server-side Auth configuration.'
        const dispatch=await admin.auth.admin.inviteUserByEmail(email,{ redirectTo:origin+'/reset-password' })
        // Recheck the exact email in the database in case an account was provisioned concurrently.
        const assigned=await context.client.rpc('invite_workspace_member',args)
        if (assigned.error) return message(assigned.error)
        if (!assigned.data || dispatch.error && dispatch.error.code!=='email_exists' && dispatch.error.code!=='user_already_exists') {
          return 'The invite could not be delivered. Verify the Auth email configuration.'
        }
      }
    } else if (form.get('operation')==='membership') {
      const status=text(form,'status')
      if (status!=='active' && status!=='revoked' && status!=='invited') return 'Select a membership status.'
      const member=validId(text(form,'member'))
      const { error }=await context.client.rpc('set_workspace_member',{ tenant,member,permission_role:role,job,membership_status:status })
      if (error) return message(error)
    } else return 'Invalid team operation.'
  } catch (error) { return error instanceof Error ? error.message : 'Unable to save membership.' }
  revalidatePath('/team')
  revalidatePath('/activity')
  redirect(collaborationHref('/team',tenant,{ notice:invite ? 'invited' : 'saved' }))
}

export async function saveCatalog(form:FormData):Promise<string> {
  let tenant:string
  try {
    tenant=validId(text(form,'workspace'))
    const context=await collaborationContext(tenant)
    if (!context?.manager) return 'Only project managers can edit configuration.'
    const area=text(form,'area')
    const operation=text(form,'operation')
    const id=text(form,'id')
    const item=id ? validId(id) : null
    if (!['pillar','platform','target'].includes(area) || !['save','archive'].includes(operation)) return 'Invalid configuration request.'
    let payload:Record<string,unknown>={}
    if (operation==='save' && area==='target') {
      const month=text(form,'month')
      const metric=text(form,'metric_code')
      const value=text(form,'target_value')
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month.startsWith('0000') ||
        !Object.hasOwn(targetMetrics,metric) || !/^\d+$/.test(value) || Number(value)>1000000) {
        return 'Select a month and metric, then enter a whole target between 0 and 1,000,000.'
      }
      payload={ campaign_id:validId(text(form,'campaign_id')),month_start:month+'-01',metric_code:metric,target_value:Number(value) }
    } else if (operation==='save') {
      const label=text(form,'label')
      if (!label) return 'Enter a name.'
      payload={ label,description:text(form,'description',5000) }
    }
    const { error }=await context.client.rpc('catalog_write',{ tenant,area,operation,item,payload })
    if (error) return message(error)
  } catch (error) { return error instanceof Error ? error.message : 'Unable to save configuration.' }
  for (const path of ['/team/catalog','/activity','/content-plan/social-media','/calendar']) revalidatePath(path)
  redirect(collaborationHref('/team/catalog',tenant,{ notice:'saved' }))
}

export async function saveApproval(form:FormData):Promise<string> {
  let tenant:string
  let item:string
  try {
    tenant=validId(text(form,'workspace'))
    item=validId(text(form,'item'))
    const context=await collaborationContext(tenant)
    if (!context?.canEdit) return 'Only authorized reviewers can make decisions.'
    const expected=text(form,'version')
    if (!Number.isFinite(Date.parse(expected))) return 'Refresh the review before saving.'
    if (form.get('operation')==='assign') {
      if (!context.manager) return 'Only project managers can assign reviewers.'
      const reviewer=text(form,'reviewer')
      const { error }=await context.client.rpc('approval_assign',{ tenant,item,reviewer:reviewer ? validId(reviewer) : null,expected })
      if (error) return message(error)
    } else {
      const outcome=text(form,'outcome')
      const note=text(form,'note',5000)
      if (!Object.hasOwn(decisionLabels,outcome) || outcome!=='approved' && !note) {
        return 'Choose a decision and add notes for a revision or rejection.'
      }
      const { error }=await context.client.rpc('approval_decide',{ tenant,item,outcome:outcome as ApprovalDecision,note,expected })
      if (error) return message(error)
    }
  } catch (error) { return error instanceof Error ? error.message : 'Unable to save decision.' }
  for (const path of ['/approvals','/activity','/notifications','/content-plan/social-media','/content-plan/seo']) revalidatePath(path)
  redirect(collaborationHref('/approvals',tenant,{ item,notice:'saved' }))
}

export async function saveNotifications(form:FormData):Promise<string> {
  let tenant:string
  try {
    tenant=validId(text(form,'workspace'))
    const context=await collaborationContext(tenant)
    if (!context) return 'This project is unavailable.'
    const operation=text(form,'operation')
    if (operation==='preferences') {
      const enabled=new Set(form.getAll('enabled'))
      const kinds=Object.keys(notificationKinds) as NotificationPreference['disabled']
      const { error }=await context.client.from('notification_preferences').upsert({
        workspace_id:tenant,user_id:context.user.id,disabled:kinds.filter(kind => !enabled.has(kind)),
      })
      if (error) return message(error)
    } else if (operation==='read' || operation==='unread' || operation==='all') {
      let query=context.client.from('notifications').update({ read_at:operation==='unread' ? null : new Date().toISOString() })
        .eq('workspace_id',tenant).eq('recipient_id',context.user.id).is('deleted_at',null).is('archived_at',null)
      query=operation==='all' ? query.is('read_at',null) : query.eq('id',validId(text(form,'id')))
      const { error }=await query
      if (error) return message(error)
    } else return 'Invalid notification operation.'
  } catch (error) { return error instanceof Error ? error.message : 'Unable to update notifications.' }
  revalidatePath('/','layout')
  redirect(collaborationHref('/notifications',tenant,{
    ...(form.get('unread')==='1' ? { unread:'1' } : {}),...(form.get('operation')==='preferences' ? { notice:'saved' } : {}),
  }))
}

export async function submitCollaborationWithoutJS(form:FormData):Promise<void> {
  const section=form.get('section')
  if (section==='team') await saveTeam(form)
  if (section==='catalog') await saveCatalog(form)
  if (section==='approval') await saveApproval(form)
  if (section==='notifications') await saveNotifications(form)
  redirect('/team?notice=invalid')
}
