import { readPath } from './drawing.ts'
import { TILE } from './grid.ts'
import type { Scene, Point, Shape } from './types.ts'

export function showPlatforms(room: Scene) {
  return (
    room.platforms?.visible ??
    room.objects.some((o) => o.id === 'wall-panels' && o.art === 'wall-panels' && !o.hidden)
  )
}

// The walkable top paths and the short, outer treads in art.svg. The full
// width fascia below a deck is NOT an entrance. Last surface wins where
// decks overlap, just as it does when painting the vector sheet.
type Stair = [name: string, x: number, y: number, w: number, h: number]
const decks: [name: string, path: string, stairs: Stair[]][] = [
  [
    'Studio',
    'M0 413H209Q231 413 231 443V537Q231 580 277 580H333Q394 580 394 642V733Q393 714 355 714H132Q117 714 109 706L83 684Q76 677 60 677H0Z',
    [['Studio', 258, 473, 26, 75]],
  ],
  [
    'Computing',
    'M0 152H573V388Q573 400 563 408L540 426Q533 432 517 432H0Z',
    [['Computing', 333, 462, 126, 21]],
  ],
  ['Chemistry', 'M875 144H1252V227L1231 247H896L875 227Z', [['Chemistry', 992, 275, 141, 20]]],
  ['Assembly', 'M1440 300H1256L1231 323V432L1258 453H1440Z', [['Assembly', 1178, 341, 26, 78]]],
  ['Fabrication', 'M1100 760V633L1127 607H1440V760Z', [['Fabrication', 1047, 665, 26, 76]]],
  [
    'Landing',
    'M526 530L546 510H934L954 530V698L934 718H546L526 698Z',
    [
      ['Landing west', 477, 537, 24, 62],
      ['Landing east', 979, 537, 24, 62],
    ],
  ],
]

// Follow the named surface when a stock deck is moved or resized in Studio.
// Sample the rounded corners at sub-tile resolution.
function contour(path: string, part?: Shape) {
  const vertices: Point[] = []
  for (const segment of readPath(path) ?? []) {
    if (segment[0] === 'Z') continue
    const x = Number(segment.at(-2)),
      y = Number(segment.at(-1))
    const last = vertices.at(-1)
    if (last && segment[0] === 'Q') {
      for (const t of [0.25, 0.5, 0.75]) {
        const u = 1 - t
        vertices.push([
          u * u * last[0] + 2 * u * t * Number(segment[1]) + t * t * x,
          u * u * last[1] + 2 * u * t * Number(segment[2]) + t * t * y,
        ])
      }
    }
    vertices.push([x, y])
  }
  if (!part) return vertices
  const [x, y, w, h] = part.box
  const a = (part.angle * Math.PI) / 180,
    cos = Math.cos(a),
    sin = Math.sin(a)
  return vertices.map(([px, py]): Point => {
    const dx = ((px - x) / w - 0.5) * part.w * (part.flip ? -1 : 1),
      dy = ((py - y) / h - 0.5) * part.h
    return [part.x + part.w / 2 + dx * cos - dy * sin, part.y + part.h / 2 + dx * sin + dy * cos]
  })
}
function inside([x, y]: Point, polygon: Point[]) {
  let hit = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [x1, y1] = polygon[i],
      [x2, y2] = polygon[j]
    if (y1 > y !== y2 > y && x < x1 + ((x2 - x1) * (y - y1)) / (y2 - y1)) hit = !hit
  }
  return hit
}

export function floorPlan(room: Scene) {
  if (!showPlatforms(room)) return null
  const parts = room.platforms?.drawing?.parts
  const named = (name: string) => parts?.find((p) => p.name === name)
  const edited = parts?.some((p) => p.name.endsWith(' surface · Path'))
  if (parts && !edited && !parts.some((p) => p.name === 'Stair tread · Rectangle')) return null
  const surfaces = decks.map(([name, path, stairs]) => {
    const face = named(name + ' surface · Path')
    const outline = edited && (!face || face.hidden) ? [] : contour(face?.path ?? path, face)
    const gates =
      outline.length === 0
        ? []
        : stairs.flatMap(([label, x, y, w, h]) => {
            const tread = named(label + ' stairs top · Rectangle')
            if (edited && (!tread || tread.hidden)) return []
            return [tread ?? { x, y, w, h }]
          })
    return { outline, gates }
  })
  // Ground is -1. Never step over a shared edge between two decks.
  const level = (p: Point) => {
    for (let i = surfaces.length - 1; i >= 0; i--) if (inside(p, surfaces[i].outline)) return i
    return -1
  }
  const parapet = named('Southwest retaining wall · Path')
  const barrier = parapet?.hidden
    ? []
    : contour(
        parapet?.path ?? 'M0 656H57Q68 656 79 667L105 693Q114 702 127 702H372Q399 702 399 728V760H0Z',
        parapet,
      )
  const wall = (p: Point) => inside(p, barrier)
  // A stair tile is a straight corridor, including the approach from
  // the ground. Entering diagonally would clip the end of the tread.
  function stair([x, y]: Point) {
    for (const [deck, surface] of surfaces.entries())
      for (const g of surface.gates) {
        if (g.w > g.h) {
          // A deep tread can straddle two tile rows. Constrain both, not
          // just the row closest to its center, so the flight stays connected.
          if (x >= g.x && x <= g.x + g.w && y + TILE / 2 > g.y && y - TILE / 2 < g.y + g.h)
            return { deck, axis: 1, margin: Math.min(x - g.x, g.x + g.w - x) }
        } else if (y >= g.y && y <= g.y + g.h && x + TILE / 2 > g.x && x - TILE / 2 < g.x + g.w)
          return { deck, axis: 0, margin: Math.min(y - g.y, g.y + g.h - y) }
      }
    return null
  }
  return { level, stair, wall }
}
