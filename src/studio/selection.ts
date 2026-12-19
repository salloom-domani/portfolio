import type { Box, Layer, Shape } from '../../public/types.ts'

export type Modifiers = Pick<MouseEvent, 'shiftKey' | 'metaKey' | 'ctrlKey'>
export const extend = (e?: Modifiers) => !!(e?.shiftKey || e?.metaKey || e?.ctrlKey)
export const editable = (e: Event) =>
  e.target instanceof Element && e.target.matches('input, textarea, select, [contenteditable=true]')
export const unlocked = (item: Pick<Layer, 'hidden' | 'locked'>) => !item.hidden && !item.locked
export function togglePick<T>(keys: T[], key: T) {
  return keys.includes(key) ? keys.filter((k) => k !== key) : [...keys, key]
}

// Geometry is in room/artboard units, never viewport pixels.
type Rect = Omit<Box, 'angle'> & { angle?: number }
export function bounds(items: Rect[]): Box {
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity
  for (const p of items) {
    const angle = ((p.angle || 0) * Math.PI) / 180,
      c = Math.abs(Math.cos(angle)),
      s = Math.abs(Math.sin(angle))
    const cx = p.x + p.w / 2,
      cy = p.y + p.h / 2,
      rx = (p.w * c + p.h * s) / 2,
      ry = (p.w * s + p.h * c) / 2
    left = Math.min(left, cx - rx)
    top = Math.min(top, cy - ry)
    right = Math.max(right, cx + rx)
    bottom = Math.max(bottom, cy + ry)
  }
  return { x: left, y: top, w: right - left, h: bottom - top, angle: 0 }
}
export function intersects(rect: Rect, item: Rect) {
  const b = bounds([item])
  return b.x < rect.x + rect.w && b.y < rect.y + rect.h && b.x + b.w > rect.x && b.y + b.h > rect.y
}
export const alignmentTools = [
  ['Left', 'x', 0],
  ['Center', 'x', 0.5],
  ['Right', 'x', 1],
  ['Top', 'y', 0],
  ['Middle', 'y', 0.5],
  ['Bottom', 'y', 1],
  ['Space X', 'x', null],
  ['Space Y', 'y', null],
] as const
// Callers can reject the entire alignment if one translated item would collide.
export function offsets(items: Rect[], axis: 'x' | 'y', factor: number | null) {
  const boxes = items.map((p, i) => ({ ...bounds([p]), i })),
    group = bounds(boxes),
    dim = axis === 'x' ? 'w' : 'h'
  if (factor !== null) return boxes.map((b) => group[axis] + (group[dim] - b[dim]) * factor - b[axis])
  const delta = items.map(() => 0)
  if (items.length < 3) return delta
  const gap = (group[dim] - boxes.reduce((sum, b) => sum + b[dim], 0)) / (items.length - 1)
  let cursor = group[axis]
  for (const b of boxes.sort((a, b) => a[axis] - b[axis])) {
    delta[b.i] = cursor - b[axis]
    cursor += gap + b[dim]
  }
  return delta
}

// Store the private selection only in this tab. The OS clipboard gets a
// random reference, so copying new external content supersedes the selection.
type Items = { objects: Layer[]; shapes: Shape[] }
let clipboard: { kind: keyof Items; items: Items[keyof Items]; key: string } | undefined
export function copyItems<K extends keyof Items>(e: ClipboardEvent, kind: K, items: Items[K]) {
  if (!items.length || !e.clipboardData) return false
  clipboard = { kind, items: structuredClone(items), key: `Lab Studio ${kind} ${crypto.randomUUID()}` }
  e.preventDefault()
  e.clipboardData.setData('text/plain', clipboard.key)
  return true
}
export function readItems<K extends keyof Items>(e: ClipboardEvent, kind: K): Items[K] | null {
  if (clipboard?.kind !== kind || e.clipboardData?.getData('text/plain') !== clipboard.key) return null
  e.preventDefault()
  return structuredClone(clipboard.items) as Items[K]
}
