import { catalog } from '../../../public/catalog.ts'
import type { Layer, Template, Drawing, Kind } from '../../../public/types.ts'
import { artwork } from '../../../public/render.ts'
import { clockToken, part, svgNode } from '../../../public/drawing.ts'

let symbols: Document | undefined
const round = (n: number) => Math.round(n * 1000) / 1000

// Only the packaged, trusted sprite is parsed. Flatten its nested SVG transforms
// into editable primitives. The stored document never includes DOM or markup.
export async function toDrawing(o: Layer | Template): Promise<Drawing> {
  if (o.drawing) return structuredClone(o.drawing)
  if (!('art' in o)) throw Error('Missing template drawing.')
  const { w, h } = catalog[o.art as keyof typeof catalog] ?? o
  const ink = o.colors.ink ?? 'var(--ink)'
  if (['text', 'box', 'circle'].includes(o.art)) {
    const kind = o.art === 'text' ? 'text' : o.art === 'box' ? 'rect' : 'ellipse'
    const height = kind === 'text' ? o.fontSize : h
    return {
      w,
      h,
      parts: [
        part(kind, { x: 0, y: (h - height) / 2, w, h: height, fill: ink, text: o.text, radius: o.radius }),
      ],
    }
  }
  return importSymbol(o.art, w, h, artwork(o).querySelectorAll('text'))
}

export async function importSymbol(
  id: string,
  w: number,
  h: number,
  labels: Iterable<Element> = [],
): Promise<Drawing> {
  if (!symbols) {
    const res = await fetch('/art.svg')
    if (!res.ok) throw Error('Could not load the vector library.')
    symbols = new DOMParser().parseFromString(await res.text(), 'image/svg+xml')
  }
  const symbol = symbols.getElementById(id)
  if (!symbol) throw Error('This asset is not a vector object.')
  const svg = svgNode('svg', { width: w, height: h })
  svg.style.cssText = 'position:fixed;left:-6000px;top:0;visibility:hidden'
  for (const node of symbol.children) svg.append(document.importNode(node, true))
  for (const text of labels) svg.append(text)
  document.body.append(svg)
  try {
    const parts = Array.from(
      svg.querySelectorAll<SVGGraphicsElement>('rect,circle,ellipse,path,text'),
      (node) => {
        const kind = node.localName === 'circle' ? 'ellipse' : node.localName
        const bounds = node.getBBox(),
          matrix = svg.getScreenCTM()!.inverse().multiply(node.getScreenCTM()!)
        const center = new DOMPoint(
          bounds.x + bounds.width / 2,
          bounds.y + bounds.height / 2,
        ).matrixTransform(matrix)
        // A reflected group (e.g. Jev’s opposite arm) is a flip plus a
        // rotation, not a 180° rotation. Preserve it when flattening the sprite.
        const flip = matrix.a * matrix.d - matrix.b * matrix.c < 0,
          scale = Math.hypot(matrix.a, matrix.b),
          width = Math.max(0.01, bounds.width * scale),
          height = Math.max(0.01, bounds.height * scale)
        let opacity = 100,
          channel = ''
        for (let n: SVGElement | null = node; n && n !== svg; n = n.parentElement as SVGElement | null) {
          const attr = n.getAttribute('opacity') || n.style.opacity
          if (!attr) continue
          if (attr.startsWith('var(')) channel = attr.slice(6, -1)
          else opacity *= Number(attr)
        }
        let fill = node.getAttribute('fill') || 'none'
        if (fill.startsWith('rgba(')) {
          opacity *= Number(fill.split(',').at(-1)!.slice(0, -1))
          fill = fill.startsWith('rgba(0') ? '#000000' : '#ffffff'
        }
        const p = part(kind as Kind, {
          x: round(center.x - width / 2),
          y: round(center.y - height / 2),
          w: round(width),
          h: round(height),
          flip,
          angle: round(((Math.atan2(matrix.b, matrix.a) * 180) / Math.PI + (flip ? 180 : 0)) % 360),
          radius: kind === 'rect' ? round(scale * Number(node.getAttribute('rx'))) : 0,
          fill,
          opacity: round(opacity),
          channel,
          stroke: node.getAttribute('stroke') || 'none',
          weight: Number(node.getAttribute('stroke-width') || 1) * (kind === 'path' ? 1 : scale),
        })
        const group = node.closest('[data-name]')?.getAttribute('data-name')
        if (group) p.name = `${group} · ${p.name}`.slice(0, 60)
        if (kind === 'path') {
          p.path = node.getAttribute('d') ?? ''
          p.box = [bounds.x, bounds.y, bounds.width || width, bounds.height || height]
        }
        if (kind === 'text') {
          p.text = node.hasAttribute('data-clock') ? clockToken : (node.textContent ?? '')
          p.font = node.getAttribute('font-family')?.includes('Mono') ? 'mono' : 'sans'
          p.bold = Number(node.getAttribute('font-weight')) >= 700
          p.h = Number(node.getAttribute('font-size'))
          p.y = round(Number(node.getAttribute('y')) - 0.84 * p.h)
        }
        return p
      },
    )
    return { w, h, parts }
  } finally {
    svg.remove()
  }
}
