'use client'

import { Plus, Trash2 } from 'lucide-react'
import { useActionState, useState } from 'react'
import { useFormStatus } from 'react-dom'
import { campaignStatuses } from '@/lib/campaigns'
import { addCampaign, removeCampaign } from './actions'

type Owner = { id: string; label: string; active: boolean }

export function CampaignForm({ workspace, owners }: { workspace: string; owners: Owner[] }) {
  const [error, action, pending] = useActionState(addCampaign, null)
  const [fields, setFields] = useState({ name: '', owner: '', starts: '', ends: '', status: 'draft' })
  function change(key: keyof typeof fields, value: string) {
    setFields(previous => ({ ...previous, [key]: value }))
  }
  return <form className="auth-form" action={action}>
    <input type="hidden" name="workspace" value={workspace}/>
    <div className="social-fields">
      <label>Campaign name<input name="name" value={fields.name} onChange={event => change('name', event.target.value)} required maxLength={200}/></label>
      <label>Owner<select name="owner" value={fields.owner} onChange={event => change('owner', event.target.value)} required>
        <option value="">Select an owner</option>
        {owners.map(owner => <option key={owner.id} value={owner.id}>{owner.label}</option>)}
      </select></label>
      <label>Start date<input type="date" name="starts" value={fields.starts} onChange={event => change('starts', event.target.value)} required/></label>
      <label>End date<input type="date" name="ends" min={fields.starts || undefined} value={fields.ends} onChange={event => change('ends', event.target.value)}/></label>
      <label>Status<select name="status" value={fields.status} onChange={event => change('status', event.target.value)}>
        {Object.entries(campaignStatuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
    </div>
    {error && <p role="alert">{error}</p>}
    <div><button className="button social-button-primary" disabled={pending || owners.length === 0}>
      <Plus size={16} aria-hidden="true"/>{pending ? 'Adding…' : 'Add campaign'}
    </button></div>
  </form>
}

function DeleteButton({ name }: { name: string }) {
  const { pending } = useFormStatus()
  return <button className="button social-button-danger" disabled={pending} aria-label={'Delete ' + name}>
    <Trash2 size={16} aria-hidden="true"/>{pending ? 'Deleting…' : 'Delete'}
  </button>
}

export function DeleteCampaign({ workspace, id, name, returnTo }: { workspace: string; id: string; name: string; returnTo: string }) {
  return <form action={removeCampaign} onSubmit={event => {
    if (!window.confirm('Delete “' + name + '” from Campaigns? Linked posts will stay in the content plan.')) {
      event.preventDefault()
    }
  }}>
    <input type="hidden" name="workspace" value={workspace}/>
    <input type="hidden" name="id" value={id}/>
    <input type="hidden" name="returnTo" value={returnTo}/>
    <DeleteButton name={name}/>
  </form>
}
