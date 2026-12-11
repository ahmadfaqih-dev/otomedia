import { budgetMetrics, campaignPerformance, campaignStatuses, metricSources } from '@/lib/campaigns'
import { targetMetrics } from '@/lib/collaboration/model'
import { writeCsv } from '@/lib/seo/csv'
import { uuid } from '@/lib/social-plan'
import { campaignProjects, campaignRecord, campaignRelations } from '../data'

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const workspace = params.get('workspace') ?? ''
  const id = params.get('campaign') ?? ''
  if (!uuid.test(workspace) || !uuid.test(id)) return new Response('Invalid campaign report request.', { status:400 })
  const { client, projects } = await campaignProjects()
  if (!projects.some(project => project.id === workspace)) return new Response('Campaign unavailable.', { status:404 })
  const result = await campaignRecord(client,workspace,id)
  if (!result) return new Response('Campaign unavailable.', { status:404 })
  const { campaign } = result
  const related = await campaignRelations(client,workspace,id)
  const budget = budgetMetrics(campaign.planned_budget,campaign.actual_spending)
  const csv = writeCsv([
    ['Campaign','Status','Section','Metric','Period','Unit','Goal','Target','Actual','Achievement','Source'],
    ...campaignPerformance(campaign,related.published).map(row => [
      campaign.name,campaignStatuses[campaign.status],'Marketing KPI',row.name,'',row.unit,row.direction,
      row.target ?? 'N/A',row.actual ?? 'N/A',row.met === null ? 'N/A' : row.met ? 'Met' : 'Not met',
      metricSources[row.source]+(row.evidence ? ' · '+row.evidence : ''),
    ]),
    ...related.targets.map(row => [campaign.name,campaignStatuses[campaign.status],'Monthly target',targetMetrics[row.metric_code],
      row.month_start.slice(0,7),'count','at_least',row.target_value,'N/A','N/A','Marketing targets']),
    [campaign.name,campaignStatuses[campaign.status],'Production','Tasks done','','count','',related.progress.total || 'N/A',
      related.progress.total ? related.progress.done : 'N/A',related.progress.percent ?? 'N/A','Accessible Kanban tasks'],
    [campaign.name,campaignStatuses[campaign.status],'Budget','Campaign spending','','idr','at_most',
      campaign.planned_budget ?? 'N/A',campaign.actual_spending ?? 'N/A','', 'Manual entry'],
    [campaign.name,campaignStatuses[campaign.status],'Budget','Remaining budget','','idr','','',
      budget.remaining ?? 'N/A','','Planned minus actual spending'],
  ])
  return new Response(csv, { headers: {
    'Content-Type':'text/csv; charset=utf-8', 'Cache-Control':'private, no-store',
    'Content-Disposition':'attachment; filename="campaign-'+id+'.csv"',
  } })
}
