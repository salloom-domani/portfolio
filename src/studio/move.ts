import { TILE, footprint, setCell, reservations, blocked, checkLayout } from '../../public/grid.ts'
import type { Layer } from '../../public/types.ts'
import { WIDTH, HEIGHT, clamp } from '../../public/model.ts'
import { offsets } from './selection.ts'

// Translate a whole selection by the same tile delta. Never clamp items
// separately: that would silently compress the layout at the room boundary.
function limits(items: Layer[]) {
  return {
    left: Math.ceil(-Math.min(...items.map((o) => o.x)) / TILE),
    top: Math.ceil(-Math.min(...items.map((o) => o.y)) / TILE),
    right: Math.floor((WIDTH - Math.max(...items.map((o) => o.x + o.w))) / TILE),
    bottom: Math.floor((HEIGHT - Math.max(...items.map((o) => o.y + o.h))) / TILE),
  }
}
export function moveItems(items: Layer[], dx: number, dy: number) {
  const { left, right, top, bottom } = limits(items)
  const x = TILE * clamp(Math.round(dx), left, right),
    y = TILE * clamp(Math.round(dy), top, bottom)
  return items.map((o) => ({ ...o, x: o.x + x, y: o.y + y }))
}
export function alignItems(items: Layer[], axis: 'x' | 'y', factor: number | null) {
  const boxes = items.map((o) => {
    const { col, row, cols, rows } = footprint(o)
    return { x: col, y: row, w: cols, h: rows }
  })
  const deltas = offsets(boxes, axis, factor)
  return items.map((o, i) => {
    const box = boxes[i]
    box[axis] += Math.round(deltas[i])
    return setCell({ ...o }, box.x, box.y)
  })
}
export function duplicateItems(original: Layer[], objects: Layer[]) {
  if (!original.length || original.length + objects.length > 150) return null
  const ids = new Map(original.map((o) => [o.id, crypto.randomUUID()]))
  const copies = structuredClone(original).map((o) => {
    o.id = ids.get(o.id)!
    o.name = (o.name + ' copy').slice(0, 60)
    o.locked = o.hidden = false
    if (o.action === 'delegate') {
      if (ids.has(o.target)) o.target = ids.get(o.target)!
      else if (!objects.some((t) => t.id === o.target && !['none', 'delegate'].includes(t.action))) {
        o.target = ''
        o.action = 'none'
      }
    }
    return o
  })
  const grid = reservations(objects),
    { left, right, top, bottom } = limits(copies)
  const options: { dx: number; dy: number; score: number }[] = []
  for (let dy = top; dy <= bottom; dy++)
    for (let dx = left; dx <= right; dx++) {
      // Prefer a free square to the right of the originals.
      if (dx || dy) options.push({ dx, dy, score: dx * dx + dy * dy - dx * 0.1 - dy * 0.01 })
    }
  options.sort((a, b) => a.score - b.score)
  options.push({ dx: 0, dy: 0, score: Infinity })
  for (const { dx, dy } of options) {
    const shifted = moveItems(copies, dx, dy)
    if (shifted.some((o) => blocked(o, grid))) continue
    try {
      checkLayout(shifted)
      return shifted
    } catch {
      /* edge-clamped footprints can overlap */
    }
  }
  return null
}
