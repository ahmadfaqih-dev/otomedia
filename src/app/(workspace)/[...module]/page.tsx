import Link from 'next/link'
import { notFound } from 'next/navigation'
import { routes } from '@/lib/navigation'

type Props = { params: Promise<{ module: string[] }> }
export const dynamicParams = false
export function generateStaticParams() {
  return routes.filter(({ href }) => !['/', '/settings', '/team', '/content-plan/social-media'].includes(href))
    .map(({ href }) => ({ module: href.slice(1).split('/') }))
}
async function getRoute(params: Props['params']) {
  const { module } = await params
  return routes.find(({ href }) => href === '/' + module.join('/')) ?? notFound()
}
export async function generateMetadata({ params }: Props) {
  return { title: (await getRoute(params)).label }
}
export default async function ModulePage({ params }: Props) {
  const { label, icon: Icon } = await getRoute(params)
  return <div className="page">
    <h1>{label}</h1>
    <section className="card state placeholder"><span className="metric-icon"><Icon size={22} /></span>
      <h2>{label} is planned for a future phase</h2>
      <Link className="button" href="/">Back to Overview</Link>
    </section>
  </div>
}
