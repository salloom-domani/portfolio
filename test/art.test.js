import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { catalog } from '../public/catalog.ts'
import { colors, showPlatforms } from '../public/render.ts'
import { themes } from '../public/themes.ts'
import { initialRoom, validate, shades, signs, WIDTH, HEIGHT } from '../public/model.ts'
import { clockToken, damascusTime, part, readPath } from '../public/drawing.ts'
import { cells } from '../public/grid.ts'
import { wallParts } from '../public/walls.ts'

const sheet = readFileSync(new URL('../public/art.svg', import.meta.url), 'utf8')

test('Studio and visitors extend only the visible stock wall and connected pipe', () => {
  const room = initialRoom()
  const { wall, pipe, raised, sides } = wallParts(room)
  assert.ok(raised && sides && wall && pipe)
  room.platforms = { visible: false, drawing: null }
  assert.equal(wallParts(room).raised, true)
  assert.equal(wallParts(room).sides, false)
  pipe.y = 40
  assert.equal(wallParts(room).pipe, undefined)
  pipe.y = 0
  pipe.hidden = true
  assert.equal(wallParts(room).pipe, undefined)
  wall.hidden = true
  assert.equal(wallParts(room).raised, false)
  wall.hidden = false
  wall.drawing = { w: wall.w, h: wall.h, parts: [part('rect')] }
  assert.equal(wallParts(room).raised, false)
})

test('the wall clock reads Damascus local time through midnight and across seasons', () => {
  assert.equal(signs.clock.text, clockToken)
  assert.equal(damascusTime(new Date('2026-01-02T20:59:59Z')), '23:59')
  assert.equal(damascusTime(new Date('2026-01-02T21:00:00Z')), '00:00')
  assert.equal(damascusTime(new Date('2026-07-26T04:05:00Z')), '07:05')
})

test('all stock symbols use editable primitives, paths and themed paints within creator limits', () => {
  const expected = new Set([...Object.keys(catalog), 'platforms', 'wall-cap'])
  const palettes = themes.map((_, theme) => colors({ theme }))
  for (const [, id, view, content] of sheet.matchAll(
    /<symbol id="([^"]+)" viewBox="([^"]+)"[^>]*>(.*?)<\/symbol>/gs,
  )) {
    assert.ok(expected.delete(id), id)
    const { w, h } = catalog[id] ?? { w: WIDTH, h: id === 'wall-cap' ? 80 : HEIGHT }
    assert.equal(view, `0 0 ${w} ${h}`, id)
    const nodes = [...content.matchAll(/<([\w-]+)\b/g)].map(([, tag]) => tag).filter((tag) => tag !== 'g')
    assert.ok(nodes.length > 0 && nodes.length <= 400, id)
    assert.ok(
      nodes.every((tag) => ['path', 'rect', 'circle', 'ellipse'].includes(tag)),
      id,
    )
    for (const [, d] of content.matchAll(/ d="([^"]+)"/g)) assert.ok(readPath(d), `${id}: ${d}`)
    const paints = new Set([...content.matchAll(/(?:fill|stroke)="var\(--(\w+)\)"/g)].map(([, key]) => key))
    if (signs[id]) paints.add(signs[id].color)
    if (id === 'whiteboard') paints.add('grM')
    if (catalog[id]) assert.deepEqual(new Set(shades(id)), paints, id)
    for (const paint of paints)
      for (const palette of palettes) assert.match(palette[paint], /^#[\da-f]{6}$/i, `${id}: ${paint}`)
  }
  assert.equal(expected.size, 0)
})

test('custom decks validate like artwork and the floor setting does not affect reservations or grid visibility', () => {
  const room = initialRoom()
  const blocks = room.objects.flatMap(cells)
  // The old Jev used an orange antenna. Its saved color override must still load.
  room.objects.find((o) => o.id === 'jev').colors.seM = '#012345'
  validate(room)
  assert.ok(showPlatforms(room))
  room.platforms = { visible: false, drawing: { w: WIDTH, h: HEIGHT, parts: [part('rect')] } }
  validate(room)
  assert.equal(showPlatforms(room), false)
  assert.equal(room.gridSize, 40)
  room.gridSize = 0
  room.platforms.visible = true
  validate(room)
  assert.ok(showPlatforms(room))
  assert.deepEqual(room.objects.flatMap(cells), blocks)
  room.platforms.drawing.w = 50
  assert.throws(() => validate(room), /drawing/)
  room.platforms.drawing.w = WIDTH
  room.platforms.drawing.parts[0].fill = 'url(https://example.org)'
  assert.throws(() => validate(room), /drawing/)
})
