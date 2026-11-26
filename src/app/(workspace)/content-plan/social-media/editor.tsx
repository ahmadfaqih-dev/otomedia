import { AuthForm } from '@/components/auth-form'
import { Empty, Panel } from '@/components/ui'
import { assignments, contentFormats, detailFields, localTime, nextStages, priorities, stages, type Content, type Option, type Publication, type SocialResult } from '@/lib/social-plan'
import { saveSocial } from './actions'

export function Options({ items, blank }: { items: Option[]; blank?: string }) {
  return <>{blank && <option value="">{blank}</option>}{items.map(item=><option key={item.id} value={item.id}>{item.label}</option>)}</>
}

export function Hidden({ values }: { values: Record<string,string> }) {
  return <>{Object.entries(values).map(([key,value])=><input type="hidden" name={key} value={value} key={key}/>)}</>
}

export function PublicationForm({ publication, defaults, platforms, manager, caption, canSchedule }: {
  publication?: Publication; defaults: Record<string,string>; platforms: Option[]; manager: boolean; caption?: string
  canSchedule: boolean
}) {
  const status=publication?.status ?? 'planned'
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
      <label>Scheduled publish date (WIB)<input name="schedule" type="datetime-local" defaultValue={localTime(publication?.scheduled_at ?? null)}/></label>
      {manager && <>
        <label>Actual publish date (WIB)<input name="actual" type="datetime-local" defaultValue={localTime(publication?.published_at ?? null)}/></label>
        <label>Published URL<input name="url" type="url" maxLength={2048} defaultValue={publication?.published_url ?? ''}/></label>
      </>}
    </div>
    <label>Publication caption<textarea name="caption" maxLength={6000} rows={3} defaultValue={publication?.caption ?? caption ?? ''}/></label>
  </AuthForm>
}

export function Editor({ item,data,tenant,returnTo,manager,canEdit,actor,actorLabel,approvals,reviewerIds }: {
  item?: Content; data: SocialResult; tenant: string; returnTo: string; manager: boolean; canEdit: boolean; actor: string
  approvals: { reviewer_id: string; decision: string; feedback: string; created_at: string }[]
  reviewerIds: string[]
  actorLabel: string
}) {
  const defaults={tenant,return:returnTo,id:item?.id ?? ''}
  const contributor=canEdit && (!item || manager || [item.owner_id,item.writer_id,item.designer_id,item.editor_id].includes(actor))
  const editable=contributor && (!item || manager || ['idea','planned','production','revision'].includes(item.social_stage))
  const transitions=item && contributor ? nextStages(item,manager,actor) : []
  const assetLinks = (item?.social_details.assets ?? '').split(/\r?\n/).map(value=>value.trim()).filter(value=>/^https?:\/\//i.test(value))
  const reference = item?.social_details.reference
  const canSchedule = item?.social_stage==='approved' || item?.social_stage==='scheduled'
  const author = data.members.find(member=>member.id===(item?.owner_id ?? actor))?.label ??
    (!item || item.owner_id===actor ? actorLabel : 'Unavailable')
  return <section id="content-editor" className="social-section">
    <Panel title={item?.title ?? 'New content'} description={item?stages[item.social_stage]:undefined}>
      {editable ? <AuthForm action={saveSocial} label={item?'Save content':'Create content'}>
        <Hidden values={{...defaults,operation:item?'update':'create',version:item?.updated_at ?? ''}}/>
        <div className="social-fields">
          <label>Content title<input name="title" required maxLength={200} defaultValue={item?.title}/></label>
          <label>Author<input value={author} readOnly /></label>
          <label>Campaign<select name="campaign" defaultValue={item?.campaign_id ?? ''}><Options items={data.campaigns} blank="No campaign"/></select></label>
          <label>Content pillar<select name="pillar" defaultValue={item?.pillar_id ?? ''}><Options items={data.pillars} blank="No pillar"/></select></label>
          <label>Priority<select name="priority" defaultValue={item?.priority ?? 'normal'}>{priorities.map(value=><option key={value}>{value}</option>)}</select></label>
          <label>Production deadline (WIB)<input name="deadline" type="date" defaultValue={item?.production_deadline ?? ''}/></label>
          {Object.entries(assignments).map(([key,label])=>{
            const id=item?.[(key+'_id') as 'writer_id'|'designer_id'|'editor_id'|'reviewer_id'] ?? ''
            return manager ? <label key={key}>{label}<select name={key} defaultValue={id}>
              <Options items={key==='reviewer' ? data.members.filter(member=>reviewerIds.includes(member.id)) : data.members} blank="Unassigned"/></select></label>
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
        <p>{item.brief}</p>
        <dl className="social-fields">{[
          ['Author',author],['Priority',item.priority],['Production deadline (WIB)',item.production_deadline],
          ['Campaign',data.campaigns.find(option=>option.id===item.campaign_id)?.label],
          ['Content pillar',data.pillars.find(option=>option.id===item.pillar_id)?.label],
          ...Object.entries(assignments).map(([key,label])=>[label,data.members.find(member=>
            member.id===item[(key+'_id') as 'writer_id'|'designer_id'|'editor_id'|'reviewer_id'])?.label]),
          ...Object.entries(item.social_details).filter(([key])=>Object.hasOwn(detailFields,key)&&key!=='assets'&&key!=='reference')
            .map(([key,value])=>[detailFields[key as keyof typeof detailFields],value]),
        ].filter(([,value])=>value).map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      </>}
      {reference && /^https?:\/\//i.test(reference) && <a className="text-link" href={reference} target="_blank" rel="noreferrer">Open reference</a>}
      {assetLinks.length>0 && <ul>{assetLinks.map((url,index)=><li key={index}><a className="text-link" href={url} target="_blank" rel="noreferrer">{url}</a></li>)}</ul>}
      {item && contributor && <div className="social-controls">
        <form action={saveSocial}><Hidden values={{...defaults,operation:'duplicate'}}/><button className="button">Duplicate</button></form>
        {(manager || actor===item.owner_id && ['idea','planned'].includes(item.social_stage)) && <form action={saveSocial}>
          <Hidden values={{...defaults,operation:'archive'}}/><button className="button">Archive</button>
        </form>}
        {transitions.filter(stage=>stage!=='revision').map(stage=><form action={saveSocial} key={stage}>
          <Hidden values={{...defaults,operation:'transition',stage}}/>
          <button className="button">{stage==='review'?'Submit for approval':stage==='approved'?'Approve':stage==='published'?'Confirm content published':'Move to '+stages[stage]}</button>
        </form>)}
      </div>}
      {transitions.includes('revision') && <AuthForm action={saveSocial} label="Request revisions">
        <Hidden values={{...defaults,operation:'transition',stage:'revision'}}/>
        <label>Revision feedback<textarea name="feedback" required maxLength={5000}/></label>
      </AuthForm>}
      {approvals.length>0 && <details className="social-details" open>
        <summary>Review decisions and feedback</summary>
        <ul className="work-list">{approvals.map((approval,index)=><li key={index}><div className="work-detail">
          <strong>{approval.decision==='approved'?'Approved':'Revisions requested'}</strong>
          <p>{approval.feedback}</p><small>{data.members.find(member=>member.id===approval.reviewer_id)?.label ?? 'Reviewer'} · {localTime(approval.created_at).replace('T',' ')} WIB</small>
        </div></li>)}</ul>
      </details>}
    </Panel>
    {item && <div className="social-section">
      <Panel title="Platform publications" description="Record a live URL and actual publish time to confirm a publication.">
        {item.publications.map(publication=><details key={publication.id} className="social-details">
          <summary>{data.platforms.find(p=>p.id===publication.platform_id)?.label ?? 'Platform'} · {publication.status}
            {publication.scheduled_at && ' · '+localTime(publication.scheduled_at).replace('T',' ')+' WIB'}</summary>
          {contributor && (manager || editable && publication.status==='planned')
            ? <PublicationForm publication={publication} defaults={defaults} platforms={data.platforms} manager={manager} canSchedule={canSchedule}/>
            : <p>{publication.caption}</p>}
          {publication.published_url && <p><a className="text-link" href={publication.published_url} target="_blank" rel="noreferrer">View published post</a>
            {publication.published_at && <small> · {localTime(publication.published_at).replace('T',' ')} WIB</small>}</p>}
        </details>)}
        {!item.publications.length && <Empty message="No platform publications yet."/>}
        {contributor && (editable || manager) && !['published','evaluated'].includes(item.social_stage) && <details className="social-details">
          <summary>Add a platform publication</summary>
          <PublicationForm defaults={defaults} platforms={data.platforms} manager={manager} caption={item.social_details.caption} canSchedule={canSchedule}/>
        </details>}
      </Panel>
      <div className="widget-grid equal-widgets">
        <Panel title="Comments">
          {canEdit && <AuthForm action={saveSocial} label="Add comment">
            <Hidden values={{...defaults,operation:'comment'}}/><label>Comment<textarea name="body" required maxLength={10000}/></label>
          </AuthForm>}
          <ul className="work-list">{item.comments.map((comment,index)=><li key={index}><div className="work-detail"><strong>{comment.author}</strong><p>{comment.body}</p><small>{localTime(comment.created_at).replace('T',' ')} WIB</small></div></li>)}</ul>
        </Panel>
        <Panel title="Activity history">
          <ul className="work-list">{item.history.map((event,index)=><li key={index}><div className="work-detail"><strong>{event.author}</strong>
            <p>{event.action.startsWith('stage:')?'Moved to '+(stages[event.action.slice(6) as keyof typeof stages] ?? ''):event.action.replaceAll('_',' ')}</p>
            <small>{localTime(event.occurred_at).replace('T',' ')} WIB</small></div></li>)}</ul>
        </Panel>
      </div>
    </div>}
  </section>
}
