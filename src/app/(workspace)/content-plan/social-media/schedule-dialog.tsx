'use client'

import { useId, useRef } from 'react'
import type { Option } from '@/lib/social-plan'
import { AuthForm } from '@/components/auth-form'
import { saveSocial } from './actions'

export function ScheduleDialog({ id, title, tenant, returnTo, today, platforms, preferredPlatform }: {
  id: string; title: string; tenant: string; returnTo: string; today: string
  platforms: Option[]; preferredPlatform?: string
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useId()
  return <>
    <button type="button" className="button social-button-primary" onClick={() => dialog.current?.showModal()}>
      Move to Scheduled
    </button>
    <dialog ref={dialog} className="card panel social-schedule-dialog" aria-labelledby={heading}>
      <div className="panel-head"><div><h2 id={heading}>Schedule publication</h2><p>{title}</p></div></div>
      <AuthForm action={saveSocial} label="Save schedule" disabled={!platforms.length}>
        <input type="hidden" name="operation" value="schedule"/>
        <input type="hidden" name="id" value={id}/>
        <input type="hidden" name="tenant" value={tenant}/>
        <input type="hidden" name="return" value={returnTo}/>
        <label>Platform<select name="platform" required defaultValue={preferredPlatform ?? (platforms.length===1 ? platforms[0].id : '')}>
          <option value="" disabled>Choose platform</option>
          {platforms.map(platform => <option value={platform.id} key={platform.id}>{platform.label}</option>)}
        </select></label>
        <label>Publish (WIB)<input name="schedule" type="datetime-local" required min={today+'T00:00'}/></label>
        {!platforms.length && <p>No publishing platform is available for this project.</p>}
        <div><button type="button" className="button" onClick={() => dialog.current?.close()}>Cancel</button></div>
      </AuthForm>
    </dialog>
  </>
}
