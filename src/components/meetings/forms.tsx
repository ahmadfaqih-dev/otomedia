'use client'

import { useEffect, useState, useTransition, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { meetingHref, noteTemplates, wibTimestamp, type MeetingReminder } from '@/lib/calendar/model'
import { saveCalendarEvent, saveMeeting, submitCalendarWithoutJs, submitMeetingWithoutJs } from '@/lib/calendar/actions'

export function PlanningForm({ kind, values, label, children, confirm }: {
  kind:'meeting'|'calendar'; values:Record<string,string>; label:string; children?:ReactNode; confirm?:string
}) {
  const [pending,start]=useTransition()
  const [error,setError]=useState('')
  const save=kind==='meeting' ? saveMeeting : saveCalendarEvent
  return <form className={children ? 'auth-form task-form' : undefined}
    action={kind==='meeting' ? submitMeetingWithoutJs : submitCalendarWithoutJs} onSubmit={event => {
      event.preventDefault()
      if (pending || (confirm && !window.confirm(confirm))) return
      const fields=new FormData(event.currentTarget)
      setError('')
      start(async () => setError(await save(fields)))
    }}>
    {Object.entries(values).map(([name,value]) => <input key={name} type="hidden" name={name} value={value}/>)}
    {children}
    {error && <p role="alert">{error}</p>}
    <div><button className={confirm ? 'button social-button-danger' : 'button social-button-primary'} disabled={pending}>
      {pending ? 'Saving…' : label}
    </button></div>
  </form>
}

const templateLabels={ planning:'Planning meeting',review:'Performance review',client:'Client meeting' } as const

export function MinutesField({ initial, editable }: { initial:string; editable:boolean }) {
  const [notes,setNotes]=useState(initial)
  const [template,setTemplate]=useState('')
  return <div className="auth-form meeting-minutes">
    {editable && <div className="social-controls">
      <label>Notes template<select value={template} onChange={event => setTemplate(event.target.value)}>
        <option value="">Choose a template</option>
        {Object.entries(templateLabels).map(([key,value]) => <option value={key} key={key}>{value}</option>)}
      </select></label>
      <button type="button" className="button" disabled={!template} onClick={() => {
        if (!Object.hasOwn(noteTemplates,template)) return
        const heading=noteTemplates[template as keyof typeof noteTemplates]
        setNotes(value => [value.trimEnd(),heading].filter(Boolean).join('\n\n'))
      }}>Insert template</button>
    </div>}
    <label>Minutes of meeting<textarea name="notes" value={notes} maxLength={30000} rows={7} onChange={event => setNotes(event.target.value)}/></label>
  </div>
}

export function ReminderStrip({ reminders, workspace }: { reminders:MeetingReminder[]; workspace:string }) {
  const router=useRouter()
  useEffect(() => {
    const timer=window.setInterval(() => {
      if (document.visibilityState==='visible') router.refresh()
    },60000)
    return () => window.clearInterval(timer)
  },[router])
  if (!reminders.length) return null
  return <aside className="card panel meeting-reminders" aria-label="Meeting reminders">
    <h2>Meeting reminders</h2>
    <ul>{reminders.map(meeting => <li key={meeting.id}>
      <Link className="text-link" href={meetingHref(workspace,{ meeting:meeting.id })}>{meeting.title}</Link>
      <time dateTime={meeting.starts_at}>{wibTimestamp(meeting.starts_at)}</time>
      {meeting.online_url && <a className="button" href={meeting.online_url} target="_blank" rel="noreferrer">Join meeting</a>}
    </li>)}</ul>
  </aside>
}
