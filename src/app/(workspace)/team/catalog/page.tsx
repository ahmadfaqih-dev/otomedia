import Link from 'next/link'
import { Empty,Panel } from '@/components/ui'
import { NumberInput,ProjectFilter,SelectField,TextArea,TextInput } from '@/components/seo/ui'
import { CollaborationForm } from '@/components/collaboration/form'
import { collaborationContext } from '@/lib/collaboration/data'
import { collaborationHref,targetMetrics,type MarketingTarget,type Pillar,type Platform } from '@/lib/collaboration/model'
import { getWorkspaceSession } from '@/lib/supabase/session'
import { param,type Params } from '@/lib/social-plan'
import { wibDay } from '@/lib/calendar/model'

export const metadata={ title:'Project Configuration' }
const path='/team/catalog'

function CatalogEditor({ tenant,area,entry,campaigns }: {
  tenant:string;area:'pillar'|'platform'|'target';entry?:Pillar | Platform | MarketingTarget;campaigns:Record<string,string>
}) {
  const label=entry && 'name' in entry ? entry.name : entry && 'label' in entry ? entry.label : undefined
  const target=entry && 'metric_code' in entry ? entry : undefined
  const protectedPlatform=entry && 'code' in entry && entry.code==='website'
  const fields={ workspace:tenant,area,...(entry ? { id:entry.id } : {}) }
  return <>
    <CollaborationForm section="catalog" values={{ ...fields,operation:'save' }} label={entry ? 'Save changes' : 'Add '+area}>
      {area==='target' ? <div className="social-fields">
        <SelectField label="Campaign" name="campaign_id" value={target?.campaign_id} options={campaigns} blank="Select a campaign"/>
        <TextInput label="Target month (WIB)" name="month" type="month" value={target?.month_start.slice(0,7) ?? wibDay(Date.now()).slice(0,7)} required/>
        <SelectField label="Metric" name="metric_code" value={target?.metric_code ?? 'social_posts'} options={targetMetrics}/>
        <NumberInput label="Target" name="target_value" value={target?.target_value} max={1000000}/>
      </div> : <>
        <TextInput label={area==='pillar' ? 'Pillar name' : 'Platform label'} name="label" value={label} required/>
        {area==='pillar' && <TextArea label="Description" name="description" value={entry && 'description' in entry ? entry.description : ''} max={5000} rows={2}/>}
      </>}
    </CollaborationForm>
    {entry && !protectedPlatform && <CollaborationForm section="catalog" values={{ ...fields,operation:'archive' }}
      label={'Archive '+area} confirm={'Archive this '+area+'?'}/>}
  </>
}

export default async function CatalogPage({ searchParams }: { searchParams:Promise<Params> }) {
  const session=await getWorkspaceSession()
  const params=await searchParams
  const context=session.mode==='supabase' ? await collaborationContext(param(params,'workspace')) : null
  if (!context?.manager) return <div className="page"><h1>Project Configuration</h1>
    <Panel title="Project managers can manage configuration"><Link className="button" href="/team">Back to Team Management</Link></Panel></div>
  const { client,project }=context
  const tenant=project.id
  const [pillars,platforms,targets,projects]=await Promise.all([
    client.from('content_pillars').select('*').eq('workspace_id',tenant).is('deleted_at',null).order('name'),
    client.from('platforms').select('*').eq('workspace_id',tenant).is('deleted_at',null).order('label'),
    client.from('marketing_targets').select('*').eq('workspace_id',tenant).is('deleted_at',null).order('month_start',{ ascending:false }),
    client.from('campaigns').select('id,name').eq('workspace_id',tenant).is('deleted_at',null).order('name'),
  ])
  if (pillars.error || platforms.error || targets.error || projects.error) throw new Error('Unable to load project configuration.')
  const campaigns=Object.fromEntries(projects.data.map(row => [row.id,row.name]))
  return <div className="page">
    <div className="page-heading"><div><h1>Project Configuration</h1><p>Manage content pillars, channels and monthly targets.</p></div>
      <ProjectFilter path={path} project={project} projects={context.projects}/></div>
    <div className="social-section">
      <Link className="button" href={collaborationHref('/team',tenant)}>Back to Team Management</Link>
      {param(params,'notice')==='saved' && <p className="card state" role="status">Configuration saved.</p>}
      <Panel title="Content pillars">
        <CatalogEditor tenant={tenant} area="pillar" campaigns={campaigns}/>
        {pillars.data.map(pillar => <details key={pillar.id} className="social-details"><summary>{pillar.name}</summary>
          <CatalogEditor tenant={tenant} area="pillar" entry={pillar} campaigns={campaigns}/></details>)}
      </Panel>
      <Panel title="Platforms">
        <CatalogEditor tenant={tenant} area="platform" campaigns={campaigns}/>
        {platforms.data.map(platform => <details key={platform.id} className="social-details"><summary>{platform.label}</summary>
          <CatalogEditor tenant={tenant} area="platform" entry={platform} campaigns={campaigns}/></details>)}
      </Panel>
      <div id="monthly-targets"><Panel title="Monthly marketing targets">
        {projects.data.length ? <CatalogEditor tenant={tenant} area="target" campaigns={campaigns}/>
          : <Empty message="Create a campaign before adding monthly targets."/>}
        {targets.data.map(target => <details key={target.id} className="social-details">
          <summary>{campaigns[target.campaign_id]} · {target.month_start.slice(0,7)} · {targetMetrics[target.metric_code]} · {target.target_value}</summary>
          <CatalogEditor tenant={tenant} area="target" entry={target} campaigns={campaigns}/></details>)}
      </Panel></div>
    </div>
  </div>
}
