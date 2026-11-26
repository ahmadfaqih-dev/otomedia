import Link from 'next/link'
import { forgotPassword } from '../actions'
import { AuthForm } from '@/components/auth-form'
import { formNotice } from '@/lib/form-notice'

const notices: Record<string, string> = {
  setup: 'Password recovery is unavailable. Contact your administrator.',
  retry: 'Password recovery is temporarily unavailable. Try again later.',
  email: 'Enter a valid email address.',
  sent: 'If your account can receive email, you will get a password reset link.',
}

export default async function ForgotPassword({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const { notice } = await searchParams
  return <>
    <h1>Forgot password</h1>
    <AuthForm action={forgotPassword} label="Send reset link" notice={formNotice(notices, notice)}>
      <label>Email<input name="email" type="email" autoComplete="email" maxLength={254} required /></label>
    </AuthForm>
    <Link className="text-link" href="/login">Back to sign in</Link>
  </>
}
