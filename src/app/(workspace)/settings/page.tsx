import Link from 'next/link'
import { AuthForm } from '@/components/auth-form'
import { Panel } from '@/components/ui'
import { getWorkspaceSession, requireWorkspaceSession } from '@/lib/supabase/session'
import { permissionRoles } from '@/lib/supabase/roles'
import { formNotice } from '@/lib/form-notice'
import { signOut } from '../../(auth)/actions'
import { updateProfile } from './actions'

export const metadata = { title: 'Settings' }

const notices: Record<string, string> = {
  invalid: 'Enter a display name between 1 and 100 characters.',
  error: 'Your profile could not be saved. Try again.',
  saved: 'Profile saved.',
}

export default async function Settings({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  if ((await getWorkspaceSession()).mode === 'demo') {
    return <div className="page"><h1>Settings</h1><section className="card state placeholder">
      <h2>Account settings require Supabase</h2><Link className="button" href="/">Back to Overview</Link>
    </section></div>
  }
  const { client, user, memberships } = await requireWorkspaceSession()
  const { data: profile, error } = await client.from('profiles').select('display_name').eq('user_id', user.id).single()
  if (error) throw new Error('Profile could not be loaded.')
  const { data: workspaces, error: workspaceError } = await client.from('workspaces').select('id, name')
  if (workspaceError) throw new Error('Workspace details could not be loaded.')
  const { notice } = await searchParams
  return <div className="page"><h1>Settings</h1><div className="widget-grid equal-widgets">
    <Panel title="Profile">
      <p>{user.email}</p>
      <AuthForm action={updateProfile} label="Save profile" notice={formNotice(notices, notice)}>
        <label>Display name<input name="displayName" autoComplete="name" defaultValue={profile.display_name} maxLength={100} required /></label>
      </AuthForm>
    </Panel>
    <Panel title="Account">
      <ul className="work-list">{memberships.map(membership => <li key={membership.workspace_id}>
        <div className="work-detail"><strong>{workspaces.find(item => item.id === membership.workspace_id)?.name}</strong>
          <small>{permissionRoles[membership.role_code]}{membership.specialization && ' · ' + membership.specialization}</small>
        </div></li>)}</ul>
      <div className="auth-links"><Link className="text-link" href="/forgot-password">Reset password</Link><form action={signOut}><button className="button">Sign out</button></form></div>
    </Panel>
  </div></div>
}
