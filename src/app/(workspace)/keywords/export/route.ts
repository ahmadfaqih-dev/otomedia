import { csvColumns, writeCsv } from '@/lib/seo/csv'
import { filteredKeywords, keywordFilters, readSeo, seoContext } from '@/lib/seo/data'
import { keywordsPath } from '@/lib/seo/model'

export async function GET(request: Request) {
  const params = Object.fromEntries(new URL(request.url).searchParams)
  const context = await seoContext(keywordsPath,params.workspace ?? '')
  let csv = writeCsv([[...csvColumns]])
  if (params.template !== '1') {
    const data = await readSeo(context,true)
    const filters = keywordFilters(params)
    const rows = filteredKeywords(data,filters).map(({ keyword, manual, gsc }) => {
      const observation = (filters.source === 'gsc' ? gsc : manual).latest
      const output = {
        ...keyword, ...observation, term:keyword.term, tags:keyword.tags.join('; '),
        status:keyword.tracked ? 'tracked' : 'paused',
      }
      return csvColumns.map(column => output[column])
    })
    csv = writeCsv([[...csvColumns],...rows])
  }
  return new Response(csv,{
    headers:{
      'Content-Type':'text/csv; charset=utf-8',
      'Content-Disposition':'attachment; filename="' + (params.template === '1' ? 'keyword-template.csv' : 'keywords.csv') + '"',
      'Cache-Control':'private, no-store',
    },
  })
}
