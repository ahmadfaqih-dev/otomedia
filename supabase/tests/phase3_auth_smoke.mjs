import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

const api = 'http://127.0.0.1:54321'
const origin = 'http://127.0.0.1:3197'
const publishable = process.env.OTOMEDIA_TEST_PUBLISHABLE_KEY
const secret = process.env.OTOMEDIA_TEST_SERVICE_KEY
assert(publishable && secret, 'Set the test keys from the local Supabase CLI. Never use hosted keys.')

const admin = createClient(api, secret, { auth: { persistSession: false, autoRefreshToken: false } })
const settingsResponse = await fetch(api + '/auth/v1/settings', { headers: { apikey: publishable } })
assert.equal(settingsResponse.status, 200)
assert.equal((await settingsResponse.json()).disable_signup, true, 'Public signup must be disabled')
const email = 'phase3-' + randomUUID() + '@example.test'
const initialPassword = randomUUID() + '!Aa1'
const newPassword = randomUUID() + '!Bb2'
const { data: created, error: createError } = await admin.auth.admin.createUser({
  email, password: initialPassword, email_confirm: true,
})
assert.ifError(createError)

const workspace = randomUUID()
const user = created.user.id
assert.match(user, /^[a-f0-9-]{36}$/)
execFileSync('docker', ['exec', '-i', 'supabase_db_otomedia', 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1'], {
  input:
    "insert into public.workspaces(id,slug,name) values ('" + workspace + "','smoke-" + workspace + "','Local Compose Smoke');\n" +
    "insert into public.workspace_members(workspace_id,user_id,role_code) values ('" + workspace + "','" + user + "','super_admin');",
})

const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', '3197'], {
  stdio: 'inherit',
  env: {
    ...process.env,
    OTOMEDIA_TEST_SERVICE_KEY: '',
    NEXT_PUBLIC_SUPABASE_URL: api,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: publishable,
    OTOMEDIA_REQUIRE_AUTH: 'true',
    OTOMEDIA_AUTH_ORIGIN: 'http://localhost:3000',
  },
})
const cookies = new Map()

function expireStoredSession() {
  const names = [...cookies.keys()].filter(name => /-auth-token(?:\.\d+)?$/.test(name)).sort()
  assert(names.length, 'Session cookie missing.')
  const encoded = names.map(name => cookies.get(name)).join('')
  assert(encoded.startsWith('base64-'))
  const session = JSON.parse(Buffer.from(encoded.slice(7), 'base64url').toString('utf8'))
  session.expires_at = Math.floor(Date.now() / 1000) - 60
  let replacement = 'base64-' + Buffer.from(JSON.stringify(session)).toString('base64url')
  for (const [index, name] of names.entries()) {
    const chars = index === names.length - 1 ? replacement.length : cookies.get(name).length
    cookies.set(name, replacement.slice(0, chars))
    replacement = replacement.slice(chars)
  }
}

async function request(path, options = {}) {
  const headers = new Headers(options.headers)
  if (cookies.size) headers.set('Cookie', [...cookies].map(([key, value]) => key + '=' + value).join('; '))
  const response = await fetch(origin + path, { ...options, headers, redirect: 'manual' })
  for (const cookie of response.headers.getSetCookie()) {
    const [pair] = cookie.split(';')
    const equals = pair.indexOf('=')
    if (pair.slice(equals + 1)) cookies.set(pair.slice(0, equals), pair.slice(equals + 1))
    else cookies.delete(pair.slice(0, equals))
  }
  return response
}

async function submit(path, fields) {
  const page = await request(path)
  const route = path.split('?')[0]
  assert.equal(page.status, 200, route)
  const html = await page.text()
  const marker = html.match(/name="(\$ACTION_ID_[^"]+)"/)
  assert(marker, 'Server action form missing at ' + route)
  const body = new FormData()
  body.set(marker[1], '')
  for (const [name, value] of Object.entries(fields)) body.set(name, value)
  return request(path, { method: 'POST', headers: { Origin: origin }, body })
}

function expectRedirect(response, path) {
  assert([303, 307].includes(response.status), 'Expected redirect to ' + path + ', got ' + response.status)
  const location = response.headers.get('location')
  const redirect = location && new URL(location, origin)
  assert(redirect?.href === origin + path, 'Unexpected redirect to ' + redirect?.pathname + ' (expected ' + path + ')')
}

async function emailLink(recipient, type) {
  const inbox = 'http://127.0.0.1:54324/view/latest.html?query=' + encodeURIComponent('to:' + recipient)
  for (let attempt = 0; attempt < 20; attempt++) {
    const response = await fetch(inbox)
    if (response.ok) {
      const html = await response.text()
      const link = html.match(/href="([^"]+token_hash=[^"]+)"/i)
      assert(link, 'Account email did not contain a token link.')
      const url = new URL(link[1].replaceAll('&amp;', '&'))
      assert(url.origin === 'http://localhost:3000' && url.pathname === '/reset-password', 'Account email link used the wrong origin or route.')
      const token = url.searchParams.get('token_hash')
      assert(token && url.searchParams.get('type') === type, 'Account email token or type missing.')
      return { token, path: url.pathname + url.search }
    }
    await new Promise(resolve => setTimeout(resolve, 250))
  }
  throw new Error('Account email did not arrive in the test inbox.')
}

try {
  let ready = false
  for (let attempt = 0; attempt < 30 && !ready; attempt++) {
    ready = Boolean(await request('/login').catch(() => null))
    if (!ready) await new Promise(resolve => setTimeout(resolve, 250))
  }
  assert(ready, 'Local Next.js server did not start.')
  for (const route of ['/', '/team', '/settings', '/content-plan/seo']) expectRedirect(await request(route), '/login')
  const signedIn = await submit('/login', { email, password: initialPassword })
  expectRedirect(signedIn, '/')
  assert(signedIn.headers.getSetCookie().some(cookie => /HttpOnly/i.test(cookie)), 'Session cookie should be HTTP-only.')
  assert(cookies.size, 'No session cookie was issued.')
  assert.equal((await request('/')).status, 200)
  expireStoredSession()
  const settings = await request('/settings')
  assert.equal(settings.status, 200)
  assert(settings.headers.getSetCookie().some(cookie => /-auth-token/.test(cookie)), 'Expired session cookie was not renewed.')
  assert((await settings.text()).includes('Local Compose Smoke'))
  expectRedirect(await submit('/settings', { displayName: 'Local Smoke User' }), '/settings?notice=saved')
  const account = await request('/settings')
  const accountPage = await account.text()
  assert(accountPage.includes('Local Smoke User'))
  const logout = [...accountPage.matchAll(/<form[^>]*>(.*?)<\/form>/gs)].find(match => match[1].includes('Sign out'))
  assert(logout, 'Sign out form missing.')
  const logoutBody = new FormData()
  logoutBody.set(logout[1].match(/name="(\$ACTION_ID_[^"]+)"/)[1], '')
  expectRedirect(await request('/settings', { method: 'POST', headers: { Origin: origin }, body: logoutBody }), '/login')
  expectRedirect(await request('/settings'), '/login')

  expectRedirect(await submit('/forgot-password', { email }), '/forgot-password?notice=sent')
  const recovery = await emailLink(email, 'recovery')
  expectRedirect(await submit(recovery.path, { token: recovery.token, type: 'recovery', password: newPassword, confirmation: newPassword }), '/login?notice=changed')
  expectRedirect(await submit('/login', { email, password: initialPassword }), '/login?notice=login')
  expectRedirect(await submit('/login', { email, password: newPassword }), '/')

  const inviteEmail = 'phase3-invite-' + randomUUID() + '@example.test'
  const { data: invitation, error: inviteError } = await admin.auth.admin.inviteUserByEmail(inviteEmail)
  assert.ifError(inviteError)
  expectRedirect(await submit('/team', {
    workspace, user: invitation.user.id, role: 'team_member', specialization: 'SEO Specialist', status: 'active',
  }), '/team?notice=saved')
  const invite = await emailLink(inviteEmail, 'invite')
  const administratorCookies = new Map(cookies)
  cookies.clear()
  expectRedirect(await submit(invite.path, { token: invite.token, type: 'invite', password: initialPassword, confirmation: initialPassword }), '/login?notice=changed')
  expectRedirect(await submit('/login', { email: inviteEmail, password: initialPassword }), '/')
  const invitedSettings = await request('/settings')
  const invitedProfile = await invitedSettings.text()
  assert(invitedProfile.includes('Team Member') && invitedProfile.includes('SEO Specialist'))

  const attachment = randomUUID()
  const objectPath = workspace + '/' + attachment
  const object = Buffer.from('%PDF-1.4\n%%EOF\n')
  const { error: attachmentError } = await admin.from('attachments').insert({
    id: attachment, workspace_id: workspace, uploader_id: user, object_path: objectPath,
    file_name: 'test.pdf', mime_type: 'application/pdf', byte_size: object.length,
  })
  assert.ifError(attachmentError)
  const { error: uploadError } = await admin.storage.from('workspace-assets').upload(objectPath, object, { contentType: 'application/pdf' })
  assert.ifError(uploadError)
  const memberApi = createClient(api, publishable, { auth: { persistSession: false, autoRefreshToken: false } })
  const { error: anonymousReadError } = await memberApi.storage.from('workspace-assets').download(objectPath)
  assert(anonymousReadError, 'Anonymous download unexpectedly succeeded.')
  const { error: memberLoginError } = await memberApi.auth.signInWithPassword({ email: inviteEmail, password: initialPassword })
  assert.ifError(memberLoginError)
  const { data: download, error: downloadError } = await memberApi.storage.from('workspace-assets').download(objectPath)
  assert.ifError(downloadError)
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), object)

  const memberCookies = new Map(cookies)
  cookies.clear()
  for (const [key, value] of administratorCookies) cookies.set(key, value)
  expectRedirect(await submit('/team', {
    workspace, user: invitation.user.id, role: 'team_member', specialization: 'SEO Specialist', status: 'revoked',
  }), '/team?notice=saved')
  cookies.clear()
  for (const [key, value] of memberCookies) cookies.set(key, value)
  expectRedirect(await request('/settings'), '/login?notice=access')
  const { error: revokedDownloadError } = await memberApi.storage.from('workspace-assets').download(objectPath)
  assert(revokedDownloadError, 'Revoked member still has file access.')
  console.log('Passed local Auth flows, session cookie refresh, membership assignment and revocation, and private Storage downloads.')
} finally {
  child.kill()
}
