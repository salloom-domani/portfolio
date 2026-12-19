import type { Art, Layer, Room } from './types.ts'
import { catalog, legacyColors } from './catalog.ts'
import { themes } from './themes.ts'
import { checkLayout, COLS, ROWS, TILE, placement, planes, conflict, validMask } from './grid.ts'
import { clockToken, validDrawing } from './drawing.ts'

export const WIDTH = COLS * TILE,
  HEIGHT = ROWS * TILE
export const actions = {
  none: 'Decoration',
  visit: 'Guide to station',
  info: 'Show information',
  link: 'Open link',
  ask: 'Open questions',
  home: 'Send Jev home',
  delegate: 'Run another object’s action',
}
export const motions = {
  none: 'None',
  float: 'Float',
  bounce: 'Bounce',
  pulse: 'Pulse',
  sway: 'Sway',
  spin: 'Spin',
  blink: 'Blink',
  glow: 'Glow',
}
export const triggers = { loop: 'Always', hover: 'On hover / focus', click: 'On click' }
export const extras = { text: 'Text', box: 'Rectangle', circle: 'Ellipse', image: 'Image' }
// Artwork lettering uses the local SVG coordinate system.
export const signs = {
  'jev-poster': { text: 'JEV', x: 40, y: 90.5, size: 11, color: 'aH', bold: true },
  clock: { text: clockToken, x: 34, y: 23, size: 17, color: 'reM' },
  whiteboard: { text: 'f = g + h', x: 24, y: 32, size: 14, color: 'aH', anchor: 'start' },
  arcade: { text: 'PLAY', x: 48, y: 23, size: 15, color: 'seM', bold: true },
  'robot-press': { text: 'RB-2', x: 48, y: 93, size: 13, color: 'W' },
}
export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))
export const shades = (art: Art, includeLegacy = false) => {
  const key = art as keyof typeof catalog
  const available = catalog[key]?.colors ?? ['ink']
  return includeLegacy ? [...available, ...(legacyColors[key] ?? [])] : available
}

export function layer(art: Art, id: string): Layer {
  const sign = signs[art as keyof typeof signs]
  const { name, x, y, w, h } = catalog[art as keyof typeof catalog] ?? {
    name: extras[art as keyof typeof extras] ?? 'Custom object',
    x: 620,
    y: 330,
    w: 200,
    h: 100,
  }
  const base = placement(art)
  return {
    id,
    art,
    name,
    x,
    y,
    w,
    h,
    angle: 0,
    sortOffset: 0,
    opacity: 100,
    flip: false,
    hidden: false,
    locked: false,
    ...base,
    solid: base.plane === 'object' && id !== 'jev',
    drawing: null,
    colors: {},
    motion: 'none',
    trigger: 'loop',
    duration: 2,
    amount: 10,
    action: 'none',
    label: '',
    info: '',
    keywords: '',
    question: '',
    url: '',
    target: '',
    labelX: 0,
    labelY: art === 'bookshelf' ? -69 : 7,
    labelSize: 12,
    text: sign?.text ?? 'Text',
    detail: art === 'whiteboard' ? 'A*' : '',
    fontSize: sign?.size ?? 32,
    radius: 12,
    image: '',
  }
}

const stations: Record<string, string[]> = {
  bookshelf: [
    'About',
    'Who is Salloom?',
    'about, who, background, hobbies, biography, education, story, name',
    'Software engineer who figures things out fast. Draws, models in 3D and makes pixel games. Favourite colour: lapis blue.',
  ],
  workbench: [
    'Work',
    'What has he built?',
    'work, built, build, projects, project, interpreter, programming, languages, experience, portfolio, code, stack',
    'Interpreters, algorithms, product work and game prototypes.',
  ],
  'lab-bench': [
    'Lab',
    'Show me the whiteboard',
    'lab, whiteboard, algorithms, algorithm, pathfinding, experiments, research, puzzles',
    'Algorithms he plays with: solvers, pathfinding, little languages. The whiteboard is never erased.',
  ],
  'paint-cabinet': [
    'Sketchbook',
    'Does he draw?',
    'sketchbook, art, easel, draw, draws, drawing, pixel, 3d, games, animation, design',
    "Pixel art, 3D and animation. I'm one of his sprites, so be nice.",
  ],
  shutter: [
    'Contact',
    'Can I hire him?',
    'contact, door, mailbox, hire, hiring, reach, email, cv, resume, résumé, get in touch, linkedin, github',
    'Interested in working together? Ask about availability and projects.',
  ],
}

function isHomePad(o: Layer) {
  return o.id === o.art && (o.art === 'landing-mat' || o.art === 'charging-dock')
}

export function initialRoom(): Room {
  const linked: Record<string, string> = {
    whiteboard: 'lab-bench',
    mailbox: 'shutter',
    easel: 'paint-cabinet',
  }
  const objects = (Object.keys(catalog) as (keyof typeof catalog)[]).map((art) => {
    const o = layer(art, art)
    o.locked = art === 'wall-panels'
    if (stations[art]) {
      o.action = 'visit'
      ;[o.label, o.question, o.keywords, o.info] = stations[art]
    }
    if (isHomePad(o)) o.action = 'home'
    if (art === 'shutter') o.labelY = 32
    const target = linked[art]
    if (target) Object.assign(o, { action: 'delegate', target })
    if (art === 'jev') Object.assign(o, { motion: 'float', duration: 1.6, amount: 5, action: 'ask' })
    return o
  })
  return {
    schemaVersion: 1,
    title: 'salloom',
    subtitle: 'His lab',
    theme: 0,
    floor: '',
    grid: '',
    accent: '',
    gridSize: 40,
    intro: true,
    speed: 320,
    greeting: 'Ask me anything about him.',
    fallback: "I don't have an answer for that yet. Try one of the stations.",
    objects,
    designs: [],
  }
}

// The 160px wall used to contain a painted-on pipe. Only upgrade that
// stock layout, once: removing the new independent pipe must be permanent.
function upgradeArchitecture(room: Room) {
  const wall = room.objects.find((o) => o.id === 'wall-panels' && o.art === 'wall-panels')
  if (
    !wall ||
    wall.drawing ||
    wall.w !== WIDTH ||
    wall.h !== 160 ||
    wall.x ||
    wall.y ||
    wall.angle ||
    wall.flip
  )
    return
  wall.h = catalog['wall-panels'].h
  for (const o of room.objects) {
    if (o.art === 'clock' && o.text === '9:41' && !o.drawing) o.text = clockToken
  }
  if (
    !wall.hidden &&
    room.objects.length < 150 &&
    ![...room.objects, ...room.designs].some((o) => o.id === 'service-pipe') &&
    !room.objects.some((o) => o.art === 'service-pipe')
  ) {
    const pipe = layer('service-pipe', 'service-pipe')
    // Some rooms have the skyline further right. Leave the glass clear
    // without repositioning a window the owner has moved.
    const skyline = room.objects.find((o) => o.art === 'city-window' && !o.hidden)
    if (skyline && skyline.x < pipe.x && skyline.x + skyline.w > pipe.x) pipe.x += TILE
    if (!conflict(pipe, room.objects)) room.objects.push(pipe)
  }
  const shelf = room.objects.find((o) => o.art === 'bookshelf' && o.id === 'bookshelf')
  if (
    shelf &&
    !shelf.drawing &&
    !shelf.angle &&
    !shelf.y &&
    [0, 36].includes(shelf.x) &&
    shelf.w === 172 &&
    shelf.h === 208 &&
    !shelf.span &&
    shelf.depth === 1 &&
    shelf.plane === 'object'
  ) {
    const { x, w, h, labelY } = layer('bookshelf', shelf.id)
    const next = {
      ...shelf,
      x,
      w,
      h,
      ...placement('bookshelf'),
      labelY: shelf.labelY === 7 ? labelY : shelf.labelY,
    }
    if (!conflict(next, room.objects)) Object.assign(shelf, next)
  }
  // The original room used three instances of the same saved succulent.
  // Keep the template and every independently edited drawing intact.
  const pot = room.designs.find(
    (d) =>
      d.name === 'Succulent' &&
      d.drawing.w === 48 &&
      d.drawing.h === 80 &&
      d.drawing.parts.length === 10 &&
      d.drawing.parts[4].path === 'M6 48 h36 l-4 26 a4 4 0 0 1 -4 3 h-20 a4 4 0 0 1 -4 -3 z',
  )
  if (pot)
    for (const o of room.objects) {
      if (
        o.name !== 'Succulent' ||
        !['succulent', 'drawing'].includes(o.art) ||
        Object.keys(o.colors).length ||
        JSON.stringify(o.drawing) !== JSON.stringify(pot.drawing)
      )
        continue
      if (o.art === 'drawing') o.art = 'plant'
      o.drawing = null
      // Keep the corner planter on the wood, not on the new parapet.
      if (o.x === 36 && o.y === 640 && !conflict({ ...o, y: 580 }, room.objects)) o.y = 580
    }
}

// Old rooms had arbitrary pixel positions and allowed overlaps. Preserve the art
// in place; only legacy conflicts become non-reserving decorations.
export function upgrade(room: Room) {
  // Only enable the original decorations once. Choosing Decoration in
  // Studio later must survive the next restart.
  if (room.schemaVersion === undefined) {
    for (const o of room.objects) {
      if (isHomePad(o) && o.action === 'none' && o.motion === 'none' && !o.drawing) o.action = 'home'
    }
    room.schemaVersion = 1
  }
  for (const o of room.objects) o.sortOffset ??= 0
  if (room.designs !== undefined) {
    upgradeArchitecture(room)
    return room
  }
  room.designs = []
  const converted: Layer[] = []
  for (const o of room.objects) {
    Object.assign(o, placement(o.art), { drawing: null })
    if (o.art === 'bookshelf' && o.h === 208) Object.assign(o, { span: 0, depth: 1, cutouts: [] })
    if (conflict(o, converted)) {
      o.plane = 'decor'
      o.cutouts = []
    }
    if (o.plane === 'decor') o.solid = false
    converted.push(o)
  }
  upgradeArchitecture(room)
  return room
}

const number = (a: number, b: number) => (v: unknown) =>
  typeof v === 'number' && Number.isFinite(v) && v >= a && v <= b
const string = (max: number) => (v: unknown) => typeof v === 'string' && v.length <= max
const bool = (v: unknown) => typeof v === 'boolean'
const color = (v: unknown) => typeof v === 'string' && /^#[a-f0-9]{6}$/i.test(v)
const tint = (v: unknown) => v === '' || color(v)
const member = (choices: object) => (v: unknown) => typeof v === 'string' && Object.hasOwn(choices, v)
export function validURL(raw: unknown) {
  try {
    return (
      typeof raw === 'string' &&
      raw.length <= 2048 &&
      ['https:', 'http:', 'mailto:'].includes(new URL(raw).protocol)
    )
  } catch {
    return false
  }
}
type Rules<T> = { [K in keyof T]: (value: T[K]) => unknown }
function check<T extends object>(obj: T, rules: Rules<T>) {
  if (
    !obj ||
    typeof obj !== 'object' ||
    Array.isArray(obj) ||
    Object.keys(obj).length !== Object.keys(rules).length
  )
    throw Error('Invalid room format')
  for (const k of Object.keys(rules) as (keyof T & string)[])
    if (!Object.hasOwn(obj, k) || !rules[k](obj[k])) throw Error(`Check ${k}`)
}
const blockRules = {
  cutouts: Array.isArray,
  plane: member(planes),
  span: (v: unknown) => Number.isInteger(v) && number(0, COLS)(v),
  depth: (v: unknown) => Number.isInteger(v) && number(0, ROWS)(v),
  solid: bool,
}
export function validate(room: Room) {
  check(room, {
    schemaVersion: (v) => v === 1,
    // Older files omit the platform finish. Validate edited backdrops just
    // like furniture art, but never include them in the reservation grid.
    ...(Object.hasOwn(room, 'platforms')
      ? {
          platforms: (value: Room['platforms']) => {
            if (!value) return false
            check(value, {
              visible: bool,
              drawing: (d) => d === null || (validDrawing(d) && d.w === WIDTH && d.h === HEIGHT),
            })
            return true
          },
        }
      : {}),
    title: string(60),
    subtitle: string(80),
    theme: (v) => Number.isInteger(v) && !!themes[v],
    accent: tint,
    floor: tint,
    grid: tint,
    gridSize: number(0, 160),
    intro: bool,
    speed: number(60, 1200),
    greeting: string(250),
    fallback: string(500),
    objects: (v) => Array.isArray(v) && v.length <= 150,
    designs: (v) => Array.isArray(v) && v.length <= 80,
  })
  const ids = new Set()
  for (const design of room.designs) {
    check(design, {
      id: (v) => typeof v === 'string' && /^[a-z0-9-]{1,48}$/.test(v) && !ids.has(v),
      name: string(60),
      drawing: validDrawing,
      ...blockRules,
    })
    if (!validMask(design)) throw Error('Invalid template footprint')
    ids.add(design.id)
  }
  for (const o of room.objects) {
    check(o, {
      id: (v) => typeof v === 'string' && /^[a-z0-9-]{1,48}$/.test(v) && !ids.has(v),
      art: (v) => member(catalog)(v) || member(extras)(v) || v === 'drawing',
      drawing: (v) => (v === null ? o.art !== 'drawing' : o.art !== 'image' && validDrawing(v)),
      name: string(60),
      x: number(0, WIDTH),
      y: number(0, HEIGHT),
      w: number(8, WIDTH),
      h: number(8, HEIGHT),
      angle: number(-360, 360),
      sortOffset: (v) => Number.isInteger(v) && number(-HEIGHT, HEIGHT)(v),
      opacity: number(0, 100),
      flip: bool,
      hidden: bool,
      locked: bool,
      ...blockRules,
      motion: member(motions),
      trigger: member(triggers),
      duration: number(0.1, 60),
      amount: number(1, 100),
      action: member(actions),
      label: string(40),
      question: string(160),
      keywords: string(500),
      info: string(4000),
      url: (v) => v === '' || validURL(v),
      target: string(48),
      labelX: number(-1440, 1440),
      labelY: number(-760, 760),
      labelSize: number(8, 80),
      detail: string(30),
      text: string(500),
      fontSize: number(8, 240),
      radius: number(0, 400),
      colors: (v) =>
        v &&
        typeof v === 'object' &&
        !Array.isArray(v) &&
        Object.entries(v).every(([k, c]) => shades(o.art, true).includes(k) && color(c)),
      image: (v) =>
        o.art !== 'image'
          ? v === ''
          : string(900000)(v) && /^data:image\/webp;base64,UklGR[a-zA-Z0-9+/]+=*$/i.test(v),
    })
    if (o.x + o.w > WIDTH || o.y + o.h > HEIGHT) throw Error(`${o.name} extends outside the room`)
    if (o.action === 'link' && !o.url) throw Error(`Add a link for ${o.name}`)
    if (!validMask(o)) throw Error('Invalid footprint for ' + o.name)
    ids.add(o.id)
  }
  checkLayout(room.objects)
  if (!room.objects.some((o) => o.id === 'jev' && o.art === 'jev')) throw Error('Missing guide')
  for (const o of room.objects) {
    if (
      o.action === 'delegate' &&
      !room.objects.some((t) => t.id === o.target && !['none', 'delegate'].includes(t.action))
    )
      throw Error(`Choose an active target for ${o.name}`)
  }
  return room
}
