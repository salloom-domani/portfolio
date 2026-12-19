import { part, readPath, svgNode, validDrawing } from '../../../public/drawing.ts'
import { clamp } from '../../../public/model.ts'
import type { Box, Design, Kind, Shape, Palette } from '../../../public/types.ts'
import { importSVG } from './svg-import.ts'
import { extend, togglePick, unlocked, type Modifiers } from '../selection.ts'
import type { CreatorRequest } from '../document'
import type { SymbolName } from '../icons.ts'

export const round = (n: number) => Math.round(n * 100) / 100
export const tools: Record<Kind, SymbolName> = {
  rect: 'box',
  ellipse: 'circle',
  line: 'line',
  polygon: 'polygon',
  path: 'path',
  text: 'text',
}
export const palette = [
  '#89b4fa',
  '#b4befe',
  '#cba6f7',
  '#f38ba8',
  '#fab387',
  '#f9e2af',
  '#a6e3a1',
  '#94e2d5',
  '#cdd6f4',
  '#585b70',
  '#313244',
  '#11111b',
]
export type ShapeSnapshot = { model: Design; indices: number[] }
export function fitPath(p: Shape) {
  if (!readPath(p.path)) return
  const path = svgNode('path', { d: p.path }),
    svg = svgNode('svg')
  svg.style.cssText = 'position:fixed;visibility:hidden'
  svg.append(path)
  document.body.append(svg)
  try {
    const box = path.getBBox()
    p.box = [box.x, box.y, box.width || 1, box.height || 1]
  } finally {
    svg.remove()
  }
}
export class ShapeSession {
  model: Design
  indices: number[]
  point = -1
  past: ShapeSnapshot[] = []
  future: ShapeSnapshot[] = []
  snap = 2
  saveTemplate: boolean
  discard = false
  error = false
  info = ''
  redraw: () => void
  colors: Palette
  constructor(request: CreatorRequest, colors: Palette, redraw: () => void) {
    this.redraw = redraw
    this.colors = { ...colors, ...request.source?.colors }
    this.model = structuredClone(request.initial)
    this.saveTemplate = !request.source && !request.template
    this.indices = this.parts.length ? [this.parts.length - 1] : []
  }
  get parts() {
    return this.model.drawing.parts
  }
  get current() {
    return this.parts[this.indices.at(-1) ?? -1]
  }
  get picked() {
    return this.parts.filter((_, i) => this.indices.includes(i))
  }
  hint = (text: string, error = false) => {
    this.info = text
    this.error = error
    this.redraw()
  }
  snapshot = (): ShapeSnapshot => structuredClone({ model: this.model, indices: this.indices })
  record = (before = this.snapshot()) => {
    this.past.push(before)
    if (this.past.length > 50) this.past.shift()
    this.future = []
    this.discard = false
  }
  restore = (redo = false) => {
    const prev = (redo ? this.future : this.past).pop()
    if (!prev) return
    const other = redo ? this.past : this.future
    other.push(this.snapshot())
    this.model = prev.model
    this.select(prev.indices)
    this.discard = false
  }
  edit = (update: () => void, record = true) => {
    if (record) this.record()
    update()
    this.point = -1
    this.hint('')
  }
  select = (indices: number[]) => {
    this.indices = indices
    this.point = -1
    this.hint('')
  }
  choose = (i: number, event?: Modifiers) =>
    this.select(
      extend(event) ? togglePick(this.indices, i).filter((k: number) => unlocked(this.parts[k])) : [i],
    )
  selectAll = () => this.select(this.parts.flatMap((p, i) => (unlocked(p) ? [i] : [])))
  add = (kind: Kind) => {
    const { w, h } = this.model.drawing,
      size = Math.max(4, Math.min(w, h) * 0.45),
      pw = kind === 'text' ? size * 1.35 : size,
      ph = kind === 'text' ? size * 0.36 : kind === 'line' ? size * 0.55 : size
    const p = part(kind, { x: round((w - pw) / 2), y: round((h - ph) / 2), w: round(pw), h: round(ph) })
    if (kind !== 'line') p.fill = palette[this.parts.length % palette.length]
    this.insert([p])
  }
  insert = (items: Shape[], offset = 0) => {
    if (!items.length) return
    if (this.parts.length + items.length > 400) return this.hint('Maximum 400 shapes.', true)
    this.edit(() => {
      this.indices = items.map((p) => {
        if (offset) {
          p.name = (p.name + ' copy').slice(0, 60)
          p.locked = false
          p.hidden = false
          p.x = Math.min(4096, p.x + offset)
          p.y = Math.min(4096, p.y + offset)
        }
        return this.parts.push(p) - 1
      })
    })
  }
  duplicate = () => this.insert(structuredClone(this.picked), 4)
  remove = () => {
    if (!this.current || this.current.locked) return
    this.edit(() => {
      this.model.drawing.parts = this.parts.filter((p, i) => !this.indices.includes(i) || p.locked)
      this.indices = []
    })
  }
  canOrder(delta: 1 | -1) {
    return (
      this.current &&
      !this.current.locked &&
      this.indices.some((i) => this.parts[i + delta] && !this.indices.includes(i + delta))
    )
  }
  reorder = (delta: 1 | -1) => {
    if (!this.canOrder(delta)) return
    this.edit(() => {
      const a = this.parts,
        picked = new Set(this.picked)
      for (let i = delta > 0 ? a.length - 2 : 1; i >= 0 && i < a.length; i -= delta) {
        if (picked.has(a[i]) && !picked.has(a[i + delta])) [a[i], a[i + delta]] = [a[i + delta], a[i]]
      }
      this.indices = a.flatMap((p, i) => (picked.has(p) ? [i] : []))
    })
  }
  pasteSVG = (text: string) => {
    const items = importSVG(text, this.model.drawing, this.colors.text)
    this.insert(items)
    this.hint(
      `Imported ${items.length} editable shape${items.length === 1 ? '' : 's'}. Shift-click to adjust the selection.`,
    )
  }
  output(request: CreatorRequest) {
    if (!this.model.name.trim()) throw Error('Name this object first.')
    if (!this.parts.length || this.parts.every((p) => p.hidden))
      throw Error('Add at least one visible shape.')
    if (!validDrawing(this.model.drawing)) throw Error('Check the shape values, colors and path data.')
    const design = structuredClone(this.model)
    if (request.source && this.saveTemplate)
      for (const p of design.drawing.parts)
        for (const k of ['fill', 'stroke'] as const)
          if (p[k].startsWith('var(')) p[k] = request.source.colors[p[k].slice(6, -1)] ?? p[k]
    return design
  }
}

export interface Gesture {
  id: number
  x: number
  y: number
  corner?: string
  point: number
  path?: string
  collapse?: number
  multi?: Box
  before: ShapeSnapshot
  moved?: boolean
}
// All pointer projections use the original geometry, not the last move event.
export function transformShapes(
  s: ShapeSession,
  g: Gesture,
  x: number,
  y: number,
  shift: boolean,
  free: boolean,
) {
  const { corner, point } = g,
    dx = x - g.x,
    dy = y - g.y
  const align = (n: number) => (s.snap && !free ? Math.round(n / s.snap) * s.snap : round(n))
  if (g.multi) {
    const box = g.multi,
      cx = box.x + box.w / 2,
      cy = box.y + box.h / 2
    let factor = 1,
      angle = 0,
      ox = cx,
      oy = cy
    if (corner === 'turn') {
      angle = Math.atan2(y - cy, x - cx) - Math.atan2(g.y - cy, g.x - cx)
      if (shift) angle = (Math.round((angle * 12) / Math.PI) * Math.PI) / 12
    } else if (corner) {
      const sx = corner.endsWith('e') ? 1 : -1,
        sy = corner.startsWith('s') ? 1 : -1
      ox = cx - (sx * box.w) / 2
      oy = cy - (sy * box.h) / 2
      factor = Math.max(0.01, 1 + (dx * sx * box.w + dy * sy * box.h) / (box.w ** 2 + box.h ** 2))
    }
    const cos = Math.cos(angle),
      sin = Math.sin(angle)
    for (const i of s.indices) {
      const from = g.before.model.drawing.parts[i],
        p = s.parts[i],
        u = from.x + from.w / 2 - ox,
        v = from.y + from.h / 2 - oy
      if (!corner) {
        p.x = clamp(from.x + align(dx), -4096, 4096)
        p.y = clamp(from.y + align(dy), -4096, 4096)
        continue
      }
      p.w = clamp(from.w * factor, 0.01, 4096)
      p.h = clamp(from.h * factor, 0.01, 4096)
      p.x = clamp(ox + (u * cos - v * sin) * factor - p.w / 2, -4096, 4096)
      p.y = clamp(oy + (u * sin + v * cos) * factor - p.h / 2, -4096, 4096)
      p.angle = (from.angle + round((angle * 180) / Math.PI)) % 360
      p.radius = Math.min(2048, from.radius * factor)
      if (from.kind !== 'path') p.weight = Math.min(256, from.weight * factor)
    }
    return
  }
  const p = s.current,
    a = g.before.model.drawing.parts[s.indices[0]],
    angle = (a.angle * Math.PI) / 180,
    cos = Math.cos(angle),
    sin = Math.sin(angle),
    flip = a.flip ? -1 : 1,
    u = (dx * cos + dy * sin) * flip,
    v = dy * cos - dx * sin
  if (g.path) {
    const [i, k] = g.path.split(':').map(Number),
      segments = readPath(a.path)!
    const segment = segments[i]
    segment[k] = round(+segment[k] + (u * a.box[2]) / a.w)
    segment[k + 1] = round(+segment[k + 1] + (v * a.box[3]) / a.h)
    const path = segments.map((seg) => seg.join(' ')).join(' ')
    if (readPath(path)) p.path = path
  } else if (point !== -1)
    p.points[point] = [
      round(clamp(a.points[point][0] + (100 * u) / p.w, 0, 100)),
      round(clamp(a.points[point][1] + (100 * v) / p.h, 0, 100)),
    ]
  else if (corner === 'turn') {
    const cx = a.x + a.w / 2,
      cy = a.y + a.h / 2,
      value = a.angle + ((Math.atan2(y - cy, x - cx) - Math.atan2(g.y - cy, g.x - cx)) * 180) / Math.PI
    p.angle = (shift ? Math.round(value / 15) * 15 : Math.round(value)) % 360
  } else if (corner) {
    const sx = corner.endsWith('e') ? 1 : -1,
      sy = corner.startsWith('s') ? 1 : -1
    p.w = clamp(align(a.w + sx * u), 0.01, 4096)
    p.h = clamp(align(a.h + sy * v), 0.01, 4096)
    if (shift) {
      const ratio = clamp((p.w * a.w + p.h * a.h) / (a.w * a.w + a.h * a.h), 0.01, 4096 / Math.max(a.w, a.h))
      p.w = Math.max(0.01, round(a.w * ratio))
      p.h = Math.max(0.01, round(a.h * ratio))
    }
    const mx = (p.w - a.w) / 2,
      my = (p.h - a.h) / 2
    p.x = round(a.x - mx + mx * sx * flip * cos - my * sy * sin)
    p.y = round(a.y - my + mx * sx * flip * sin + my * sy * cos)
  } else {
    p.x = align(a.x + dx)
    p.y = align(a.y + dy)
  }
  p.x = clamp(p.x, -4096, 4096)
  p.y = clamp(p.y, -4096, 4096)
}
