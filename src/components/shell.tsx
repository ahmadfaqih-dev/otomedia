'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { AudioLines, PanelLeft, Menu, X, Sun, Moon } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { NotificationBell } from '@/components/collaboration/notification-bell'
import { navigation, routes } from '@/lib/navigation'

export function Shell({ children, email, unread }: { children: React.ReactNode; email?: string; unread?:number }) {
  const path = usePathname()
  const route = routes.find((item) => item.href === path)
  const [compact, setCompact] = useState(false)
  const [mobile, setMobile] = useState(false)
  const [dark, setDark] = useState(false)
  useEffect(() => {
    const stored = localStorage.getItem('otomedia-theme')
    const theme = stored ? stored === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches
    document.documentElement.dataset.theme = theme ? 'dark' : 'light'
    setDark(theme)
    setCompact(localStorage.getItem('otomedia-sidebar') === 'compact')
  }, [])
  useEffect(() => {
    if (!mobile) return
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') setMobile(false) }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [mobile])

  function toggleTheme() {
    const theme = dark ? 'light' : 'dark'
    setDark(!dark)
    document.documentElement.dataset.theme = theme
    localStorage.setItem('otomedia-theme', theme)
  }

  return <div className={'shell' + (compact ? ' compact' : '') + (mobile ? ' mobile-open' : '')}>
    <a className="skip" href="#main">Skip to content</a>
    {mobile && <button className="scrim" aria-label="Close navigation" onClick={() => setMobile(false)} />}
    <aside className="sidebar" id="workspace-sidebar">
      <div className="brand-row"><Link href="/" className="brand" aria-label="OTOMEDIA overview" onClick={() => setMobile(false)}>
        <span className="brand-mark"><AudioLines size={21} /></span>
        <span className="sidebar-text"><strong>OTOMEDIA</strong><small>Marketing Workspace</small></span>
      </Link><button className="icon-button mobile-close" aria-label="Close navigation" onClick={() => setMobile(false)}><X size={18} /></button></div>
      <nav aria-label="Workspace navigation">
        {navigation.map((group) => <div className="nav-group" key={group.title}>
          <div className="nav-title">{group.title}</div>
          {group.items.flatMap((item) => [item, ...('children' in item ? item.children ?? [] : [])].map(({ label, href, icon: Icon }) =>
            <Link key={href} href={href} title={label} aria-label={label} aria-current={path === href ? 'page' : undefined} onClick={() => setMobile(false)} className={'nav-item' + (path === href ? ' selected' : '') + (href.startsWith('/content-plan/') ? ' sub-item' : '')}>
              <Icon size={16} /><span className="sidebar-text">{label}</span>
            </Link>
          ))}
        </div>)}
      </nav>
      <div className="profile"><span className="avatar">{email ? email.slice(0, 2).toUpperCase() : 'AP'}</span><div className="sidebar-text">{email ? <Link className="text-link" href="/settings" onClick={() => setMobile(false)}>Account settings</Link> : <><strong>Andika Pratama</strong><small>Demo workspace</small></>}</div></div>
    </aside>
    <div className="main-column">
      <header className="topbar">
        <button className="icon-button desktop-toggle" aria-label={compact ? 'Expand sidebar' : 'Collapse sidebar'} aria-controls="workspace-sidebar" aria-expanded={!compact} onClick={() => {
          localStorage.setItem('otomedia-sidebar', compact ? 'expanded' : 'compact')
          setCompact(!compact)
        }}><PanelLeft size={19} /></button>
        <button className="icon-button mobile-toggle" aria-label="Open navigation" aria-controls="workspace-sidebar" aria-expanded={mobile} onClick={() => setMobile(true)}><Menu size={20} /></button>
        <div className="breadcrumbs"><span>{route?.section ?? 'Workspace'}</span><span aria-hidden>/</span><strong>{route?.label ?? 'Page'}</strong></div>
        <div className="header-actions">{unread!==undefined && <NotificationBell initial={unread}/>}<Badge className="demo-pill"><i /> Mock data</Badge><button className="icon-button theme" onClick={toggleTheme} aria-label={dark ? 'Use light theme' : 'Use dark theme'}>{dark ? <Sun size={18} /> : <Moon size={18} />}</button></div>
      </header>
      <main id="main" tabIndex={-1}>{children}</main>
    </div>
  </div>
}

