import { catalog } from './catalog.ts'
import { HEIGHT, WIDTH } from './model.ts'
import { artwork, el, paint, vector } from './render.ts'
import { showPlatforms } from './platforms.ts'
import type { Scene } from './types.ts'

// The crown is above row zero, not part of the editable floor grid.
export const CROWN_HEIGHT = 80
export function wallParts(room: Scene) {
  // Only extend the stock backdrop. Never repeat an edited drawing or an
  // interactive layer into the extra space outside the room.
  const wall = room.objects.find(
    (o) => !o.hidden && o.art === 'wall-panels' && !o.drawing && !o.angle && o.w === WIDTH,
  )
  const raised = wall?.y === 0 && wall.h === catalog['wall-panels'].h
  const pipe = raised
    ? room.objects.find(
        (o) =>
          !o.hidden &&
          o.art === 'service-pipe' &&
          o.y === 0 &&
          o.w === catalog['service-pipe'].w &&
          o.h === catalog['service-pipe'].h &&
          !o.angle &&
          !o.drawing,
      )
    : undefined
  const sides = raised && showPlatforms(room)
  return { wall, raised, pipe, sides, extendDeck: sides && !room.platforms?.drawing }
}

// Both the visitor frame and Studio use this same non-interactive surround.
// The visitor supplies viewport-dependent margins; Studio fits it at its
// natural size and zooms/pans the whole composition as a unit.
export function mountWalls(
  frame: HTMLElement,
  { wall, raised, pipe, sides, extendDeck }: ReturnType<typeof wallParts>,
) {
  const edges = el('div', 'wallEdges')
  edges.setAttribute('aria-hidden', 'true')
  frame.prepend(edges)
  const crown = el('div', 'wallCrown')
  const extension = pipe ? artwork(pipe) : null
  if (extension && pipe) {
    extension.setAttribute('viewBox', `0 0 ${pipe.w} 60`)
    extension.setAttribute('preserveAspectRatio', 'none')
    extension.firstElementChild!.setAttribute('height', String(pipe.h))
    Object.assign(extension.style, {
      width: pipe.w + 'px',
      top: '24px',
      height: 'calc(100% - 23px)',
      overflow: 'hidden',
      opacity: pipe.opacity / 100,
    })
  }
  if (raised && wall) {
    if (!wall.flip) edges.classList.add('continueConduits')
    crown.setAttribute('aria-hidden', 'true')
    crown.style.opacity = String(wall.opacity / 100)
    paint(crown, wall.colors)
    frame.prepend(crown)
  }
  let edgeCount = -1
  function extendWall(count: number) {
    if (!wall || count === edgeCount) return
    edgeCount = count
    edges.replaceChildren()
    if (raised) {
      crown.replaceChildren()
      crown.style.width = (2 * count + 1) * WIDTH + 'px'
      for (let i = 0; i <= 2 * count; i++) {
        const rail = vector('wall-cap')
        rail.classList.add('ceiling')
        rail.classList.toggle('repeat', i !== count)
        rail.style.left = i * WIDTH + 'px'
        if (wall.flip) rail.style.transform = 'scaleX(-1)'
        crown.append(rail)
      }
      if (extension && pipe) {
        extension.style.left = count * WIDTH + pipe.x + 'px'
        crown.append(extension)
      }
    }
    for (let i = 1; i <= count; i++) {
      for (const side of [-1, 1]) {
        const panel = artwork(wall)
        if (raised) panel.classList.add('lowerWall')
        Object.assign(panel.style, {
          left: side * i * WIDTH + 'px',
          top: wall.y + 'px',
          width: WIDTH + 'px',
          height: wall.h + 'px',
          opacity: wall.opacity / 100,
          transform: wall.flip ? 'scaleX(-1)' : '',
        })
        edges.append(panel)
      }
    }
  }
  return (scale: number, inset: number, headroom: number, extraHeight = 0) => {
    const width = WIDTH * scale
    const repeats = Math.min(8, Math.ceil(inset / width))
    frame.classList.toggle('sideRails', sides && inset > 20 * scale)
    frame.classList.toggle('tallDeck', extendDeck && extraHeight > 0.1)
    if (sides)
      paint(frame, {
        inset: inset + 'px',
        deckEnd: headroom + HEIGHT * scale + 'px',
        parapetWidth: 399 * scale + 'px',
        platformWidth: 340 * scale + 'px',
        rail: 12 * scale + 'px',
        leftEdge: headroom + 296 * scale + 'px',
        join: (670 - 296) * scale + 'px',
        rightEdge: headroom + 119 * scale + 'px',
      })
    if (raised && wall) {
      crown.style.left = inset - repeats * width + 'px'
      crown.style.transform = `scale(${scale})`
      const capHeight = headroom / scale
      crown.style.height = capHeight + 0.5 + 'px'
      // Stretch only straight conduits; the rail and valve stay round.
      paint(crown, { railScale: CROWN_HEIGHT / capHeight })
      paint(edges, { extra: inset / scale + 'px', ...wall.colors })
    }
    edges.style.top = headroom + 'px'
    edges.style.left = inset + 'px'
    edges.style.transform = `scale(${scale})`
    extendWall(repeats)
  }
}
