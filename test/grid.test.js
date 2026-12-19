import test from 'node:test'
import assert from 'node:assert/strict'
import { initialRoom, layer, upgrade, validate } from '../public/model.ts'
import {
  cells,
  checkLayout,
  conflict,
  footprint,
  setCell,
  snapToGrid,
  vacant,
  COLS,
  ROWS,
  TILE,
} from '../public/grid.ts'
import { part, readPath, validDrawing } from '../public/drawing.ts'
import { foot, route } from '../public/navigation.ts'

function tile(id, col, row, plane = 'object') {
  return setCell({ ...layer('box', id), w: 40, h: 40, plane, solid: plane === 'object' }, col, row)
}

test('placement snaps the bottom of a tall object, not its decorative overhang', () => {
  const shelf = layer('bookshelf', 'shelf')
  setCell(shelf, 4, 10)
  assert.deepEqual(footprint(shelf), { col: 4, row: 10, cols: 5, rows: 3 })
  assert.equal(shelf.y + shelf.h, 13 * TILE)
  assert.equal(shelf.x + shelf.w / 2, 6.5 * TILE)
  assert.equal(conflict(tile('leg', 4, 12), [shelf]), shelf)
  assert.equal(conflict(tile('under', 7, 12), [shelf]), null)
  assert.equal(conflict(tile('a', 4, 9), [shelf]), null)
  assert.equal(conflict(tile('b', 4, 10), [shelf]), shelf)
  assert.deepEqual(snapToGrid({ ...shelf, x: shelf.x + 8, y: shelf.y + 5 }), shelf)
  const edge = setCell(tile('one', 0, 0), 99, 99)
  assert.deepEqual(cells(edge), [COLS * ROWS - 1])
})

test('service pipe stands on a single solid tile, blocking placement and guide routes', () => {
  const room = initialRoom()
  const pipe = room.objects.find((o) => o.art === 'service-pipe')
  assert.equal(pipe.solid, true)
  assert.deepEqual(cells(pipe), [4 * COLS + 20])
  // Stay on the same level; column 22 is the raised chemistry deck.
  const target = tile('destination', 21, 4, 'floor')
  const start = [18.5 * TILE, 4.5 * TILE]
  const crossesBase = () => route(room, start, target).some(([x, y]) => x === 20.5 * TILE && y === 4.5 * TILE)
  assert.equal(crossesBase(), false)
  const chair = tile('chair', 20, 4)
  assert.equal(conflict(chair, room.objects), pipe)
  setCell(pipe, 20, 7)
  assert.equal(conflict(chair, room.objects), null)
  assert.equal(crossesBase(), true)
})

test('existing stock walls acquire one pipe without displacing furniture or reviving deleted pipes', () => {
  const legacy = initialRoom()
  legacy.objects = legacy.objects.filter((o) => o.art !== 'service-pipe')
  legacy.objects.find((o) => o.art === 'wall-panels').h = 160
  const full = structuredClone(legacy)
  full.objects.push(tile('occupied', 20, 4))
  validate(upgrade(full))
  assert.equal(
    full.objects.some((o) => o.art === 'service-pipe'),
    false,
  )
  const room = validate(upgrade(legacy))
  assert.equal(room.objects.filter((o) => o.art === 'service-pipe').length, 1)
  room.objects = room.objects.filter((o) => o.art !== 'service-pipe')
  assert.deepEqual(upgrade(structuredClone(room)), room)
})

test('floor pieces, coverings and furniture stack across planes but reserve within each', () => {
  const floor = tile('wire', 3, 6, 'floor'),
    rug = tile('mat', 3, 6, 'base'),
    chair = tile('chair', 3, 6)
  assert.doesNotThrow(() => checkLayout([floor, rug, chair]))
  for (const item of [floor, rug, chair]) {
    const duplicate = { ...item, id: 'copy' }
    assert.throws(() => checkLayout([item, duplicate]), /overlaps/)
    const placed = vacant(duplicate, [item])
    assert.notDeepEqual(cells(placed), cells(item))
    assert.equal(conflict(placed, [item]), null)
    assert.equal(conflict(duplicate, [{ ...item, hidden: true }]), null)
  }
  assert.equal(vacant(tile('a', 0, 0), [{ ...chair, span: COLS, depth: ROWS }]), undefined)
})

test('a cutout can be occupied, while neighbouring squares block placement and walking', () => {
  const corner = { ...tile('corner', 0, 0), span: 2, depth: 2, cutouts: [3] }
  setCell(corner, 12, 10)
  assert.equal(conflict(tile('hole', 13, 11), [corner]), null)
  assert.equal(conflict(tile('full', 12, 11), [corner]), corner)
  const guide = layer('jev', 'jev'),
    target = tile('target', 13, 11, 'floor')
  const room = { ...initialRoom(), objects: [guide, corner, target] }
  const path = route(validate(room), foot(guide), target)
  assert.deepEqual(path.at(-1), [13.5 * TILE, 11.5 * TILE])
  for (const [x, y] of path)
    assert(!cells(corner).includes(Math.floor(y / TILE) * COLS + Math.floor(x / TILE)))
  for (const wrong of [[4], [-1], [1, 1], [0, 1, 2, 3]]) {
    corner.cutouts = wrong
    assert.throws(() => validate(room), /footprint/)
  }
})

test('loading a pre-grid scene preserves art, coordinates and previous overlaps', () => {
  const old = initialRoom()
  delete old.designs
  old.objects.push({ ...old.objects.find((o) => o.art === 'plant'), id: 'second' })
  for (const o of old.objects)
    for (const key of ['drawing', 'depth', 'span', 'plane', 'cutouts']) delete o[key]
  const positions = old.objects.map((o) => [o.x, o.y, o.w, o.h])
  const migrated = validate(upgrade(old))
  assert.equal(migrated.objects.at(-1).plane, 'decor')
  assert.deepEqual(
    migrated.objects.map((o) => [o.x, o.y, o.w, o.h]),
    positions,
  )
  assert.deepEqual(upgrade(structuredClone(migrated)), migrated)
})

test('custom vector objects round-trip safely, with validated anchors and paints', () => {
  const drawing = {
    w: 120,
    h: 120,
    parts: ['rect', 'ellipse', 'polygon', 'text', 'line', 'path'].map((kind) => part(kind)),
  }
  const o = { ...layer('drawing', 'handmade'), drawing, w: 120, h: 120 }
  const room = { ...initialRoom(), objects: [layer('jev', 'jev'), o] }
  assert.deepEqual(validate(JSON.parse(JSON.stringify(room))), room)
  assert.deepEqual(readPath('M1 1h5v-2q3 0 2 4z'), [
    ['M', 1, 1],
    ['L', 6, 1],
    ['L', 6, -1],
    ['Q', 9, -1, 8, 3],
    ['Z'],
  ])
  for (const prop of [
    { kind: 'script' },
    { fill: 'url(https://example.org)' },
    { path: 'M 1 Q' },
    { path: 'M0 0 L1e900 0' },
    { onclick: 'bad' },
    { weight: -1 },
  ]) {
    const bad = { ...drawing, parts: [{ ...part('path'), ...prop }] }
    assert.equal(validDrawing(bad), false)
  }
})
