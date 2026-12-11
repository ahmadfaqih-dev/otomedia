'use client'

import { useState, useTransition, type ReactNode } from 'react'
import { saveSeo, submitSeoWithoutJs } from '@/lib/seo/actions'
import { checklistProgress, type ChecklistItem } from '@/lib/seo/model'
import { allProjects } from '@/lib/social-plan'

export function SeoForm({ operation, workspace, id, label, children, confirm, fromAllProjects }: {
  operation: string; workspace: string; id?: string; label: string; children?: ReactNode; confirm?: string; fromAllProjects?: boolean
}) {
  const [error, setError] = useState('')
  const [pending, start] = useTransition()
  return <form className={children ? 'auth-form seo-form' : undefined} action={submitSeoWithoutJs} onSubmit={event => {
    event.preventDefault()
    if (pending || (confirm && !window.confirm(confirm))) return
    const fields = new FormData(event.currentTarget)
    setError('')
    start(async () => setError(await saveSeo(fields)))
  }}>
    <input type="hidden" name="operation" value={operation}/>
    <input type="hidden" name="workspace" value={workspace}/>
    {id && <input type="hidden" name="id" value={id}/>}
    {fromAllProjects && <input type="hidden" name="from" value={allProjects}/>}
    {children}
    {error && <p role="alert">{error}</p>}
    <div><button className={confirm ? 'button social-button-danger' : 'button social-button-primary'} disabled={pending}>
      {pending ? 'Saving…' : label}
    </button></div>
  </form>
}

export function SeoChecklist({ items, checked, schemaApplicable }: {
  items: ChecklistItem[]; checked: string[]; schemaApplicable: boolean
}) {
  const [done, setDone] = useState(checked)
  const [schema, setSchema] = useState(schemaApplicable)
  const progress = checklistProgress(items, done, schema)
  return <fieldset className="seo-fieldset">
    <legend>SEO checklist</legend>
    <p role="status">{progress.completed} of {progress.total} complete{progress.percentage !== null ? ' · ' + progress.percentage + '%' : ''}</p>
    <label className="seo-option">
      <input name="schema_applicable" type="checkbox" checked={schema} onChange={event => setSchema(event.target.checked)}/>
      Schema markup applies
    </label>
    <div className="social-fields">{items.map(item => <label className="seo-option" key={item.id}>
      <input type="checkbox" name="checklist_done" value={item.id}
        checked={done.includes(item.id)} disabled={item.id === 'schema' && !schema}
        onChange={event => setDone(previous => event.target.checked
          ? [...previous, item.id] : previous.filter(id => id !== item.id))}/>
      {item.label}
    </label>)}</div>
  </fieldset>
}
