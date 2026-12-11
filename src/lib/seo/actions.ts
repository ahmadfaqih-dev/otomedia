'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { allProjects } from '@/lib/social-plan'
import { seoContext, seoHref } from './data'
import { keywordImport } from './csv'
import { keywordsPath, seoPath } from './model'
import { articleInput, keywordInput, rankInput, selectedIds, settingsInput, text, validId } from './validation'

type Operation = 'article' | 'keyword' | 'rank' | 'map' | 'settings' | 'import' | 'archive_article' | 'archive_keyword'

export async function saveSeo(form: FormData): Promise<string> {
  const rawOperation = form.get('operation')
  const operations: readonly Operation[] = ['article','keyword','rank','map','settings','import','archive_article','archive_keyword']
  const operation = operations.find(value => value === rawOperation)
  if (!operation) redirect(seoPath)
  const path = ['article','settings','archive_article'].includes(operation) ? seoPath : keywordsPath
  let tenant: string
  let item: string | null
  try {
    tenant = validId(text(form,'workspace'))
    const identifier = text(form,'id')
    item = identifier ? validId(identifier) : null
    if (!item && ['rank','map','archive_article','archive_keyword'].includes(operation)) throw new Error('Record missing.')
  } catch { redirect(path + '?notice=project') }

  const context = await seoContext(path,tenant)
  if (operation === 'article' ? !context.canEdit : !context.manager) {
    redirect(seoHref(path,tenant,{ notice:'denied' }))
  }
  let resultId: string | null = item
  let failure: string | undefined
  try {
    let input: Record<string, unknown> = {}
    switch (operation) {
      case 'article': {
        input = articleInput(form)
        if (item) {
          // Keep existing Calendar deadlines when the SEO form saves other fields.
          const { data, error } = await context.client.from('seo_articles')
            .select('contents!inner(production_deadline)').eq('workspace_id',tenant).eq('id',item)
            .is('deleted_at',null).is('contents.deleted_at',null).maybeSingle()
          if (error || !data?.contents) throw new Error('Could not load the article before saving.')
          input.production_deadline = data.contents.production_deadline
        }
        break
      }
      case 'keyword':
      case 'rank': {
        input = operation === 'keyword' ? keywordInput(form) : rankInput(form)
        if (item) {
          const { data, error } = await context.client.from('keywords')
            .select('location,tags,cpc,target_url').eq('workspace_id',tenant).eq('id',item)
            .is('deleted_at',null).maybeSingle()
          if (error || !data) throw new Error('Could not load the keyword before saving.')
          input = operation === 'keyword' ? { ...input, ...data } : { ...input, location:data.location }
        } else {
          input = { ...input, location:null, tags:[], cpc:null, target_url:null }
        }
        break
      }
      case 'map': input = { articles: selectedIds(form,'articles',500) }; break
      case 'settings': input = settingsInput(form); break
      case 'import': {
        const file = form.get('file')
        if (!(file instanceof File) || file.size === 0 || file.size > 750000) throw new Error('Choose a CSV file up to 750 KB.')
        input = { rows: keywordImport(await file.text()) }
        break
      }
    }
    const { data, error } = await context.client.rpc('seo_write', { tenant, operation, item, input })
    if (error) {
      if (error.code === '42501') failure = 'You do not have permission for this change or workflow transition.'
      else if (error.code === '40001') failure = 'The article was updated. Review the latest version and try again.'
      else if (error.code === '23505') failure = 'A keyword with this locale or an article with this slug already exists.'
      else if (error.code === '22023' && operation === 'import' && /^CSV row \d+ is invalid or already exists$/.test(error.message)) failure = error.message
      else if (error.code === '22023') failure = error.message
      else failure = 'The change could not be saved. Check the values and linked records.'
    } else resultId = data ?? item
  } catch (error) { failure = error instanceof Error ? error.message : 'Invalid input.' }

  if (failure) return failure
  {
    revalidatePath(seoPath)
    revalidatePath(keywordsPath)
  }
  const display: Record<string,string> = operation === 'settings' ? { view:'settings' }
    : operation === 'article' || operation === 'keyword' || operation === 'map' || operation === 'rank'
      ? { edit: resultId ?? 'new' } : {}
  if (operation === 'article' && form.get('from') === allProjects) display.from = allProjects
  redirect(seoHref(path,tenant,{ ...display, notice:'saved' }))
}

export async function submitSeoWithoutJs(form: FormData): Promise<void> {
  await saveSeo(form)
  const operation = form.get('operation')
  const path = operation === 'article' || operation === 'settings' || operation === 'archive_article' ? seoPath : keywordsPath
  redirect(path + '?notice=invalid')
}
