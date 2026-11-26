'use client'

import type { ReactNode } from 'react'
import { useFormStatus } from 'react-dom'

function Submit({ label, disabled }: { label: string; disabled?: boolean }) {
  const { pending } = useFormStatus()
  return <button className="button" disabled={disabled || pending}>{pending ? 'Please wait…' : label}</button>
}

export function AuthForm({ action, label, notice, disabled, children }: {
  action: (form: FormData) => Promise<void>
  label: string
  notice?: string
  disabled?: boolean
  children: ReactNode
}) {
  return <form className="auth-form" action={action}>
    {children}
    {notice && <p role="status">{notice}</p>}
    <div><Submit label={label} disabled={disabled} /></div>
  </form>
}
