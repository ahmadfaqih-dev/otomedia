import Link from 'next/link'
import { signIn, signOut } from '../actions'
import { AuthForm } from '@/components/auth-form'
import { readSupabaseConfig } from '@/lib/supabase/config'
import { formNotice } from '@/lib/form-notice'

const notices: Record<string, string> = {
  setup: 'Supabase sign-in is unavailable. Contact your administrator.',
  login: 'Unable to sign in. Check your email and password and try again.',
  access: 'This account has no active workspace membership. Contact your administrator.',
  changed: 'Password saved. Sign in with your new password.',
  logout: 'Unable to end your session. Try signing out again.',
}

export default async function Login({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const { notice } = await searchParams
  const mode = readSupabaseConfig().mode
  return <>
    <h1>Sign in</h1>
    <AuthForm action={signIn} label="Sign in" disabled={mode !== 'supabase'}
      notice={mode !== 'supabase' ? notices.setup : formNotice(notices, notice)}>
      <label>Email<input name="email" type="email" autoComplete="username" maxLength={254} required /></label>
      <label>Password<input name="password" type="password" autoComplete="current-password" maxLength={1024} required /></label>
    </AuthForm>
    <div className="auth-links">
      <Link className="text-link" href="/forgot-password">Forgot password?</Link>
      {mode === 'demo' && <Link className="text-link" href="/">Back to Overview</Link>}
      {(notice === 'access' || notice === 'logout') && <form action={signOut}><button className="button">Sign out</button></form>}
    </div>
  </>
}
