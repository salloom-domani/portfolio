import { createStore } from 'zustand/vanilla'
import { produce } from 'immer'
import type { Room } from '../../public/types.ts'

// The canvas owns the live, mutable scene during a pointer gesture. Only
// detached snapshots cross into immutable history, once per committed edit.
export const store = createStudioStore()
export const studio = store.getState
export type Snapshot = { room: Room; selected: string[] }
type Direction = 'undo' | 'redo'
interface StudioState {
  past: Snapshot[]
  future: Snapshot[]
  revision: number | null
  saved: string
  subtitle: string
  dirty: boolean
  busy: boolean
  load: (room: Room, revision: number) => void
  sync: (room: Room) => void
  remember: (before: Snapshot) => void
  restore: (direction: Direction, current: Snapshot) => Snapshot | undefined
  save: (room: Room, send: (revision: number) => Promise<{ revision: number }>) => Promise<void>
}

export function createStudioStore() {
  return createStore<StudioState>((set, get) => ({
    past: [],
    future: [],
    revision: null,
    saved: '',
    subtitle: '',
    dirty: false,
    busy: false,
    load(room, revision) {
      set({
        revision,
        saved: JSON.stringify(room),
        subtitle: room.subtitle,
        dirty: false,
        past: [],
        future: [],
      })
    },
    sync(room) {
      set({ subtitle: room.subtitle, dirty: get().saved !== JSON.stringify(room) })
    },
    remember(before) {
      set(
        produce<StudioState>((state) => {
          state.past.push(before)
          if (state.past.length > 60) state.past.shift()
          state.future = []
        }),
      )
    },
    restore(direction, current) {
      const from = direction === 'undo' ? 'past' : 'future'
      const to = direction === 'undo' ? 'future' : 'past'
      const next = get()[from].at(-1)
      if (!next) return
      set(
        produce<StudioState>((state) => {
          state[from].pop()
          state[to].push(current)
        }),
      )
      return structuredClone(next)
    },
    async save(room, send) {
      const { revision, busy } = get()
      if (revision === null || busy) throw Error('A draft is not ready to save.')
      // Record what was actually sent, not any edits made while awaiting the server.
      const sent = JSON.stringify(room)
      set({ busy: true })
      try {
        const result = await send(revision)
        set({ revision: result.revision, saved: sent })
      } finally {
        set({ busy: false })
      }
    },
  }))
}
