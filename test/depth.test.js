import test from 'node:test'
import assert from 'node:assert/strict'
import { initialRoom, layer, upgrade, validate } from '../public/model.ts'
import { drawDepth, place } from '../public/render.ts'
import { foot } from '../public/navigation.ts'
import { cells } from '../public/grid.ts'

test('sort by ground contact, not top edge, sprite height or insertion order', () => {
  const tall = { ...layer('bookshelf', 'shelf'), y: 120, h: 240 }
  const short = { ...layer('plant', 'plant'), y: 260, h: 60 }
  assert.ok(drawDepth(tall) > drawDepth(short))
  const node = { dataset: { id: short.id }, style: {} }
  place(node, short)
  assert.ok(node.style.zIndex < drawDepth(tall))
  place(node, { ...short, y: 300 })
  assert.equal(node.style.zIndex, drawDepth(tall))
  place(node, { ...short, y: 340 })
  assert.ok(node.style.zIndex > drawDepth(tall))
  assert.ok(drawDepth({ ...short, w: 200, angle: 90 }) > drawDepth(tall))
})

test('walking and returning use the same feet as the idle guide, above all floor layers', () => {
  const guide = layer('jev', 'jev')
  const sofa = layer('sofa', 'sofa')
  const base = sofa.y + sofa.h
  assert.equal(drawDepth(guide), drawDepth(guide, foot(guide)[1]))
  assert.ok(drawDepth(guide, base - 1) < drawDepth(sofa))
  assert.ok(drawDepth(guide, base + 1) > drawDepth(sofa))
  const rug = layer('landing-mat', 'mat')
  const dock = layer('charging-dock', 'dock')
  assert.ok(drawDepth(rug) < drawDepth(dock))
  assert.ok(drawDepth(dock) < drawDepth(guide, 10))
  const wall = layer('wall-panels', 'wall')
  assert.ok(drawDepth(wall) < 0, 'wall sits behind the platform artwork at depth zero')
  assert.ok(drawDepth(wall) < drawDepth(layer('clock', 'clock')))
})

test('depth offset changes occlusion only and defaults to zero on saved rooms', () => {
  const room = initialRoom()
  for (const o of room.objects) delete o.sortOffset
  validate(upgrade(room))
  const sofa = room.objects.find((o) => o.art === 'sofa')
  const oldDepth = drawDepth(sofa),
    reserved = cells(sofa)
  assert.equal(sofa.sortOffset, 0)
  sofa.sortOffset = -20
  assert.equal(drawDepth(sofa), oldDepth - 20)
  assert.deepEqual(cells(sofa), reserved)
  sofa.sortOffset = Infinity
  assert.throws(() => validate(room), /sortOffset/)
})
