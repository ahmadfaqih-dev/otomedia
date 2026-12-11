import { mentionText } from '@/lib/collaboration/model'
import Link from 'next/link'
import { Empty } from '@/components/ui'
import { MemberSelect, NumberInput, SelectField, SelectionList, TextArea, TextInput, metric } from '@/components/seo/ui'
import { seoPath } from '@/lib/seo/model'
import { localTime, socialPath } from '@/lib/social-plan'
import { taskDetails, type TaskContext, type TaskRecords } from '@/lib/tasks/data'
import { dueDay, taskCategories, taskPath, taskPriorities, taskProgress, taskStatuses, type TaskCard, type TaskChild, type TaskSource } from '@/lib/tasks/model'
import { TaskDrawer, TaskForm, TaskUpload } from './forms'

type Member = { id:string; label:string; active:boolean }
type Source = { kind:TaskSource; id:string; relationId:string; label:string }
type Detail = Awaited<ReturnType<typeof taskDetails>>

function timestamp(value: string) {
  return localTime(value).replace('T',' ') + ' WIB'
}

function recordOptions(records: { id:string; label:string }[], selected: string | null) {
  const options = Object.fromEntries(records.map(record => [record.id,record.label]))
  if (selected && !options[selected]) options[selected] = 'Unavailable linked record'
  return options
}

function Children({ kind, list, context, card, values }: {
  kind:TaskChild['kind']; list:TaskChild[]; context:TaskContext; card:TaskCard; values:Record<string,string>
}) {
  const items = list.filter(child => child.kind===kind)
  const progress = taskProgress(items)
  return <section className="task-detail-section">
    <h3>{kind==='checklist' ? 'Checklist' : 'Subtasks'} · {progress.completed}/{progress.total}</h3>
    {items.length ? <ul className="task-checklist">{items.map(child => <li key={child.id}>
      <span>{child.completed_at ? '✓ ' : ''}{child.title}</span>
      {context.canEdit && <div className="social-controls">
        <TaskForm operation="child_toggle" workspace={card.workspace_id} item={card.id}
          label={child.completed_at ? 'Reopen' : 'Complete'} compact secondary
          values={{ ...values,child_id:child.id,completed:String(!child.completed_at) }}/>
        <TaskForm operation="child_archive" workspace={card.workspace_id} item={card.id}
          label="Remove" compact secondary values={{ ...values,child_id:child.id }}/>
      </div>}
    </li>)}</ul> : <Empty message={kind==='checklist' ? 'No checklist items.' : 'No subtasks.'}/>}
    {context.canEdit && <TaskForm operation="child_add" workspace={card.workspace_id} item={card.id}
      label={kind==='checklist' ? 'Add checklist item' : 'Add subtask'} values={{ ...values,kind }} secondary>
      <TextInput label={kind==='checklist' ? 'Checklist item title' : 'Subtask title'} name="title" required/>
    </TaskForm>}
  </section>
}

const eventLabels: Record<string,string> = {
  task_created:'Created task', task_updated:'Updated task details', task_moved:'Moved task', task_rescheduled:'Rescheduled task deadline',
  task_linked_meeting:'Linked meeting action item', task_commented:'Added a comment',
  task_item_added:'Added a checklist item or subtask', task_item_updated:'Changed checklist or subtask completion',
  task_item_removed:'Removed a checklist item or subtask', task_attachment_added:'Attached a file',
}

export function TaskEditor({ card, detail, context, members, children, records, source, unavailableSource, cards, closeTo, values }: {
  card?:TaskCard; detail?:Detail; context:TaskContext; members:Member[]; children:TaskChild[]; records:TaskRecords
  source?:Source; unavailableSource:boolean; cards:TaskCard[]; closeTo:string; values:Record<string,string>
}) {
  const tenant = context.project.id
  const { manager,canEdit } = context
  const names = new Map(members.map(member => [member.id,member.label]))
  const reporter = card?.reporter_id ?? card?.created_by ?? (card ? null : context.user.id)
  const reviewer = card?.reviewer_id ?? null
  const campaign = card?.campaign_id ?? (source?.kind==='campaign' ? source.relationId : null)
  const social = card?.content_id ?? (source?.kind==='social' ? source.relationId : null)
  const seo = card?.seo_content_id ?? (source?.kind==='seo' ? source.relationId : null)
  const assigned = card?.assignees ?? []
  const memberOptions = members.filter(member => member.active || assigned.includes(member.id))
  const missingAssignees = assigned.filter(id => !memberOptions.some(member => member.id===id))
  const dependencyIds = detail?.dependencies.map(edge => edge.depends_on_id) ?? []
  const articles = records.seo.find(article => article.id===seo)
  const sourceValues: Record<string,string> = source && !card ? { source:source.id,source_kind:source.kind } : {}
  const formValues = card ? { ...values,version:String(card.version) } : { ...values,...sourceValues,creation_key:crypto.randomUUID() }
  const fields = <fieldset className="task-fieldset" disabled={!canEdit}>
    <legend>Task details</legend>
    <div className="social-fields">
      <TextInput label="Task title" name="title" value={card?.title ?? source?.label} required/>
      {manager ? <>
        <SelectField label="Category" name="category" options={taskCategories} value={card?.category ?? source?.kind ?? 'general'}/>
        <SelectField label="Priority" name="priority" options={taskPriorities} value={String(card?.priority ?? 3)}/>
        <MemberSelect members={members} label="Reporter" name="reporter_id" value={reporter}/>
        <MemberSelect members={members} label="Reviewer" name="reviewer_id" value={reviewer}/>
      </> : <>
        <p>Category · {card && taskCategories[card.category]}</p><p>Priority · {card && taskPriorities[card.priority]}</p>
        <p>Reporter · {names.get(reporter ?? '') ?? '—'}</p><p>Reviewer · {names.get(reviewer ?? '') ?? '—'}</p>
      </>}
      <TextInput label="Start date (WIB)" name="starts_on" value={card?.starts_on} type="date"/>
      <TextInput label="Due date (WIB)" name="due_on" value={dueDay(card?.due_at ?? null)} type="date"/>
      <NumberInput label="Estimated hours" name="estimated_hours" value={card?.estimated_hours} max={10000} step="0.01"/>
      <NumberInput label="Actual hours" name="actual_hours" value={card?.actual_hours} max={10000} step="0.01"/>
      <TextInput label="Labels (separate with commas)" name="labels" value={card?.labels.join(', ')} max={1025}/>
    </div>
    <TextArea label="Description" name="description" value={card?.description} max={20000}/>
    {manager ? <>
      <SelectionList label="Assignees" name="assignees" options={[
        ...memberOptions.map(member => ({ id:member.id,label:member.label })),
        ...missingAssignees.map(id => ({ id,label:'Former member' })),
      ]} selected={assigned}/>
      <div className="social-fields">
        <SelectField label="Related campaign" name="campaign_id" value={campaign} options={recordOptions(records.campaigns,campaign)} blank="None"/>
        <SelectField label="Related social content" name="content_id" value={social} options={recordOptions(records.social,social)} blank="None"/>
        <SelectField label="Related SEO article" name="seo_content_id" value={seo} options={recordOptions(records.seo,seo)} blank="None"/>
      </div>
      <SelectionList label="Depends on" name="dependencies" options={cards.filter(task => task.id!==card?.id)
        .map(task => ({ id:task.id,label:task.title + ' · ' + taskStatuses[task.status] }))} selected={dependencyIds}/>
    </> : <>
      <p>Assignees · {assigned.map(id => names.get(id) ?? 'Former member').join(', ') || 'Unassigned'}</p>
      <p>Depends on · {dependencyIds.map(id => cards.find(task => task.id===id)?.title).filter(Boolean).join(', ') || '—'}</p>
    </>}
  </fieldset>

  return <TaskDrawer title={card?.title ?? 'New task'} closeTo={closeTo} trigger={card ? 'open-task-' + card.id : 'new-task'}>
    {card && <div className="task-detail-meta">
      <strong>{taskStatuses[card.status]}</strong>
      {card.completed_at && <span>Completed <time dateTime={card.completed_at}>{timestamp(card.completed_at)}</time></span>}
      <span>Estimated {metric(card.estimated_hours,' h')} · Actual {metric(card.actual_hours,' h')}</span>
    </div>}
    {source && <p className="task-linked">From {taskCategories[source.kind]} · {source.label}</p>}
    {unavailableSource ? <Empty message="The related record is unavailable."/>
      : canEdit ? <TaskForm key={card?.version ?? source?.id ?? 'new'} operation="save" workspace={tenant}
        item={card?.id} label={card ? 'Save task' : 'Create task'} values={formValues}>{fields}</TaskForm>
        : <div className="auth-form task-form">{fields}</div>}
    {card && detail && <>
      <section className="task-detail-section">
        <h3>Related records</h3>
        <div className="social-controls">
          {campaign && <Link className="button" href={'/campaigns?' + new URLSearchParams({ workspace:tenant })}>Campaign · {records.campaigns.find(record => record.id===campaign)?.label ?? 'Unavailable'}</Link>}
          {social && <Link className="button" href={socialPath + '?' + new URLSearchParams({ workspace:tenant,edit:social })}>
            Social · {records.social.find(record => record.id===social)?.label ?? 'Unavailable'}
          </Link>}
          {articles && <Link className="button" href={seoPath + '?' + new URLSearchParams({ workspace:tenant,edit:articles.articleId })}>SEO · {articles.label}</Link>}
          {seo && !articles && <span>SEO record unavailable</span>}
          {detail.meeting && <Link className="button" href={'/meetings?' + new URLSearchParams({ workspace:tenant,meeting:detail.meeting.meeting_id })}>Meeting action · {detail.meeting.title}</Link>}
          {!campaign && !social && !seo && !detail.meeting && <span>No linked records.</span>}
        </div>
      </section>
      <Children kind="checklist" list={children} context={context} card={card} values={values}/>
      <Children kind="subtask" list={children} context={context} card={card} values={values}/>
      <section className="task-detail-section">
        <h3>Attachments</h3>
        {detail.attachments.length ? <ul>{detail.attachments.map(file => <li key={file.id}>
          <a className="text-link" href={taskPath + '/attachment?' + new URLSearchParams({ workspace:tenant,file:file.id })}
            target="_blank" rel="noreferrer">{file.file_name}</a> · {metric(Math.ceil(file.byte_size/1024),' KB')}
        </li>)}</ul> : <Empty message="No attachments."/>}
        {canEdit && <TaskUpload workspace={tenant} id={card.id}/>}
      </section>
      <section className="task-detail-section">
        <h3>Comments</h3>
        {detail.comments.length ? <ul className="task-feed">{detail.comments.map(comment => <li key={comment.id}>
          <strong>{names.get(comment.author_id) ?? 'Former member'}</strong>
          <time dateTime={comment.created_at}>{timestamp(comment.created_at)}</time>
          <p>{mentionText(comment.body,Object.fromEntries(names))}</p>
        </li>)}</ul> : <Empty message="No comments."/>}
        {canEdit && <TaskForm operation="comment" workspace={tenant} item={card.id} label="Post comment" values={values} secondary>
          <TextArea label="Comment" name="body" max={10000} rows={3}/>
          <details><summary>Mention teammates</summary>
            <SelectionList label="Notify teammates with task access" name="mentions" options={members.filter(member => member.active && member.id!==context.user.id &&
              (assigned.includes(member.id) || member.id===reporter || member.id===reviewer)).map(member => ({ id:member.id,label:member.label }))}
              selected={[]}/>
          </details>
        </TaskForm>}
      </section>
      <section className="task-detail-section">
        <h3>Activity</h3>
        {detail.activity.length ? <ul className="task-feed">{detail.activity.map(event => <li key={event.id}>
          <strong>{event.label}</strong> · {eventLabels[event.action] ?? event.action}
          {event.details.from && event.details.to && ' · ' + taskStatuses[event.details.from] + ' → ' + taskStatuses[event.details.to]}
          <time dateTime={event.occurred_at}>{timestamp(event.occurred_at)}</time>
        </li>)}</ul> : <Empty message="No task activity recorded."/>}
      </section>
    </>}
  </TaskDrawer>
}
