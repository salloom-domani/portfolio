import type { Shape, Kind, Drawing, Box } from './types.ts'

// A closed set of SVG primitives. No saved markup, CSS or external references.
export const kinds = {
  rect: 'Rectangle',
  ellipse: 'Ellipse',
  line: 'Line',
  polygon: 'Polygon',
  path: 'Path',
  text: 'Text',
}
export const fonts = { sans: 'Inter, sans-serif', mono: 'JetBrains Mono, monospace', serif: 'Georgia, serif' }
// The token survives converting a clock to shapes and saving a template.
export const clockToken = '{damascus}'
const timeInSyria = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Damascus',
  hourCycle: 'h23',
  hour: '2-digit',
  minute: '2-digit',
})
export const damascusTime = (instant = new Date()) => timeInSyria.format(instant)
export function lettering(node: Element, text: string) {
  if (text !== clockToken) {
    node.textContent = text
    return
  }
  node.setAttribute('data-clock', 'damascus')
  const colon = node instanceof SVGElement ? svgNode('tspan') : document.createElement('span')
  colon.classList.add('clock-colon')
  colon.textContent = ':'
  node.replaceChildren(document.createTextNode(''), colon, document.createTextNode(''))
  updateClock(node, damascusTime())
}
export function updateClock(node: Element, time: string) {
  // Leave the separator mounted so minute updates never interrupt its blink.
  const [hours, minutes] = time.split(':')
  node.firstChild!.textContent = hours
  node.lastChild!.textContent = minutes
}
export function part(kind: Kind, props: Partial<Shape> = {}): Shape {
  const line = kind === 'line'
  return {
    kind,
    name: kinds[kind],
    x: 20,
    y: 20,
    w: 80,
    h: 60,
    angle: 0,
    opacity: 100,
    hidden: false,
    locked: false,
    flip: false,
    fill: line ? 'none' : '#89b4fa',
    stroke: line ? '#cdd6f4' : 'none',
    weight: line ? 4 : 1,
    radius: kind === 'rect' ? 6 : 0,
    font: 'sans',
    bold: false,
    text: 'Text',
    points:
      kind === 'polygon'
        ? [
            [50, 0],
            [100, 100],
            [0, 100],
          ]
        : [],
    path: kind === 'path' ? 'M0 95 C10 0 90 0 100 95 Z' : '',
    box: [0, 0, 100, 100],
    channel: '',
    ...props,
  }
}
const within = (n: unknown, a: number, b: number) =>
  typeof n === 'number' && Number.isFinite(n) && n >= a && n <= b
const str = (s: unknown, max: number): s is string => typeof s === 'string' && s.length <= max
const color = (s: unknown) => str(s, 20) && /^(none|#[a-fA-F0-9]{6}|var\(--[a-zA-Z0-9]{1,10}\))$/.test(s)
// Normalize coordinates so the visual handles can edit individual anchors even
// when the original path used relative commands or omitted repeated commands.
export function readPath(data: unknown) {
  if (!str(data, 4096) || !/^\s*[Mm]/.test(data)) return null
  const tokens = data.match(/[+-]?(?:\d*\.\d+|\d+\.?)(?:e[+-]?\d+)?|[^\s,]/gi) ?? []
  const arity: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, A: 7, C: 6, S: 4, Q: 4, T: 2, Z: 0 }
  let x = 0,
    y = 0,
    mx = 0,
    my = 0,
    cmd: string | null = null,
    i = 0
  const segments = []
  while (i < tokens.length) {
    if (/^[a-z]$/i.test(tokens[i])) cmd = tokens[i++]
    if (!cmd) return null
    let type: string = cmd.toUpperCase()
    const count = arity[type]
    // Optimizers often omit separators between an arc's two one-digit
    // flags and its endpoint (e.g. "0 0112 4" means "0 0 1 12 4").
    if (type === 'A') {
      for (const k of [i + 3, i + 4]) {
        const token = tokens[k]
        if (/^[01][.\d]/.test(token)) tokens.splice(k, 1, token[0], token.slice(1))
      }
    }
    if (count === undefined || i + count > tokens.length) return null
    const a = tokens.slice(i, i + count).map(Number)
    i += count
    if (!a.every((v) => within(v, -100000, 100000))) return null
    if (type === 'Z') {
      segments.push(['Z'])
      x = mx
      y = my
      cmd = null
      continue
    }
    if (type === 'A' && (a[0] < 0 || a[1] < 0 || ![0, 1].includes(a[3]) || ![0, 1].includes(a[4])))
      return null
    const relative: boolean = cmd !== type
    if (type === 'H') {
      a.push(relative ? 0 : y)
      type = 'L'
    }
    if (type === 'V') {
      a.unshift(relative ? 0 : x)
      type = 'L'
    }
    if (relative)
      for (let k = type === 'A' ? 5 : 0; k < a.length; k += 2) {
        a[k] += x
        a[k + 1] += y
      }
    x = a.at(-2)!
    y = a.at(-1)!
    if (type === 'M') {
      mx = x
      my = y
      cmd = relative ? 'l' : 'L'
    }
    segments.push([type, ...a])
  }
  return segments.length ? segments : null
}
const shapeKeys = Object.keys(part('rect'))
export function validDrawing(d: Drawing) {
  if (
    !d ||
    Object.keys(d).length !== 3 ||
    !within(d.w, 8, 2048) ||
    !within(d.h, 8, 2048) ||
    !Array.isArray(d.parts) ||
    !d.parts.length ||
    d.parts.length > 400
  )
    return false
  return d.parts.every(
    (p) =>
      p &&
      Object.keys(p).length === shapeKeys.length &&
      shapeKeys.every((k) => Object.hasOwn(p, k)) &&
      str(p.kind, 12) &&
      Object.hasOwn(kinds, p.kind) &&
      str(p.name, 60) &&
      within(p.x, -4096, 4096) &&
      within(p.y, -4096, 4096) &&
      within(p.w, 0.01, 4096) &&
      within(p.h, 0.01, 4096) &&
      within(p.angle, -360, 360) &&
      within(p.opacity, 0, 100) &&
      within(p.weight, 0, 256) &&
      within(p.radius, 0, 2048) &&
      [p.hidden, p.locked, p.flip, p.bold].every((v) => typeof v === 'boolean') &&
      color(p.fill) &&
      color(p.stroke) &&
      str(p.font, 10) &&
      Object.hasOwn(fonts, p.font) &&
      str(p.text, 500) &&
      ['', 'eyeO', 'eyeS', 'legA', 'legB', 'lights', 'dockGlow'].includes(p.channel) &&
      Array.isArray(p.box) &&
      p.box.length === 4 &&
      p.box.every((v, i) => within(v, i < 2 ? -100000 : 0.001, 100000)) &&
      (p.kind === 'path' ? !!readPath(p.path) : p.path === '') &&
      Array.isArray(p.points) &&
      p.points.length <= 128 &&
      (p.kind === 'polygon' ? p.points.length >= 3 : !p.points.length) &&
      p.points.every(
        (pair) => Array.isArray(pair) && pair.length === 2 && pair.every((n) => within(n, 0, 100)),
      ),
  )
}
export function svgNode<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number> = {},
) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag)
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v))
  return node
}
export function transform(p: Box & { flip?: boolean }) {
  return `translate(${p.x + p.w / 2} ${p.y + p.h / 2}) rotate(${p.angle}) scale(${p.flip ? -1 : 1} 1) translate(${-p.w / 2} ${-p.h / 2})`
}
export function shapeNode(p: Shape) {
  const { w, h } = p
  const group = svgNode('g', {
    transform: transform(p),
    fill: p.fill,
    stroke: p.stroke,
    'stroke-width': p.weight,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    opacity: p.opacity / 100,
  })
  let node
  switch (p.kind) {
    case 'rect':
      node = svgNode('rect', { width: w, height: h, rx: p.radius })
      break
    case 'ellipse':
      node = svgNode('ellipse', { cx: w / 2, cy: h / 2, rx: w / 2, ry: h / 2 })
      break
    case 'line':
      node = svgNode('line', { x1: 0, y1: 0, x2: w, y2: h })
      break
    case 'polygon':
      node = svgNode('polygon', {
        points: p.points.map(([x, y]) => `${(x * w) / 100},${(y * h) / 100}`).join(' '),
      })
      break
    case 'path': {
      const [x, y, bw, bh] = p.box
      node = svgNode('path', {
        d: readPath(p.path) ? p.path : '',
        transform: `scale(${w / bw} ${h / bh}) translate(${-x} ${-y})`,
      })
      break
    }
    case 'text':
      node = svgNode('text', {
        x: w / 2,
        y: h * 0.84,
        'font-family': fonts[p.font],
        'font-weight': p.bold ? 800 : 500,
        'font-size': h,
        'text-anchor': 'middle',
        textLength: w,
        lengthAdjust: 'spacingAndGlyphs',
      })
      lettering(node, p.text)
      break
  }
  if (p.channel) node.setAttribute('opacity', `var(--${p.channel},1)`)
  group.append(node)
  return group
}
export function drawingNode(d: Drawing) {
  const svg = svgNode('svg', {
    viewBox: `0 0 ${d.w} ${d.h}`,
    preserveAspectRatio: 'none',
    'aria-hidden': 'true',
  })
  svg.style.overflow = 'hidden'
  for (const p of d.parts) if (!p.hidden) svg.append(shapeNode(p))
  return svg
}
