import { Buffer } from 'node:buffer'
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { initialRoom, upgrade, validate } from '../dist/engine/model.js'

export const headers = {
  'Cache-Control': 'no-store',
  'Content-Security-Policy':
    "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
}
const derive = promisify(scrypt)
const ttl = 8 * 60 * 60
const maxSize = 6 * 1024 * 1024
const privateFiles = new Set(['/admin/editor.js', '/admin/editor.css', '/admin/creator.css'])
const fail = (status, error) => Response.json({ error }, { status })

// One publication boundary for both SSR and the visitor API on both hosts.
function publishedRoom({ designs, ...room }) {
  if (room.platforms && !room.platforms.visible) room.platforms = { visible: false, drawing: null }
  room.objects = room.objects
    .filter((o) => !o.hidden)
    .map((o) => {
      const item = { ...o }
      if (!['info', 'visit'].includes(o.action)) item.info = ''
      if (!['info', 'visit', 'link'].includes(o.action)) item.url = item.keywords = item.question = ''
      if (o.action !== 'delegate') item.target = ''
      return item
    })
  return room
}

// A single Node process or a single named Durable Object owns this state.
// Revision check, commit and state swap must stay synchronous with no await.
export function createLab({ admin, saved, commit, auth }) {
  let state = saved ?? { revision: 0, published: initialRoom(), draft: initialRoom() }
  validate(upgrade(state.published))
  validate(upgrade(state.draft))
  const owner = admin && createHash('sha256').update(admin.hash).digest('hex')

  return async function handle({ method, path, headers, body, ip, origin, page, privateAsset }) {
    const secure = origin.startsWith('https:')
    const cookieName = secure ? '__Host-studio' : 'studio'
    const cookie = (id, age) =>
      `${cookieName}=${id}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${secure ? '; Secure' : ''}`
    const id = (headers.get('cookie') || '')
      .split(/;\s*/)
      .find((s) => s.startsWith(cookieName + '='))
      ?.split('=')[1]
    const key = id && /^[0-9a-f]{64}$/.test(id) ? 'session:' + id : null
    function authorized() {
      const session = owner && key && auth.get(key)
      return session?.until > Date.now() && session.value === owner
    }
    if (method === 'GET') {
      if (path === '/favicon.ico') return new Response(null, { status: 204 })
      if (path === '/') return page({ published: publishedRoom(state.published) })
      if (path === '/api/room') return Response.json(publishedRoom(state.published))
      if (path === '/admin' || path === '/admin/') return page({ authorized: authorized() })
      if (path.startsWith('/admin/') || path === '/api/draft') {
        if (!authorized()) return fail(401, 'Sign in required')
        if (privateFiles.has(path)) return privateAsset(path)
        if (path === '/api/draft') return Response.json({ room: state.draft, revision: state.revision })
      }
      return fail(404, 'Not found')
    }
    if (method !== 'POST') return fail(405, 'Method not allowed')
    if (
      (!secure && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) ||
      headers.get('origin') !== origin ||
      headers.get('content-type') !== 'application/json'
    )
      return fail(403, 'Invalid origin or content type')
    if (!authorized() && path !== '/api/login')
      return fail(401, 'Session expired. Sign in again in a separate tab and retry.')
    const importing = path === '/api/import'
    const limit = path === '/api/login' ? 1024 : importing ? 2 * maxSize + 1024 : maxSize
    const chunks = []
    let size = 0
    for await (const chunk of body ?? []) {
      size += chunk.byteLength
      if (size > limit) return fail(413, 'Request too large. Remove some images.')
      chunks.push(chunk)
    }
    let input
    try {
      input = JSON.parse(Buffer.concat(chunks).toString())
    } catch {
      return fail(400, 'Invalid JSON')
    }
    if (path === '/api/login') {
      if (!admin) return fail(503, 'Owner setup required.')
      auth.prune()
      const attemptKey = 'attempt:' + ip
      const entry = auth.get(attemptKey) ?? { value: 0, until: Date.now() + 60000 }
      if (entry.value >= 6) return fail(429, 'Too many attempts. Try again in a minute.')
      auth.set(attemptKey, { value: entry.value + 1, until: entry.until })
      const password = input?.password
      if (
        typeof password !== 'string' ||
        !timingSafeEqual(await derive(password, admin.salt, 64), Buffer.from(admin.hash, 'hex'))
      )
        return fail(401, 'Incorrect password')
      auth.delete(attemptKey)
      if (key) auth.delete(key)
      const token = randomBytes(32).toString('hex')
      auth.set('session:' + token, { value: owner, until: Date.now() + ttl * 1000 })
      return Response.json({ ok: true }, { headers: { 'Set-Cookie': cookie(token, ttl) } })
    }
    if (!authorized()) return fail(401, 'Session expired')
    if (path === '/api/logout') {
      auth.delete(key)
      return Response.json({ ok: true }, { headers: { 'Set-Cookie': cookie('', 0) } })
    }
    if (!importing && !['/api/draft', '/api/publish'].includes(path)) return fail(404, 'Not found')
    if (importing && state.revision !== 0) return fail(409, 'Import is only available before the first save.')
    if (input?.revision !== state.revision)
      return fail(409, 'Draft changed in another tab. Reload before saving.')
    const publish = path === '/api/publish'
    const draft = importing ? input.draft : input.room
    const published = importing ? input.published : publish ? draft : state.published
    try {
      validate(draft)
      if (importing) {
        validate(published)
        if ([draft, published].some((room) => Buffer.byteLength(JSON.stringify(room)) > maxSize))
          return fail(413, 'Each room must fit within 6 MiB.')
      }
    } catch (e) {
      return fail(400, e.message)
    }
    const next = { revision: state.revision + 1, published, draft }
    commit(next, publish || importing)
    state = next
    return Response.json({ revision: next.revision })
  }
}
