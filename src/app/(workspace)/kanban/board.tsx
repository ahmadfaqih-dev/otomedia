'use client'

import { useRef, useState, useTransition, type CSSProperties, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { GripVertical } from 'lucide-react'
import { DndContext, DragOverlay, KeyboardSensor, PointerSensor, useDraggable, useDroppable, useSensor, useSensors } from '@dnd-kit/core'
import { moveTask } from '@/lib/tasks/actions'
import { dueDay, isOverdue, isTaskStatus, taskHref, taskPriorities, taskStatuses, visibleTasks, type Task, type TaskCard, type TaskFilters, type TaskStatus } from '@/lib/tasks/model'

type BoardProps = {
  cards:TaskCard[]; workspace:string; actor:string; manager:boolean; now:number; view:string
  filters:TaskFilters; names:Record<string,string>
}

const columns = Object.keys(taskStatuses) as TaskStatus[]

function StatusSelect({ card, move, busy, mayApprove }: {
  card:TaskCard; move:(card:TaskCard,status:TaskStatus)=>void; busy:boolean; mayApprove:boolean
}) {
  if (!card.canMove) return <span>{taskStatuses[card.status]}</span>
  return <select className="button task-status-select" aria-label={'Move ' + card.title} value={card.status}
    disabled={busy} onChange={event => {
      if (isTaskStatus(event.target.value)) move(card,event.target.value)
    }}>
    {columns.map(status => <option key={status} value={status} disabled={status==='approved' && !mayApprove && card.status!=='approved'}>
      {taskStatuses[status]}
    </option>)}
  </select>
}

function StageColumn({ status, count, children }: { status:TaskStatus; count:number; children:ReactNode }) {
  const { setNodeRef,isOver } = useDroppable({ id:status })
  return <section className="task-column" ref={setNodeRef} data-over={isOver || undefined} aria-label={taskStatuses[status]}>
    <h2>{taskStatuses[status]} <span>{count}</span></h2>
    {children}
  </section>
}

function Card({ card, names, now, href, children, busy }: {
  card:TaskCard; names:Record<string,string>; now:number; href:string; children:ReactNode; busy:boolean
}) {
  const drag = useDraggable({ id:card.id,disabled:busy || !card.canMove })
  const style:CSSProperties = { opacity:drag.isDragging ? 0.45 : undefined }
  return <article className="card task-card" ref={drag.setNodeRef} style={style}>
    <div className="task-card-title">
      {card.canMove && <button ref={drag.setActivatorNodeRef} type="button" className="task-grip" {...drag.attributes}
        {...drag.listeners} aria-label={'Drag ' + card.title} disabled={busy}><GripVertical size={17}/></button>}
      <Link id={'open-task-' + card.id} className="text-link" href={href} scroll={false}>{card.title}</Link>
    </div>
    <p>{card.assignees.map(id => names[id] ?? 'Former member').join(', ') || 'Unassigned'}</p>
    <div className="task-card-details">
      <span>{taskPriorities[card.priority]}</span>
      {card.due_at && <span className={isOverdue(card,now) ? 'social-overdue' : undefined}>
        {isOverdue(card,now) ? 'Overdue · ' : ''}{dueDay(card.due_at)}
      </span>}
      {card.checklist.total>0 && <span>{card.checklist.completed}/{card.checklist.total} checklist</span>}
    </div>
    {children}
  </article>
}

export function TeamBoard({ cards, workspace, actor, manager, now, view, filters, names }: BoardProps) {
  const router = useRouter()
  const [overrides,setOverrides] = useState<Record<string,Task>>({})
  const [draft,setDraft] = useState<{ id:string; status:TaskStatus } | null>(null)
  const [dragging,setDragging] = useState('')
  const [notice,setNotice] = useState<{ text:string; error:boolean } | null>(null)
  const [pending,start] = useTransition()
  const moving = useRef(false)
  const sensors = useSensors(useSensor(PointerSensor,{ activationConstraint:{ distance:7 } }),useSensor(KeyboardSensor))
  const shown = visibleTasks(cards.map(card => {
    const changed = overrides[card.id]
    const saved = changed && changed.version > card.version ? { ...card,...changed } : card
    return draft?.id === card.id ? { ...saved,status:draft.status } : saved
  }).sort((first,second) => first.sort_key-second.sort_key),filters,now,actor,view==='mine')
  const active = shown.find(card => card.id === dragging)
  const extra = { view,...filters }

  function move(card:TaskCard,status:TaskStatus) {
    if (moving.current || card.status===status || !card.canMove) return
    if (status==='approved' && !manager && actor!==card.reviewer_id) {
      setNotice({ text:'Only managers or the assigned reviewer can approve this task.',error:true })
      return
    }
    moving.current = true
    setDraft({ id:card.id,status })
    setNotice(null)
    start(async () => {
      try {
        const result = await moveTask(workspace,card.id,status,card.version)
        if ('error' in result) setNotice({ text:result.error,error:true })
        else {
          setOverrides(previous => ({ ...previous,[card.id]:result.task }))
          setNotice({ text:'Moved to ' + taskStatuses[status] + '.',error:false })
          router.refresh()
        }
      } catch {
        setNotice({ text:'Unable to save the move. The previous status was restored.',error:true })
      } finally {
        setDraft(null)
        moving.current = false
      }
    })
  }

  const controls = (card:TaskCard) => <StatusSelect card={card} move={move} busy={pending} mayApprove={manager || actor===card.reviewer_id}/>
  const detail = (card:TaskCard) => taskHref(workspace,{ ...extra,task:card.id })

  return <>
    {notice && <p className="card state" role={notice.error ? 'alert' : 'status'}>{notice.text}</p>}
    {view!=='team' ? <div className="social-scroll" role="region" aria-label="Task list" tabIndex={0}>
      <table className="social-table" aria-label={view==='mine' ? 'My Tasks' : 'Tasks'}>
        <thead><tr><th scope="col">Task</th><th scope="col">Assignees</th><th scope="col">Priority</th>
          <th scope="col">Due (WIB)</th><th scope="col">Checklist</th><th scope="col">Status</th></tr></thead>
        <tbody>{shown.map(card => <tr key={card.id}>
          <th scope="row"><Link id={'open-task-' + card.id} className="text-link" href={detail(card)} scroll={false}>{card.title}</Link></th>
          <td>{card.assignees.map(id => names[id] ?? 'Former member').join(', ') || 'Unassigned'}</td>
          <td>{taskPriorities[card.priority]}</td>
          <td className={isOverdue(card,now) ? 'social-overdue' : undefined}>{dueDay(card.due_at) || '—'}{isOverdue(card,now) && ' · Overdue'}</td>
          <td>{card.checklist.total ? card.checklist.completed + '/' + card.checklist.total : '—'}</td><td>{controls(card)}</td>
        </tr>)}</tbody>
      </table>
    </div> : <DndContext id="team-kanban" sensors={sensors} onDragStart={event => setDragging(String(event.active.id))}
      onDragCancel={() => setDragging('')} onDragEnd={event => {
        const card = shown.find(item => item.id === String(event.active.id))
        const target = String(event.over?.id ?? '')
        setDragging('')
        if (card && isTaskStatus(target)) move(card,target)
      }}>
      <div className="task-board social-scroll" role="region" aria-label="Team Board" tabIndex={0}>
        {columns.map(status => {
          const items = shown.filter(card => card.status===status)
          return <StageColumn key={status} status={status} count={items.length}>
            {items.map(card => <Card card={card} names={names} now={now} href={detail(card)} busy={pending} key={card.id}>
              {controls(card)}
            </Card>)}
            {!items.length && <p className="task-column-empty">No tasks</p>}
          </StageColumn>
        })}
      </div>
      <DragOverlay dropAnimation={null}>{active && <div className="card task-card task-overlay">{active.title}</div>}</DragOverlay>
    </DndContext>}
    {!shown.length && view!=='team' && <p className="state empty">No tasks match these filters.</p>}
  </>
}
