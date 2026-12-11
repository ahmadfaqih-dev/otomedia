import Link from 'next/link'
import { Empty,Panel } from '@/components/ui'
import { DataTable,ProjectFilter,SelectField,TextArea } from '@/components/seo/ui'
import { CollaborationForm } from '@/components/collaboration/form'
import { approvalBoard,collaborationContext,directory } from '@/lib/collaboration/data'
import { collaborationHref,decisionLabels } from '@/lib/collaboration/model'
import { wibTimestamp } from '@/lib/calendar/model'
import { getWorkspaceSession } from '@/lib/supabase/session'
import { param,uuid,type Params } from '@/lib/social-plan'

export const metadata={ title:'Approval Center' }
const path='/approvals'

export default async function ApprovalsPage({ searchParams }: { searchParams:Promise<Params> }) {
  const session=await getWorkspaceSession()
  const params=await searchParams
  const context=session.mode==='supabase' ? await collaborationContext(param(params,'workspace')) : null
  if (!context) return <div className="page"><h1>Approval Center</h1>
    <Panel title="Connect to an available project to review content"><Link className="button" href="/">Back to Overview</Link></Panel></div>
  const tenant=context.project.id
  const selection=param(params,'item')
  const id=uuid.test(selection) ? selection : ''
  const [board,members]=await Promise.all([approvalBoard(context,id),directory(context)])
  const people=new Map(members.map(member => [member.user_id,member]))
  const href=(item?:string) => collaborationHref(path,tenant,item ? { item } : {})
  const name=(person:string | null) => person ? people.get(person)?.display_name ?? 'Former member' : 'Unassigned'
  const detail=board.detail
  const currentReviewer=detail?.reviewer_id ? people.get(detail.reviewer_id) : undefined
  const socialReview=(detail?.kind==='social' && detail.social_stage==='review')
  const seoReview=detail?.kind==='seo' && board.articles.get(detail.id)?.stage==='seo_review'
  const pending=detail?.status==='in_review' && (socialReview || seoReview)
  const restrictSocial=Boolean(socialReview && currentReviewer?.status==='active' &&
    ['super_admin','marketing_manager','digital_marketing_lead'].includes(currentReviewer.role_code) &&
    detail?.reviewer_id!==context.user.id)
  const canDecide=Boolean(pending && context.canEdit &&
    (context.manager && !restrictSocial || seoReview && detail?.reviewer_id===context.user.id))
  const eligible=members.filter(member => member.status==='active' && member.role_code!=='viewer' && (!socialReview || member.role_code!=='team_member'))
  const reviewerOptions=Object.fromEntries(eligible.map(member => [member.user_id,member.display_name]))
  const source=detail && (detail.kind==='social' ? collaborationHref('/content-plan/social-media',tenant,{ edit:detail.id })
    : board.articles.get(detail.id)?.id ? collaborationHref('/content-plan/seo',tenant,{ edit:board.articles.get(detail.id)!.id }) : null)
  const queues=[
    { title:'Pending Social Media content', entries:board.waiting.filter(row => row.kind==='social' && row.status==='in_review' && row.social_stage==='review') },
    { title:'Pending SEO articles', entries:board.waiting.filter(row => row.kind==='seo' && row.status==='in_review' && board.articles.get(row.id)?.stage==='seo_review') },
    { title:'Awaiting revisions', entries:board.waiting.filter(row => row.status==='changes_requested') },
  ]
  return <div className="page">
    <div className="page-heading"><div><h1>Approval Center</h1><p>Review Social Media and SEO content in one place.</p></div>
      <ProjectFilter path={path} project={context.project} projects={context.projects}/></div>
    <div className="social-section">
      {param(params,'notice')==='saved' && <p className="card state" role="status">Review changes saved.</p>}
      {id && !detail && <Panel title="Review unavailable"><Empty message="The source record is no longer available."/></Panel>}
      {detail ? <>
        <div className="social-controls">
          <Link className="button" href={href()}>Back to approvals</Link>
          {source && <Link className="button" href={source}>Open content</Link>}
        </div>
        <Panel title={detail.title} description={(detail.kind==='seo' ? 'SEO' : 'Social Media')+' · '+detail.status.replaceAll('_',' ')}>
          <dl className="social-fields social-metadata"><div><dt>Assigned reviewer</dt><dd>{name(detail.reviewer_id)}</dd></div>
            <div><dt>Owner</dt><dd>{name(detail.owner_id)}</dd></div>
            <div><dt>Updated</dt><dd>{wibTimestamp(detail.updated_at)}</dd></div></dl>
          {detail.brief && <p className="calendar-description">{detail.brief}</p>}
          {pending && context.manager && <CollaborationForm key={'assign-'+detail.updated_at} section="approval" label="Save reviewer"
            values={{ operation:'assign',workspace:tenant,item:detail.id,version:detail.updated_at }} secondary>
            <SelectField label="Reviewer" name="reviewer" value={detail.reviewer_id} options={reviewerOptions} blank="Unassigned"/>
          </CollaborationForm>}
          {canDecide && <CollaborationForm key={'decision-'+detail.updated_at} section="approval" label="Record decision"
            values={{ operation:'decide',workspace:tenant,item:detail.id,version:detail.updated_at }}>
            <SelectField label="Decision" name="outcome" options={context.manager ? decisionLabels : { changes_requested:decisionLabels.changes_requested }}
              value={context.manager ? 'approved' : 'changes_requested'}/>
            <TextArea label="Reviewer notes (required for revisions or rejection)" name="note" max={5000} rows={4}/>
          </CollaborationForm>}
          {pending && !canDecide && <p className="state">Waiting for an authorized reviewer.</p>}
        </Panel>
        <Panel title="Approval history">
          {board.history.length ? <ul className="task-feed">{board.history.map(item => <li key={item.id}>
            <strong>{decisionLabels[item.decision]}</strong> · {name(item.reviewer_id)}
            <time dateTime={item.created_at}>{wibTimestamp(item.created_at)}</time>
            {item.feedback && <p>{item.feedback}</p>}
          </li>)}</ul> : <Empty message="No review decisions recorded."/>}
        </Panel>
      </> : <>
        {queues.map(queue => <Panel title={queue.title} key={queue.title}>
          {queue.entries.length ? <DataTable label={queue.title} headers={['Content','Type','Reviewer','Updated (WIB)']}>
            {queue.entries.map(item => <tr key={item.id}>
              <th scope="row"><Link className="text-link" href={href(item.id)}>{item.title}</Link></th>
              <td>{item.kind==='seo' ? 'SEO' : 'Social Media'}</td><td>{name(item.reviewer_id)}</td><td>{wibTimestamp(item.updated_at)}</td>
            </tr>)}
          </DataTable> : <Empty message="No matching reviews."/>}
        </Panel>)}
        <Panel title="Recently approved">
          {board.approved.length ? <DataTable label="Recently approved" headers={['Content','Reviewer','Approved (WIB)']}>
            {board.approved.map(item => <tr key={item.id}>
              <th scope="row"><Link className="text-link" href={href(item.content_id)}>{item.content.title}</Link></th>
              <td>{name(item.reviewer_id)}</td><td>{wibTimestamp(item.created_at)}</td>
            </tr>)}
          </DataTable> : <Empty message="No approved content yet."/>}
        </Panel>
      </>}
    </div>
  </div>
}
