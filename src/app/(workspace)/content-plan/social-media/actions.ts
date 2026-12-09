'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { allProjects, assignments, contentFormats, detailFields, legacyDetailKeys, localTime, localTimestamp, socialPath, uuid } from '@/lib/social-plan'
import { readSocial, socialWorkspace } from './data'

function field(form: FormData,key: string) {
  const value = form.get(key)
  if (typeof value !== 'string') return ''
  if (value.length > 10000) throw new Error('A field exceeds its maximum length.')
  return value
}

export async function saveSocial(form: FormData) {
  const tenant = field(form,'tenant')
  const context = await socialWorkspace(tenant)
  const operation = field(form,'operation')
  const id = field(form,'id')
  const rawReturn = field(form,'return')
  const destination = new URL(socialPath,'https://internal.invalid')
  if (rawReturn.startsWith('?')) destination.search = rawReturn
  const returnToAllProjects=(operation==='transition' || operation==='archive' || operation==='schedule' || operation==='reschedule') &&
    destination.searchParams.get('workspace')===allProjects && !destination.searchParams.has('edit')
  destination.searchParams.set('workspace',returnToAllProjects ? allProjects : context.tenant)
  destination.searchParams.delete('notice')
  const go = (notice: string) => {
    destination.searchParams.set('notice',notice)
    redirect(socialPath + destination.search)
  }
  if (!context.canEdit) go('denied')
  if (!['create','update','duplicate','archive','bulk_archive','bulk_duplicate','transition','schedule','publication','reschedule','comment','platform'].includes(operation) ||
      (id && !uuid.test(id))) go('invalid')
  let input: Record<string,unknown>
  try {
    const keys = ['title','brief','campaign','priority','version','stage','feedback',
      'publication','platform','caption','status','url','body',...Object.keys(assignments)]
    input = Object.fromEntries(keys.map(key => [key,field(form,key)]))
    input.id = id
    input.priority = field(form,'priority') || 'normal'
    input.schedule = localTimestamp(field(form,'schedule'))
    input.actual = localTimestamp(field(form,'actual'))
    if (operation==='schedule' || operation==='reschedule') {
      const schedule=field(form,'schedule')
      const today=localTime(new Date().toISOString()).slice(0,10)
      if (!schedule || schedule.slice(0,10)<today || (operation==='schedule' && !uuid.test(field(form,'platform')))) {
        throw new Error('Choose a valid platform and publish date on or after today (WIB).')
      }
    }
    const details = Object.fromEntries(Object.keys(detailFields).map(key => [key,field(form,key)]))
    if (details.format && !contentFormats.some(format => format === details.format)) throw new Error('Invalid content format.')
    if (operation==='update') {
      const { items: [existing] } = await readSocial(context,{id,size:1})
      if (!existing) throw new Error('Content unavailable.')
      input.writer = existing.writer_id ?? ''
      input.reviewer = existing.reviewer_id ?? ''
      input.pillar = existing.pillar_id ?? ''
      input.deadline = existing.production_deadline ?? ''
      for (const key of legacyDetailKeys) {
        const value = existing.social_details[key]
        if (value !== undefined) details[key] = value
      }
      details.format ||= existing.social_details.format ?? ''
    }
    input.details = details
    const platforms = form.getAll('platforms')
    if (platforms.length>50 || platforms.some(value=>typeof value!=='string'||!uuid.test(value))) throw new Error('Invalid platform selection.')
    input.platforms = platforms
    input.ids = form.getAll('ids').filter((value): value is string => typeof value === 'string' && uuid.test(value))
  } catch {
    return go('invalid')
  }
  const { data, error } = operation==='create'
    ? await context.client.rpc('social_create',{ tenant:context.tenant,input })
    : await context.client.rpc('social_mutation',{ tenant:context.tenant,operation,input })
  if (error) {
    if (error.code==='42501') return go('denied')
    if (error.code==='23505') return go('duplicate')
    if (error.code==='40001') return go('conflict')
    return go('invalid')
  }
  if (operation==='create'||operation==='duplicate') destination.searchParams.set('edit',data ?? '')
  if (operation==='archive'||operation==='bulk_archive') destination.searchParams.delete('edit')
  if (operation==='update') destination.searchParams.delete('mode')
  if (operation==='schedule') {
    destination.searchParams.set('month',field(form,'schedule').slice(0,7))
    destination.searchParams.delete('stage')
    destination.searchParams.delete('page')
  }
  revalidatePath(socialPath)
  return go('saved')
}
