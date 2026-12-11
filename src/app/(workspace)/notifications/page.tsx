import Link from 'next/link'
import { Empty,Panel } from '@/components/ui'
import { ProjectFilter } from '@/components/seo/ui'
import { CollaborationForm } from '@/components/collaboration/form'
import { collaborationContext } from '@/lib/collaboration/data'
import { collaborationHref,noticeLink,notificationKinds } from '@/lib/collaboration/model'
import { getWorkspaceSession } from '@/lib/supabase/session'
import { wibTimestamp } from '@/lib/calendar/model'
import { param,type Params } from '@/lib/social-plan'

export const metadata={ title:'Notifications' }
const path='/notifications'
const pageSize=25

export default async function NotificationsPage({ searchParams }: { searchParams:Promise<Params> }) {
  const session=await getWorkspaceSession()
  const params=await searchParams
  const context=session.mode==='supabase' ? await collaborationContext(param(params,'workspace')) : null
  if (!context) return <div className="page"><h1>Notifications</h1>
    <Panel title="Connect to a project to view notifications"><Link className="button" href="/">Back to Overview</Link></Panel></div>
  const tenant=context.project.id
  const unread=param(params,'unread')==='1'
  const page=Math.max(1,Math.min(10000,Number.parseInt(param(params,'page'),10) || 1))
  const view=unread ? { unread:'1' } : {}
  const href=(extra:Record<string,string>={})=>collaborationHref(path,tenant,{ ...(unread ? { unread:'1' } : {}),...extra })
  const inbox=context.client.from('notifications').select('*',{ count:'exact' }).eq('workspace_id',tenant)
    .eq('recipient_id',context.user.id).is('deleted_at',null).is('archived_at',null)
  const [notices,preferences,schedule]=await Promise.all([
    (unread ? inbox.is('read_at',null) : inbox).order('created_at',{ ascending:false }).order('id')
      .range((page-1)*pageSize,page*pageSize-1),
    context.client.from('notification_preferences').select('disabled').eq('workspace_id',tenant).eq('user_id',context.user.id).maybeSingle(),
    context.client.rpc('collaboration_reminders_enabled',{}),
  ])
  if (notices.error || preferences.error || schedule.error) throw new Error('Unable to load the notification center.')
  const disabled=new Set<string>(preferences.data?.disabled ?? [])

  return <div className="page">
    <div className="page-heading"><div><h1>Notifications</h1><p>Follow assignments, reviews and upcoming work.</p></div>
      <ProjectFilter path={path} project={context.project} projects={context.projects}/></div>
    <div className="social-section">
      {param(params,'notice')==='saved' && <p className="card state" role="status">Notification preferences saved.</p>}
      {!schedule.data && <p className="card state" role="status">Scheduled reminders are pending on this database. Immediate notifications are available.</p>}
      <Panel title="Inbox" action={<CollaborationForm section="notifications" label="Mark all as read" secondary
        values={{ workspace:tenant,operation:'all',unread:unread ? '1' : '' }}/>}>
        <nav className="social-controls" aria-label="Notification filters">
          <Link className="button" href={collaborationHref(path,tenant)} aria-current={!unread ? 'page' : undefined}>All</Link>
          <Link className="button" href={href({ unread:'1' })} aria-current={unread ? 'page' : undefined}>Unread</Link>
        </nav>
        {notices.data.length ? <ul className="notification-feed">{notices.data.map(notice => {
          const url=noticeLink(notice)
          const kind=Object.hasOwn(notificationKinds,notice.kind)
            ? notificationKinds[notice.kind as keyof typeof notificationKinds] : notice.kind
          return <li key={notice.id} data-unread={!notice.read_at || undefined}>
            <div><strong>{notice.message}</strong><small>{kind} · {wibTimestamp(notice.created_at)} · {notice.read_at ? 'Read' : 'Unread'}</small></div>
            <div className="social-controls">{url && <Link className="button" href={url}>Open record</Link>}
              <CollaborationForm section="notifications" label={notice.read_at ? 'Mark unread' : 'Mark read'} secondary
                values={{ workspace:tenant,id:notice.id,operation:notice.read_at ? 'unread' : 'read',unread:unread ? '1' : '' }}/>
            </div>
          </li>
        })}</ul> : <Empty message={unread ? 'No unread notifications.' : 'No notifications yet.'}/>}
        <nav className="social-controls seo-pagination" aria-label="Inbox pages">
          {page>1 && <Link className="button" href={href({ page:String(page-1) })}>Previous</Link>}
          <span>Page {page}</span>
          {page*pageSize<(notices.count ?? 0) && <Link className="button" href={href({ page:String(page+1) })}>Next</Link>}
        </nav>
      </Panel>
      <Panel title="Notification preferences" description="Choose the notifications you receive for this project.">
        <CollaborationForm section="notifications" label="Save preferences" values={{ workspace:tenant,operation:'preferences',...view } as Record<string,string>}>
          <div className="social-fields">{Object.entries(notificationKinds).map(([kind,label]) => <label key={kind} className="seo-option">
            <input type="checkbox" name="enabled" value={kind} defaultChecked={!disabled.has(kind)}/>{label}
          </label>)}</div>
        </CollaborationForm>
      </Panel>
    </div>
  </div>
}
