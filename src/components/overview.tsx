'use client'
import { useId, useState } from 'react'
import Link from 'next/link'
import { CalendarDays, BriefcaseBusiness, FileText, Megaphone, ListChecks, ClipboardCheck, Timer, UsersRound, KeyRound, MousePointer2, ContactRound, Activity } from 'lucide-react'
import { activity, approvals, campaigns, content, DEMO_DATE, formatDate, matches, mockOverviewRepository, shiftDate, tasks, type Filters, type WorkItem } from '@/lib/dashboard'
import { Distribution, Performance, TargetChart } from './charts'
import { Empty, FilterSelect, Panel } from './ui'

const monthStart = DEMO_DATE.slice(0, 7) + '-01'
const monthEnd = '2026-11-30'
const ranges = [
  { value: 'month', label: 'This month' },
  { value: '30', label: 'Last 30 days' },
  { value: '90', label: 'Last 90 days' },
  { value: 'custom', label: 'Custom dates' },
] as const
const campaignOptions = [{ value: 'all', label: 'All campaigns' }, ...campaigns.map(({ id, name }) => ({ value: id, label: name }))]
const metrics = [
  { key: 'social', label: 'Total Social Media Posts', icon: Megaphone, tone: 'purple' },
  { key: 'articles', label: 'Total Website Articles', icon: FileText, tone: 'blue' },
  { key: 'campaigns', label: 'Active Campaigns', icon: BriefcaseBusiness, tone: 'teal' },
  { key: 'done', label: 'Completed Tasks', icon: ListChecks, tone: 'green' },
  { key: 'approvals', label: 'Pending Approvals', icon: ClipboardCheck, tone: 'amber' },
  { key: 'overdue', label: 'Overdue Tasks', icon: Timer, tone: 'red' },
  { key: 'meetings', label: 'Upcoming Meetings', icon: UsersRound, tone: 'blue' },
  { key: 'keywords', label: 'Tracked Keywords', icon: KeyRound, tone: 'purple' },
  { key: 'traffic', label: 'Organic Traffic', icon: MousePointer2, tone: 'teal' },
  { key: 'leads', label: 'Total Leads', icon: ContactRound, tone: 'green' },
] as const
const number = new Intl.NumberFormat('en-US')

function WorkList({ items, calendar = false }: { items: WorkItem[]; calendar?: boolean }) {
  if (!items.length) return <Empty />
  return <ul className="work-list">{items.map((item) => <li key={item.title}>
    {calendar && <time className="date-tile" dateTime={item.date}><span>{formatDate(item.date, { month: 'short' })}</span><strong>{item.date.slice(-2)}</strong></time>}
    <div className="work-detail"><strong>{item.title}</strong><small>{item.detail}{!calendar && ' · ' + formatDate(item.date)}</small></div>
    <span className="status" data-status={item.status}>{item.status}</span>
  </li>)}</ul>
}

export function Overview() {
  const [range, setRange] = useState<string>('month')
  const [campaign, setCampaign] = useState('all')
  const [custom, setCustom] = useState({ start: monthStart, end: monthEnd })
  const dateError = useId()
  const filters: Filters = range === 'custom' ? { ...custom, campaign } : {
    start: range === 'month' ? monthStart : shiftDate(DEMO_DATE, 1 - Number(range)),
    end: range === 'month' ? monthEnd : DEMO_DATE, campaign,
  }
  const valid = Boolean(filters.start && filters.end && filters.start <= filters.end)
  const data = valid ? mockOverviewRepository.read(filters) : null
  const filtered = (items: WorkItem[]) => items.filter((item) => matches(filters, item))
  return <div className="page">
    <div className="page-heading">
      <div><h1>Overview</h1><p>Your digital marketing performance at a glance.</p></div>
      <div className="filters" aria-label="Dashboard filters">
        <FilterSelect label="Date range" value={range} onChange={setRange} options={ranges} icon={<CalendarDays size={16} />} />
        <FilterSelect label="Campaign" value={campaign} onChange={setCampaign} options={campaignOptions} icon={<BriefcaseBusiness size={16} />} />
      </div>
    </div>
    <div className="date-context">
      {range === 'custom' && <div className="custom-range">
        <label>From <input type="date" value={custom.start} aria-invalid={!valid} aria-describedby={!valid ? dateError : undefined} onChange={(event) => setCustom({ ...custom, start: event.target.value })} /></label>
        <label>To <input type="date" value={custom.end} aria-invalid={!valid} aria-describedby={!valid ? dateError : undefined} onChange={(event) => setCustom({ ...custom, end: event.target.value })} /></label>
      </div>}
      {valid && <span aria-live="polite">{formatDate(filters.start)} – {formatDate(filters.end, { day: 'numeric', month: 'short', year: 'numeric' })} · WIB (UTC+7)</span>}
    </div>
    {!data ? <div className="card state" role="alert" id={dateError}>Choose both dates and make sure the start date comes first.</div> : <>
      <section className="metrics" aria-label="Key metrics">
        {metrics.map(({ key, label, icon: Icon, tone }) => <article key={key} className="card metric">
          <div className="metric-top"><span className="metric-icon" data-tone={tone}><Icon size={17} /></span><span className="metric-label">{label}</span></div>
          <strong>{number.format(data.metrics[key])}</strong>
        </article>)}
      </section>
      <div className="widget-grid primary-widgets">
        <Panel title="Content Publishing Performance" description="Published posts and articles by period"><Performance data={data.series} /></Panel>
        <Panel title="Social Media Platform Distribution" description="Share of published social posts"><Distribution items={data.platforms} unit="posts" /></Panel>
      </div>
      <div className="widget-grid equal-widgets">
        <Panel title="Monthly Target vs Actual" description="Published posts and articles compared with full-month targets"><TargetChart data={data.targets} /></Panel>
        <Panel title="Website Traffic Trend" description="Organic website sessions"><Performance data={data.series} traffic /></Panel>
        <Panel title="Keyword Ranking Distribution" description="Search positions at the end of the reporting period"><Distribution items={data.ranks} unit="keywords" /></Panel>
        <Panel title="Campaign Progress" description="Tasks completed in the reporting period against campaign scope" action={<Link className="text-link" href="/campaigns">Campaigns</Link>}>
          {!data.progress.length ? <Empty /> : <ul className="progress-list">{data.progress.map(({ id, name, color, done, total }) => <li key={id}>
            <div><strong>{name}</strong><span>{done}/{total} tasks</span></div>
            <progress aria-label={name} value={done} max={total} style={{ accentColor: color }} />
          </li>)}</ul>}
        </Panel>
        <Panel title="Upcoming Content Calendar" action={<Link className="text-link" href="/calendar">Calendar</Link>}><WorkList items={filtered(content)} calendar /></Panel>
        <Panel title="My Tasks" action={<Link className="text-link" href="/kanban">Kanban Board</Link>}><WorkList items={filtered(tasks)} /></Panel>
        <Panel title="Pending Approvals"><WorkList items={filtered(approvals)} /></Panel>
        <Panel title="Recent Activities" action={<Link className="text-link" href="/activity">Activity Log</Link>}><WorkList items={filtered(activity)} /></Panel>
      </div>
      <footer className="dashboard-footer"><Activity size={15} /> Simulated reporting data · Snapshot as of {formatDate(DEMO_DATE, { day: 'numeric', month: 'long', year: 'numeric' })}</footer>
    </>}
  </div>
}
