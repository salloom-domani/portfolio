import { svgNode } from './drawing.ts'
import { clamp } from './model.ts'
import { artwork } from './render.ts'
import type { Layer } from './types.ts'

// Screen Y grows south. Quantize the actual path segment, including a partial
// first/last segment, rather than looking at the destination through a wall.
const compass = ['e', 'se', 's', 'sw', 'w', 'nw', 'n', 'ne'] as const
export function heading(dx: number, dy: number) {
  return compass[(Math.round((Math.atan2(dy, dx) * 4) / Math.PI) + 8) % 8]
}

export const commands = { home: 'Go home', wave: 'Wave', dance: 'Dance', spin: 'Spin' }
export type Command = keyof typeof commands
export function guideCommand(input: string): Command | undefined {
  const q = input
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/^(?:hey )?jev /, '')
    .replace(/^please /, '')
    .replace(/ (?:please|jev)$/, '')
  if (/^(?:(?:go|return|head|come|go back|back) (?:to )?)?home$/.test(q)) return 'home'
  if (['back to base', 'back to the dock', 'go to the dock', 'dock', 'recharge'].includes(q)) return 'home'
  if (['wave', 'hello', 'hi', 'say hi'].includes(q)) return 'wave'
  if (q === 'dance' || q === 'spin') return q
}

const duration = {
  wave: 1700,
  present: 2100,
  scan: 2100,
  cheer: 1500,
  think: 1800,
  dock: 1050,
  dance: 3100,
  spin: 1100,
}
type Pose = keyof typeof duration | 'idle' | 'fly' | 'listen'
export function arrival(art: Layer['art']): Pose {
  switch (art) {
    case 'bookshelf':
      return 'wave'
    case 'lab-bench':
      return 'scan'
    case 'paint-cabinet':
      return 'cheer'
    default:
      return 'present'
  }
}

// Reuse the stock drawing's own paths. Each joint has a separate transform
// so a gesture can't override pathfinding, depth, a custom tint or a flip.
function rig(svg: SVGSVGElement) {
  const use = (part: string) => svgNode('use', { href: `/art.svg#jev-${part}`, class: `j-${part}` })
  const group = (name: string, ...children: SVGElement[]) => {
    const node = svgNode('g', { class: 'j-' + name })
    node.append(...children)
    return node
  }
  const right = group('right', use('arm'))
  right.setAttribute('transform', 'translate(64 0) scale(-1 1)')
  const head = group(
    'head',
    use('pin'),
    use('helmet'),
    group('display', use('visor'), use('face')),
    use('rear'),
    use('profile'),
    use('ear'),
    svgNode('circle', { class: 'j-signal', cx: 32, cy: 3, r: 4, fill: 'var(--neon)' }),
    svgNode('path', { class: 'j-beam', d: 'M23 27 H41 L63 63 Q32 71 1 63Z', fill: 'var(--neon)' }),
  )
  const body = group(
    'body',
    use('exhaust'),
    use('jet'),
    right,
    group('left', use('arm')),
    use('shell'),
    use('core'),
    use('pack'),
    head,
  )
  svg.setAttribute('viewBox', '0 0 64 80')
  svg.setAttribute('preserveAspectRatio', 'none')
  svg.replaceChildren(body)
}

export function guideAvatar(guide: Layer) {
  const svg = artwork(guide) as SVGSVGElement
  if (!guide.drawing) rig(svg)
  return svg
}

export function animateGuide(bot: HTMLElement, guide: Layer, reduced: boolean) {
  const svg = bot.querySelector<SVGSVGElement>('.art > svg')!
  if (!guide.drawing) rig(svg)
  else bot.classList.add('customGuide')
  let timer: number | undefined
  const events = new AbortController()
  const opts = { signal: events.signal }
  function face(sign: number) {
    bot.style.setProperty('--facing', String(sign * (guide.flip ? -1 : 1)))
  }
  function pose(next: Pose, side = 0) {
    clearTimeout(timer)
    delete bot.dataset.direction
    bot.style.removeProperty('--facing')
    bot.style.removeProperty('--look-x')
    bot.style.removeProperty('--look-y')
    bot.dataset.pose = reduced ? 'idle' : next
    if (reduced) return
    if (side) face(Math.sign(side))
    if (next === 'idle' || next === 'fly' || next === 'listen') return
    // Restart a gesture even on consecutive requests for the same pose.
    for (const animation of svg.getAnimations({ subtree: true })) {
      if (animation.effect instanceof KeyframeEffect && animation.effect.getTiming().iterations !== Infinity)
        animation.currentTime = 0
    }
    timer = window.setTimeout(() => pose('idle'), duration[next])
  }
  function turn(dx: number, dy: number) {
    if (reduced || (!dx && !dy)) return
    const dir = heading(dx, dy)
    if (bot.dataset.direction === dir) return
    bot.dataset.direction = dir
    face(dir.includes('w') ? -1 : 1)
  }
  if (!reduced) {
    bot.addEventListener(
      'pointerenter',
      (e) => {
        if (e.pointerType === 'mouse' && bot.dataset.pose === 'idle') pose('wave')
      },
      opts,
    )
    bot.addEventListener(
      'pointermove',
      (e) => {
        if (!['idle', 'wave'].includes(bot.dataset.pose ?? '')) return
        const box = bot.getBoundingClientRect()
        const x = clamp((e.clientX - box.left) / box.width - 0.5, -0.5, 0.5)
        const y = clamp((e.clientY - box.top) / box.height - 0.38, -0.5, 0.5)
        bot.style.setProperty('--look-x', `${x * (guide.flip ? -6 : 6)}px`)
        bot.style.setProperty('--look-y', `${y * 4}px`)
      },
      opts,
    )
    bot.addEventListener(
      'pointerleave',
      () => {
        bot.style.removeProperty('--look-x')
        bot.style.removeProperty('--look-y')
      },
      opts,
    )
  }
  pose('idle')
  return {
    pose,
    turn,
    dispose() {
      clearTimeout(timer)
      events.abort()
    },
  }
}
