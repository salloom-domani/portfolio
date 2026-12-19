import type { Box, Layer, Placement } from './types.ts'

type Base = Box & Pick<Placement, 'plane' | 'span' | 'depth'>
type Grid = Map<string, Layer>

// The floor is shared by the editor, server validation and visitor navigation.
// A sprite can overhang its base. Footprint sizes are in tiles, not pixels.
export const TILE = 40,
  COLS = 36,
  ROWS = 19
export const planes = {
  object: 'Furniture',
  floor: 'Floor piece',
  base: 'Floor covering',
  decor: 'Decoration · no reservation',
}
const defaults: Record<string, Placement['plane']> = {
  'jev-poster': 'decor',
  clock: 'decor',
  'city-window': 'decor',
  whiteboard: 'decor',
  'control-panel': 'decor',
  shutter: 'decor',
  threshold: 'floor',
  'landing-mat': 'base',
  'charging-dock': 'floor',
  'power-cord': 'floor',
  text: 'decor',
}
const depths: Record<string, number> = {
  'service-pipe': 1,
  mailbox: 1,
  'lab-bench': 1,
  reactor: 1,
  'computer-desk': 2,
  arcade: 2,
  'office-chair': 1,
  'robot-press': 2,
  workbench: 2,
  easel: 1,
  plant: 1,
  'paint-cabinet': 2,
  'server-rack': 2,
  '3d-printer': 2,
  'floor-lamp': 1,
  succulent: 1,
  jev: 1,
}
export function placement(art: string): Omit<Placement, 'solid'> {
  // The tall bookcase returns to the floor on its left side only.
  if (art === 'bookshelf')
    return { plane: 'object', span: 5, depth: 3, cutouts: [6, 7, 8, 9, 11, 12, 13, 14] }
  return {
    plane: defaults[art] ?? 'object',
    span: art === 'jev' ? 1 : 0,
    depth: depths[art] ?? 0,
    cutouts: [],
  }
}
const bound = (n: number, max: number) => Math.min(max, Math.max(0, n))
function rotatedSize(o: Box) {
  const angle = (o.angle * Math.PI) / 180,
    cos = Math.abs(Math.cos(angle)),
    sin = Math.abs(Math.sin(angle))
  return { w: o.w * cos + o.h * sin, h: o.h * cos + o.w * sin }
}
export function bottomY(o: Box) {
  return o.y + (o.h + rotatedSize(o).h) / 2
}
function dimensions(o: Base) {
  const { w, h } = rotatedSize(o)
  const cols = o.span || Math.max(1, Math.round(w / TILE))
  const rows = o.depth || Math.max(1, Math.round(h / TILE))
  const tiles = Math.min(rows, ROWS)
  const bottom = o.plane === 'object' ? (o.h + h) / 2 : (o.h + tiles * TILE) / 2
  return { cols: Math.min(cols, COLS), rows: tiles, bottom }
}
export function footprint(o: Base) {
  const { cols, rows, bottom } = dimensions(o)
  const col = bound(Math.round((o.x + o.w / 2) / TILE - cols / 2), COLS - cols)
  const row = bound(Math.round((o.y + bottom) / TILE) - rows, ROWS - rows)
  return { col, row, cols, rows }
}
export function setCell<T extends Base>(o: T, col: number, row: number) {
  const { cols, rows, bottom } = dimensions(o)
  // Preserve the artwork's aspect and pixel dimensions. Only the base snaps.
  o.x = bound(Math.round((bound(col, COLS - cols) + cols / 2) * TILE - o.w / 2), COLS * TILE - o.w)
  o.y = bound(Math.round((bound(row, ROWS - rows) + rows) * TILE - bottom), ROWS * TILE - o.h)
  return o
}
export function snapToGrid<T extends Base>(o: T) {
  const { col, row } = footprint(o)
  return setCell(o, col, row)
}
export function validMask(o: Placement) {
  const holes = o.cutouts
  if (!Array.isArray(holes)) return false
  if (!holes.length) return true
  // Cutting out a block fixes both dimensions, keeping indices stable during resizing.
  const total = o.span * o.depth
  return (
    o.plane !== 'decor' &&
    holes.length < total &&
    new Set(holes).size === holes.length &&
    holes.every((i) => Number.isInteger(i) && i >= 0 && i < total)
  )
}
export function cells(o: Layer) {
  if (o.hidden || o.plane === 'decor') return []
  const { col, row, cols, rows } = footprint(o),
    result = []
  const holes = new Set(o.cutouts)
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) if (!holes.has(y * cols + x)) result.push((row + y) * COLS + col + x)
  return result
}
export function reservations(objects: Layer[], except?: string) {
  const grid: Grid = new Map()
  for (const item of objects) {
    if (item.id === except) continue
    for (const i of cells(item)) grid.set(item.plane + ':' + i, item)
  }
  return grid
}
export function blocked(o: Layer, grid: Grid) {
  for (const i of cells(o)) {
    const other = grid.get(o.plane + ':' + i)
    if (other) return other
  }
  return null
}
export function conflict(o: Layer, objects: Layer[]) {
  return blocked(o, reservations(objects, o.id))
}
export function checkLayout(objects: Layer[]) {
  const grid: Grid = new Map()
  for (const o of objects) {
    const other = blocked(o, grid)
    if (other) throw Error(`${o.name} overlaps ${other.name} on the ${planes[o.plane].toLowerCase()} grid`)
    for (const i of cells(o)) grid.set(o.plane + ':' + i, o)
  }
}
// New layers and duplicates go to the nearest vacant rectangle. Explicit moves
// instead show the exact conflict and roll back rather than jumping elsewhere.
export function vacant(o: Layer, objects: Layer[]) {
  const grid = reservations(objects, o.id)
  const { col, row, cols, rows } = footprint(o)
  let nearest,
    best = Infinity
  for (let y = 0; y <= ROWS - rows; y++)
    for (let x = 0; x <= COLS - cols; x++) {
      const distance = (x - col) ** 2 + (y - row) ** 2
      if (distance >= best) continue
      const candidate = setCell({ ...o }, x, y),
        actual = footprint(candidate)
      if (actual.col !== x || actual.row !== y || blocked(candidate, grid)) continue
      nearest = candidate
      best = distance
      if (!distance) return nearest
    }
  return nearest
}
