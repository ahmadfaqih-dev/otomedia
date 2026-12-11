'use server'

import { redirect } from 'next/navigation'
import { readSupabaseConfig } from '@/lib/supabase/config'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { getAuthOrigin } from '@/lib/supabase/auth-origin'

function getField(form: FormData, name: string) {
  const value = form.get(name)
  return typeof value === 'string' ? value : ''
}

function emailAddress(form: FormData) {
  const email = getField(form, 'email').trim()
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null
}

export async function signIn(form: FormData) {
  if (readSupabaseConfig().mode !== 'supabase') redirect('/login?notice=setup')
  const email = emailAddress(form)
  const password = getField(form, 'password')
  if (!email || !password || password.length > 1024) redirect('/login?notice=login')
  const client = await createSupabaseServerClient()
  const { error } = await client.auth.signInWithPassword({ email, password })
  if (error) redirect('/login?notice=login')
  await client.rpc('accept_workspace_invitations')
  redirect('/')
}

export async function forgotPassword(form: FormData) {
  const origin = getAuthOrigin()
  if (!origin || readSupabaseConfig().mode !== 'supabase') redirect('/forgot-password?notice=setup')
  const email = emailAddress(form)
  if (!email) redirect('/forgot-password?notice=email')
  const client = await createSupabaseServerClient()
  const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: origin + '/reset-password' })
  if (error && error.status && error.status >= 500) redirect('/forgot-password?notice=retry')
  redirect('/forgot-password?notice=sent')
}

export async function resetPassword(form: FormData) {
  if (readSupabaseConfig().mode !== 'supabase') redirect('/reset-password?notice=setup')
  const password = getField(form, 'password')
  const token = getField(form, 'token')
  const type = getField(form, 'type')
  if (!/^[\w-]{20,512}$/.test(token) || (type !== 'recovery' && type !== 'invite')) {
    redirect('/reset-password?notice=expired')
  }
  if (password.length < 12 || password.length > 72 || new TextEncoder().encode(password).length > 72 ||
      password !== getField(form, 'confirmation')) {
    redirect('/reset-password?notice=password&type=' + type + '&token_hash=' + encodeURIComponent(token))
  }
  const client = await createSupabaseServerClient()
  const { error } = await client.auth.verifyOtp({ token_hash: token, type })
  if (error) redirect('/reset-password?notice=expired')
  const update = await client.auth.updateUser({ password })
  await client.auth.signOut({ scope: 'local' })
  if (update.error) redirect('/reset-password?notice=retry')
  redirect('/login?notice=changed')
}

export async function signOut() {
  if (readSupabaseConfig().mode === 'supabase') {
    const client = await createSupabaseServerClient()
    const { error } = await client.auth.signOut({ scope: 'local' })
    if (error) redirect('/login?notice=logout')
  }
  redirect('/login')
}
