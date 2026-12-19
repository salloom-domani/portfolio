import test from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { spawn, execFileSync } from 'node:child_process'
import { initialRoom, validate, WIDTH, HEIGHT } from '../public/model.ts'
import { part } from '../public/drawing.ts'
import { answer, foot, route } from '../public/navigation.ts'

test('the default stations answer commands and the guide can return home', () => {
  const room = validate(initialRoom())
  const guide = room.objects.find((o) => o.id === 'jev')
  for (const [query, id] of [
    ['Go to the lab', 'lab-bench'],
    ['Go to contact', 'shutter'],
    ['Go to the easel', 'paint-cabinet'],
    ['What has Salloom built?', 'workbench'],
    ['Who is Salloom?', 'bookshelf'],
  ]) {
    const o = answer(room.objects, query)
    assert.equal(o.id, id)
    const end = route(room, foot(guide), o).at(-1)
    assert.ok(Math.hypot(end[0] - o.x - o.w / 2, end[1] - o.y - o.h / 2) < 180)
    assert.deepEqual(route(room, end, guide, true).at(-1), foot(guide))
  }
  assert.equal(answer(room.objects, 'Favorite star sign?'), null)
})

test('moving, rotating and hiding obstacles changes navigation', () => {
  const room = initialRoom()
  room.objects = room.objects.filter((o) => ['jev', 'sofa', 'plant'].includes(o.id))
  const sofa = room.objects.find((o) => o.id === 'sofa'),
    plant = room.objects.find((o) => o.id === 'plant')
  const from = [490, 410]
  Object.assign(sofa, { x: 620, y: 340, w: 120, h: 140, angle: 90 })
  Object.assign(plant, { x: 900, y: 370 })
  assert.ok(route(room, from, plant).every(([x, y]) => x < 610 || x > 750 || y < 350 || y > 470))
  sofa.hidden = true
  assert.ok(route(room, from, plant).some(([x, y]) => x > 610 && x < 750 && y >= 350 && y <= 470))
})

test('invalid room fields, scripts, duplicate IDs and invalid URLs are rejected', () => {
  for (const patch of [
    { id: 'jev' },
    { x: -1 },
    { colors: { bad: 'red' } },
    { action: 'script' },
    { url: 'javascript:alert(1)' },
    { art: '../admin' },
    { image: 'data:text/html,test' },
    { angle: Infinity },
  ]) {
    const room = initialRoom()
    Object.assign(room.objects[0], patch)
    assert.throws(() => validate(room))
  }
})

const cloudflare = process.env.TEST_CLOUDFLARE === '1'
if (cloudflare) {
  test('cf Build Output preserves the existing SQLite class and references the owner secret', () => {
    const config = JSON.parse(
      readFileSync('.cloudflare/output/v1/workers/default/worker.config.json', 'utf8'),
    )
    assert.equal(config.name, 'jev-lab-studio')
    assert.equal(config.previewUrls, false)
    assert.deepEqual(config.exports.Lab, { type: 'durable-object', storage: 'sqlite' })
    assert.deepEqual(config.env.LAB_ADMIN, { type: 'secret' })
    assert.equal(config.env.ASSETS.type, 'assets')
  })
}

test('admin authentication, draft isolation, publishing, persistence, logout', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'studio-test-'))
  const env = { ...process.env, PORT: '0', HOST: '127.0.0.1', ORIGIN: '', DATA_DIR: dir }
  let server, base, preview
  async function start() {
    if (cloudflare) {
      // Preview the same Build Output that cf deploy consumes, isolated from
      // the developer's local .dev.vars and persistent Durable Object state.
      const { default: createPreview } = await import('@astrojs/cloudflare/entrypoints/preview')
      const root = pathToFileURL(dir + '/')
      const output = join(dir, '.cloudflare/output')
      if (!existsSync(output)) cpSync('.cloudflare/output', output, { recursive: true })
      const file = join(dir, 'admin.json')
      writeFileSync(
        join(dir, '.dev.vars'),
        `LAB_ADMIN='${existsSync(file) ? readFileSync(file, 'utf8') : ''}'`,
      )
      preview = await createPreview({
        root,
        base: '/',
        server: new URL('.cloudflare/output/', root),
        host: '127.0.0.1',
        port: 0,
        logger: { info() {}, error: console.error },
      })
      base = `http://127.0.0.1:${preview.server.address().port}`
      return
    }
    server = spawn(process.execPath, ['server.js'], { env, stdio: ['ignore', 'pipe', 'inherit'] })
    const [line] = await once(server.stdout, 'data')
    base = `http://127.0.0.1:${line.toString().match(/localhost:(\d+)/)[1]}`
  }
  async function stop() {
    if (preview) {
      await preview.stop()
      preview = undefined
    }
    if (server && server.exitCode === null && !server.killed) {
      server.kill()
      await once(server, 'exit')
    }
  }
  t.after(async () => {
    await stop()
    rmSync(dir, { recursive: true, force: true })
  })
  const get = (url, cookie = '') => fetch(base + url, { headers: { cookie } })
  const post = (url, data, cookie = '', origin = base) =>
    fetch(base + '/api/' + url, {
      method: 'POST',
      headers: { cookie, origin, 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    })
  await start()
  assert.equal((await post('login', { password: '' })).status, 503)
  await stop()
  const password = execFileSync(process.execPath, ['setup.js'], { env }).toString().split('\n')[1]
  await start()
  const home = await get('/')
  assert.equal(home.status, 200)
  const html = await home.text()
  assert.match(html, /<h1>salloom · His lab<\/h1>/)
  assert.match(html, /Software engineer who figures things out fast/)
  assert.doesNotMatch(html, /\/admin\/|\/editor\.js|react-dom/i)
  const login = await (await get('/admin')).text()
  assert.match(login, /id="password"/)
  assert.doesNotMatch(login, /id="studio"|\/admin\/editor/)
  assert.equal((await get('/dist/studio/editor.js')).status, 404)
  assert.equal((await get('/src/studio/Editor.tsx')).status, 404)
  for (const asset of [
    'catalog',
    'themes',
    'render',
    'grid',
    'navigation',
    'platforms',
    'walls',
    'guide',
    'drawing',
    'visitor',
    'model',
  ]) {
    const response = await get(`/${asset}.js`)
    assert.equal(response.status, 200)
    assert.doesNotMatch(await response.text(), /from ['"][^'"]+\.ts['"]|react-dom|\/admin\//)
  }
  assert.equal((await get('/guide.css')).status, 200)
  const privateFiles = ['editor.js', 'editor.css', 'creator.css']
  for (const asset of privateFiles) assert.equal((await get('/admin/' + asset)).status, 401)
  assert.equal((await get('/api/draft')).status, 401)
  assert.equal((await get('/.data/admin.json')).status, 404)
  for (const action of ['draft', 'publish', 'import']) assert.equal((await post(action, {})).status, 401)
  assert.equal((await post('login', { password: 'incorrect' })).status, 401)
  const result = await post('login', { password })
  const header = result.headers.get('set-cookie')
  assert.match(header, /HttpOnly; SameSite=Strict/)
  const cookie = header.split(';')[0]
  const studio = await get('/admin/', cookie)
  assert.equal(studio.headers.get('cache-control'), 'no-store')
  assert.match(studio.headers.get('content-security-policy'), /default-src 'self'/)
  const shell = await studio.text()
  assert.match(shell, /id="studio"/)
  assert.match(shell, /src="\/admin\/editor\.js"/)
  for (const asset of privateFiles) {
    const response = await get('/admin/' + asset, cookie)
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    if (asset === 'editor.js') assert.match(await response.text(), /studioToolbar/)
  }
  assert.equal((await get('/admin/creator.js', cookie)).status, 404)
  assert.equal((await get('/src/studio/Editor.tsx', cookie)).status, 404)
  const backup = { revision: 0, draft: initialRoom(), published: initialRoom() }
  backup.draft.title = 'Imported private draft'
  backup.published.title = 'Imported public room'
  // Cross two storage chunk boundaries, including multi-byte UTF-8 characters.
  for (let i = 0; i < 3; i++) {
    backup.draft.objects.push({
      ...backup.draft.objects.find((o) => o.id === 'jev-poster'),
      art: 'image',
      id: `photo-${i}`,
      hidden: true,
      colors: {},
      drawing: null,
      image: 'data:image/webp;base64,UklGR' + 'a'.repeat(800000),
      name: 'صورة',
    })
  }
  assert.equal((await post('import', { ...backup, published: {} }, cookie)).status, 400)
  assert.equal((await post('import', backup, cookie)).status, 200)
  assert.equal((await post('import', { ...backup, revision: 1 }, cookie)).status, 409)
  if (cloudflare) {
    await stop()
    await start()
  }
  assert.equal((await (await get('/api/room')).json()).title, 'Imported public room')
  const initial = await (await get('/api/draft', cookie)).json()
  assert.deepEqual(initial.room, backup.draft)
  initial.room.objects.splice(-3)
  const overlapping = structuredClone(initial)
  overlapping.room.objects.push({
    ...overlapping.room.objects.find((o) => o.art === 'charging-dock'),
    id: 'second-dock',
  })
  assert.equal((await post('publish', overlapping, cookie)).status, 400)
  initial.room.title = 'Draft only'
  initial.room.platforms = {
    visible: false,
    drawing: { w: WIDTH, h: HEIGHT, parts: [part('text', { text: 'Private floor' })] },
  }
  initial.room.objects[0].hidden = true
  initial.room.objects[0].name = 'Private layer'
  initial.room.objects[0].action = 'info'
  initial.room.objects[0].info = 'Never publish this station'
  initial.room.objects.find((o) => o.id === 'bookshelf').info = 'Published <b>station</b>'
  assert.equal((await post('publish', initial, cookie, 'https://other.invalid')).status, 403)
  assert.equal((await post('draft', { ...initial, room: {} }, cookie)).status, 400)
  assert.equal((await post('draft', initial, cookie)).status, 200)
  assert.equal((await post('publish', initial, cookie)).status, 409)
  assert.doesNotMatch(await (await get('/api/room')).text(), /Draft only/)
  assert.doesNotMatch(await (await get('/', cookie)).text(), /Draft only|Never publish this station/)
  const draft = await (await get('/api/draft', cookie)).json()
  assert.equal(draft.room.title, 'Draft only')
  assert.equal(draft.room.platforms.drawing.parts[0].text, 'Private floor')
  assert.equal((await post('publish', draft, cookie)).status, 200)
  const published = await (await get('/')).text()
  assert.match(published, /<title>Draft only · His lab<\/title>/)
  assert.match(published, /Published &lt;b&gt;station&lt;\/b&gt;/)
  assert.doesNotMatch(published, /Never publish this station/)
  assert.equal((await post('logout', {}, cookie)).status, 200)
  assert.equal((await get('/admin/editor.js', cookie)).status, 401)
  assert.equal((await get('/api/draft', cookie)).status, 401)
  await stop()
  await start()
  const live = await (await get('/api/room')).json()
  assert.equal(live.title, 'Draft only')
  assert.equal('designs' in live, false)
  assert.deepEqual(live.platforms, { visible: false, drawing: null })
  assert.doesNotMatch(JSON.stringify(live), /Private layer|Private floor/)
})
