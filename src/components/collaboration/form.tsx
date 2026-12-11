'use client'

import { useState,useTransition,type ReactNode } from 'react'
import { saveApproval,saveCatalog,saveNotifications,saveTeam,submitCollaborationWithoutJS } from '@/lib/collaboration/actions'

const actions={ team:saveTeam,catalog:saveCatalog,approval:saveApproval,notifications:saveNotifications }

export function CollaborationForm({ section,label,values,children,confirm,secondary }: {
  section:keyof typeof actions; label:string; values:Record<string,string>; children?:ReactNode; confirm?:string; secondary?:boolean
}) {
  const [error,setError]=useState('')
  const [pending,start]=useTransition()
  return <form className={children ? 'auth-form task-form' : undefined} action={submitCollaborationWithoutJS}
    onSubmit={event => {
      event.preventDefault()
      if (pending || (confirm && !window.confirm(confirm))) return
      const fields=new FormData(event.currentTarget)
      setError('')
      start(async () => setError(await actions[section](fields)))
    }}>
    <input type="hidden" name="section" value={section}/>
    {Object.entries(values).map(([name,value]) => <input key={name} type="hidden" name={name} value={value}/>)}
    {children}
    {error && <p role="alert">{error}</p>}
    <div><button className={confirm ? 'button social-button-danger' : secondary ? 'button' : 'button social-button-primary'}
      disabled={pending}>{pending ? 'Saving…' : label}</button></div>
  </form>
}
