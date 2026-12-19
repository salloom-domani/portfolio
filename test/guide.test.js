import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { arrival, commands, guideCommand, heading } from '../public/guide.ts'
import { initialRoom, upgrade, validate } from '../public/model.ts'

test('the dock and landing mat send Jev home, without overriding saved interactions or later opt-outs', () => {
  const room = initialRoom()
  const dock = room.objects.find((o) => o.id === 'charging-dock')
  const mat = room.objects.find((o) => o.id === 'landing-mat')
  assert.equal(dock.action, 'home')
  assert.equal(mat.action, 'home')
  delete room.schemaVersion
  dock.action = 'none'
  mat.action = 'info'
  validate(upgrade(room))
  assert.equal(dock.action, 'home')
  assert.equal(mat.action, 'info')
  dock.action = 'none'
  assert.deepEqual(validate(upgrade(structuredClone(room))), room)
})

test('flight headings follow all eight screen-space directions, even on partial tiles', () => {
  const vectors = [
    [0, -40],
    [40, -40],
    [40, 0],
    [40, 40],
    [0, 40],
    [-40, 40],
    [-40, 0],
    [-40, -40],
  ]
  assert.deepEqual(
    vectors.map(([x, y]) => heading(x, y)),
    ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'],
  )
  assert.equal(heading(-0.2, -28), 'n')
  assert.equal(heading(9, 11), 'se')
  assert.equal(heading(-5, -0.01), 'w')
})

test('typed commands are exact requests rather than accidental station keyword matches', () => {
  for (const [command, label] of Object.entries(commands)) assert.equal(guideCommand(label), command)
  for (const request of ['Jev, go home!', 'HOME', 'Go back home', 'please return home', 'dock'])
    assert.equal(guideCommand(request), 'home')
  for (const request of ['where is his home?', 'Go to the lab', 'work', 'How does spin work?', ''])
    assert.equal(guideCommand(request), undefined)
})

test('station reactions and all referenced robot parts exist in the stock vector sheet', () => {
  assert.deepEqual(['bookshelf', 'workbench', 'paint-cabinet', 'lab-bench'].map(arrival), [
    'wave',
    'present',
    'cheer',
    'scan',
  ])
  const sheet = readFileSync(new URL('../public/art.svg', import.meta.url), 'utf8')
  for (const part of [
    'arm',
    'pin',
    'jet',
    'core',
    'shell',
    'helmet',
    'face',
    'visor',
    'profile',
    'ear',
    'pack',
    'rear',
    'exhaust',
  ]) {
    assert.equal(sheet.split(`id="jev-${part}"`).length, 2, part)
  }
})
