'use client'

import { useTransition } from 'react'
import { localTime, type Publication } from '@/lib/social-plan'
import { saveSocial } from './actions'

export type CalendarEvent = { item: string; tenant: string; canReschedule: boolean; href: string; title: string; date: string; project?: string
  platform: string; publication: Publication }
export function Calendar({ month, days, events, returnTo, today }: {
  month: string; days: string[]; events: CalendarEvent[]; returnTo: string; today: string
}) {
  const [pending,startTransition] = useTransition()
  const offset = (new Date(month+'-01T00:00:00Z').getUTCDay()+6)%7

  function move(event: CalendarEvent, date: string) {
    if (date<today || pending || !event.canReschedule || event.publication.status!=='scheduled' || !event.publication.scheduled_at) return
    const data = new FormData()
    Object.entries({
      tenant:event.tenant, return:returnTo, operation:'reschedule', id:event.item, publication:event.publication.id,
      schedule:date+'T'+localTime(event.publication.scheduled_at).slice(11),
    }).forEach(([key,value])=>data.set(key,value))
    startTransition(()=>saveSocial(data))
  }

  return <div className="social-scroll" aria-busy={pending}>
    <div className="social-calendar">
      {['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(day=><strong key={day}>{day}</strong>)}
      {Array.from({length:offset},(_,i)=><div key={'blank'+i}/>)}
      {days.map(date=><section key={date} className="social-day" data-past={date<today || undefined} aria-label={date} onDragOver={event=>{
        if(!pending && date>=today && event.dataTransfer.types.includes('application/x-otomedia-social-publication')) event.preventDefault()
      }} onDrop={event=>{
        event.preventDefault()
        const dragged=events.find(item=>item.publication.id===event.dataTransfer.getData('application/x-otomedia-social-publication'))
        if(dragged) move(dragged,date)
      }}>
        <time dateTime={date}>{Number(date.slice(-2))}</time>
        {events.filter(event=>event.date===date).map(event=>
          <div key={event.publication.id} className="social-event">
            <a className="text-link" href={event.href} draggable={event.canReschedule && !pending} onDragStart={drag=>{
              if (!event.canReschedule || pending) return
              drag.dataTransfer.setData('application/x-otomedia-social-publication',event.publication.id)
              drag.dataTransfer.effectAllowed='move'
            }}>{event.title}</a>
            {event.project && <small>{event.project}</small>}
            <small>{event.platform} · {localTime(event.publication.scheduled_at).slice(11)} WIB</small>
          </div>)}
      </section>)}
    </div>
    {pending && <p role="status">Rescheduling publication…</p>}
  </div>
}
