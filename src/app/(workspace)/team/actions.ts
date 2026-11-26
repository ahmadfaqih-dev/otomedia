'use server'

import { redirect } from 'next/navigation'
import { requireWorkspaceSession } from '@/lib/supabase/session'
import { isPermissionRole, specializations } from '@/lib/supabase/roles'

export async function saveMembership(form: FormData) {
  const { client, memberships } = await requireWorkspaceSession()
  const workspace = form.get('workspace')
  const user = form.get('user')
  const permission = form.get('role')
  const specialization = form.get('specialization')
  const status = form.get('status')

  if (typeof workspace !== 'string' || !memberships.some(
    membership => membership.workspace_id === workspace && membership.role_code === 'super_admin'
  )) redirect('/team?notice=denied')
  const job = specializations.find(item => item === specialization)
  if (typeof user !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(user.trim()) ||
      typeof permission !== 'string' || !isPermissionRole(permission) ||
      (specialization !== '' && !job) ||
      (status !== 'active' && status !== 'revoked' && status !== 'invited')) redirect('/team?notice=invalid')

  const { error } = await client.rpc('set_workspace_member', {
    tenant: workspace, member: user.trim(), permission_role: permission,
    job: job ?? null, membership_status: status,
  })
  redirect(error ? '/team?notice=error' : '/team?notice=saved')
}
