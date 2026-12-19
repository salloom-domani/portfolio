import { WIDTH, HEIGHT } from './model.ts'
import { TILE, COLS, ROWS, cells, footprint, bottomY } from './grid.ts'
import { floorPlan } from './platforms.ts'

import type { Layer, Point, Scene } from './types.ts'

export const foot = (o: Layer): Point => [o.x + o.w / 2, o.y + o.h * 0.85]
const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1])

// Search the reachable floor, then choose the closest approach to the station.
// The cells marked in the editor are the same ones the guide avoids.
export function route(room: Scene, from: Point, target: Layer, returning = false): Point[] {
  const step = TILE,
    cols = COLS,
    rows = ROWS
  const guide = room.objects.find((o) => o.id === 'jev')
  if (!guide) return []
  const base = footprint(target)
  // A cutout in a footprint may be walkable but still behind the artwork.
  // Aim for the front of the station instead of stopping inside its cutout.
  const goal: Point = returning
    ? foot(target)
    : [
        (base.col + base.cols / 2) * TILE,
        target.solid && target.plane === 'object'
          ? bottomY(target) + step / 2
          : (base.row + base.rows / 2) * TILE,
      ]
  // Keep the station caption beside the guide, not across his face. This
  // is a preference, not an obstacle: a tight station is still reachable.
  const labelX = target.x + target.w / 2 + target.labelX
  const labelY = target.y + target.h + target.labelY
  const labelWidth = target.label.length * target.labelSize * 0.7
  const approach = (p: Point) => {
    const coversLabel =
      !returning &&
      target.label &&
      Math.abs(p[0] - labelX) < (guide.w + labelWidth) / 2 &&
      p[1] + guide.h * 0.15 > labelY &&
      p[1] - guide.h * 0.85 < labelY + target.labelSize * 1.25
    return distance(p, goal) + (coversLabel ? 3 * step : 0)
  }
  const obstacles = new Set(room.objects.filter((o) => o.solid && o !== guide).flatMap(cells))
  const point = (i: number): Point => [((i % cols) + 0.5) * step, (Math.floor(i / cols) + 0.5) * step]
  const plan = floorPlan(room)
  const points = Array.from({ length: cols * rows }, (_, i) => point(i))
  const levels = plan && points.map(plan.level)
  const stairs = plan && points.map((p, i) => (levels?.[i] === -1 ? plan.stair(p) : null))
  // Approach the lowest occupied row, not the overhanging top of a tall
  // cabinet. A wall-mounted station is approached on the floor below it.
  const targetLevel = plan?.level(
    returning
      ? goal
      : [
          goal[0],
          target.plane === 'decor' ? bottomY(target) + step / 2 : (base.row + base.rows - 0.5) * step,
        ],
  )
  const open = points.map(([x, y], i) => {
    if (plan && plan.wall([x, y])) return false
    if (x < guide.w / 2 || x > WIDTH - guide.w / 2 || y < guide.h * 0.85 || y > HEIGHT - guide.h * 0.15)
      return false
    return !obstacles.has(i)
  })
  const start = Math.floor(from[1] / step) * cols + Math.floor(from[0] / step)
  // Weight diagonal steps by their real length so a clear horizontal path
  // doesn't zigzag. The frontier stays small on the 36 × 19 room grid.
  const queue = [start],
    prev = new Map<number, number>([[start, start]])
  const costs = new Float64Array(open.length).fill(Infinity)
  costs[start] = 0
  let best = start
  while (queue.length) {
    queue.sort((a, b) => costs[b] - costs[a])
    const i = queue.pop()!
    // A tile directly below a ledge can be closer in screen pixels than
    // the correct approach. Prefer a reachable tile on the station's deck.
    const sameLevel = levels?.[i] === targetLevel,
      bestLevel = levels?.[best] === targetLevel
    if (sameLevel !== bestLevel ? sameLevel : approach(points[i]) < approach(points[best])) best = i
    for (const dx of [-1, 0, 1])
      for (const dy of [-1, 0, 1]) {
        const next = i + dy * cols + dx
        if ((i % cols) + dx < 0 || (i % cols) + dx >= cols || !open[next]) continue
        if (dx && dy && !(open[i + dx] && open[i + dy * cols])) continue
        if (levels && stairs) {
          const gate = stairs[i] ?? stairs[next]
          if (gate && (gate.axis === 1 ? dx : dy)) continue
          if (levels[i] !== levels[next]) {
            // Every elevation change must connect a deck to its own stair.
            if (!gate || gate.deck !== Math.max(levels[i], levels[next])) continue
          }
          if (dx && dy && (levels[i + dx] !== levels[i] || levels[i + dy * cols] !== levels[i])) continue
        }
        // Prefer the middle of a tread to balancing on its outer corner.
        const margin = stairs?.[next]?.margin ?? step / 2
        const cost = costs[i] + (dx && dy ? Math.SQRT2 : 1) + Math.max(0, 1 - margin / (step / 2))
        if (cost >= costs[next]) continue
        if (!prev.has(next)) queue.push(next)
        costs[next] = cost
        prev.set(next, i)
      }
  }
  const path: Point[] = []
  for (let i = best; i !== start; i = prev.get(i)!) path.unshift(points[i])
  // When interrupted partway up a stair, finish the partial tile first.
  if (plan && path.length && distance(from, points[start]) > 0.01) path.unshift(points[start])
  if (returning && best === Math.floor(goal[1] / step) * cols + Math.floor(goal[0] / step)) path.push(goal)
  return path
}

const normalize = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}+#]+/gu, ' ')
    .trim()
export function answer(objects: Layer[], query: string): Layer | null {
  const q = normalize(query)
  let score = 0,
    result = null
  for (const o of objects) {
    if (o.hidden || !['visit', 'info', 'link'].includes(o.action)) continue
    if (o.question && normalize(o.question) === q) return o
    const phrases = new Set([o.label, o.name, ...o.keywords.split(',')].map(normalize))
    let n = 0
    for (const phrase of phrases)
      if (phrase && ` ${q} `.includes(` ${phrase} `)) n += phrase === q ? 100 : phrase.split(' ').length
    if (n > score) {
      result = o
      score = n
    }
  }
  return result
}
