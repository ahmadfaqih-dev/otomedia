import { readAllProjects, readSocial, socialWorkspace } from '../data'
import { allProjects, detailFields, localTime, socialFilters, stages, type Content, type SocialResult } from '@/lib/social-plan'

function cell(value: string | null | undefined) {
  const text=value ?? ''
  return '"'+(/^[\s]*[=+\-@]|^[\t\r\n]/.test(text)?"'":'')+text.replaceAll('"','""')+'"'
}

function lines(data: SocialResult, item: Content, platform: string, project?: string) {
  const label=(options: SocialResult['members'],id: string|null)=>options.find(option=>option.id===id)?.label
  const publications=platform ? item.publications.filter(publication=>publication.platform_id===platform && publication.status!=='cancelled') : item.publications
  return (publications.length ? publications : [null]).map(publication=>[
    ...(project===undefined?[]:[project]),item.title,stages[item.social_stage],item.priority,item.production_deadline,label(data.campaigns,item.campaign_id),
    label(data.pillars,item.pillar_id),label(data.members,item.owner_id),label(data.members,item.designer_id),
    label(data.members,item.editor_id),label(data.members,item.reviewer_id),item.brief,
    ...Object.keys(detailFields).map(key=>item.social_details[key as keyof typeof detailFields]),
    publication && label(data.platforms,publication.platform_id),publication?.status,publication?.caption,
    localTime(publication?.scheduled_at ?? null),localTime(publication?.published_at ?? null),publication?.published_url,
  ].map(cell).join(',')+'\r\n').join('')
}

export async function GET(request: Request) {
  const params=Object.fromEntries(new URL(request.url).searchParams)
  const showAll=!params.workspace||params.workspace===allProjects
  const context=await socialWorkspace(showAll?'':params.workspace ?? '')
  const filters={...socialFilters(params),month:params.view==='calendar'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(params.month ?? '')?params.month:'',page:1,size:100}
  let data=showAll?await readAllProjects(context,filters,true):await readSocial(context,filters)
  const header=[...(showAll?['Project']:[]),'Title','Status','Priority','Production deadline (WIB)','Campaign','Content pillar','Author','Designer','Editor','Publish','Brief',
    ...Object.values(detailFields),'Platform','Publication status','Publication caption','Scheduled (WIB)','Published (WIB)','Published URL']
  const encoder=new TextEncoder()
  let page=1
  return new Response(new ReadableStream({
    start(controller) { controller.enqueue(encoder.encode('\uFEFF'+header.map(cell).join(',')+'\r\n')) },
    async pull(controller) {
      if (page>1) data=await readSocial(context,{...filters,page})
      controller.enqueue(encoder.encode(data.items.map(item=>lines(data,item,filters.platform,
        showAll ? context.workspaces.find(project=>project.id===item.workspace_id)?.label ?? '' : undefined)).join('')))
      if (showAll || page*filters.size>=data.count || !data.items.length) controller.close()
      page++
    },
  }),{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="social-content-plan.csv"','Cache-Control':'private, no-store'}})
}
