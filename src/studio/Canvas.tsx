import { useLayoutEffect, useRef, useState, type CSSProperties, type DragEvent } from 'react'
import { clamp, WIDTH, HEIGHT } from '../../public/model.ts'
import {
  TILE,
  COLS,
  ROWS,
  footprint,
  cells,
  setCell,
  snapToGrid,
  conflict,
  checkLayout,
} from '../../public/grid.ts'
import { drawDepth, labelStyle, showPlatforms, platformArt, roomEffects } from '../../public/render.ts'
import type { Layer, Box, Drawing } from '../../public/types.ts'
import { CROWN_HEIGHT, mountWalls, wallParts } from '../../public/walls.ts'
import { bounds, intersects, editable, extend, readItems, copyItems } from './selection.ts'
import { moveItems } from './move.ts'
import { studio, type Snapshot } from './store'
import { floor, removable, newLayer, type DocumentSession } from './document'
import { Art, Button, message } from './controls'
import { arrow, useViewport, useShortcuts, type Pointer } from './viewport'

type Drag = {
  id: number
  x: number
  y: number
  before: Snapshot
  resize?: string
  collapse?: string
  moved?: boolean
}
const position = (o: Box): CSSProperties => ({
  left: o.x,
  top: o.y,
  width: o.w,
  height: o.h,
  transform: `rotate(${o.angle}deg)`,
})
// Show a fixed slice of the visitor's side walls outside the editable grid.
const SIDE = 56
function Surround({ parts }: { parts: ReturnType<typeof wallParts> }) {
  const host = useRef<HTMLDivElement>(null)
  const { wall, pipe, sides } = parts
  useLayoutEffect(() => {
    const frame = host.current!
    const layout = mountWalls(frame, parts)
    layout(1, sides ? SIDE : 0, CROWN_HEIGHT)
    return () => frame.replaceChildren()
  }, [
    sides,
    wall?.id,
    wall?.flip,
    wall?.opacity,
    JSON.stringify(wall?.colors),
    pipe?.id,
    pipe?.x,
    pipe?.opacity,
    JSON.stringify(pipe?.colors),
  ])
  return <div ref={host} className="studioWalls" aria-hidden="true" />
}
function Platforms({ drawing }: { drawing?: Drawing | null }) {
  const host = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    host.current!.replaceChildren(platformArt(drawing))
  }, [drawing])
  return <div ref={host} aria-hidden="true" />
}
function Sprite({ o, picked, lowerWall }: { o: Layer; picked: boolean; lowerWall: boolean }) {
  return (
    <div
      data-id={o.id}
      data-plane={o.plane}
      data-art={o.art}
      aria-label={o.label || o.name}
      className={`object ${o.locked ? 'locked' : ''} ${picked ? 'picked' : ''} ${lowerWall ? 'lowerWall' : ''}`}
      style={{ ...position(o), zIndex: drawDepth(o) }}
    >
      <Art o={o} />
      {o.label && (
        <span className="object-label" style={labelStyle(o)}>
          {o.label}
        </span>
      )}
    </div>
  )
}
function Tiles({
  doc,
  targets,
  all,
  invalid,
}: {
  doc: DocumentSession
  targets: Layer[]
  all: boolean
  invalid: boolean
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const ctx = ref.current!.getContext('2d')!
    ctx.clearRect(0, 0, WIDTH, HEIGHT)
    if (doc.grid || all) {
      ctx.strokeStyle = [3, 7].includes(doc.room.theme) ? '#3028573b' : '#c4bfff33'
      ctx.lineWidth = 1
      ctx.beginPath()
      for (let x = 0; x <= WIDTH; x += TILE) {
        ctx.moveTo(x + 0.5, 0)
        ctx.lineTo(x + 0.5, HEIGHT)
      }
      for (let y = 0; y <= HEIGHT; y += TILE) {
        ctx.moveTo(0, y + 0.5)
        ctx.lineTo(WIDTH, y + 0.5)
      }
      ctx.stroke()
    }
    function mark(item: Layer, color: string, selected: boolean) {
      ctx.fillStyle = color + (selected ? '55' : '24')
      ctx.strokeStyle = color + (selected ? 'ff' : '90')
      ctx.lineWidth = selected ? 3 : 1.5
      const inset = selected ? 2 : item.plane === 'object' ? 3 : item.plane === 'floor' ? 6 : 1,
        w = TILE - 2 * inset
      for (const i of cells(item)) {
        const x = (i % COLS) * TILE + inset,
          y = Math.floor(i / COLS) * TILE + inset
        ctx.fillRect(x, y, w, w)
        ctx.strokeRect(x, y, w, w)
      }
    }
    if (all)
      for (const o of doc.room.objects)
        if (!targets.includes(o) && o.plane !== 'decor' && (!doc.floorFocus || floor(o)))
          mark(o, { object: '#b7a3ff', floor: '#5be5bb', base: '#62c6ff' }[o.plane], false)
    for (const o of targets) mark(o, invalid ? '#ff648a' : '#70efc0', true)
  })
  return <canvas ref={ref} id="tiles" width={WIDTH} height={HEIGHT} aria-hidden="true" />
}
function dragged(start: Layer, dx: number, dy: number, resize?: string, shift = false): Layer {
  const o = { ...start },
    a = start
  if (!resize) return snapToGrid({ ...a, x: a.x + dx, y: a.y + dy })
  const round = (n: number) => Math.max(TILE, Math.round(n / TILE) * TILE)
  const angle = (a.angle * Math.PI) / 180,
    cos = Math.cos(angle),
    sin = Math.sin(angle),
    sx = resize.endsWith('e') ? 1 : -1,
    sy = resize.startsWith('s') ? 1 : -1
  o.w = clamp(round(a.w + sx * (dx * cos + dy * sin)), 8, WIDTH)
  o.h = clamp(round(a.h + sy * (dy * cos - dx * sin)), 8, HEIGHT)
  if (shift) {
    const ratio = clamp(
      (a.w * o.w + a.h * o.h) / (a.w * a.w + a.h * a.h),
      Math.max(8 / a.w, 8 / a.h),
      Math.min(WIDTH / a.w, HEIGHT / a.h),
    )
    o.w = Math.round(a.w * ratio)
    o.h = Math.round(a.h * ratio)
  }
  const mx = (o.w - a.w) / 2,
    my = (o.h - a.h) / 2
  o.x = Math.round(a.x - mx + mx * sx * cos - my * sy * sin)
  o.y = Math.round(a.y - my + mx * sx * sin + my * sy * cos)
  return snapToGrid(o)
}
export function Canvas({ doc }: { doc: DocumentSession }) {
  useLayoutEffect(() => roomEffects(document.getElementById('editor')!, 'studio-contour'), [])
  const drag = useRef<Drag | null>(null)
  const walls = wallParts(doc.room)
  // Fit the surround, but keep the board origin at tile (0,0). Freeze fit
  // during a wall drag so a changing backdrop cannot move the pointer target.
  const fit = drag.current ? wallParts(drag.current.before.room) : walls
  const headroom = fit.raised ? CROWN_HEIGHT : 0
  const view = useViewport(WIDTH + (fit.sides ? SIDE * 2 : 0), HEIGHT + headroom, false, doc.fitVersion)
  const [drop, setDrop] = useState<Layer | null>(null)
  const { room, selected, current } = doc,
    multi = selected.length > 1,
    items = doc.picked,
    targets = drop && doc.asset ? [drop] : items,
    main = targets.at(-1),
    base = main && footprint(main),
    all = !!doc.asset || doc.blocks || !!drag.current?.moved
  const outline = multi ? bounds(items) : current
  let warning = ''
  if (main && targets.length === 1) {
    const other = conflict(main, room.objects)
    if (other) warning = `Those blocks are reserved by ${other.name}.`
  } else if (multi)
    try {
      checkLayout(room.objects)
    } catch (e) {
      warning = message(e)
    }
  function down(e: Pointer) {
    if (view.start(e)) return
    // Commit deferred inspector fields before switching selection or recording a drag.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    const node = e.target as HTMLElement,
      resize = node.dataset.handle,
      hit = node.closest<HTMLElement>('.object')?.dataset.id
    if (!resize) {
      if (!hit || room.objects.find((o) => o.id === hit)?.locked) {
        const keep = extend(e) ? items.filter(doc.selectable).map((o) => o.id) : []
        view.box(e, (r) => {
          if (!r && hit && !extend(e)) return doc.select([hit])
          const hits = r
            ? room.objects.filter((o) => doc.selectable(o) && intersects(r, o)).map((o) => o.id)
            : []
          doc.select([...new Set([...keep, ...hits])])
        })
        return
      }
      if (extend(e)) return doc.choose(hit, e)
      if (!selected.includes(hit)) doc.select([hit])
    }
    if (!doc.current || doc.current.locked) return
    e.currentTarget.setPointerCapture(e.pointerId)
    view.editing.current = true
    drag.current = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      resize,
      before: doc.snapshot(),
      collapse: doc.selected.length > 1 ? hit : undefined,
    }
  }
  function move(e: Pointer) {
    if (view.move(e)) return
    const d = drag.current
    if (!d || e.pointerId !== d.id) return
    const x = e.clientX - d.x,
      y = e.clientY - d.y
    if (!d.moved && Math.abs(x) + Math.abs(y) < 2) return
    d.moved = true
    const start = d.before.room.objects.filter((o) => d.before.selected.includes(o.id)),
      dx = x / view.scale,
      dy = y / view.scale
    const moved: Layer[] =
      start.length > 1
        ? moveItems(start, dx / TILE, dy / TILE)
        : [dragged(start[0], dx, dy, d.resize, e.shiftKey)]
    // Geometry is the only mutable part of a drag. Keep nested data from the live
    // layer, not the snapshot Immer will freeze when the gesture is committed.
    const byId = new Map(moved.map((o) => [o.id, o]))
    for (const layer of doc.room.objects) {
      const next = byId.get(layer.id)
      if (next) {
        const { x, y, w, h } = next
        Object.assign(layer, { x, y, w, h })
      }
    }
    doc.redraw()
  }
  function end(e: Pointer, cancel = false) {
    if (view.end(e, cancel)) return
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    view.editing.current = false
    drag.current = null
    if (!d.moved) {
      if (d.collapse && !cancel) doc.choose(d.collapse)
      return
    }
    try {
      checkLayout(doc.room.objects)
    } catch (err) {
      cancel = true
      const other = !multi && doc.current && conflict(doc.current, doc.room.objects)
      doc.notify(other ? `Those blocks are reserved by ${other.name}.` : message(err))
    }
    if (cancel) doc.room = d.before.room
    else if (
      doc.picked.some((o) => {
        const prev = d.before.room.objects.find((t) => t.id === o.id)!
        return o.x !== prev.x || o.y !== prev.y || o.w !== prev.w || o.h !== prev.h
      })
    )
      studio().remember(d.before)
    doc.sync()
  }
  function toggle(key: 'blocks' | 'grid') {
    doc[key] = !doc[key]
    doc.redraw()
  }
  function dropPoint(e: DragEvent) {
    const r = view.board.current!.getBoundingClientRect()
    return { x: (e.clientX - r.left) / view.scale, y: (e.clientY - r.top) / view.scale }
  }
  useShortcuts(
    () => !doc.blocked && !view.busy(),
    (e) => {
      const key = e.key.toLowerCase(),
        mod = e.ctrlKey || e.metaKey
      if (mod && key === 's') {
        e.preventDefault()
        ;(document.activeElement as HTMLElement)?.blur()
        void doc.persist()
        return
      }
      if (editable(e) || view.keydown(e)) return
      if (mod && ['a', 'z', 'y', 'd'].includes(key)) {
        e.preventDefault()
        if (key === 'a') doc.select(room.objects.filter(doc.selectable).map((o) => o.id))
        else if (key === 'd') doc.duplicate()
        else doc.restore(key === 'y' || e.shiftKey ? 'redo' : 'undo')
        return
      }
      if (mod || e.altKey) return
      if (['delete', 'backspace'].includes(key)) doc.remove()
      if (key === 'escape') doc.select([])
      if (key === 'g') toggle('grid')
      if (key === 'b') toggle('blocks')
      const d = arrow(key)
      if (!d || !current || current.locked) return
      e.preventDefault()
      const step = e.shiftKey ? 5 : 1
      if (multi) return doc.updatePicked(moveItems(items, step * d[0], step * d[1]))
      const { col, row } = footprint(current)
      doc.update(current, setCell({ ...current }, col + step * d[0], row + step * d[1]))
    },
    (e) => {
      if (e.type === 'paste') {
        const layers = readItems(e, 'objects')
        if (layers) doc.paste(layers)
        return
      }
      const copies = e.type === 'cut' ? items.filter(removable) : items
      if (copyItems(e, 'objects', copies)) {
        if (e.type === 'cut') doc.remove()
        else doc.notify(`Copied ${copies.length} object(s).`, false)
      }
    },
  )
  const transform = `translate(${view.x + (view.size.w - WIDTH * view.scale) / 2}px,${view.y + (view.size.h - (HEIGHT - headroom) * view.scale) / 2}px) scale(${view.scale})`
  return (
    <section className="workspace">
      <div className="toolbar">
        {view.tools}
        <Button
          id="gridToggle"
          icon="grid"
          className={doc.grid ? 'active' : ''}
          aria-pressed={doc.grid}
          title="Show grid (G)"
          onClick={() => toggle('grid')}
        >
          Grid
        </Button>
        <Button
          id="blocks"
          icon="stack"
          className={doc.blocks ? 'active' : ''}
          aria-pressed={doc.blocks}
          title="Show reserved squares (B)"
          onClick={() => toggle('blocks')}
        >
          Blocks
        </Button>
        <Button
          id="floorFocus"
          icon="floor"
          className={doc.floorFocus ? 'active' : ''}
          aria-pressed={doc.floorFocus}
          title="Isolate floor layers"
          onClick={doc.isolate}
        >
          Floor
        </Button>
        <div className="space" />
        {view.zoom}
      </div>
      <div
        id="stage"
        ref={view.stage}
        className={view.classes + (drop && doc.asset ? ' drop' : '')}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={(e) => end(e)}
        onLostPointerCapture={(e) => end(e)}
        onPointerCancel={(e) => end(e, true)}
        onDragOver={(e) => {
          if (doc.asset) {
            e.preventDefault()
            setDrop(newLayer(doc.asset, dropPoint(e)))
          }
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrop(null)
        }}
        onDrop={(e) => {
          if (!doc.asset) return
          e.preventDefault()
          const asset = doc.asset
          doc.asset = undefined
          setDrop(null)
          doc.add(asset, dropPoint(e))
        }}
      >
        <div
          id="canvas"
          ref={view.board}
          style={
            {
              transform,
              '--inv': 1 / view.scale,
              '--crown': `${walls.raised ? CROWN_HEIGHT : 0}px`,
              '--side': `${walls.sides ? SIDE : 0}px`,
            } as CSSProperties
          }
        >
          {walls.raised && (
            <div className={`surround${doc.floorFocus ? ' isolated' : ''}`}>
              <Surround parts={walls} />
              <div className="wallTitles" aria-hidden="true">
                <strong>
                  {room.title}
                  <span>.</span>
                </strong>
                <small>{room.subtitle}</small>
              </div>
            </div>
          )}
          <div className="caption">
            ROOM{' '}
            <span>
              {COLS} × {ROWS} tiles
            </span>
            <span id="position">
              {targets.length > 1
                ? `${targets.length} selected`
                : base
                  ? `C${base.col + 1} · R${base.row + 1} / ${main?.plane === 'decor' ? 'Decoration' : `${base.cols} × ${base.rows} blocks`}`
                  : ''}
            </span>
          </div>
          <div id="world" className={'world' + (doc.floorFocus ? ' floorFocus' : '')}>
            {showPlatforms(room) && <Platforms drawing={room.platforms?.drawing} />}
            {room.objects
              .filter((o) => !o.hidden)
              .map((o) => (
                <Sprite
                  key={o.id}
                  o={o}
                  picked={!o.locked && selected.includes(o.id)}
                  lowerWall={walls.raised && o === walls.wall}
                />
              ))}
          </div>
          <Tiles doc={doc} targets={targets} invalid={!!warning} all={all} />
          <div
            id="selection"
            hidden={!current || current.hidden || current.locked}
            style={outline ? position(outline) : undefined}
            className={`${multi ? 'multi' : ''} ${warning ? 'invalid' : ''}`}
          >
            {['nw', 'ne', 'sw', 'se'].map((h) => (
              <i key={h} data-handle={h} />
            ))}
            <span>
              {warning
                ? 'Occupied'
                : multi
                  ? `${selected.length} objects`
                  : current?.plane === 'decor'
                    ? `${current.w} × ${current.h}`
                    : base
                      ? `${base.cols} × ${base.rows}`
                      : ''}
            </span>
          </div>
        </div>
        {view.marquee}
      </div>
      <div className="foot">
        <span id="counter">{room.objects.length} objects</span>
        <div className="space" />
        <span id="hint" className={warning ? 'danger' : ''}>
          {warning ||
            (doc.floorFocus
              ? 'Floor isolated · Click Floor to show all layers'
              : all
                ? 'Purple: furniture · Mint: floor · Blue: covering'
                : 'Shift-click to add · Space-drag to pan · F to fit')}
        </span>
      </div>
    </section>
  )
}
