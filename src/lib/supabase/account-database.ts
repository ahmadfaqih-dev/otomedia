import type { permissionRoles, specializations } from './roles'
import type { SocialResult } from '@/lib/social-plan'

type Role = keyof typeof permissionRoles
type Specialization = (typeof specializations)[number]
type MembershipStatus = 'active' | 'invited' | 'revoked'

type Table<Row, Update = never> = {
  Row: Row
  Insert: never
  Update: Update
  Relationships: []
}

// Account features use this subset until full database types can be generated from applied migrations.
export type AccountDatabase = {
  public: {
    Tables: {
      profiles: Table<{ user_id: string; display_name: string }, { display_name: string }>
      workspaces: Table<{ id: string; name: string }>
      workspace_members: Table<{
        workspace_id: string
        user_id: string
        role_code: Role
        specialization: Specialization | null
        status: MembershipStatus
      }>
      content_approvals: Table<{
        workspace_id: string; content_id: string; reviewer_id: string; decision: 'approved'|'changes_requested'
        feedback: string; created_at: string; deleted_at: string | null
      }>
    }
    Views: Record<never, never>
    Functions: {
      social_create: { Args: { tenant: string; input: Record<string,unknown> }; Returns: string }
      social_plan: { Args: { tenant: string; filters: Record<string,string|number> }; Returns: SocialResult }
      social_mutation: { Args: { tenant: string; operation: string; input: Record<string,unknown> }; Returns: string | null }
      set_workspace_member: {
        Args: { tenant: string; member: string; permission_role: Role; job: Specialization | null; membership_status: MembershipStatus }
        Returns: undefined
      }
    }
    Enums: Record<never, never>
    CompositeTypes: Record<never, never>
  }
}
