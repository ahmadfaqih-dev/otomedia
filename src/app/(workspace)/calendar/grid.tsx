'use client'

import { useOptimistic, useRef, useState, useTransition, type ReactNode } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { CalendarClock, GripVertical, X } from 'lucide-react'
import { Dialog } from 'radix-ui'
import { DndContext, DragOverlay, KeyboardSensor, PointerSensor, useDraggable, useDroppable, useSensor, useSensors } from '@dnd-kit/core'
import { rescheduleCalendar } from '@/lib/calendar/actions'
import {
  calendarKinds,eventKey,eventsOn,mayDrop,validDay,wibClock,wibDay,wibLabel,wibMidnight,wibTimestamp,
  type CalendarEvent,type CalendarView,
} from '@/lib/calendar/model'
import { PlanningForm } from '@/components/meetings/forms'

function DayCell({ day, today, inMonth, children }: { day:string; today:string; inMonth:boolean; children:ReactNode }) {
  const drop=useDroppable({ id:day })
  return <section ref={drop.setNodeRef} className="calendar-day" data-today={day===today || undefined}
    data-adjacent={!inMonth || undefined} data-over={drop.isOver || undefined} aria-label={wibLabel(day)}>
    <h3><time dateTime={day}>{wibLabel(day)}</time></h3>
    {children}
  </section>
}

function EventChip({ event, day, disabled, onOpen }: {
  event:CalendarEvent; day:string; disabled:boolean; onOpen:()=>void
}) {
  const lead=wibDay(event.starts_at)===day
  const drag=useDraggable({ id:eventKey(event)+'@'+day,data:{ event:eventKey(event) },disabled:disabled || !event.movable || !lead })
  return <div ref={drag.setNodeRef} className="calendar-chip" data-kind={event.kind} data-dragging={drag.isDragging || undefined}>
    {event.movable && lead && <button className="task-grip" type="button" ref={drag.setActivatorNodeRef}
      {...drag.attributes} {...drag.listeners} disabled={disabled} aria-label={'Drag '+event.title}>
      <GripVertical size={15}/>
    </button>}
    <button type="button" className="calendar-chip-title" onClick={onOpen}>
      <span>{event.all_day ? '' : lead ? wibClock(event.starts_at)+' · ' : 'Continues · '}{event.title}</span>
      <small>{calendarKinds[event.kind]}</small>
    </button>
  </div>
}

function movedEvent(event: CalendarEvent, day: string) {
  const delta=Date.parse(wibMidnight(day))-Date.parse(wibMidnight(wibDay(event.starts_at)))
  return {
    ...event,starts_at:new Date(Date.parse(event.starts_at)+delta).toISOString(),
    ends_at:event.ends_at ? new Date(Date.parse(event.ends_at)+delta).toISOString() : null,
  }
}

export function CalendarGrid({ events, days, date, today, view, workspace, names, campaignNames, sources, formContext }: {
  events:CalendarEvent[]; days:string[]; date:string; today:string; view:CalendarView; workspace:string;
  names:Record<string,string>; campaignNames:Record<string,string>; sources:Record<string,string>; formContext:Record<string,string>
}) {
  const router=useRouter()
  const [pending,start]=useTransition()
  const moving=useRef(false)
  const [notice,setNotice]=useState<{ error:boolean;text:string } | null>(null)
  const [selection,setSelection]=useState('')
  const [dragging,setDragging]=useState('')
  const [optimistic,moveOptimistic]=useOptimistic(events,(records, update:{ id:string;day:string }) =>
    records.map(event => eventKey(event)===update.id ? movedEvent(event,update.day) : event))
  const sensors=useSensors(useSensor(PointerSensor,{ activationConstraint:{ distance:6 } }),useSensor(KeyboardSensor))
  const selected=optimistic.find(event => eventKey(event)===selection)
  const ghost=optimistic.find(event => eventKey(event)===dragging)

  function move(event: CalendarEvent, day: string) {
    if (moving.current || !validDay(day)) return
    if (!mayDrop(event,day,today)) {
      if (event.kind==='social' && day<today) setNotice({ error:true,text:'Choose a social publish date on or after today (WIB).' })
      return
    }
    moving.current=true
    setNotice(null)
    setSelection('')
    start(async () => {
      moveOptimistic({ id:eventKey(event),day })
      try {
        const result=await rescheduleCalendar(workspace,event.kind,event.id,day,event.version)
        if ('error' in result) setNotice({ error:true,text:result.error ?? 'This event could not be rescheduled.' })
        else {
          setNotice({ error:false,text:'Rescheduled '+event.title+' to '+wibLabel(day)+'.' })
          router.refresh()
        }
      } catch { setNotice({ error:true,text:'The event could not be rescheduled. The prior date was restored.' }) }
      finally { moving.current=false }
    })
  }

  return <>
    {notice && <p className="card state" role={notice.error ? 'alert' : 'status'}>{notice.text}</p>}
    <DndContext id="marketing-calendar" sensors={sensors} onDragStart={event => setDragging(String(event.active.data.current?.event ?? ''))}
      onDragCancel={() => setDragging('')} onDragEnd={event => {
        const source=optimistic.find(item => eventKey(item)===event.active.data.current?.event)
        const target=String(event.over?.id ?? '')
        setDragging('')
        if (source && validDay(target)) move(source,target)
      }}>
      <div className="social-scroll" role="region" aria-label="Marketing calendar" tabIndex={0}>
        <div className="calendar-grid" data-view={view}>
          {days.map(day => {
            const items=eventsOn(optimistic,day).sort((a,b) => Number(b.all_day)-Number(a.all_day) || a.starts_at.localeCompare(b.starts_at))
            return <DayCell key={day} day={day} today={today} inMonth={view!=='month' || day.slice(0,7)===date.slice(0,7)}>
              {items.map(event => <EventChip key={eventKey(event)} event={event} day={day} disabled={pending} onOpen={() => setSelection(eventKey(event))}/>)}
              {!items.length && view==='day' && <p className="state empty">No events on this date.</p>}
            </DayCell>
          })}
        </div>
      </div>
      <DragOverlay dropAnimation={null}>{ghost && <div className="calendar-chip calendar-ghost" data-kind={ghost.kind}>{ghost.title}</div>}</DragOverlay>
    </DndContext>
    <Dialog.Root open={Boolean(selected)} onOpenChange={open => { if (!open) setSelection('') }}>
      {selected && <Dialog.Portal>
        <Dialog.Overlay className="task-drawer-overlay"/>
        <Dialog.Content className="card panel calendar-preview">
          <div className="task-drawer-heading"><div>
            <Dialog.Title>{selected.title}</Dialog.Title>
            <Dialog.Description>{calendarKinds[selected.kind]} · {selected.status.replaceAll('_',' ')}</Dialog.Description>
          </div><Dialog.Close asChild><button className="button icon-button" aria-label="Close event preview"><X size={18}/></button></Dialog.Close></div>
          <dl className="social-fields social-metadata">
            <div><dt>{selected.all_day ? 'Date (WIB)' : 'Starts (WIB)'}</dt>
              <dd>{selected.all_day ? wibLabel(wibDay(selected.starts_at)) : wibTimestamp(selected.starts_at)}</dd></div>
            {selected.ends_at && <div><dt>Ends (WIB)</dt><dd>{wibTimestamp(selected.ends_at)}</dd></div>}
            <div><dt>Campaign</dt><dd>{selected.campaign_ids.map(id => campaignNames[id]).filter(Boolean).join(', ') || '—'}</dd></div>
            <div><dt>Team</dt><dd>{[...new Set(selected.member_ids.map(id => names[id]).filter(Boolean))].join(', ') || '—'}</dd></div>
          </dl>
          {selected.subtitle && <p className="calendar-description">{selected.subtitle}</p>}
          <div className="social-controls">
            {sources[eventKey(selected)] && <Link className="button" href={sources[eventKey(selected)]}>Open source record</Link>}
            {selected.kind==='marketing' && selected.movable && <PlanningForm kind="calendar" label="Cancel event" confirm="Cancel this marketing event?"
              values={{ ...formContext,operation:'cancel_event',id:selected.id,version:selected.version }}/>}
          </div>
          {selected.movable && <form className="auth-form social-project calendar-reschedule" onSubmit={event => {
            event.preventDefault()
            const day=new FormData(event.currentTarget).get('move_date')
            if (typeof day==='string') move(selected,day)
          }}>
            <label>Move to date (WIB)<input name="move_date" type="date" required defaultValue={wibDay(selected.starts_at)}
              min={selected.kind==='social' ? today : undefined}/></label>
            <button className="button" disabled={pending}><CalendarClock size={16}/> Reschedule</button>
          </form>}
        </Dialog.Content>
      </Dialog.Portal>}
    </Dialog.Root>
  </>
}
