import { el, api, paint, colors, draw, drawDepth, vector, artwork, roomEffects } from './render.ts'
import { mountWalls, wallParts } from './walls.ts'
import type { Layer, Scene, Point } from './types.ts'
import { themes } from './themes.ts'
import { WIDTH, HEIGHT, clamp, validURL } from './model.ts'
import { answer, foot, route } from './navigation.ts'
import { animateGuide, arrival, commands, guideAvatar, guideCommand, type Command } from './guide.ts'

export function visit(host: HTMLElement, data: Scene) {
  const room: Scene = { ...data, objects: data.objects.filter((o) => !o.hidden) }
  const guide = room.objects.find((o) => o.id === 'jev')
  const active = (o: Layer) => o.action !== 'home' || !!guide
  room.objects = room.objects.map((o) => {
    if (!active(o) || (o.action === 'delegate' && !room.objects.some((t) => t.id === o.target && active(t))))
      return { ...o, action: 'none' }
    return o
  })
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  host.classList.add('visit')
  host.innerHTML = `<header><strong></strong><button title="Cycle theme" aria-label="Cycle theme">.</button><small></small></header>
    <div class="viewport"><div class="frame"><div class="world"></div></div></div>
    <div class="bubble" role="status" aria-live="polite"></div>
    <footer><button class="ask"><span class="avatar"></span>Ask anything…<kbd>/ &nbsp; ⌘ K</kbd></button><small></small><button class="quiet home">${guide ? 'Go home' : 'Reset'}</button></footer>
    <dialog aria-label="Ask about the lab"><form><input aria-label="Question" autocomplete="off" placeholder="Ask Jev or choose a station" maxlength="250"><button type="button" class="quiet">Close</button></form><div class="choices"></div></dialog>`
  const get = <T extends HTMLElement = HTMLElement>(s: string) => host.querySelector<T>(s)!
  const view = get('.viewport'),
    frame = get('.frame'),
    world = get('.world'),
    bubble = get('.bubble'),
    dialog = get<HTMLDialogElement>('dialog'),
    input = get<HTMLInputElement>('input')
  get('header strong').textContent = room.title
  get('header small').textContent = room.subtitle
  get('.avatar').append(guide ? artwork(guide) : vector('jev'))
  if (guide) {
    const listener = el('span', 'avatar')
    listener.dataset.pose = 'listen'
    listener.append(guideAvatar(guide))
    get('form').prepend(listener)
  }
  draw(world, room)
  const disposeEffects = roomEffects(host, 'visit-contour')
  const bot = host.querySelector<HTMLElement>('[data-id="jev"]')
  const jev = bot && guide ? animateGuide(bot, guide, reduced) : null
  const header = get('header')
  const walls = wallParts(room)
  const layoutWalls = mountWalls(frame, walls)
  if (walls.raised && walls.wall) get(`[data-id="${walls.wall.id}"]`).classList.add('lowerWall')
  const theme = () => {
    paint(host, colors(room))
    paint(world, colors(room))
  }
  theme()
  get('header button').onclick = () => {
    room.theme = (room.theme + 1) % themes.length
    theme()
  }
  let pos: Point = guide ? foot(guide) : [0, 0],
    scale = 1,
    focus = bot,
    walking = 0,
    introTimer: number | undefined
  function layout() {
    const w = view.clientWidth,
      headroom = header.offsetHeight,
      h = view.clientHeight - headroom
    if (!w || h <= 0) return
    // Fit the whole composition on desktops. Portrait screens can swipe
    // horizontally instead of shrinking the room to an unreadable size.
    scale = w < h || w <= 740 ? h / HEIGHT : Math.min(w / WIDTH, h / HEIGHT)
    const width = WIDTH * scale
    const inset = Math.max(0, (w - width) / 2)
    frame.style.width = Math.max(w, width) + 'px'
    layoutWalls(scale, inset, headroom, h - HEIGHT * scale)
    frame.style.backgroundSize = `${room.gridSize * scale}px ${room.gridSize * scale}px`
    frame.style.backgroundPosition = `${inset}px ${headroom}px`
    if (walls.raised) header.style.paddingTop = Math.min(29 * scale, headroom - 30) + 'px'
    world.style.top = headroom + 'px'
    world.style.left = inset + 'px'
    world.style.transform = `scale(${scale})`
    center()
    positionBubble()
  }
  function center() {
    if (focus && view.scrollWidth > view.clientWidth)
      view.scrollLeft = (focus.offsetLeft + focus.offsetWidth / 2) * scale - view.clientWidth / 2
  }
  function positionBubble() {
    const b = host.getBoundingClientRect(),
      v = view.getBoundingClientRect(),
      r = focus?.getBoundingClientRect() ?? v
    const w = bubble.offsetWidth,
      h = bubble.offsetHeight
    const wallTop = v.top + header.offsetHeight
    let x = r.left + (r.width - w) / 2
    let top = r.top - h - 10
    const station = focus === bot && get('.target')
    if (station) {
      // Leave both the selected artwork and Jev visible. On narrow screens
      // use the space beneath them instead of covering the station label.
      const s = station.getBoundingClientRect()
      const right = Math.max(s.right, r.right) + 12,
        left = Math.min(s.left, r.left) - w - 12
      const below = Math.max(s.bottom, r.bottom) + 12
      if (right + w <= v.right - 12 || left >= v.left + 12) {
        x = right + w <= v.right - 12 ? right : left
        top = r.top + (r.height - h) / 2
      } else if (below + h <= v.bottom - 6) top = below
    }
    bubble.style.left = clamp(x - b.left, 12, b.width - w - 12) + 'px'
    bubble.style.top =
      clamp(top < wallTop ? r.bottom + 12 : top, wallTop + 6, v.bottom - h - 6) - b.top + 'px'
  }
  function say(text: string, obj?: Layer) {
    bubble.replaceChildren()
    if (obj) bubble.append(el('h3', '', obj.label || obj.name))
    if (text) bubble.append(document.createTextNode(text))
    if (obj && validURL(obj.url)) {
      const a = el('a', '', obj.url.startsWith('mailto:') ? 'Email ↗' : 'Open link ↗')
      Object.assign(a, { href: obj.url, rel: 'noopener noreferrer', target: '_blank' })
      bubble.append(a)
    }
    bubble.hidden = !bubble.childNodes.length
    positionBubble()
  }
  view.onscroll = positionBubble
  const observer = new ResizeObserver(layout)
  observer.observe(view)
  observer.observe(header, { box: 'border-box' })
  observer.observe(bubble)
  function stop() {
    cancelAnimationFrame(walking)
    bot?.classList.remove('traveling')
    jev?.pose('idle')
    get('.target')?.classList.remove('target')
  }
  function travel(target: Layer, returning: boolean, done: () => void) {
    if (!guide || !bot) return done()
    const sprite = bot,
      home = guide
    const path = route(room, pos, target, returning)
    jev?.pose('fly')
    sprite.classList.add('traveling')
    bubble.hidden = true
    let prev = performance.now()
    function step(time: number) {
      let left = reduced ? Infinity : ((time - prev) * room.speed) / 1000
      prev = time
      while (left > 0 && path.length) {
        const dx = path[0][0] - pos[0],
          dy = path[0][1] - pos[1],
          length = Math.hypot(dx, dy)
        jev?.turn(dx, dy)
        if (length <= left) {
          pos = path.shift()!
          left -= length
        } else {
          pos = [pos[0] + (left * dx) / length, pos[1] + (left * dy) / length]
          left = 0
        }
      }
      sprite.style.left = pos[0] - home.w / 2 + 'px'
      sprite.style.top = pos[1] - home.h * 0.85 + 'px'
      sprite.style.zIndex = String(drawDepth(home, pos[1]))
      center()
      if (path.length) walking = requestAnimationFrame(step)
      else {
        sprite.classList.remove('traveling')
        done()
      }
    }
    walking = requestAnimationFrame(step)
  }
  function reset() {
    stop()
    focus = bot
    get('footer small').textContent = ''
    const atHome = () => !guide || pos.every((v, i) => Math.abs(v - foot(guide)[i]) < 0.01)
    const greet = () => {
      if (!atHome()) {
        jev?.pose('think')
        say('My route home is blocked.')
        return
      }
      jev?.pose('dock')
      center()
      say(room.greeting)
    }
    if (guide && !atHome()) travel(guide, true, greet)
    else greet()
  }
  function perform(command: Command) {
    if (command === 'home') return reset()
    stop()
    focus = bot
    center()
    get('footer small').textContent = ''
    jev?.pose(command)
    say({ wave: 'Hi! I’m Jev.', dance: 'A little servo shuffle.', spin: 'One full orbit!' }[command])
  }
  function activate(item?: Layer | null) {
    const o = item?.action === 'delegate' ? room.objects.find((t) => t.id === item.target) : item
    if (o?.action === 'ask') return ask()
    if (o?.action === 'home') return reset()
    if (o?.action === 'none') return
    stop()
    if (!o) {
      get('footer small').textContent = ''
      focus = bot
      center()
      jev?.pose('think')
      say(room.fallback)
      return
    }
    if (o.action === 'link') {
      if (validURL(o.url)) window.open(o.url, '_blank', 'noopener,noreferrer')
      return
    }
    const node = get(`[data-id="${o.id}"]`)
    node.classList.add('target')
    get('footer small').textContent = o.label || o.name
    const show = () => say(o.info, o)
    if (bot && o.action === 'visit') {
      focus = bot
      travel(o, false, () => {
        const gesture = arrival(o.art)
        jev?.pose(gesture, gesture === 'present' ? o.x + o.w / 2 - pos[0] : 0)
        show()
      })
    } else {
      focus = node
      center()
      show()
    }
  }
  world.onclick = (e) => {
    const node = e.target instanceof Element && e.target.closest<HTMLElement>('.object')
    if (!node) return
    node.classList.remove('fired')
    void node.offsetWidth
    node.classList.add('fired')
    activate(room.objects.find((o) => o.id === node.dataset.id))
  }
  const stations = room.objects.filter((o) => ['visit', 'info', 'link'].includes(o.action))
  let selected = 0,
    options: (Layer | Command | null)[] = []
  function choose(i: number) {
    selected = i
    Array.from(get('.choices').children).forEach((a, j) => a.classList.toggle('chosen', i === j))
    get('.chosen')?.scrollIntoView({ block: 'nearest' })
  }
  function send() {
    dialog.close()
    const choice = options[selected]
    if (typeof choice === 'string') perform(choice)
    else activate(choice)
  }
  function refresh() {
    const q = input.value.trim()
    options = stations.filter((o) =>
      [o.question, o.label, o.name].join(' ').toLowerCase().includes(q.toLowerCase()),
    )
    const command = jev ? guideCommand(q) : undefined
    if (jev)
      for (const key of Object.keys(commands) as Command[]) {
        if (command !== key && commands[key].toLowerCase().includes(q.toLowerCase())) options.push(key)
      }
    if (q) options.unshift(command ?? answer(stations, q))
    get('.choices').replaceChildren(
      ...options.map((o, i) => {
        const btn =
          typeof o === 'string'
            ? el('button', 'command', commands[o])
            : el('button', '', !o || (q && i === 0) ? `Ask “${q}”` : o.question || o.label || o.name)
        btn.onclick = () => {
          selected = i
          send()
        }
        return btn
      }),
    )
    choose(0)
  }
  dialog.onclose = () => {
    if (bot?.dataset.pose === 'listen') jev?.pose('idle')
  }
  function ask() {
    if (!bot?.classList.contains('traveling')) jev?.pose('listen')
    input.value = ''
    dialog.showModal()
    refresh()
    input.focus()
  }
  get('.ask').onclick = ask
  get('.home').onclick = reset
  get('dialog button').onclick = () => dialog.close()
  get('form').onsubmit = (e) => {
    e.preventDefault()
    send()
  }
  input.oninput = refresh
  input.onkeydown = (e) => {
    if (['ArrowDown', 'ArrowUp'].includes(e.key) && options.length) {
      e.preventDefault()
      choose((selected + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length)
    }
  }
  function shortcut(e: KeyboardEvent) {
    if (get('.intro')) {
      get('.intro').remove()
      return
    }
    if (!dialog.open && (e.key === '/' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k'))) {
      e.preventDefault()
      ask()
    }
  }
  document.addEventListener('keydown', shortcut)
  layout()
  say(room.greeting)
  if (room.intro && !reduced && bot && guide) {
    const intro = el('div', 'intro'),
      avatar = el('div', 'avatar'),
      skip = el('button', 'quiet', 'Skip intro →')
    paint(avatar, guide.colors)
    avatar.dataset.pose = 'wave'
    avatar.append(guideAvatar(guide))
    intro.append(avatar, skip)
    host.append(intro)
    skip.onclick = () => intro.remove()
    introTimer = window.setTimeout(() => intro.remove(), 2400)
  }
  return () => {
    stop()
    jev?.dispose()
    disposeEffects()
    clearTimeout(introTimer)
    observer.disconnect()
    document.removeEventListener('keydown', shortcut)
    dialog.close()
    host.replaceChildren()
  }
}

const lab = document.getElementById('lab')
if (lab)
  api<Scene>('room')
    .then((room) => {
      document.title = room.title + ' · ' + room.subtitle
      visit(lab, room)
    })
    .catch((e) => {
      const fallback = lab.querySelector('.portfolio')
      if (fallback) fallback.classList.add('fallback')
      else lab.textContent = e.message
    })
