import 'server-only'
import { cache } from 'react'
import { redirect } from 'next/navigation'
import { readSupabaseConfig } from './config'
import { createSupabaseServerClient } from './server'

export const getWorkspaceSession = cache(async () => {
  const config = readSupabaseConfig()
  if (config.mode === 'demo') return { mode: 'demo' } as const
  if (config.mode === 'invalid') return { mode: 'invalid' } as const
  const client = await createSupabaseServerClient({ readOnly: true })
  const { data: { user } } = await client.auth.getUser()
  if (!user) redirect('/login')

  const { data: memberships, error } = await client.from('workspace_members')
    .select('workspace_id, role_code, specialization')
    .eq('user_id', user.id).eq('status', 'active').order('workspace_id')
  if (error) throw new Error('Workspace access could not be checked.')
  if (!memberships.length) redirect('/login?notice=access')
  return { mode: 'supabase' as const, client, user, memberships }
})

export async function requireWorkspaceSession() {
  const session = await getWorkspaceSession()
  if (session.mode !== 'supabase') redirect('/login?notice=setup')
  return session
}
