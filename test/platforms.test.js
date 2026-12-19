import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { initialRoom, layer, validate } from '../public/model.ts'
import { floorPlan } from '../public/platforms.ts'
import { foot, route } from '../public/navigation.ts'
import { part } from '../public/drawing.ts'

const sheet = readFileSync(new URL('../public/art.svg', import.meta.url), 'utf8')
// Compare the actual vector tread locations with the route, not just the
// pathfinder's own list of permitted crossings.
const treads = [
  ...sheet.matchAll(
    /<g data-name="([^"]+) stairs" transform="translate\((\d+) (\d+)\)">[\s\S]*?stairs top">\s*<rect x="0" y="0" width="(\d+)" height="(\d+)"/g,
  ),
].map(([, name, x, y, w, h]) => ({ name, x: +x, y: +y, w: +w, h: +h }))
function crossings(path) {
  const result = []
  for (let i = 1; i < path.length; i++) {
    const [x, y] = path[i - 1],
      [u, v] = path[i]
    for (const t of treads) {
      const cx = t.x + t.w / 2,
        cy = t.y + t.h / 2
      // Half-open segments count a waypoint exactly on the tread center once.
      if (
        t.w > t.h
          ? x === u && x >= t.x && x <= t.x + t.w && y < cy !== v < cy
          : y === v && y >= t.y && y <= t.y + t.h && x < cx !== u < cx
      )
        result.push(t.name)
    }
  }
  return result
}

test('Jev walks over the visible outer treads to each deck and back, without ledge shortcuts', () => {
  const room = initialRoom(),
    guide = room.objects.find((o) => o.id === 'jev'),
    home = foot(guide)
  const plan = floorPlan(room)
  assert.equal(treads.length, 7)
  for (const [id, side, deck] of [
    ['bookshelf', 'west', 'Computing'],
    ['shutter', 'west', 'Computing'],
    ['paint-cabinet', 'west', 'Studio'],
    ['workbench', 'east', 'Assembly'],
    ['lab-bench', 'east', 'Chemistry'],
    ['3d-printer', 'east', 'Fabrication'],
    ['server-rack', 'east', 'Fabrication'],
  ]) {
    const station = room.objects.find((o) => o.id === id)
    const out = [home, ...route(room, home, station)]
    const back = [out.at(-1), ...route(room, out.at(-1), guide, true)]
    const stairs = ['Landing ' + side, deck]
    assert.deepEqual(crossings(out), stairs, id)
    assert.deepEqual(crossings(back), stairs.reverse(), id)
    assert.deepEqual(back.at(-1), home)
    for (const path of [out, back]) {
      const changes = path.slice(1).filter((p, i) => plan.level(path[i]) !== plan.level(p))
      assert.equal(changes.length, 2, id)
      assert.ok(path.every((p) => !plan.wall(p)))
    }
  }
})

test('Jev stops in front of the bookshelf, clear of its curved cutout and caption', () => {
  const room = initialRoom()
  const shelf = room.objects.find((o) => o.art === 'bookshelf')
  const guide = room.objects.find((o) => o.id === 'jev')
  const [, y] = route(room, foot(guide), shelf).at(-1)
  assert.ok(y > shelf.y + shelf.h)
  assert.ok(y - guide.h * 0.85 > shelf.y + shelf.h + shelf.labelY + shelf.labelSize * 1.25)
})

test('a blocked stair cannot be bypassed along the platform edge; hiding platforms restores flat routes', () => {
  const room = initialRoom(),
    guide = room.objects.find((o) => o.id === 'jev'),
    lab = room.objects.find((o) => o.id === 'lab-bench')
  const plan = floorPlan(room)
  room.objects.push({ ...layer('box', 'barrier'), x: 1000, y: 240, w: 120, h: 40 })
  validate(room)
  const routeToLab = () => route(room, foot(guide), lab)
  assert.ok(routeToLab().every((p) => plan.level(p) !== plan.level([1060, 220])))
  room.platforms = { visible: false, drawing: null }
  assert.equal(floorPlan(room), null)
  assert.equal(plan.level(routeToLab().at(-1)), plan.level([1060, 220]))
})

test('edited stair tops change the crossing in the floor editor, and hidden ones close it', () => {
  const room = initialRoom(),
    guide = room.objects.find((o) => o.id === 'jev'),
    lab = room.objects.find((o) => o.id === 'lab-bench')
  const face = part('path', {
    name: 'Chemistry surface · Path',
    x: 875,
    y: 144,
    w: 377,
    h: 103,
    box: [875, 144, 377, 103],
    path: 'M875 144H1252V227L1231 247H896L875 227Z',
  })
  const step = part('rect', { name: 'Chemistry stairs top · Rectangle', x: 930, y: 265, w: 70, h: 13 })
  room.platforms = { visible: true, drawing: { w: 1440, h: 760, parts: [face, step] } }
  validate(room)
  const path = () => route(room, foot(guide), lab)
  assert.ok(path().some(([x, y]) => x === 980 && y === 220))
  step.hidden = true
  const plan = floorPlan(room)
  assert.ok(path().every((p) => plan.level(p) === -1))
})
