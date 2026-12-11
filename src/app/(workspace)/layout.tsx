import Link from 'next/link'
import { connection } from 'next/server'
import { Shell } from '@/components/shell'
import { getWorkspaceSession } from '@/lib/supabase/session'

export default async function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  await connection()
  const session = await getWorkspaceSession()
  if (session.mode === 'invalid') {
    return <main className="page"><section className="card state" role="alert">
      <h1>Workspace configuration is incomplete</h1>
      <p>Contact your administrator to configure Supabase.</p>
      <Link className="button" href="/login">Sign in</Link>
    </section></main>
  }
  const inbox=session.mode==='supabase' ? await session.client.from('notifications').select('id',{ count:'exact',head:true })
    .eq('recipient_id',session.user.id).is('read_at',null).is('archived_at',null).is('deleted_at',null) : null
  return <Shell email={session.mode==='supabase' ? session.user.email : undefined} unread={inbox ? inbox.count ?? 0 : undefined}>{children}</Shell>
}
