import Link from 'next/link'
import { AuthForm } from '@/components/auth-form'
import { Empty, Panel } from '@/components/ui'
import { assignments, contentFormats, detailFields, localTime, nextStages, priorities, socialContentPermissions, stages, type Content, type Option, type Publication, type SocialResult } from '@/lib/social-plan'
import { saveSocial } from './actions'
import { ScheduleDialog } from './schedule-dialog'

export function Options({ items, blank }: { items: Option[]; blank?: string }) {
  return <>{blank && <option value="">{blank}</option>}{items.map(item=><option key={item.id} value={item.id}>{item.label}</option>)}</>
}

export function Hidden({ values }: { values: Record<string,string> }) {
  return <>{Object.entries(values).map(([key,value])=><input type="hidden" name={key} value={value} key={key}/>)}</>
}

export function PublicationForm({ publication, defaults, platforms, manager, caption, canSchedule, today }: {
  publication?: Publication; defaults: Record<string,string>; platforms: Option[]; manager: boolean; caption?: string
  canSchedule: boolean; today: string
}) {
  const status=publication?.status ?? 'planned'
  const scheduled=localTime(publication?.scheduled_at ?? null)
  const allowed = status==='published' || status==='cancelled' ? [status]
    : status==='scheduled' ? ['scheduled','published','cancelled']
    : manager && canSchedule ? ['planned','scheduled','cancelled'] : ['planned','cancelled']
  return <AuthForm action={saveSocial} label={publication?'Save publication':'Add publication'}>
    <Hidden values={{...defaults,operation:'publication',publication:publication?.id ?? '',version:publication?.updated_at ?? ''}}/>
    <div className="social-fields">
      <label>Platform<select required name="platform" defaultValue={publication?.platform_id ?? ''}><Options items={platforms} blank="Choose platform"/></select></label>
      <label>Publication status<select name="status" defaultValue={status}>
        {allowed.map(value=><option key={value}>{value}</option>)}
      </select></label>
      <label>Scheduled publish date (WIB)<input name="schedule" type="datetime-local" min={!scheduled || scheduled.slice(0,10)>=today ? today+'T00:00' : undefined} defaultValue={scheduled}/></label>
      {manager && <>
        <label>Actual publish date (WIB)<input name="actual" type="datetime-local" defaultValue={localTime(publication?.published_at ?? null)}/></label>
        <label>Published URL<input name="url" type="url" maxLength={2048} defaultValue={publication?.published_url ?? ''}/></label>
      </>}
    </div>
    <label>Publication caption<textarea name="caption" maxLength={6000} rows={3} defaultValue={publication?.caption ?? caption ?? ''}/></label>
  </AuthForm>
}

export function Editor({ item,data,tenant,returnTo,manager,canEdit,actor,actorLabel,approvals,editing,detailHref,editHref,backHref,today }: {
  item?: Content; data: SocialResult; tenant: string; returnTo: string; manager: boolean; canEdit: boolean; actor: string
  approvals: { reviewer_id: string; decision: string; feedback: string; created_at: string }[]
  actorLabel: string
  today: string; editing: boolean; detailHref: string; editHref: string; backHref: string
}) {
  const defaults={tenant,return:returnTo,id:item?.id ?? ''}
  const { contributor, editable, canArchive }=item
    ? socialContentPermissions(item,canEdit,manager,actor)
    : { contributor:canEdit, editable:canEdit, canArchive:false }
  const showForm=editable && (!item || editing)
  const transitions=item && contributor ? nextStages(item,manager,actor) : []
  const assetLinks = (item?.social_details.assets ?? '').split(/\r?\n/).map(value=>value.trim()).filter(value=>/^https?:\/\//i.test(value))
  const reference = item?.social_details.reference
  const canSchedule = Boolean(item && ['scheduled','published'].includes(item.social_stage))
  const author = data.members.find(member=>member.id===(item?.owner_id ?? actor))?.label ??
    (!item || item.owner_id===actor ? actorLabel : 'Unavailable')
  return <section id="content-editor" className="social-section">
    <Panel title={item?.title ?? 'New content'} description={item?stages[item.social_stage]:undefined}
      action={showForm ? <Link className="button" href={item ? detailHref : backHref}>Cancel</Link>
        : editable && <Link className="button" href={editHref}>Edit</Link>}>
      {showForm ? <AuthForm action={saveSocial} label={item?'Save content':'Create content'}>
        <Hidden values={{...defaults,operation:item?'update':'create',version:item?.updated_at ?? ''}}/>
        <div className="social-fields">
          <label>Content title<input name="title" required maxLength={200} defaultValue={item?.title}/></label>
          <label>Author<input value={author} readOnly /></label>
          <label>Campaign<select name="campaign" defaultValue={item?.campaign_id ?? ''}><Options items={data.campaigns} blank="No campaign"/></select></label>
          <label>Priority<select name="priority" defaultValue={item?.priority ?? 'normal'}>{priorities.map(value=><option key={value}>{value}</option>)}</select></label>
          {Object.entries(assignments).map(([key,label])=>{
            const id=item?.[(key+'_id') as 'designer_id'|'editor_id'] ?? ''
            return manager ? <label key={key}>{label}<select name={key} defaultValue={id}>
              <Options items={data.members} blank="Unassigned"/></select></label>
              : <input key={key} type="hidden" name={key} value={id}/>
          })}
        </div>
        {!item && <fieldset className="social-platforms">
          <legend>Platforms</legend>
          {data.platforms.map(platform=><label key={platform.id}>
            <input type="checkbox" name="platforms" value={platform.id}/>{platform.label}
          </label>)}
        </fieldset>}
        <label>Content brief<textarea name="brief" maxLength={10000} rows={3} defaultValue={item?.brief}/></label>
        <div className="social-fields">
          {Object.entries(detailFields).map(([key,label])=>{
            const value=item?.social_details[key as keyof typeof detailFields]
            return <label key={key}>{label}{key==='format' ? <select name={key} defaultValue={contentFormats.some(format=>format===value)?value:''}>
              <option value="">{value && !contentFormats.some(format=>format===value) ? value+' (existing)' : 'Choose format'}</option>
              {contentFormats.map(format=><option key={format}>{format}</option>)}
            </select> : ['cta','reference','hashtags'].includes(key)
              ? <input name={key} type={key==='reference'?'url':'text'} maxLength={key==='reference'?2048:6000} defaultValue={value}/>
              : <textarea name={key} rows={3} maxLength={6000} defaultValue={value}/>}</label>
          })}
        </div>
      </AuthForm> : item && <>
        <dl className="social-fields social-metadata">{[
          ['Author',author],['Content format',item.social_details.format],['Priority',item.priority],
          ['Campaign',data.campaigns.find(option=>option.id===item.campaign_id)?.label],
          ...Object.entries(assignments).map(([key,label])=>[label,data.members.find(member=>
            member.id===item[(key+'_id') as 'designer_id'|'editor_id'])?.label]),
        ].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value || '—'}</dd></div>)}</dl>
        <dl className="social-copy">
          {[
            ['Content brief',item.brief],
            ...Object.entries(detailFields).filter(([key])=>!['format','assets','reference'].includes(key))
              .map(([key,label])=>[label,item.social_details[key as keyof typeof detailFields]]),
          ].filter(([,value])=>value).map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
      </>}
      {reference && /^https?:\/\//i.test(reference) && <a className="text-link" href={reference} target="_blank" rel="noreferrer">Open reference</a>}
      {assetLinks.length>0 && <ul>{assetLinks.map((url,index)=><li key={index}><a className="text-link" href={url} target="_blank" rel="noreferrer">{url}</a></li>)}</ul>}
      {item && contributor && <div className="social-controls">
        {manager && item.social_stage==='review' && <ScheduleDialog id={item.id} title={item.title}
          tenant={tenant} returnTo={returnTo} today={today} platforms={data.platforms}
          preferredPlatform={item.publications.find(publication=>publication.status==='planned')?.platform_id}/>}
        <form action={saveSocial}><Hidden values={{...defaults,operation:'duplicate'}}/><button className="button">Duplicate</button></form>
        {canArchive && <form action={saveSocial}>
          <Hidden values={{...defaults,operation:'archive'}}/><button className="button">Archive</button>
        </form>}
        {transitions.filter(stage=>stage!=='revision').map(stage=><form action={saveSocial} key={stage}>
          <Hidden values={{...defaults,operation:'transition',stage}}/>
          <button className="button">{'Move to '+stages[stage]}</button>
        </form>)}
      </div>}
      {transitions.includes('revision') && <details className="social-details"><summary>Request revisions</summary>
        <AuthForm action={saveSocial} label="Request revisions">
        <Hidden values={{...defaults,operation:'transition',stage:'revision'}}/>
        <label>Revision feedback<textarea name="feedback" required maxLength={5000}/></label>
      </AuthForm></details>}
      {approvals.length>0 && <details className="social-details" open>
        <summary>Review decisions and feedback</summary>
        <ul className="work-list">{approvals.map((approval,index)=><li key={index}><div className="work-detail">
          <strong>{approval.decision==='approved'?'Approved':approval.decision==='rejected'?'Rejected':'Revisions requested'}</strong>
          <p>{approval.feedback}</p><small>{data.members.find(member=>member.id===approval.reviewer_id)?.label ?? 'Reviewer'} · {localTime(approval.created_at).replace('T',' ')} WIB</small>
        </div></li>)}</ul>
      </details>}
    </Panel>
    {item && <div className="social-section">
      <Panel title="Platform publications" description="Record a live URL and actual publish time to confirm a publication.">
        {item.publications.map(publication=><details key={publication.id} className="social-details">
          <summary>{data.platforms.find(p=>p.id===publication.platform_id)?.label ?? 'Platform'} · {publication.status}
            {publication.scheduled_at && ' · '+localTime(publication.scheduled_at).replace('T',' ')+' WIB'}</summary>
          {showForm && (manager || publication.status==='planned')
            ? <PublicationForm publication={publication} defaults={defaults} platforms={data.platforms} manager={manager} canSchedule={canSchedule} today={today}/>
            : <p className="social-publication-caption">{publication.caption || 'No publication caption.'}</p>}
          {publication.published_url && <p><a className="text-link" href={publication.published_url} target="_blank" rel="noreferrer">View published post</a>
            {publication.published_at && <small> · {localTime(publication.published_at).replace('T',' ')} WIB</small>}</p>}
        </details>)}
        {!item.publications.length && <Empty message="No platform publications yet."/>}
        {showForm && item.social_stage!=='evaluated' && <details className="social-details">
          <summary>Add a platform publication</summary>
          <PublicationForm defaults={defaults} platforms={data.platforms} manager={manager} caption={item.social_details.caption} canSchedule={canSchedule} today={today}/>
        </details>}
      </Panel>
    </div>}
  </section>
}
