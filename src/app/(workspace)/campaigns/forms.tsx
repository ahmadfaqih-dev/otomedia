'use client'

import { useActionState, useState, useTransition } from 'react'
import { useFormStatus } from 'react-dom'
import {
  briefTemplates, campaignStatuses, metricSources, metricUnits, suggestedKpis, utmKeys,
  type Campaign, type CampaignAsset, type CampaignKpi,
} from '@/lib/campaigns'
import { manageCampaign, saveCampaign } from './actions'

type Owner = { id: string; label: string; active: boolean }

export function CampaignForm({ workspace, owners, campaign }: { workspace: string; owners: Owner[]; campaign?: Campaign }) {
  const [error, action, pending] = useActionState(saveCampaign, null)
  const [, startTransition] = useTransition()
  const [brief, setBrief] = useState(campaign?.brief ?? '')
  const [kpis, setKpis] = useState(() => (campaign?.kpis_configured ? campaign.kpis : suggestedKpis)
    .map(row => ({ ...row, key: row.name })))
  const [assets, setAssets] = useState(() => (campaign?.asset_links ?? []).map((row, index) => ({ ...row, key: String(index) })))
  const selectedTeam = new Set(campaign?.team_ids)
  const members = owners.filter(owner => owner.active || owner.id === campaign?.owner_id || selectedTeam.has(owner.id))

  function setKpi(key: string, patch: Partial<CampaignKpi>) {
    setKpis(rows => rows.map(row => row.key === key ? { ...row, ...patch } : row))
  }
  function setAsset(key: string, patch: Partial<CampaignAsset>) {
    setAssets(rows => rows.map(row => row.key === key ? { ...row, ...patch } : row))
  }

  return <form className="auth-form campaign-editor" action={action} onSubmit={event => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    startTransition(() => action(form))
  }}>
    <input type="hidden" name="workspace" value={workspace}/>
    <input type="hidden" name="id" value={campaign?.id ?? ''}/>
    <input type="hidden" name="version" value={campaign?.updated_at ?? ''}/>
    <fieldset>
      <legend>Campaign information</legend>
      <div className="social-fields">
        <label>Campaign name<input name="name" defaultValue={campaign?.name} required maxLength={200}/></label>
        <label>Campaign type<input name="campaign_type" defaultValue={campaign?.campaign_type} maxLength={100}/></label>
        <label>Owner<select name="owner_id" defaultValue={campaign?.owner_id ?? ''} required>
          <option value="">Select an owner</option>
          {members.filter(owner => owner.active || owner.id === campaign?.owner_id)
            .map(owner => <option key={owner.id} value={owner.id}>{owner.label}{owner.active ? '' : ' (inactive)'}</option>)}
        </select></label>
        <label>Status<select name="status" defaultValue={campaign?.status ?? 'draft'}>
          {Object.entries(campaignStatuses).filter(([value]) => value !== 'archived')
            .map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <label>Start date<input type="date" name="starts_on" defaultValue={campaign?.starts_on} required/></label>
        <label>End date<input type="date" name="ends_on" defaultValue={campaign?.ends_on ?? ''}/></label>
        <label>Marketing channels<input name="channels" defaultValue={campaign?.channels.join(', ')} placeholder="Separate channels with commas" maxLength={2500}/></label>
        <label>Landing page<input type="url" name="landing_page" defaultValue={campaign?.landing_page ?? ''} maxLength={2048}/></label>
      </div>
      <fieldset className="campaign-members"><legend>Team members</legend>
        <div className="social-controls">{members.map(owner => <label key={owner.id}>
          <input type="checkbox" name="team_ids" value={owner.id} defaultChecked={selectedTeam.has(owner.id)}/>
          {owner.label}{owner.active ? '' : ' (inactive)'}
        </label>)}</div>
      </fieldset>
    </fieldset>
    <details open={campaign ? undefined : true}>
      <summary>Strategy &amp; Brief</summary>
      <div className="social-fields">
        <label>Description<textarea name="description" defaultValue={campaign?.description} maxLength={10000}/></label>
        <label>Objective<textarea name="objective" defaultValue={campaign?.objective} maxLength={5000}/></label>
        <label>Target audience<textarea name="audience" defaultValue={campaign?.audience} maxLength={5000}/></label>
        <label>Key message<textarea name="key_message" defaultValue={campaign?.key_message} maxLength={5000}/></label>
      </div>
      <label>Brief template<select value="" onChange={event => {
        const template = briefTemplates[event.target.value as keyof typeof briefTemplates]
        if (template && (!brief || window.confirm('Replace the current brief with this template?'))) setBrief(template)
      }}>
        <option value="">Choose a template</option>
        <option value="awareness">Brand awareness</option><option value="lead_generation">Lead generation</option>
        <option value="launch">Launch</option>
      </select></label>
      <label>Campaign brief<textarea name="brief" rows={8} maxLength={20000} value={brief} onChange={event => setBrief(event.target.value)}/></label>
      <div className="social-fields">{utmKeys.map(key => <label key={key}>utm_{key}
        <input name={'utm_' + key} defaultValue={campaign?.utm[key]} maxLength={200}/>
      </label>)}</div>
    </details>
    <details>
      <summary>Budget</summary>
      <div className="social-fields">
        <label>Planned budget (IDR)<input name="planned_budget" type="number" min="0" max="999999999999999" step="1" defaultValue={campaign?.planned_budget ?? ''}/></label>
        <label>Actual spending to date (IDR)<input name="actual_spending" type="number" min="0" max="999999999999999" step="1" defaultValue={campaign?.actual_spending ?? ''}/></label>
      </div>
    </details>
    <details>
      <summary>Asset links</summary>
      {assets.map(asset => <div className="social-fields" key={asset.key}>
        <label>Asset name<input name="asset_name" value={asset.name} maxLength={150} onChange={event => setAsset(asset.key,{ name:event.target.value })}/></label>
        <label>Asset URL<input name="asset_url" type="url" value={asset.url} maxLength={2048} onChange={event => setAsset(asset.key,{ url:event.target.value })}/></label>
        <div><button type="button" className="button" onClick={() => setAssets(rows => rows.filter(row => row.key !== asset.key))}>Remove asset</button></div>
      </div>)}
      <button type="button" className="button" disabled={assets.length >= 50}
        onClick={() => setAssets(rows => [...rows, { key: crypto.randomUUID(), name: '', url: '' }])}>Add asset link</button>
    </details>
    <details>
      <summary>KPI configuration</summary>
      <p className="state">Leave missing values blank. Use the manual metric names Leads and Website traffic to calculate conversion rate and cost per lead.</p>
      {kpis.map(row => <fieldset key={row.key}>
        <legend>{row.name || 'Custom KPI'}</legend>
        <div className="social-fields">
          <label>KPI name<input name="kpi_name" value={row.name} maxLength={100} onChange={event => setKpi(row.key,{ name:event.target.value })}/></label>
          <label>Source<select name="kpi_source" value={row.source} onChange={event => {
            const source = event.target.value as CampaignKpi['source']
            const unit = source === 'published' ? 'count' : source === 'cpl' ? 'idr' : source === 'manual' ? row.unit : 'percent'
            setKpi(row.key, { source, unit })
          }}>{Object.entries(metricSources).map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></label>
          <label>Unit<select name="kpi_unit" value={row.unit} onChange={event => setKpi(row.key,{ unit:event.target.value as CampaignKpi['unit'] })}>
            {Object.entries(metricUnits).filter(([key]) => row.source === 'manual' || key === row.unit)
              .map(([key, label]) => <option value={key} key={key}>{label}</option>)}
          </select></label>
          <label>Goal<select name="kpi_direction" defaultValue={row.direction}>
            <option value="at_least">At least</option><option value="at_most">At most</option>
          </select></label>
          <label>Target<input name="kpi_target" type="number" min="0" max="999999999999999" step="0.0001" defaultValue={row.target ?? ''}/></label>
          <label>Actual<input key={row.source} name="kpi_actual" type="number" min="0" max="999999999999999" step="0.0001"
            readOnly={row.source !== 'manual'} defaultValue={row.source === 'manual' ? row.actual ?? '' : ''}/></label>
          <label>Evidence or source note<input name="kpi_evidence" maxLength={200} defaultValue={row.evidence}/></label>
          <div><button type="button" className="button" onClick={() => setKpis(rows => rows.filter(kpi => kpi.key !== row.key))}>Remove KPI</button></div>
        </div>
      </fieldset>)}
      <button type="button" className="button" disabled={kpis.length >= 50} onClick={() => setKpis(rows => [...rows, {
        key: crypto.randomUUID(), name: '', unit: 'count', source: 'manual', direction: 'at_least', target: null,
      }])}>Add custom KPI</button>
    </details>
    {error && <p role="alert">{error}</p>}
    <div><button className="button social-button-primary" disabled={pending || !members.length}>
      {pending ? 'Saving…' : campaign ? 'Save campaign' : 'Create campaign'}
    </button></div>
  </form>
}

function Submit({ label }: { label:string }) {
  const { pending } = useFormStatus()
  return <button className="button" disabled={pending}>{pending ? 'Saving…' : label}</button>
}

export function CampaignOperation({ workspace, id, operation, label, returnTo, record, options, confirm }: {
  workspace: string; id: string; operation: string; label: string; returnTo?: string; record?: string
  options?: { id:string; title:string }[]; confirm?: string
}) {
  return <form className="auth-form social-controls campaign-operation" action={manageCampaign} onSubmit={event => {
    if (confirm && !window.confirm(confirm)) event.preventDefault()
  }}>
    <input type="hidden" name="workspace" value={workspace}/>
    <input type="hidden" name="id" value={id}/>
    <input type="hidden" name="operation" value={operation}/>
    {returnTo && <input type="hidden" name="returnTo" value={returnTo}/>}
    {options ? <label>Record<select required name="record" defaultValue="">
      <option value="">Select a record</option>{options.map(row => <option key={row.id} value={row.id}>{row.title}</option>)}
    </select></label> : record && <input type="hidden" name="record" value={record}/>}
    <Submit label={label}/>
  </form>
}
