import 'server-only'

export function getAuthOrigin() {
  try {
    const url = new URL(process.env.OTOMEDIA_AUTH_ORIGIN ?? '')
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    if (url.href === url.origin + '/' && (url.protocol === 'https:' || local && url.protocol === 'http:')) return url.origin
  } catch {
    // Missing or invalid app origin.
  }
  return null
}

export function authCookieOptions() {
  return { httpOnly: true, secure: !getAuthOrigin()?.startsWith('http:'), sameSite: 'lax' as const, path: '/' }
}
