import test from 'node:test'
import assert from 'node:assert/strict'
import {
  bounds,
  offsets,
  intersects,
  unlocked,
  togglePick,
  copyItems,
  readItems,
} from '../src/studio/selection.ts'
import { readPath } from '../public/drawing.ts'

test('additive picks preserve order and exclude hidden and locked items', () => {
  const ids = ['one', 'two']
  assert.deepEqual(togglePick(ids, 'one'), ['two'])
  assert.deepEqual(togglePick(ids, 'three'), ['one', 'two', 'three'])
  assert.deepEqual(ids, ['one', 'two'])
  assert.equal(unlocked({ locked: true }), false)
  assert.equal(unlocked({ hidden: true }), false)
  assert.equal(unlocked({}), true)
})

test('marquee and alignment use rotated extents, distribution respects item widths', () => {
  const first = { x: 5, y: 0, w: 10, h: 20, angle: 90 }
  const items = [first, { x: 90, y: 0, w: 10, h: 20 }, { x: 30, y: 0, w: 20, h: 20 }]
  assert.deepEqual(bounds(items), { x: 0, y: 0, w: 100, h: 20, angle: 0 })
  assert.equal(intersects({ x: 1, y: 6, w: 1, h: 2 }, first), true)
  assert.equal(intersects({ x: 8, y: 0, w: 1, h: 2 }, first), false)
  assert.deepEqual(offsets(items, 'x', 0.5), [40, -45, 10])
  assert.deepEqual(offsets(items, 'x', null), [0, 0, 15])
  assert.equal(first.x, 5)
})

test('internal clipboard isolates shapes and objects without exposing draft data', () => {
  const content = new Map()
  const event = {
    preventDefault() {},
    clipboardData: { setData: (k, v) => content.set(k, v), getData: (k) => content.get(k) },
  }
  const items = [{ text: 'my draft' }]
  assert.equal(copyItems(event, 'objects', items), true)
  assert.equal(content.get('text/plain').includes('my draft'), false)
  items[0].text = 'edited'
  assert.equal(readItems(event, 'shapes'), null)
  readItems(event, 'objects')[0].text = 'another edit'
  assert.deepEqual(readItems(event, 'objects'), [{ text: 'my draft' }])
  content.set('text/plain', '<svg/>')
  assert.equal(readItems(event, 'objects'), null)
})

test('compact arc flags in pasted SVG paths remain editable', () => {
  assert.deepEqual(readPath('M1 2a3 4 0 0112 4'), [
    ['M', 1, 2],
    ['A', 3, 4, 0, 0, 1, 13, 6],
  ])
  assert.deepEqual(readPath('M1 2A3 4 0 10-12.5 4'), [
    ['M', 1, 2],
    ['A', 3, 4, 0, 1, 0, -12.5, 4],
  ])
  assert.equal(readPath('M0 0 A1 1 0 0212 4'), null)
})
