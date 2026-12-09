'use client'

import { Trash2 } from 'lucide-react'
import { useFormStatus } from 'react-dom'
import { saveSocial } from './actions'

function DeleteButton({ title }: { title: string }) {
  const { pending } = useFormStatus()
  return <button className="button social-button-danger" disabled={pending} aria-label={'Delete '+title}>
    <Trash2 size={16} aria-hidden="true"/> Delete
  </button>
}

export function DeleteContent({ id, title, tenant, returnTo }: {
  id: string; title: string; tenant: string; returnTo: string
}) {
  return <form action={saveSocial} onSubmit={event => {
    if (!window.confirm('Delete “'+title+'” from the content plan?')) event.preventDefault()
  }}>
    <input type="hidden" name="id" value={id}/>
    <input type="hidden" name="tenant" value={tenant}/>
    <input type="hidden" name="return" value={returnTo}/>
    <input type="hidden" name="operation" value="archive"/>
    <DeleteButton title={title}/>
  </form>
}
