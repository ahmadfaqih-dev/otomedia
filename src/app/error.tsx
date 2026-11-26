'use client'
export default function ErrorView({ reset }: { reset: () => void }) {
  return <div className="page"><section className="card state" role="alert"><h1>Something went wrong</h1><button className="button" onClick={reset}>Try again</button></section></div>
}
