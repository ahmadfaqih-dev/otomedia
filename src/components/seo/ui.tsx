import Link from 'next/link'
import type { ReactNode } from 'react'
import { Empty, Panel } from '@/components/ui'
import { seoHref } from '@/lib/seo/data'
import type { Params } from '@/lib/social-plan'
import { allProjects, param } from '@/lib/social-plan'

export function choices(values: readonly string[]) {
  return [...new Set(values.filter(Boolean))].sort((left, right) => left.localeCompare(right))
}

export function OptionList({ options, disabledOption }: {
  options: Readonly<Record<string,string>>; disabledOption?: string
}) {
  return <>{Object.entries(options).map(([value,label]) => <option value={value} key={value} disabled={value === disabledOption}>{label}</option>)}</>
}

export function ValueOptions({ values }: { values: readonly string[] }) {
  return <>{choices(values).map(value => <option key={value} value={value}>{value}</option>)}</>
}

export function TextInput({ label, name, value, max = 200, type = 'text', required, list }: {
  label: string; name: string; value?: string | null; max?: number; type?: string; required?: boolean; list?: string
}) {
  return <label>{label}<input name={name} defaultValue={value ?? ''} maxLength={max} type={type} required={required} list={list}/></label>
}

export function NumberInput({ label, name, value, min = 0, max, step }: {
  label: string; name: string; value?: number | null; min?: number; max?: number; step?: string
}) {
  return <label>{label}<input name={name} type="number" min={min} max={max} step={step} defaultValue={value ?? ''}/></label>
}

export function TextArea({ label, name, value, max = 30000, rows = 4 }: {
  label: string; name: string; value?: string | null; max?: number; rows?: number
}) {
  return <label>{label}<textarea name={name} defaultValue={value ?? ''} maxLength={max} rows={rows}/></label>
}

export function SelectField({ label, name, value, options, blank, disabledOption }: {
  label: string; name: string; value?: string | null; options: Readonly<Record<string,string>>; blank?: string; disabledOption?: string
}) {
  return <label>{label}<select name={name} defaultValue={value ?? ''}>
    {blank && <option value="">{blank}</option>}
    <OptionList options={options} disabledOption={disabledOption}/>
  </select></label>
}

export function MemberSelect({ members, name, label, value }: {
  members: { id:string; label:string; active:boolean }[]; label:string; name:string; value?:string | null
}) {
  return <label>{label}<select name={name} defaultValue={value ?? ''}>
    <option value="">Unassigned</option>
    {value && !members.some(member => member.id === value && member.active) &&
      <option value={value}>Inactive assignment</option>}
    {members.filter(member => member.active).map(member => <option key={member.id} value={member.id}>{member.label}</option>)}
  </select></label>
}

export function ProjectFilter({ path, project, projects, includeAll }: {
  path: string; project: { id:string }; projects: { id:string; name:string }[]; includeAll?: boolean
}) {
  return <form className="auth-form social-project" action={path}>
    <label>Project<select name="workspace" defaultValue={project.id} key={project.id}>
      {includeAll && <option value={allProjects}>ALL</option>}
      {projects.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
    </select></label>
    <button className="button">Switch project</button>
  </form>
}

export function SeoNotice({ params }: { params: Params }) {
  const message = param(params,'notice')
  if (message === 'saved') return <p className="card state" role="status">Changes saved.</p>
  if (message === 'project') return <p className="card state" role="alert">That project is unavailable.</p>
  if (message === 'denied') return <p className="card state" role="alert">You do not have permission to make this change.</p>
  if (message === 'invalid') return <p className="card state" role="alert">The change could not be saved. Check the form values.</p>
  return null
}

export function DemoSeo({ title }: { title: string }) {
  return <div className="page"><h1>{title}</h1>
    <Panel title="Connect Supabase to manage SEO"><Link className="button" href="/">Back to Overview</Link></Panel>
  </div>
}

const size = 25
export function pageOf<T>(items: T[], params: Params) {
  const total = Math.max(1, Math.ceil(items.length / size))
  const page = Math.min(total, Math.max(1, Number.parseInt(param(params,'page'),10) || 1))
  return { page, total, rows:items.slice((page-1)*size, page*size) }
}

export function Pagination({ path, tenant, filters, count, page, total }: {
  path:string; tenant:string; filters:Record<string,string>; count:number; page:number; total:number
}) {
  if (total < 2) return null
  const href = (next: number) => seoHref(path,tenant,{ ...filters,page:String(next) })
  return <nav className="social-controls seo-pagination" aria-label="Result pages">
    {page > 1 && <Link className="button" href={href(page-1)}>Previous</Link>}
    <span>Page {page} of {total} · {count} records</span>
    {page < total && <Link className="button" href={href(page+1)}>Next</Link>}
  </nav>
}

export function DataTable({ label, headers, children }: { label:string; headers:string[]; children:ReactNode }) {
  return <div className="social-scroll" role="region" aria-label={label} tabIndex={0}>
    <table className="social-table seo-table" aria-label={label}>
      <thead><tr>{headers.map(header => <th key={header} scope="col">{header}</th>)}</tr></thead>
      <tbody>{children}</tbody>
    </table>
  </div>
}

export function SelectionList({ label, name, options, selected, disabled = [] }: {
  label:string; name:string; options:{ id:string; label:string }[]; selected:string[]; disabled?:string[]
}) {
  const marked = new Set(selected)
  const locked = new Set(disabled)
  return <fieldset className="seo-fieldset">
    <legend>{label}</legend>
    <div className="seo-selection">
      {options.length ? options.map(option => <label className="seo-option" key={option.id}>
        <input type="checkbox" name={name} value={option.id} defaultChecked={marked.has(option.id)} disabled={locked.has(option.id)}/>
        {locked.has(option.id) && <input type="hidden" name={name} value={option.id}/>}
        {option.label}{locked.has(option.id) && ' · Primary'}
      </label>) : <Empty message="No available records."/>}
    </div>
  </fieldset>
}

export function LinkValue({ value }: { value?: string | null }) {
  if (!value?.match(/^https?:\/\//)) return <>—</>
  return <a className="text-link" href={value} target="_blank" rel="noreferrer">{value}</a>
}

export const formatNumber = new Intl.NumberFormat('en', { maximumFractionDigits: 2 })
export function metric(value: number | null | undefined, suffix = '') {
  return value == null ? '—' : formatNumber.format(value) + suffix
}
