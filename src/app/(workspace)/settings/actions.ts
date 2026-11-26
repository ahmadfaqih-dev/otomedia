'use server'

import { redirect } from 'next/navigation'
import { requireWorkspaceSession } from '@/lib/supabase/session'

export async function updateProfile(form: FormData) {
  const { client, user } = await requireWorkspaceSession()
  const value = form.get('displayName')
  const name = typeof value === 'string' ? value.trim() : ''
  if (!name || name.length > 100) redirect('/settings?notice=invalid')
  const { error } = await client.from('profiles').update({ display_name: name }).eq('user_id', user.id).select('user_id').single()
  redirect(error ? '/settings?notice=error' : '/settings?notice=saved')
}
