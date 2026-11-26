import Link from 'next/link'
export default function MissingPage() {
  return <div className="page"><section className="card state"><h1>Page not found</h1><Link className="button" href="/">Back to Overview</Link></section></div>
}
