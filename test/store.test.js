import test from 'node:test'
import assert from 'node:assert/strict'
import { createStudioStore } from '../src/studio/store.ts'
import { initialRoom } from '../public/model.ts'

const snapshot = (room, selected) => ({ room: structuredClone(room), selected })

test('history restores editable snapshots and selection and drops redo after a new edit', () => {
  const state = createStudioStore().getState
  const room = initialRoom()
  state().load(room, 1)
  state().remember(snapshot(room, ['jev', 'plant']))
  room.title = 'Edit'
  state().sync(room)
  assert.equal(state().dirty, true)
  const previous = state().restore('undo', snapshot(room, ['plant']))
  state().sync(previous.room)
  assert.equal(state().dirty, false)
  assert.deepEqual(previous.selected, ['jev', 'plant'])
  const next = state().restore('redo', snapshot(previous.room, previous.selected))
  assert.equal(next.room.title, 'Edit')
  assert.deepEqual(next.selected, ['plant'])
  const branch = state().restore('undo', snapshot(next.room, next.selected))
  state().remember(snapshot(branch.room, branch.selected))
  branch.room.objects[0].hidden = true
  assert.equal(state().past.at(-1).room.objects[0].hidden, false)
  assert.deepEqual(state().future, [])
})

test('saving tracks the sent revision, not edits during the request, and failures allow retries', async () => {
  const state = createStudioStore().getState
  const room = initialRoom()
  state().load(room, 8)
  room.title = 'Sent'
  state().sync(room)
  const saving = state().save(room, async (revision) => ({ revision: revision + 1 }))
  assert.equal(state().busy, true)
  room.title = 'New edit'
  await saving
  state().sync(room)
  assert.equal(state().revision, 9)
  assert.equal(JSON.parse(state().saved).title, 'Sent')
  assert.equal(state().dirty, true)
  await assert.rejects(
    state().save(room, async () => {
      throw Error('Conflict')
    }),
    /Conflict/,
  )
  assert.equal(state().busy, false)
  assert.equal(state().revision, 9)
  assert.equal(state().dirty, true)
})
