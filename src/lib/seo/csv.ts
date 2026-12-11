import { keywordInput, rankInput } from './validation.ts'

export const keywordColumns = [
  'term','locale','cluster','status','search_volume','difficulty','search_intent','cpc','target_url',
  'keyword_group','tags','priority','location','device','specialist_id','gap_note',
] as const
export const rankColumns = [
  'source','observed_on','position','average_position','impressions','clicks','ranking_url',
] as const
export const csvColumns = [...keywordColumns, ...rankColumns] as const

export function readCsv(input: string) {
  const entries: string[][] = []
  let row: string[] = []
  let value = ''
  let state: 'field' | 'quoted' | 'closed' = 'field'
  const source = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')

  for (let index = 0; index < source.length; index++) {
    const char = source[index]
    if (state === 'quoted') {
      if (char !== '"') value += char
      else if (source[index + 1] === '"') {
        value += '"'
        index++
      } else state = 'closed'
    } else if (char === ',' || char === '\n') {
      row.push(value)
      value = ''
      state = 'field'
      if (char === '\n') {
        if (row.some(cell => cell.trim())) entries.push(row)
        row = []
      }
    } else if (state === 'closed' || (char === '"' && value)) {
      throw new Error('Unexpected quote or character in CSV row ' + (entries.length + 1) + '.')
    } else if (char === '"') state = 'quoted'
    else value += char
  }
  if (state === 'quoted') throw new Error('CSV contains an unclosed quoted field.')
  row.push(value)
  if (row.some(cell => cell.trim())) entries.push(row)
  return entries
}

export function keywordImport(input: string) {
  const [head, ...records] = readCsv(input)
  if (!head || !records.length || records.length > 500) throw new Error('Import 1–500 keyword rows.')
  const headers = head.map(value => value.trim().toLowerCase())
  const supported = new Set<string>(csvColumns)
  if (!headers.includes('term') || new Set(headers).size !== headers.length || headers.some(header => !supported.has(header))) {
    throw new Error('Use the CSV template headers and include term.')
  }

  const keys = new Set<string>()
  return records.map((row, index) => {
    try {
      if (row.length !== headers.length) throw new Error('Column count differs from header.')
      const fields = new FormData()
      headers.forEach((key, column) => fields.set(key, row[column].replace(/^'(?=[=+\-@])/, '')))
      const keyword = keywordInput(fields)
      const key = JSON.stringify([keyword.term.toLowerCase(), keyword.locale])
      if (keys.has(key)) throw new Error('Duplicate keyword and locale.')
      keys.add(key)
      return rankColumns.some(column => String(fields.get(column) ?? '').trim())
        ? { keyword, ranking: rankInput(fields) } : { keyword }
    } catch (error) {
      throw new Error('CSV row ' + (index + 2) + ' — ' + (error instanceof Error ? error.message : 'Invalid data.'))
    }
  })
}

export function writeCsv(rows: (string | number | null | undefined)[][]) {
  return rows.map(row => row.map(value => {
    const cell = String(value ?? '')
    const safe = typeof value === 'string' && /^\s*[=+\-@\t\r]/.test(cell) ? "'" + cell : cell
    return '"' + safe.replaceAll('"', '""') + '"'
  }).join(',')).join('\r\n') + '\r\n'
}
