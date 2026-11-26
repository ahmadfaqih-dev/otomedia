import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { readSupabaseConfig } from '@/lib/supabase/config'
import { authCookieOptions } from '@/lib/supabase/auth-origin'

export async function proxy(request: NextRequest) {
  const config = readSupabaseConfig()
  if (config.mode !== 'supabase') return NextResponse.next()
  // Refresh before rendering so Server Components can read the refreshed cookies.
  let response = NextResponse.next({ request })
  const client = createServerClient(config.url, config.key, {
    cookieOptions: authCookieOptions(),
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(updates, headers) {
        for (const { name, value } of updates) request.cookies.set(name, value)
        response = NextResponse.next({ request })
        for (const { name, value, options } of updates) response.cookies.set(name, value, options)
        Object.entries(headers ?? {}).forEach(([name, value]) => response.headers.set(name, value))
      },
    },
  })
  const { data } = await client.auth.getClaims()
  const publicAuthPage = ['/login', '/forgot-password', '/reset-password'].includes(request.nextUrl.pathname)
  if (!data?.claims.sub && !publicAuthPage && request.method === 'GET') {
    const login = NextResponse.redirect(new URL('/login', request.url))
    for (const cookie of response.cookies.getAll()) login.cookies.set(cookie)
    response = login
  }
  response.headers.set('Cache-Control', 'private, no-store')
  return response
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
}
