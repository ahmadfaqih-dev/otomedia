import type { Metadata } from 'next'
import { GeistSans } from 'geist/font/sans'
import './globals.css'

export const metadata: Metadata = {
  title: { default: 'Overview | OTOMEDIA', template: '%s | OTOMEDIA' },
  description: 'OTOMEDIA digital marketing workspace',
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" className={GeistSans.variable} suppressHydrationWarning>
    <body>{children}</body>
  </html>
}
