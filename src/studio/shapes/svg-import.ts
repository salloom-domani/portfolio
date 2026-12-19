import { part, readPath, svgNode, validDrawing } from '../../../public/drawing.ts'
import type { Shape, Drawing } from '../../../public/types.ts'
import { bounds } from '../selection.ts'

type Attributes = Record<string, string>
type Geometry = Pick<Shape, 'kind' | 'x' | 'y' | 'w' | 'h'> & Partial<Shape>

const round = (n: number) => Math.round(n * 1000) / 1000
const numberPattern = /^[+-]?(?:\d*\.\d+|\d+\.?)(?:e[+-]?\d+)?(?:px)?$/i
function number(value: unknown, fallback = 0) {
  if (value == null || value === '') return fallback
  const text = String(value).trim()
  if (!numberPattern.test(text) || Math.abs(parseFloat(text)) > 100000)
    throw Error('Use numeric SVG coordinates or px units.')
  return parseFloat(text)
}
function values(value: string) {
  return value
    .trim()
    .split(/[\s,]+/)
    .map((n) => number(n))
}
const allowed = ['rect', 'circle', 'ellipse', 'line', 'polygon', 'polyline', 'path', 'text']
const styles = [
  'fill',
  'color',
  'stroke',
  'stroke-width',
  'fill-opacity',
  'stroke-opacity',
  'font-size',
  'font-weight',
  'font-family',
  'text-anchor',
]
function opacity(value: string) {
  if (!value) return 1
  const n = value.endsWith('%') ? number(value.slice(0, -1)) / 100 : number(value)
  return Math.max(0, Math.min(1, n))
}
function paint(value: string, color: string, ctx: CanvasRenderingContext2D): [string, number] {
  if (value === 'none') return ['none', 1]
  if (value.toLowerCase() === 'currentcolor') value = color
  if (
    !/^(?:#[\da-f]+|[a-z]+|(?:rgba?|hsla?)\([\d.,%+\s/\-]+\))$/i.test(value) ||
    !CSS.supports('color', value)
  )
    throw Error('Only solid SVG fills and strokes are supported. Flatten gradients and patterns first.')
  ctx.clearRect(0, 0, 1, 1)
  ctx.fillStyle = value
  ctx.fillRect(0, 0, 1, 1)
  const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data
  return [a ? '#' + [r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('') : 'none', a / 255]
}
function matrixFor(value: string) {
  if (!value) return new DOMMatrix()
  if (
    value.length > 4096 ||
    value
      .replace(/(?:translate|rotate|scale|matrix|skewX|skewY)\s*\([\d.,+\sEe-]+\)/g, '')
      .replace(/[\s,]/g, '')
  )
    throw Error('Unsupported SVG transform.')
  const g = svgNode('g', { transform: value }),
    t = g.transform.baseVal.consolidate()
  if (!t) throw Error('Invalid SVG transform.')
  return DOMMatrix.fromMatrix(t.matrix)
}
function localGeometry(
  node: Element,
  tag: string,
  style: Attributes,
  measure: CanvasRenderingContext2D,
  view: number[],
): Geometry {
  const get = (k: string) => node.getAttribute(k),
    n = (k: string, fallback?: number) => {
      const value = get(k)?.trim()
      if (!value?.endsWith('%')) return number(value, fallback)
      const dim =
        k === 'r'
          ? Math.hypot(view[2], view[3]) / Math.SQRT2
          : ['height', 'y', 'cy', 'ry', 'y1', 'y2'].includes(k)
            ? view[3]
            : view[2]
      return (number(value.slice(0, -1)) * dim) / 100
    }
  if (tag === 'rect')
    return { kind: 'rect', x: n('x'), y: n('y'), w: n('width'), h: n('height'), radius: n('rx', n('ry')) }
  if (tag === 'circle' || tag === 'ellipse') {
    const rx = n('rx', n('r')),
      ry = n('ry', n('r'))
    return { kind: 'ellipse', x: n('cx') - rx, y: n('cy') - ry, w: rx * 2, h: ry * 2 }
  }
  if (tag === 'text') {
    const text = (node.textContent ?? '').trim(),
      h = number(style['font-size'], 16),
      bold = style['font-weight'] === 'bold' || Number(style['font-weight']) >= 600
    const font = /mono/i.test(style['font-family'])
      ? 'mono'
      : style['font-family'] === 'serif'
        ? 'serif'
        : 'sans'
    measure.font = `${bold ? 'bold' : 'normal'} ${h}px ${font === 'mono' ? 'monospace' : 'sans-serif'}`
    const w = measure.measureText(text).width
    return {
      kind: 'text',
      x: n('x') - w * (style['text-anchor'] === 'middle' ? 0.5 : style['text-anchor'] === 'end' ? 1 : 0),
      y: n('y') - 0.84 * h,
      w,
      h,
      text,
      font,
      bold,
    }
  }
  if (tag === 'line') {
    const x1 = n('x1'),
      x2 = n('x2'),
      y1 = n('y1'),
      y2 = n('y2')
    return {
      kind: 'line',
      x: Math.min(x1, x2),
      y: Math.min(y1, y2),
      w: Math.abs(x1 - x2),
      h: Math.abs(y1 - y2),
      flip: x1 > x2 !== y1 > y2,
    }
  }
  let path = get('d') ?? ''
  if (tag === 'polygon' || tag === 'polyline') {
    const a = values(get('points') || '')
    if (a.length % 2 || a.length < 4 || a.length > 2048)
      throw Error('Invalid or excessively long SVG points list.')
    const pts = Array.from({ length: a.length / 2 }, (_, i) => [a[i * 2], a[i * 2 + 1]])
    if (tag === 'polygon' && pts.length >= 3 && pts.length <= 128) {
      const xs = pts.map((p) => p[0]),
        ys = pts.map((p) => p[1]),
        x = Math.min(...xs),
        y = Math.min(...ys),
        w = Math.max(...xs) - x,
        h = Math.max(...ys) - y
      if (w && h)
        return {
          kind: 'polygon',
          x,
          y,
          w,
          h,
          points: pts.map(([px, py]) => [round(((px - x) * 100) / w), round(((py - y) * 100) / h)]),
        }
    }
    path = 'M' + pts.map((p) => p.join(' ')).join('L') + (tag === 'polygon' ? 'Z' : '')
  }
  if (!readPath(path)) throw Error('Invalid SVG path or path longer than 4096 characters.')
  // Only a freshly constructed numeric path is measured, never pasted DOM.
  const svg = svgNode('svg', { width: 0, height: 0 }),
    probe = svgNode('path', { d: path })
  svg.style.cssText = 'position:fixed;visibility:hidden'
  svg.append(probe)
  document.body.append(svg)
  try {
    const { x, y, width: w, height: h } = probe.getBBox()
    return { kind: 'path', x, y, w, h, path }
  } finally {
    svg.remove()
  }
}

// Parse inert XML and explicitly translate supported values to studio primitives.
// Never insert, clone or serialize an incoming element into the live document.
export function importSVG(input: string, drawing: Drawing, currentColor = '#cdd6f4') {
  let text = input.trim()
  if (!text || text.length > 512000 || /<!DOCTYPE|<!ENTITY/i.test(text))
    throw Error('Paste SVG markup without a doctype (up to 500 KB).')
  if (/<\?xml-stylesheet\b|<(?:[\w.-]+:)?script\b|\son[a-z]+\s*=/i.test(text))
    throw Error('Remove scripts, event handlers and external stylesheets before importing SVG.')
  const fragment = /^<(?:g|rect|circle|ellipse|line|polygon|polyline|path|text)\b/i.test(text)
  if (fragment) text = `<svg xmlns="http://www.w3.org/2000/svg">${text}</svg>`
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml'),
    root = doc.documentElement
  if (root.localName !== 'svg' || doc.querySelector('parsererror'))
    throw Error('Expected valid <svg> markup or a vector shape.')
  if (doc.getElementsByTagName('*').length > 1800) throw Error('Too many SVG elements.')
  const vb = root.getAttribute('viewBox')
  const dimension = (key: string, fallback: number) => {
    const value = root.getAttribute(key)
    return value?.endsWith('%') ? (fallback * number(value.slice(0, -1))) / 100 : number(value, fallback)
  }
  const view = vb ? values(vb) : [0, 0, dimension('width', drawing.w), dimension('height', drawing.h)]
  if (view.length !== 4 || view[2] <= 0 || view[3] <= 0) throw Error('Invalid SVG dimensions.')
  const scale = Math.min(drawing.w / view[2], drawing.h / view[3])
  const frame = new DOMMatrix()
    .translate((drawing.w - view[2] * scale) / 2, (drawing.h - view[3] * scale) / 2)
    .scale(scale)
    .translate(-view[0], -view[1])
  const result: Shape[] = [],
    ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!
  function visit(node: Element, parent: Attributes, matrix: DOMMatrix, alpha: number, depth: number) {
    if (depth > 32) throw Error('Too many nested SVG groups.')
    const tag = node.localName
    if (['title', 'desc', 'metadata', 'defs'].includes(tag)) return
    if (tag !== 'g' && node !== root && !allowed.includes(tag))
      throw Error(`Unsupported SVG element: ${tag}. Use simple vector shapes.`)
    const inline = Object.fromEntries(
      (node.getAttribute('style') || '').split(';').map((s) => s.split(':').map((v) => v.trim())),
    )
    const attr = (k: string): string => inline[k] || node.getAttribute(k) || ''
    if (attr('display') === 'none' || attr('visibility') === 'hidden') return
    if (['mask', 'filter', 'clip-path'].some((k) => attr(k) && attr(k) !== 'none'))
      throw Error('Flatten SVG masks, filters and clipping before pasting.')
    const style = { ...parent }
    for (const k of styles) if (attr(k) && attr(k) !== 'inherit') style[k] = attr(k)
    const m = matrix.multiply(matrixFor(attr('transform'))),
      op = alpha * opacity(attr('opacity'))
    if (node === root || tag === 'g') {
      for (const child of node.children) visit(child, style, m, op, depth + 1)
      return
    }
    if (result.length + drawing.parts.length >= 400) throw Error('Maximum 400 shapes per object.')
    const sx = Math.hypot(m.a, m.b),
      sy = Math.hypot(m.c, m.d)
    if (!sx || !sy || !op) return
    if (Math.abs(m.a * m.c + m.b * m.d) > sx * sy * 0.0001)
      throw Error('Flatten skewed SVG transforms first.')
    const [fill, fa] = paint(tag === 'line' ? 'none' : style.fill, style.color, ctx),
      [stroke, sa] = paint(style.stroke, style.color, ctx)
    if (fill === 'none' && stroke === 'none') return
    const g = localGeometry(node, tag, style, ctx, view)
    if (g.w < 0 || g.h < 0 || (!g.w && !g.h)) return
    const center = m.transformPoint({ x: g.x + g.w / 2, y: g.y + g.h / 2 })
    const w = g.w ? Math.max(0.01, round(g.w * sx)) : Math.max(0.01, sx * 0.001),
      h = g.h ? Math.max(0.01, round(g.h * sy)) : Math.max(0.01, sy * 0.001)
    const mirrored = m.a * m.d - m.b * m.c < 0
    const p = part(g.kind, {
      ...g,
      w,
      h,
      x: round(center.x - w / 2),
      y: round(center.y - h / 2),
      angle: round(((Math.atan2(m.b, m.a) * 180) / Math.PI + (mirrored ? 180 : 0)) % 360),
      flip: mirrored !== !!g.flip,
      radius: round((g.radius || 0) * sx),
      fill,
      stroke,
      weight: stroke === 'none' ? 1 : round(number(style['stroke-width'], 1) * (g.kind === 'path' ? 1 : sx)),
      opacity: round(
        100 *
          op *
          (fill !== 'none' ? fa * opacity(style['fill-opacity']) : sa * opacity(style['stroke-opacity'])),
      ),
    })
    if (g.kind === 'path') p.box = [g.x, g.y, g.w || Math.max(0.001, w / sx), g.h || Math.max(0.001, h / sy)]
    p.name = (attr('aria-label') || node.id || p.name).slice(0, 60)
    result.push(p)
  }
  visit(root, { fill: '#000000', stroke: 'none', color: currentColor }, frame, 1, 0)
  if (!result.length) throw Error('No visible supported shapes found.')
  // Fragments have no viewport. Center the actual art, including paths
  // copied from a much larger document, without enlarging small icons.
  if (fragment || (!vb && !root.hasAttribute('width') && !root.hasAttribute('height'))) {
    const b = bounds(result),
      ratio = Math.min(1, drawing.w / b.w, drawing.h / b.h)
    for (const p of result) {
      p.x = round((p.x - b.x) * ratio + (drawing.w - b.w * ratio) / 2)
      p.y = round((p.y - b.y) * ratio + (drawing.h - b.h * ratio) / 2)
      p.w = Math.max(0.01, round(p.w * ratio))
      p.h = Math.max(0.01, round(p.h * ratio))
      p.radius *= ratio
      if (p.kind !== 'path') p.weight *= ratio
    }
  }
  if (!validDrawing({ ...drawing, parts: result }))
    throw Error('SVG exceeds the supported geometry or text limits.')
  return result
}
