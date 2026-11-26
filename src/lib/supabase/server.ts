import 'server-only'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { requireSupabaseConfig } from './config'
import { authCookieOptions } from './auth-origin'
import type { AccountDatabase } from './account-database'

export async function createSupabaseServerClient({ readOnly = false } = {}) {
  const { url, key } = requireSupabaseConfig()
  const store = await cookies()
  return createServerClient<AccountDatabase>(url, key, {
    cookieOptions: authCookieOptions(),
    cookies: {
      getAll: () => store.getAll(),
      setAll: (updates) => {
        if (readOnly) return
        for (const { name, value, options } of updates) store.set(name, value, options)
      },
    },
  })
}
