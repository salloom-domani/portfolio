import { themes, palette } from './themes.ts'
import { HEIGHT, signs } from './model.ts'
import { bottomY } from './grid.ts'
import { foot } from './navigation.ts'
import { showPlatforms } from './platforms.ts'
export { showPlatforms }
import type { Layer, Scene, Palette, Drawing } from './types.ts'
import { catalog } from './catalog.ts'
import { damascusTime, drawingNode, lettering, svgNode, updateClock } from './drawing.ts'

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) {
  const node = document.createElement(tag)
  if (cls) node.className = cls
  if (text != null) node.textContent = text
  return node
}
export function colors(
  room: Pick<Scene, 'theme'> & Partial<Pick<Scene, 'floor' | 'grid' | 'accent'>>,
): Palette {
  const theme = { ...themes[room.theme] }
  if (room.accent) theme.accent = room.accent
  const tones = palette(theme)
  return {
    ...theme,
    ...tones,
    floor: room.floor || tones.fl0,
    grid: room.grid || tones.fl1,
    chest: tones.neon,
    eyeC: tones.neon,
    ink: theme.accent,
  }
}
export function paint(target: HTMLElement | SVGElement, vars: Record<string, string | number>) {
  for (const [k, v] of Object.entries(vars)) target.style.setProperty('--' + k, String(v))
}
export function vector(art: string) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  const use = document.createElementNS(svg.namespaceURI, 'use')
  use.setAttribute('href', '/art.svg#' + art)
  svg.setAttribute('aria-hidden', 'true')
  svg.append(use)
  return svg
}
export function artwork(o: Layer): HTMLElement | SVGElement {
  let art: HTMLElement | SVGElement
  if (o.drawing) art = drawingNode(o.drawing)
  else if (o.art === 'text') {
    art = el('div', 'writing')
    lettering(art, o.text)
    art.style.fontSize = o.fontSize + 'px'
  } else if (['box', 'circle'].includes(o.art)) {
    art = el('div', 'geometry')
    art.style.borderRadius = o.art === 'circle' ? '50%' : o.radius + 'px'
  } else if (o.art === 'image') {
    art = Object.assign(el('img'), { alt: '', src: o.image, draggable: false })
  } else art = vector(o.art)
  if (!o.drawing && Object.hasOwn(signs, o.art)) {
    const key = o.art as keyof typeof signs
    const { w, h } = catalog[key]
    art.setAttribute('viewBox', `0 0 ${w} ${h}`)
    art.setAttribute('preserveAspectRatio', 'none')
    const letter = (
      text: string,
      {
        x,
        y,
        color,
        bold,
        anchor = 'middle',
      }: { x: number; y: number; color: string; bold?: boolean; anchor?: string },
      size: number,
    ) => {
      const node = document.createElementNS(art.namespaceURI, 'text')
      lettering(node, text)
      const attrs = {
        x,
        y,
        fill: `var(--${color})`,
        'text-anchor': anchor,
        'font-size': size,
        'font-weight': bold ? 800 : 600,
        'font-family': bold ? 'Inter, sans-serif' : 'JetBrains Mono, monospace',
        'letter-spacing': bold ? 2 : 0,
      }
      for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value))
      art.append(node)
    }
    letter(o.text, signs[key], o.fontSize)
    if (o.art === 'whiteboard') letter(o.detail, { x: 264, y: 32, anchor: 'end', color: 'grM' }, 16)
  }
  paint(art, o.colors)
  return art
}
// Use the ground contact, not the sprite's top or animated transform. Equal
// depths keep the DOM order from room.objects, so manual ordering breaks ties.
export function drawDepth(o: Layer, guideY?: number) {
  // The world is an isolated stacking context. Its wall sits behind the
  // illustrated decks, including the two raised against the skirting.
  if (o.art === 'wall-panels') return -1
  if (o.plane === 'base') return 0
  if (o.plane === 'floor') return 1
  const y = o.id === 'jev' ? (guideY ?? foot(o)[1]) : bottomY(o)
  return 3 + HEIGHT + Math.round(y + (o.sortOffset ?? 0))
}
export function place(node: HTMLElement, o: Layer) {
  if (node.dataset.id) Object.assign(node.style, { zIndex: drawDepth(o) })
  Object.assign(node.style, {
    left: o.x + 'px',
    top: o.y + 'px',
    width: o.w + 'px',
    height: o.h + 'px',
    transform: `rotate(${o.angle}deg)`,
  })
}
export function artStyle(o: Layer) {
  return {
    opacity: o.opacity / 100,
    '--motion': o.motion,
    '--duration': o.duration + 's',
    '--amount': o.amount,
    '--flip': o.flip ? -1 : 1,
  }
}
export function labelStyle(o: Layer) {
  return { marginLeft: o.labelX + 'px', top: `calc(100% + ${o.labelY}px)`, fontSize: o.labelSize + 'px' }
}
export function objectNode(o: Layer) {
  const clickable = o.action !== 'none' || (o.trigger === 'click' && o.motion !== 'none')
  const node = el(clickable ? 'button' : 'div', 'object')
  node.dataset.id = o.id
  node.dataset.plane = o.plane
  node.dataset.art = o.art
  const name = o.label || o.name
  if (o.action === 'home') node.title = 'Send Jev home'
  node.setAttribute('aria-label', node.title ? `${name}: ${node.title}` : name)
  node.classList.toggle('locked', o.locked)
  if (!clickable && o.trigger !== 'hover') node.style.pointerEvents = 'none'
  const art = el('div', `art ${o.trigger}`)
  for (const [key, value] of Object.entries(artStyle(o))) art.style.setProperty(key, String(value))
  art.append(artwork(o))
  node.append(art)
  if (o.label) {
    const label = el('span', 'object-label', o.label)
    Object.assign(label.style, labelStyle(o))
    node.append(label)
  }
  place(node, o)
  return node
}
export function platformArt(drawing?: Drawing | null) {
  const svg = drawing ? drawingNode(drawing) : vector('platforms')
  svg.classList.add('platforms')
  return svg
}
// Use the painted alpha, not the sprite box. Discard faint cast shadows
// before expanding the mask so the contour hugs the furniture itself.
function outlineFilter(id: string) {
  const svg = svgNode('svg', { width: 0, height: 0, 'aria-hidden': 'true' })
  svg.style.position = 'absolute'
  const filter = svgNode('filter', {
    id,
    x: '-60%',
    y: '-60%',
    width: '220%',
    height: '220%',
    'color-interpolation-filters': 'sRGB',
  })
  const alpha = (slope: number, intercept: number) => {
    const transfer = svgNode('feComponentTransfer')
    transfer.append(svgNode('feFuncA', { type: 'linear', slope, intercept }))
    return transfer
  }
  const merge = svgNode('feMerge')
  merge.append(svgNode('feMergeNode'), svgNode('feMergeNode', { in: 'SourceGraphic' }))
  const mask = alpha(17, -1.35)
  mask.setAttribute('result', 'contour')
  filter.append(
    alpha(6, -1.95),
    svgNode('feGaussianBlur', { stdDeviation: 2.4 }),
    mask,
    svgNode('feFlood', { 'flood-color': 'var(--accent)' }),
    svgNode('feComposite', { in2: 'contour', operator: 'in' }),
    merge,
  )
  svg.append(filter)
  return svg
}

// One minute-aligned timer per mounted scene (not per object). Read the
// actual time after sleep or tab suspension rather than incrementing minutes.
export function roomEffects(host: HTMLElement, id: string) {
  const filter = outlineFilter(id)
  host.append(filter)
  host.style.setProperty('--contour', `url(#${id})`)
  let timer: number
  function tick() {
    clearTimeout(timer)
    const now = new Date()
    const time = damascusTime(now)
    for (const clock of host.querySelectorAll('[data-clock]')) updateClock(clock, time)
    timer = window.setTimeout(tick, 60000 - (now.getTime() % 60000))
  }
  tick()
  document.addEventListener('visibilitychange', tick)
  return () => {
    clearTimeout(timer)
    document.removeEventListener('visibilitychange', tick)
    filter.remove()
    host.style.removeProperty('--contour')
  }
}
export function draw(world: HTMLElement, room: Scene) {
  paint(world, colors(room))
  world.replaceChildren(...room.objects.filter((o) => !o.hidden).map(objectNode))
  if (showPlatforms(room)) world.prepend(platformArt(room.platforms?.drawing))
}
export async function api<T = unknown>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(
    '/api/' + path,
    body === undefined
      ? {}
      : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
  )
  if (!res.headers.get('content-type')?.includes('application/json')) throw Error('Server error. Try again.')
  const data = await res.json()
  if (!res.ok) throw Error(data.error)
  return data
}
