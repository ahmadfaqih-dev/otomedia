import 'server-only'

import { createClient } from '@supabase/supabase-js'
import { requireSupabaseConfig } from './config'
import type { AccountDatabase } from './account-database'

export function createSupabaseAdminClient() {
  const secret=process.env.OTOMEDIA_SUPABASE_SECRET_KEY
  if (!secret) return null
  const { url }=requireSupabaseConfig()
  return createClient<AccountDatabase>(url,secret,{ auth:{ persistSession:false,autoRefreshToken:false } })
}
