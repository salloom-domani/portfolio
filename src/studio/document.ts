import { layer, WIDTH, HEIGHT, upgrade, validate } from '../../public/model.ts'
import { api, drawDepth } from '../../public/render.ts'
import { checkLayout, conflict, snapToGrid, vacant } from '../../public/grid.ts'
import { duplicateItems } from './move.ts'
import { unlocked, extend, togglePick, type Modifiers } from './selection.ts'
import { toDrawing, importSymbol } from './shapes/import-art.ts'
import type { Art, Layer, Room, Template, Design } from '../../public/types.ts'
import { studio, type Snapshot } from './store.ts'

export const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

export const floor = (o?: Layer) => !!o && ['floor', 'base'].includes(o.plane)
export const removable = (o: Layer) => !o.locked && o.id !== 'jev'
export type Asset = { art: Art; props?: Partial<Layer> }
export type CreatorRequest = { source?: Layer; template?: Template; platforms?: boolean; initial: Design }
export function newLayer({ art, props }: Asset, at?: { x: number; y: number }): Layer {
  const id = crypto.randomUUID()
  const o = { ...layer(art, id), ...structuredClone(props), id }
  if (o.drawing) {
    const scale = Math.min(1, WIDTH / o.drawing.w, HEIGHT / o.drawing.h)
    o.w = Math.max(8, Math.round(o.drawing.w * scale))
    o.h = Math.max(8, Math.round(o.drawing.h * scale))
  }
  o.x = (at?.x ?? WIDTH / 2) - o.w / 2
  o.y = (at?.y ?? HEIGHT / 2) - o.h / 2
  return snapToGrid(o)
}
// All changes cross the same commit boundary. A drag keeps a detached
// snapshot until drop, so validation can roll the whole gesture back.
export class DocumentSession {
  room: Room
  redraw: () => void
  selected = ['jev']
  library = false
  floorFocus = false
  grid = true
  blocks = false
  preview = false
  importing = false
  fitVersion = 0
  asset?: Asset
  creator?: CreatorRequest
  confirmation?: { title: string; text: string; label: string; action: () => void }
  notice?: { text: string; error: boolean }
  timer?: number
  constructor(room: Room, redraw: () => void) {
    this.room = room
    this.redraw = redraw
  }
  get current() {
    return this.room.objects.find((o) => o.id === this.selected.at(-1))
  }
  get picked() {
    return this.room.objects.filter((o) => this.selected.includes(o.id))
  }
  get blocked() {
    return !!(this.creator || this.preview || this.confirmation || this.importing)
  }
  selectable = (o: Layer) => unlocked(o) && (!this.floorFocus || floor(o))
  notify = (text: string, error = true) => {
    this.notice = { text, error }
    this.redraw()
    window.clearTimeout(this.timer)
    this.timer = window.setTimeout(
      () => {
        this.notice = undefined
        this.redraw()
      },
      error ? 6000 : 2500,
    )
  }
  confirm(title: string, text: string, label: string, action: () => void) {
    this.confirmation = { title, text, label, action }
    this.redraw()
  }
  snapshot = (): Snapshot => ({ room: structuredClone(this.room), selected: [...this.selected] })
  restore = (direction: 'undo' | 'redo') => {
    const next = studio().restore(direction, this.snapshot())
    if (next) {
      this.room = next.room
      this.selected = next.selected
      this.sync()
    }
  }
  sync() {
    if (this.floorFocus && this.picked.some((o) => !floor(o))) this.floorFocus = false
    studio().sync(this.room)
    this.redraw()
  }
  change = (update: () => void, record = true) => {
    if (record) studio().remember(this.snapshot())
    update()
    this.sync()
  }
  select = (ids: string[]) => {
    this.selected = ids
    if (this.floorFocus && this.picked.some((o) => !floor(o))) this.floorFocus = false
    this.redraw()
  }
  choose = (id: string, event?: Modifiers) =>
    this.select(
      extend(event)
        ? togglePick(this.selected, id).filter((key: string) =>
            this.room.objects.some((o) => o.id === key && this.selectable(o)),
          )
        : [id],
    )
  isolate = () => {
    this.floorFocus = !this.floorFocus
    if (this.floorFocus && (this.selected.length !== 1 || !floor(this.current))) {
      const first = this.room.objects.find((o) => floor(o) && !o.hidden)
      this.selected = first ? [first.id] : []
    }
    this.redraw()
  }
  update = (o: Layer, candidate: Layer) => {
    const other = conflict(candidate, this.room.objects)
    if (other) {
      this.notify(`Those blocks are reserved by ${other.name}.`)
      return
    }
    this.change(() => Object.assign(o, candidate))
  }
  toggle = (o: Layer, key: 'locked' | 'hidden') => {
    if (this.selected.length > 1 && this.selected.includes(o.id)) this.select([o.id])
    this.update(o, { ...o, [key]: !o[key] })
  }
  updatePicked = (items: Layer[]) => {
    const changes = new Map(items.map((o) => [o.id, o]))
    const next = this.room.objects.map((o) => changes.get(o.id) ?? o)
    try {
      checkLayout(next)
    } catch (e) {
      return this.notify(message(e))
    }
    this.change(() => {
      this.room.objects = next
    })
  }
  paste = (items: Layer[]) => {
    if (items.length + this.room.objects.length > 150) return this.notify('Maximum 150 objects.')
    const copies: Layer[] | null = duplicateItems(items, this.room.objects)
    if (!copies) return this.notify('No room for this selection. Free some blocks first.')
    this.change(() => {
      this.room.objects.push(...copies)
      this.selected = copies.map((o) => o.id)
    })
  }
  duplicate = () => {
    if (this.selected.length) this.paste(this.picked)
  }
  disconnect = (id: string) => {
    const linked = this.room.objects.filter((o) => o.action === 'delegate' && o.target === id)
    for (const other of linked) Object.assign(other, { action: 'none', target: '' })
    if (linked.length)
      this.notify(`Unlinked ${linked.map((o) => o.name).join(', ')}. Undo to restore.`, false)
  }
  remove = () => {
    const doomed = this.picked.filter(removable)
    if (!doomed.length) return
    this.change(() => {
      this.room.objects = this.room.objects.filter((o) => !doomed.includes(o))
      for (const o of doomed) this.disconnect(o.id)
      this.selected = []
    })
  }
  neighbor(o: Layer, delta: number) {
    const a = this.room.objects
    for (let i = a.indexOf(o) + delta; a[i]; i += delta) if (drawDepth(a[i]) === drawDepth(o)) return a[i]
  }
  reorder(moving: Layer, to: Layer | undefined, above: boolean) {
    if (!to || moving.locked || moving === to || drawDepth(moving) !== drawDepth(to)) return
    this.change(() => {
      const a = this.room.objects
      a.splice(a.indexOf(moving), 1)
      a.splice(a.indexOf(to) + (above ? 1 : 0), 0, moving)
      this.selected = [moving.id]
    })
  }
  add = (asset: Asset, at?: { x: number; y: number }) => {
    if (this.room.objects.length >= 150) return this.notify('Maximum 150 objects.')
    const candidate = newLayer(asset, at),
      other = at && conflict(candidate, this.room.objects)
    if (other) return this.notify(`Those blocks are reserved by ${other.name}.`)
    const o = at ? candidate : vacant(candidate, this.room.objects)
    if (!o) return this.notify('No space available on this grid.')
    this.change(() => {
      this.library = false
      this.selected = [o.id]
      this.room.objects.push(o)
      if (!at) this.fitVersion++
    })
  }
  openPlatforms = async () => {
    try {
      const drawing = this.room.platforms?.drawing ?? (await importSymbol('platforms', WIDTH, HEIGHT))
      if (this.blocked) return
      this.creator = {
        platforms: true,
        initial: {
          name: 'Lab platforms',
          plane: 'decor',
          solid: false,
          span: 0,
          depth: 0,
          cutouts: [],
          drawing,
        },
      }
      this.redraw()
    } catch (e) {
      this.notify(message(e))
    }
  }
  open = async (source?: Layer, template?: Template) => {
    try {
      const target = source ?? template
      const initial: Design = {
        name: target?.name ?? 'New object',
        plane: target?.plane ?? 'object',
        solid: target?.solid ?? true,
        span: target?.span ?? 0,
        depth: target?.depth ?? 0,
        cutouts: structuredClone(target?.cutouts ?? []),
        drawing: target ? await toDrawing(target) : { w: 160, h: 160, parts: [] },
      }
      if (this.blocked || (source && !this.room.objects.includes(source))) return
      this.creator = { source, template, initial }
      this.redraw()
    } catch (e) {
      this.notify(message(e))
    }
  }
  apply = (design: Design, saveTemplate: boolean) => {
    const { source, template } = this.creator!,
      room = this.room
    if (this.creator?.platforms) {
      this.change(() => {
        room.platforms = { visible: true, drawing: design.drawing }
      })
      return
    }
    if (template) {
      this.change(() => Object.assign(template, design))
      return
    }
    if (saveTemplate && room.designs.length >= 80) throw Error('Library full. Remove a template first.')
    if (!source && room.objects.length >= 150) throw Error('Maximum 150 room objects.')
    const o = source
      ? { ...source, ...design }
      : vacant(newLayer({ art: 'drawing', props: design }), room.objects)
    if (!o) throw Error('No empty space for that footprint. Try a smaller size.')
    const other = conflict(o, room.objects)
    if (other)
      throw Error(
        `These blocks are reserved by ${other.name}. Reduce the footprint or move the object first.`,
      )
    this.change(() => {
      this.library = false
      if (saveTemplate) room.designs.push({ id: crypto.randomUUID(), ...structuredClone(design) })
      if (source) Object.assign(source, o)
      else {
        room.objects.push(o)
        this.fitVersion++
      }
      this.selected = [o.id]
    })
  }
  importRoom = async (file: File) => {
    try {
      if (file.size > 12 * 1024 * 1024 + 1024) throw Error('This backup is too large.')
      const data = JSON.parse(await file.text())
      if (!data?.draft || !data?.published) throw Error('Choose a Lab Studio room.json backup.')
      const draft = validate(upgrade(data.draft))
      const published = validate(upgrade(data.published))
      this.confirm(
        'Import this room?',
        `Visitors will immediately see “${published.title} · ${published.subtitle}”. The draft and library stay private. This import can only run once.`,
        'Import and publish',
        async () => {
          if (studio().revision !== 0 || studio().dirty || studio().busy)
            return this.notify('Import requires a fresh, unedited room.')
          this.importing = true
          this.redraw()
          try {
            await studio().save(draft, (revision) =>
              api<{ revision: number }>('import', { revision, draft, published }),
            )
            this.room = draft
            studio().load(draft, studio().revision!)
            this.selected = []
            this.fitVersion++
            this.notify('Room imported. Your draft is ready to edit.', false)
          } catch (e) {
            this.notify(message(e))
          } finally {
            this.importing = false
            this.redraw()
          }
        },
      )
    } catch (e) {
      this.notify(message(e))
    }
  }
  persist = async (publish = false) => {
    if (studio().busy) return
    try {
      validate(this.room)
      await studio().save(this.room, (revision) =>
        api<{ revision: number }>(publish ? 'publish' : 'draft', { room: this.room, revision }),
      )
      this.notify(
        publish ? 'Room published. Visitors can see your changes.' : 'Draft saved privately.',
        false,
      )
    } catch (e) {
      this.notify(message(e))
    } finally {
      this.sync()
    }
  }
}
