export const permissionRoles = {
  super_admin: 'Super Admin',
  marketing_manager: 'Marketing Manager',
  digital_marketing_lead: 'Digital Marketing Lead',
  team_member: 'Team Member',
  viewer: 'Viewer',
} as const

export const specializations = [
  'Social Media Specialist', 'SEO Specialist', 'Content Writer', 'Graphic Designer', 'Video Editor',
] as const

export function isPermissionRole(value: string): value is keyof typeof permissionRoles {
  return Object.hasOwn(permissionRoles, value)
}
