export const TIME_ZONE = 'Asia/Jakarta'
export const DEMO_DATE = '2026-11-24'
export const campaigns = [
  { id: 'jakarta', name: 'Jakarta in Motion', color: '#615BDF', total: 24 },
  { id: 'bandung', name: 'Bandung Billboard Series', color: '#14A79A', total: 18 },
  { id: 'surabaya', name: 'Surabaya City Takeover', color: '#EEA445', total: 20 },
  { id: 'year-end', name: 'Year-End OOH Showcase', color: '#A16AE8', total: 16 },
] as const

export type CampaignId = typeof campaigns[number]['id']
export type Filters = { start: string; end: string; campaign: string }
export type MetricKey = 'social' | 'articles' | 'done' | 'approvals' | 'overdue' | 'meetings' | 'keywords' | 'traffic' | 'leads'
type Totals = Record<MetricKey, number>
type DailyRecord = Totals & { date: string; campaign: CampaignId; instagram: number; linkedin: number; tiktok: number; facebook: number; top3: number; top10: number; top20: number }
export type WorkItem = { title: string; detail: string; date: string; campaign: CampaignId; status: string }

export function shiftDate(date: string, offset: number) {
  const day = new Date(date + 'T12:00:00+07:00')
  day.setUTCDate(day.getUTCDate() + offset)
  return day.toISOString().slice(0, 10)
}
export function formatDate(date: string, options: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }) {
  return new Intl.DateTimeFormat('en-GB', { ...options, timeZone: TIME_ZONE }).format(new Date(date + 'T12:00:00+07:00'))
}

const records: DailyRecord[] = Array.from({ length: 120 }, (_, index) =>
  campaigns.map(({ id }, campaign) => {
    const wave = [0, 1, 2, 4, 3, 1, 0][index % 7]
    const pulse = (index * 7 + campaign * 3) % 11
    const social = pulse < 3 ? (wave >= 2 ? 2 : 1) : Number(pulse === 7)
    const articles = Number((index + campaign * 5) % 13 < 2)
    const platform = (index * 3 + campaign) % 10
    return {
      date: shiftDate(DEMO_DATE, index - 105), campaign: id, social, articles,
      done: Number(pulse < 6) + Number(pulse === 2),
      approvals: Number((index + campaign * 3) % 23 === 0),
      overdue: Number((index + campaign * 5) % 31 === 0),
      meetings: Number((index + campaign * 5) % 29 === 0 && index > 98),
      keywords: 28 + campaign * 7 + Math.floor(index / 10),
      traffic: 90 + wave * 14 + pulse * 8 + index * 2 + campaign * 19,
      leads: Number(pulse < 7) + Number(index % 5 === 0),
      instagram: platform < 5 ? social : 0, linkedin: platform >= 5 && platform < 7 ? social : 0,
      tiktok: platform >= 7 && platform < 9 ? social : 0, facebook: platform === 9 ? social : 0,
      top3: 4 + campaign + Math.floor(index / 32), top10: 9 + campaign * 3, top20: 7 + campaign * 2,
    }
  })
).flat()

export const tasks: WorkItem[] = [
  { title: 'Review Jakarta MRT station carousel', detail: 'Instagram · Design review', date: '2026-11-24', campaign: 'jakarta', status: 'In progress' },
  { title: 'Write Bandung billboard landing page', detail: 'SEO · Website copy', date: '2026-11-25', campaign: 'bandung', status: 'To do' },
  { title: 'Cut Surabaya campaign recap', detail: 'TikTok · Video edit', date: '2026-11-27', campaign: 'surabaya', status: 'In progress' },
]
export const approvals: WorkItem[] = [
  { title: 'DOOH Jakarta creative variations', detail: 'Putri Maharani · Social media', date: '2026-11-23', campaign: 'jakarta', status: 'Needs review' },
  { title: 'Year-end OOH media kit', detail: 'Raka Wibowo · Campaign', date: '2026-11-24', campaign: 'year-end', status: 'Needs review' },
]
export const content: WorkItem[] = [
  { title: 'Inside the Sudirman LED network', detail: 'Instagram · Carousel', date: '2026-11-24', campaign: 'jakarta', status: 'Scheduled' },
  { title: 'Panduan iklan billboard Bandung', detail: 'Website · SEO article', date: '2026-11-26', campaign: 'bandung', status: 'Scheduled' },
  { title: 'Surabaya after dark', detail: 'TikTok · Short video', date: '2026-11-28', campaign: 'surabaya', status: 'In review' },
  { title: '2026 OOH campaign highlights', detail: 'LinkedIn · Case study', date: '2026-12-02', campaign: 'year-end', status: 'Draft' },
]
export const activity: WorkItem[] = [
  { title: 'Nadia published the Sudirman site tour', detail: 'Social Media', date: '2026-11-24', campaign: 'jakarta', status: 'Published' },
  { title: 'Dimas updated the Bandung keyword cluster', detail: 'SEO', date: '2026-11-23', campaign: 'bandung', status: 'Updated' },
  { title: 'Putri submitted the year-end creative brief', detail: 'Campaigns', date: '2026-11-21', campaign: 'year-end', status: 'Submitted' },
]
export function matches(filters: Filters, item: { date: string; campaign: CampaignId }) {
  return item.date >= filters.start && item.date <= filters.end &&
    (filters.campaign === 'all' || item.campaign === filters.campaign)
}
function sum<T>(items: T[], value: (item: T) => number) {
  return items.reduce((total, item) => total + value(item), 0)
}
export function getDashboard(filters: Filters) {
  const historicalEnd = filters.end < DEMO_DATE ? filters.end : DEMO_DATE
  const current = records.filter((row) => matches({ ...filters, end: historicalEnd }, row))
  const selected = campaigns.filter(({ id }) => filters.campaign === 'all' || filters.campaign === id)
  const latest = selected.flatMap(({ id }) => current.findLast((row) => row.campaign === id) ?? [])
  const metrics = {
    social: sum(current, (row) => row.social), articles: sum(current, (row) => row.articles),
    done: sum(current, (row) => row.done), approvals: sum(current, (row) => row.approvals),
    overdue: sum(current, (row) => row.overdue), keywords: sum(latest, (row) => row.keywords),
    traffic: sum(current, (row) => row.traffic), leads: sum(current, (row) => row.leads),
    meetings: sum(records.filter((row) => row.date >= DEMO_DATE && matches(filters, row)), (row) => row.meetings),
    campaigns: selected.filter(({ id }) => current.some((row) => row.campaign === id)).length,
  }
  const days = [...new Set(current.map((row) => row.date))]
  const chunkSize = Math.max(1, Math.ceil(days.length / 7))
  const series = days.filter((_, index) => index % chunkSize === 0).map((date, index) => {
    const end = days[Math.min((index + 1) * chunkSize - 1, days.length - 1)]
    const bucket = current.filter((row) => row.date >= date && row.date <= end)
    return { date: formatDate(date), social: sum(bucket, (row) => row.social), articles: sum(bucket, (row) => row.articles), traffic: sum(bucket, (row) => row.traffic) }
  })
  const platforms = [
    { name: 'Instagram', value: sum(current, (row) => row.instagram), color: '#615BDF' },
    { name: 'LinkedIn', value: sum(current, (row) => row.linkedin), color: '#9C91F2' },
    { name: 'TikTok', value: sum(current, (row) => row.tiktok), color: '#23AB9F' },
    { name: 'Facebook', value: sum(current, (row) => row.facebook), color: '#F0B25B' },
  ]
  const ranks = [
    { name: 'Top 3', value: sum(latest, (row) => row.top3), color: '#615BDF' },
    { name: '4–10', value: sum(latest, (row) => row.top10), color: '#8D80EC' },
    { name: '11–20', value: sum(latest, (row) => row.top20), color: '#26A99F' },
    { name: '21+', value: sum(latest, (row) => row.keywords - row.top3 - row.top10 - row.top20), color: '#ADB2C9' },
  ]
  const progress = selected.flatMap((campaign) => {
    const items = current.filter((row) => row.campaign === campaign.id)
    return items.length ? [{ ...campaign, done: Math.min(campaign.total, sum(items, (row) => row.done)) }] : []
  })
  const months = [...new Set(days.map((date) => date.slice(0, 7)))]
  const targets = months.map((month) => {
    const monthly = current.filter((row) => row.date.startsWith(month))
    return {
      month: formatDate(month + '-01', { month: 'short' }),
      Social: sum(monthly, (row) => row.social), Articles: sum(monthly, (row) => row.articles),
      'Social target': selected.length * 16, 'Article target': selected.length * 6,
    }
  })
  return { metrics, platforms, ranks, progress, targets, series }
}
export interface OverviewRepository {
  readonly source: 'mock' | 'supabase'
  read(filters: Filters): ReturnType<typeof getDashboard> | Promise<ReturnType<typeof getDashboard>>
}
export const mockOverviewRepository = { source: 'mock', read: getDashboard } satisfies OverviewRepository

