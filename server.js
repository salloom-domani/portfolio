import { createServer } from 'node:http'
import { readFileSync, mkdirSync, writeFileSync, renameSync, existsSync } from 'node:fs'
import { extname, resolve } from 'node:path'
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { gzipSync } from 'node:zlib'
import { initialRoom, upgrade, validate } from './dist/engine/model.js'
import { handler as renderPage } from './dist/server/entry.mjs'

const dir = resolve(process.env.DATA_DIR || '.data')
mkdirSync(dir, { recursive: true, mode: 0o700 })
const file = (name) => resolve(dir, name + '.json')
const read = (name) => (existsSync(file(name)) ? JSON.parse(readFileSync(file(name), 'utf8')) : null)
const admin = read('admin')
let state = read('room') ?? { revision: 0, published: initialRoom(), draft: initialRoom() }
validate(upgrade(state.published))
validate(upgrade(state.draft))
const port = Number(process.env.PORT ?? 3000)
const origin = process.env.ORIGIN ? new URL(process.env.ORIGIN).origin : null
const secure = origin?.startsWith('https:')
const sessions = new Map(),
  attempts = new Map()
const ttl = 8 * 60 * 60
const maxSize = 6 * 1024 * 1024
const cookieName = secure ? '__Host-studio' : 'studio'
const cookie = (id, age) =>
  `${cookieName}=${id}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${secure ? '; Secure' : ''}`
const types = {
  '.js': 'text/javascript',
  '.html': 'text/html',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
}
// Compress the detailed vector sheet once, not on every page request.
const sprites = readFileSync(new URL('./public/art.svg', import.meta.url))
const packedSprites = gzipSync(sprites, { level: 9 })
const assets = new Set(['/room.css', '/guide.css', '/login.css', '/fonts/fonts.css'])
const engine = new Set([
  '/login.js',
  '/catalog.js',
  '/themes.js',
  '/model.js',
  '/grid.js',
  '/drawing.js',
  '/visitor.js',
  '/render.js',
  '/navigation.js',
  '/platforms.js',
  '/walls.js',
  '/guide.js',
])
const privateAssets = new Set(['/admin/editor.css', '/admin/creator.css'])
const prune = () => {
  for (const [id, expires] of sessions) if (expires <= Date.now()) sessions.delete(id)
  for (const [ip, entry] of attempts) if (entry.until <= Date.now()) attempts.delete(ip)
}
setInterval(prune, 60000).unref()

// Use one publication boundary for both server-rendered HTML and the interactive lab.
function publishedRoom() {
  const { designs, ...room } = state.published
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

async function handle(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  )
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'no-referrer')
  function json(status, data) {
    res.writeHead(status, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(data))
  }
  const fail = (status, error) => json(status, { error })
  const asset = (path) => {
    const body = readFileSync(new URL(path, import.meta.url))
    res.writeHead(200, { 'Content-Type': types[extname(path)] })
    res.end(body)
  }
  const path = req.url.split('?')[0]
  const id = (req.headers.cookie || '')
    .split(/;\s*/)
    .find((s) => s.startsWith(cookieName + '='))
    ?.split('=')[1]
  const authorized = sessions.get(id) > Date.now()
  if (req.method === 'GET') {
    if (path === '/favicon.ico') {
      res.writeHead(204)
      return res.end()
    }
    if (path === '/' || path === '/admin' || path === '/admin/') {
      const locals = path === '/' ? { published: publishedRoom() } : { authorized }
      return renderPage(req, res, () => fail(404, 'Not found'), locals)
    }
    if (path === '/art.svg') {
      const gzip = req.headers['accept-encoding']
        ?.split(',')
        .some((value) => value.trim().toLowerCase() === 'gzip')
      res.setHeader('Vary', 'Accept-Encoding')
      res.setHeader('Content-Type', types['.svg'])
      if (gzip) res.setHeader('Content-Encoding', 'gzip')
      return res.end(gzip ? packedSprites : sprites)
    }
    if (engine.has(path)) return asset('./dist/engine' + path)
    if (assets.has(path) || /^\/fonts\/\d{1,2}\.woff2$/.test(path)) return asset('./public' + path)
    if (path === '/api/room') return json(200, publishedRoom())
    if (!authorized && (path.startsWith('/admin/') || path === '/api/draft'))
      return fail(401, 'Sign in required')
    if (path === '/admin/editor.js') return asset('./dist/studio/editor.js')
    if (privateAssets.has(path)) return asset('.' + path)
    if (path === '/api/draft') return json(200, { room: state.draft, revision: state.revision })
    return fail(404, 'Not found')
  }
  if (req.method !== 'POST') return fail(405, 'Method not allowed')
  const allowed = origin ?? `http://${req.headers.host}`
  if (
    (!origin && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(allowed)) ||
    req.headers.origin !== allowed ||
    req.headers['content-type'] !== 'application/json'
  )
    return fail(403, 'Invalid origin or content type')
  if (!authorized && path !== '/api/login')
    return fail(401, 'Session expired. Sign in again in a separate tab and retry.')
  let body = '',
    size = 0
  req.setEncoding('utf8')
  for await (const chunk of req) {
    size += Buffer.byteLength(chunk)
    if (size > (path === '/api/login' ? 1024 : maxSize))
      return fail(413, 'Request too large. Remove some images.')
    body += chunk
  }
  let input
  try {
    input = JSON.parse(body)
  } catch {
    return fail(400, 'Invalid JSON')
  }
  if (path === '/api/login') {
    if (!admin) return fail(503, 'Owner setup required. Run npm run setup on the server and restart.')
    prune()
    const ip = req.socket.remoteAddress
    const entry = attempts.get(ip) ?? { count: 0, until: Date.now() + 60000 }
    attempts.set(ip, entry)
    if (++entry.count > 6) return fail(429, 'Too many attempts. Try again in a minute.')
    const password = input?.password
    if (
      typeof password !== 'string' ||
      !timingSafeEqual(await promisify(scrypt)(password, admin.salt, 64), Buffer.from(admin.hash, 'hex'))
    )
      return fail(401, 'Incorrect password')
    attempts.delete(ip)
    sessions.delete(id)
    const token = randomBytes(32).toString('hex')
    sessions.set(token, Date.now() + ttl * 1000)
    res.setHeader('Set-Cookie', cookie(token, ttl))
    return json(200, { ok: true })
  }
  if (!sessions.get(id) || sessions.get(id) <= Date.now()) return fail(401, 'Session expired')
  if (path === '/api/logout') {
    sessions.delete(id)
    res.setHeader('Set-Cookie', cookie('', 0))
    return json(200, { ok: true })
  }
  if (!['/api/draft', '/api/publish'].includes(path)) return fail(404, 'Not found')
  if (input?.revision !== state.revision)
    return fail(409, 'Draft changed in another tab. Reload before saving.')
  try {
    validate(input.room)
  } catch (e) {
    return fail(400, e.message)
  }
  const next = {
    revision: state.revision + 1,
    published: path === '/api/publish' ? input.room : state.published,
    draft: input.room,
  }
  writeFileSync(file('room-new'), JSON.stringify(next), { mode: 0o600, flush: true })
  renameSync(file('room-new'), file('room'))
  state = next
  json(200, { revision: next.revision })
}

const server = createServer((req, res) =>
  handle(req, res).catch((e) => {
    if (e.code !== 'ENOENT') console.error(e)
    res.writeHead(e.code === 'ENOENT' ? 404 : 500)
    res.end()
  }),
).listen(port, process.env.HOST || '127.0.0.1', () => {
  console.log(`Lab: ${origin || `http://localhost:${server.address().port}`} · Studio: /admin`)
  if (!admin) console.log('Admin disabled until npm run setup and restart.')
})
