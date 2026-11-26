'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { assignments, contentFormats, detailFields, legacyDetailKeys, localTimestamp, socialPath, uuid } from '@/lib/social-plan'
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
  destination.searchParams.set('workspace',context.tenant)
  destination.searchParams.delete('notice')
  const go = (notice: string) => {
    destination.searchParams.set('notice',notice)
    redirect(socialPath + destination.search)
  }
  if (!context.canEdit) go('denied')
  if (!['create','update','duplicate','archive','bulk_archive','bulk_duplicate','transition','publication','reschedule','comment','pillar','platform'].includes(operation) ||
      (id && !uuid.test(id))) go('invalid')
  let input: Record<string,unknown>
  try {
    const keys = ['title','brief','pillar','campaign','priority','deadline','version','stage','feedback',
      'publication','platform','caption','status','url','body',...Object.keys(assignments)]
    input = Object.fromEntries(keys.map(key => [key,field(form,key)]))
    input.id = id
    input.priority = field(form,'priority') || 'normal'
    input.schedule = localTimestamp(field(form,'schedule'))
    input.actual = localTimestamp(field(form,'actual'))
    const details = Object.fromEntries(Object.keys(detailFields).map(key => [key,field(form,key)]))
    if (details.format && !contentFormats.some(format => format === details.format)) throw new Error('Invalid content format.')
    if (operation==='update') {
      const { items: [existing] } = await readSocial(context,{id,size:1})
      if (!existing) throw new Error('Content unavailable.')
      input.writer = existing.writer_id ?? ''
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
  revalidatePath(socialPath)
  return go('saved')
}
