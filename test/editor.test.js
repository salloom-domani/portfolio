import test from 'node:test'
import assert from 'node:assert/strict'
import { initialRoom, validate } from '../public/model.ts'
import { part } from '../public/drawing.ts'
import { DocumentSession } from '../src/studio/document.ts'
import { studio } from '../src/studio/store.ts'
import { ShapeSession, transformShapes } from '../src/studio/shapes/shapes.ts'
import { bounds } from '../src/studio/selection.ts'
import { moveItems } from '../src/studio/move.ts'

function openRoom() {
  const room = initialRoom()
  studio().load(room, 1)
  return new DocumentSession(room, () => {})
}

test('room commands duplicate internal links, restore selection and keep the guide on delete', () => {
  const doc = openRoom()
  const ids = ['shutter', 'mailbox']
  doc.select(ids)
  doc.duplicate()
  const copy = doc.picked.find((o) => o.art === 'mailbox')
  assert.notEqual(copy.id, 'mailbox')
  assert.equal(copy.target, doc.picked.find((o) => o.art === 'shutter').id)
  validate(doc.room)
  doc.restore('undo')
  assert.deepEqual(doc.selected, ids)
  assert.equal(studio().dirty, false)
  doc.restore('redo')
  doc.select([...doc.selected, 'jev'])
  doc.remove()
  assert.deepEqual(doc.room, initialRoom())
  validate(doc.room)
})

test('group moves clamp together and a collision rejects the entire edit without recording history', () => {
  const doc = openRoom()
  const before = doc.snapshot()
  doc.select(['plant', 'toolbox'])
  const original = doc.picked
  const shifted = moveItems(original, 100, 0)
  assert.equal(shifted[1].x - shifted[0].x, original[1].x - original[0].x)
  let error
  doc.notify = (text) => {
    error = text
  }
  doc.updatePicked(moveItems(original, 1, -3))
  assert.match(error, /overlaps/)
  assert.deepEqual(doc.room, before.room)
  assert.equal(studio().past.length, 0)
  doc.updatePicked(moveItems(original, 1, 0))
  assert.equal(studio().past.length, 1)
  doc.restore('undo')
  assert.deepEqual(doc.room, before.room)
})

test('shape history is detached until Apply; templates and placed copies never share shapes', async () => {
  const doc = openRoom()
  await doc.open()
  const shapes = new ShapeSession(doc.creator, {}, () => {})
  shapes.add('rect')
  shapes.add('ellipse')
  shapes.restore()
  assert.equal(shapes.parts.length, 1)
  assert.equal(doc.creator.initial.drawing.parts.length, 0)
  assert.equal(studio().past.length, 0)
  shapes.restore(true)
  doc.apply(shapes.output(doc.creator), true)
  assert.equal(studio().past.length, 1)
  const template = doc.room.designs[0]
  const first = doc.current
  doc.add({ art: 'drawing', props: template })
  assert.notEqual(doc.current.id, template.id)
  const firstColor = first.drawing.parts[0].fill
  doc.change(() => {
    doc.current.drawing.parts[0].fill = '#010203'
  })
  assert.equal(template.drawing.parts[0].fill, firstColor)
  assert.equal(first.drawing.parts[0].fill, firstColor)
  doc.restore('undo')
  assert.equal(doc.current.drawing.parts[0].fill, firstColor)
  validate(doc.room)
})

test('shape group rotation uses the original gesture and reorders a selection as a unit', () => {
  const parts = [0, 20, 40].map((x) => part('rect', { x, y: 0, w: 10, h: 10, name: String(x) }))
  const s = new ShapeSession({ initial: { drawing: { w: 100, h: 100, parts } } }, {}, () => {})
  s.select([0, 1])
  const g = { before: s.snapshot(), corner: 'turn', multi: bounds(s.picked), x: 15, y: -5, point: -1 }
  transformShapes(s, g, 20, 0, true, false)
  transformShapes(s, g, 25, 5, true, false)
  assert.deepEqual(
    s.picked.map((p) => [Math.round(p.x), p.y, p.angle]),
    [
      [10, -10, 90],
      [10, 10, 90],
    ],
  )
  s.record(g.before)
  s.reorder(1)
  assert.deepEqual(
    s.parts.map((p) => p.name),
    ['40', '0', '20'],
  )
  assert.deepEqual(s.indices, [1, 2])
  s.restore()
  s.restore()
  assert.deepEqual(s.parts, parts)
})
