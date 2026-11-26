import Link from 'next/link'
import { resetPassword } from '../actions'
import { AuthForm } from '@/components/auth-form'
import { formNotice } from '@/lib/form-notice'

const notices: Record<string, string> = {
  setup: 'Password setup is unavailable. Contact your administrator.',
  expired: 'This link is invalid or expired. Request a new password reset link.',
  password: 'Enter matching passwords of at least 12 characters and at most 72 bytes.',
  retry: 'Unable to save the password. Request a new link and try again.',
}

export default async function ResetPassword({ searchParams }: {
  searchParams: Promise<{ notice?: string; token_hash?: string; type?: string }>
}) {
  const { notice, token_hash: token, type } = await searchParams
  const valid = typeof token === 'string' && /^[\w-]{20,512}$/.test(token) && (type === 'invite' || type === 'recovery')
  return <>
    <h1>{type === 'invite' ? 'Set your password' : 'Reset password'}</h1>
    {valid ? <AuthForm action={resetPassword} label="Save password" notice={formNotice(notices, notice)}>
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="type" value={type} />
      <label>New password<input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={72} required /></label>
      <label>Confirm password<input name="confirmation" type="password" autoComplete="new-password" minLength={12} maxLength={72} required /></label>
    </AuthForm> : <p role="status">{formNotice(notices, notice) ?? notices.expired}</p>}
    <div className="auth-links"><Link className="text-link" href="/forgot-password">Request a new link</Link><Link className="text-link" href="/login">Back to sign in</Link></div>
  </>
}
