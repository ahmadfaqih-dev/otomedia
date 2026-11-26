'use client'

import { useTransition } from 'react'
import { localTime, type Publication } from '@/lib/social-plan'
import { saveSocial } from './actions'

export type CalendarEvent = { item: string; href: string; title: string; date: string; project?: string }
  & ({ kind: 'deadline' } | { kind: 'publication'; platform: string; publication: Publication })
export function Calendar({ month, days, events, manager, tenant, returnTo }: {
  month: string; days: string[]; events: CalendarEvent[]; manager: boolean; tenant: string; returnTo: string
}) {
  const [pending,startTransition] = useTransition()
  const offset = (new Date(month+'-01T00:00:00Z').getUTCDay()+6)%7

  function move(event: CalendarEvent, date: string) {
    if (event.kind!=='publication' || pending || !manager || event.publication.status!=='scheduled' || !event.publication.scheduled_at) return
    const data = new FormData()
    Object.entries({
      tenant, return:returnTo, operation:'reschedule', id:event.item, publication:event.publication.id,
      schedule:date+'T'+localTime(event.publication.scheduled_at).slice(11),
    }).forEach(([key,value])=>data.set(key,value))
    startTransition(()=>saveSocial(data))
  }

  return <div className="social-scroll" aria-busy={pending}>
    <div className="social-calendar">
      {['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(day=><strong key={day}>{day}</strong>)}
      {Array.from({length:offset},(_,i)=><div key={'blank'+i}/>)}
      {days.map(date=><section key={date} className="social-day" aria-label={date} onDragOver={event=>{
        if(manager && event.dataTransfer.types.includes('text/plain')) event.preventDefault()
      }} onDrop={event=>{
        event.preventDefault()
        const dragged=events.find(item=>item.kind==='publication' && item.publication.id===event.dataTransfer.getData('text/plain'))
        if(dragged) move(dragged,date)
      }}>
        <time dateTime={date}>{Number(date.slice(-2))}</time>
        {events.filter(event=>event.date===date).map(event=>
          <div key={event.kind==='deadline' ? 'deadline-'+event.item : event.publication.id} className="social-event">
            <a className="text-link" href={event.href} draggable={manager&&event.kind==='publication'&&event.publication.status==='scheduled'} onDragStart={drag=>{
              if(event.kind==='publication') drag.dataTransfer.setData('text/plain',event.publication.id)
            }}>{event.title}</a>
            {event.project && <small>{event.project}</small>}
            {event.kind==='deadline' ? <small>Production deadline</small> :
              <small>{event.platform} · {localTime(event.publication.scheduled_at ?? event.publication.published_at).slice(11)} · {event.publication.status}</small>}
          </div>)}
      </section>)}
    </div>
    {pending && <p role="status">Rescheduling publication…</p>}
  </div>
}
