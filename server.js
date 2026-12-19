import { createServer } from 'node:http'
import { readFileSync, mkdirSync, writeFileSync, renameSync, existsSync } from 'node:fs'
import { extname, resolve } from 'node:path'
import { gzipSync } from 'node:zlib'
import { handler as renderPage } from './dist/server/entry.mjs'
import { createLab, headers } from './server/application.js'
import { assets } from './server/assets.js'

const dir = resolve(process.env.DATA_DIR || '.data')
mkdirSync(dir, { recursive: true, mode: 0o700 })
const file = (name) => resolve(dir, name + '.json')
const read = (name) => (existsSync(file(name)) ? JSON.parse(readFileSync(file(name), 'utf8')) : null)
const admin = read('admin')
const port = Number(process.env.PORT ?? 3000)
const origin = process.env.ORIGIN ? new URL(process.env.ORIGIN).origin : null
const auth = new Map()
auth.prune = () => {
  for (const [key, entry] of auth) if (entry.until <= Date.now()) auth.delete(key)
}
setInterval(auth.prune, 60000).unref()
const handle = createLab({
  admin,
  auth,
  saved: read('room'),
  commit(next) {
    writeFileSync(file('room-new'), JSON.stringify(next), { mode: 0o600, flush: true })
    renameSync(file('room-new'), file('room'))
  },
})
const types = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
}
const sprites = readFileSync(new URL('./public/art.svg', import.meta.url))
const packedSprites = gzipSync(sprites, { level: 9 })

async function serve(req, res) {
  for (const [name, value] of Object.entries(headers)) res.setHeader(name, value)
  const path = req.url.split('?')[0]
  function asset(file) {
    const body = readFileSync(new URL(file, import.meta.url))
    res.writeHead(200, { 'Content-Type': types[extname(file)] })
    res.end(body)
  }
  if (req.method === 'GET') {
    if (path === '/art.svg') {
      const gzip = req.headers['accept-encoding']
        ?.split(',')
        .some((value) => value.trim().toLowerCase() === 'gzip')
      res.setHeader('Vary', 'Accept-Encoding')
      res.setHeader('Content-Type', types['.svg'])
      if (gzip) res.setHeader('Content-Encoding', 'gzip')
      return res.end(gzip ? packedSprites : sprites)
    }
    if (assets.has(path)) return asset(assets.get(path))
  }
  const response = await handle({
    method: req.method,
    path,
    headers: new Headers(req.headers),
    body: req,
    ip: req.socket.remoteAddress,
    origin: origin ?? `http://${req.headers.host}`,
    async page(locals) {
      await renderPage(req, res, () => res.writeHead(404).end(), locals)
    },
    privateAsset: (path) => asset(path === '/admin/editor.js' ? './dist/studio/editor.js' : '.' + path),
  })
  if (response) {
    res.writeHead(response.status, Object.fromEntries(response.headers))
    res.end(new Uint8Array(await response.arrayBuffer()))
  }
}

const server = createServer((req, res) =>
  serve(req, res).catch((e) => {
    if (e.code !== 'ENOENT') console.error(e)
    res.writeHead(e.code === 'ENOENT' ? 404 : 500)
    res.end()
  }),
).listen(port, process.env.HOST || '127.0.0.1', () => {
  console.log(`Lab: ${origin || `http://localhost:${server.address().port}`} · Studio: /admin`)
  if (!admin) console.log('Admin disabled until npm run setup and restart.')
})
