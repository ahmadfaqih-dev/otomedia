'use client'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { getDashboard } from '@/lib/dashboard'
import { Empty } from './ui'

type Dashboard = ReturnType<typeof getDashboard>
const purple = '#615BDF'
const teal = '#23AB9F'
const tooltipStyle = { background: 'var(--card)', color: 'var(--text)', border: '1px solid var(--line)', borderRadius: 10 }
const axis = { fill: 'var(--muted)', fontSize: 11 }
const formatNumber = (value: unknown) => typeof value === 'number' ? value.toLocaleString('en-US') : String(value ?? '')

export function Legend({ items }: { items: { name: string; color: string; value?: number }[] }) {
  return <ul className="legend">{items.map(({ name, color, value }) =>
    <li key={name}><span className="legend-label"><i style={{ background: color }} />{name}</span>{value !== undefined && <strong>{formatNumber(value)}</strong>}</li>
  )}</ul>
}

export function Performance({ data, traffic = false }: { data: Dashboard['series']; traffic?: boolean }) {
  if (!data.length) return <Empty />
  return <>
    <Legend items={traffic ? [{ name: 'Organic sessions', color: purple }] : [{ name: 'Social media posts', color: purple }, { name: 'Website articles', color: teal }]} />
    <div className="chart"><ResponsiveContainer width="100%" height="100%" minWidth={0}>
      <AreaChart data={data} margin={{ top: 10, right: 9, bottom: 0, left: 0 }} accessibilityLayer>
        <CartesianGrid vertical={false} stroke="var(--line)" strokeDasharray="4 4" />
        <XAxis dataKey="date" tick={axis} axisLine={false} tickLine={false} tickMargin={9} minTickGap={14} />
        <YAxis width={41} tick={axis} axisLine={false} tickLine={false} allowDecimals={false} tickFormatter={formatNumber} />
        <Tooltip contentStyle={tooltipStyle} itemStyle={{ color: 'var(--text)' }} formatter={formatNumber} />
        {traffic ? <Area type="monotone" dataKey="traffic" name="Organic sessions" stroke={purple} fill={purple} fillOpacity={0.15} strokeWidth={2.5} isAnimationActive={false} />
          : <>
            <Area type="monotone" dataKey="social" name="Social media posts" stroke={purple} fill={purple} fillOpacity={0.12} strokeWidth={2.5} isAnimationActive={false} />
            <Area type="monotone" dataKey="articles" name="Website articles" stroke={teal} fill={teal} fillOpacity={0.10} strokeWidth={2.5} isAnimationActive={false} />
          </>}
      </AreaChart>
    </ResponsiveContainer></div>
    <details className="chart-data"><summary>View chart data</summary><table><caption className="sr-only">{traffic ? 'Organic traffic' : 'Publishing performance'}</caption><thead><tr><th>Period starts</th>{traffic ? <th>Organic sessions</th> : <><th>Social posts</th><th>Articles</th></>}</tr></thead><tbody>{data.map((row) => <tr key={row.date}><td>{row.date}</td>{traffic ? <td>{formatNumber(row.traffic)}</td> : <><td>{row.social}</td><td>{row.articles}</td></>}</tr>)}</tbody></table></details>
  </>
}

export function TargetChart({ data }: { data: Dashboard['targets'] }) {
  if (!data.length) return <Empty />
  const months = data.map((row) => ({ ...row, Actual: row.Social + row.Articles, Target: row['Social target'] + row['Article target'] }))
  return <>
    <Legend items={[{ name: 'Actual', color: purple }, { name: 'Target', color: '#B5AAF1' }]} />
    <div className="chart"><ResponsiveContainer width="100%" height="100%" minWidth={0}>
      <BarChart data={months} barGap={6} accessibilityLayer>
        <CartesianGrid vertical={false} stroke="var(--line)" strokeDasharray="4 4" />
        <XAxis dataKey="month" tick={axis} axisLine={false} tickLine={false} />
        <YAxis width={34} tick={axis} axisLine={false} tickLine={false} />
        <Tooltip contentStyle={tooltipStyle} itemStyle={{ color: 'var(--text)' }} />
        <Bar dataKey="Actual" fill={purple} radius={[5, 5, 0, 0]} maxBarSize={35} isAnimationActive={false} />
        <Bar dataKey="Target" fill="#B5AAF1" radius={[5, 5, 0, 0]} maxBarSize={35} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer></div>
    <details className="chart-data"><summary>View chart data</summary><table><thead><tr><th>Month</th><th>Actual</th><th>Target</th></tr></thead><tbody>{months.map((month) => <tr key={month.month}><td>{month.month}</td><td>{month.Actual}</td><td>{month.Target}</td></tr>)}</tbody></table></details>
  </>
}

export function Distribution({ items, unit }: { items: Dashboard['platforms']; unit: string }) {
  const total = items.reduce((sum, item) => sum + item.value, 0)
  if (!total) return <Empty />
  return <div className="distribution"><div className="donut">
    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
      <PieChart accessibilityLayer><Pie data={items} dataKey="value" nameKey="name" innerRadius="72%" outerRadius="94%" paddingAngle={3} stroke="none" isAnimationActive={false}>
        {items.map(({ name, color }) => <Cell key={name} fill={color} />)}
      </Pie><Tooltip contentStyle={tooltipStyle} itemStyle={{ color: 'var(--text)' }} /></PieChart>
    </ResponsiveContainer>
    <div className="donut-caption" aria-hidden><strong>{formatNumber(total)}</strong><small>{unit}</small></div>
  </div><Legend items={items} /></div>
}
