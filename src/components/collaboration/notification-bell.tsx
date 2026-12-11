'use client'

import { useEffect,useState } from 'react'
import Link from 'next/link'
import { Bell } from 'lucide-react'

export function NotificationBell({ initial }: { initial:number }) {
  const [unread,setUnread]=useState(initial)
  useEffect(() => { setUnread(initial) },[initial])
  useEffect(() => {
    let active=true
    const refresh = async () => {
      if (document.visibilityState!=='visible') return
      try {
        const response=await fetch('/notifications/unread',{ cache:'no-store' })
        if (!response.ok) return
        const value=await response.json()
        if (active && Number.isSafeInteger(value.unread) && value.unread>=0) setUnread(value.unread)
      } catch { /* Keep the last known count while offline. */ }
    }
    const interval=window.setInterval(refresh,60000)
    document.addEventListener('visibilitychange',refresh)
    return () => {
      active=false
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange',refresh)
    }
  },[])
  return <Link className="button icon-button notification-bell" href="/notifications"
    aria-label={'Notifications · '+unread+' unread'}>
    <Bell size={18}/>{unread>0 && <span aria-hidden="true">{unread>99 ? '99+' : unread}</span>}
  </Link>
}
