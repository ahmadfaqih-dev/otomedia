import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'Account', referrer: 'no-referrer', robots: { index: false } }

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <main className="page auth-page"><section className="card panel auth-panel">
    <p className="auth-brand">OTOMEDIA</p>
    {children}
  </section></main>
}
