export function readSupabaseConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY

  if (!url && !key && process.env.OTOMEDIA_REQUIRE_AUTH !== 'true') return { mode: 'demo' } as const
  try {
    const endpoint = new URL(url ?? '')
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname)
    if ((endpoint.protocol !== 'https:' && !(loopback && endpoint.protocol === 'http:')) ||
        endpoint.username || endpoint.password || endpoint.pathname !== '/' ||
        endpoint.search || endpoint.hash || endpoint.hostname === 'your-project-ref.supabase.co' ||
        !key || !(/^sb_publishable_[\w-]+$/.test(key) || isLegacyAnonKey(key))) {
      return { mode: 'invalid' } as const
    }
    return { mode: 'supabase', url: endpoint.origin, key } as const
  } catch {
    return { mode: 'invalid' } as const
  }
}

function isLegacyAnonKey(key: string) {
  const parts = key.split('.')
  if (parts.length !== 3) return false
  try {
    const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/'))) as { role?: string }
    return payload.role === 'anon'
  } catch {
    return false
  }
}

export function requireSupabaseConfig() {
  const config = readSupabaseConfig()
  if (config.mode !== 'supabase') throw new Error('Supabase public configuration is unavailable.')
  return config
}
