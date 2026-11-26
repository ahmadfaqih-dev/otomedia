import Link from 'next/link'
import { AuthForm } from '@/components/auth-form'
import { Panel } from '@/components/ui'
import { getWorkspaceSession } from '@/lib/supabase/session'
import { permissionRoles, specializations } from '@/lib/supabase/roles'
import { formNotice } from '@/lib/form-notice'
import { saveMembership } from './actions'

export const metadata = { title: 'Team Management' }

const notices: Record<string, string> = {
  denied: 'Only a workspace Super Admin can manage its membership.',
  invalid: 'Check the user ID, permission role and specialization.',
  error: 'Membership could not be saved. Check the Auth user ID and keep at least one active Super Admin.',
  saved: 'Membership saved.',
}

export default async function Team({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const session = await getWorkspaceSession()
  const adminWorkspaces = session.mode === 'supabase'
    ? session.memberships.filter(membership => membership.role_code === 'super_admin')
    : []
  if (session.mode !== 'supabase' || !adminWorkspaces.length) {
    return <div className="page"><h1>Team Management</h1><section className="card state placeholder">
      <h2>{session.mode === 'demo' ? 'Team Management is planned for a future phase' : 'Membership is managed by a workspace Super Admin'}</h2>
      <Link className="button" href="/">Back to Overview</Link>
    </section></div>
  }

  const { data: workspaces, error } = await session.client.from('workspaces').select('id, name')
    .in('id', adminWorkspaces.map(membership => membership.workspace_id)).order('name')
  if (error) throw new Error('Workspace details could not be loaded.')
  const { notice } = await searchParams
  return <div className="page"><h1>Team Management</h1><div className="widget-grid equal-widgets">
    <Panel title="Workspace membership" description="Use the user ID from the authorized Supabase Auth invitation or provisioning step.">
      <AuthForm action={saveMembership} label="Save membership" notice={formNotice(notices, notice)}>
        <label>Workspace<select name="workspace" required>
          {workspaces.map(workspace => <option key={workspace.id} value={workspace.id}>{workspace.name}</option>)}
        </select></label>
        <label>Auth user ID<input name="user" required maxLength={36} /></label>
        <label>Permission role<select name="role" defaultValue="viewer">
          {Object.entries(permissionRoles).map(([role, label]) => <option key={role} value={role}>{label}</option>)}
        </select></label>
        <label>Job specialization<select name="specialization">
          <option value="">None</option>
          {specializations.map(job => <option key={job}>{job}</option>)}
        </select></label>
        <label>Status<select name="status" defaultValue="active">
          <option value="active">Active</option><option value="invited">Invited</option><option value="revoked">Revoked</option>
        </select></label>
      </AuthForm>
    </Panel>
  </div></div>
}
