import { getWorkspaceSession } from '@/lib/supabase/session'

export async function GET() {
  const session=await getWorkspaceSession()
  if (session.mode!=='supabase') return new Response(null,{ status:401 })
  const { count,error }=await session.client.from('notifications').select('id',{ count:'exact',head:true })
    .eq('recipient_id',session.user.id).is('read_at',null).is('archived_at',null).is('deleted_at',null)
  if (error) return new Response(null,{ status:503 })
  return Response.json({ unread:count ?? 0 },{ headers:{ 'Cache-Control':'private, no-store' } })
}
