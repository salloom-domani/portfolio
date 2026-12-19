import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { readPath, transform, shapeNode, kinds } from '../../../public/drawing.ts'
import type { Shape, Kind, Point } from '../../../public/types.ts'
import { bounds, extend, intersects, unlocked, copyItems, readItems, editable } from '../selection.ts'
import { Button, message } from '../controls'
import { Icon } from '../Toolbar'
import { arrow, useViewport, useShortcuts, type Pointer } from '../viewport'
import { clamp } from '../../../public/model.ts'
import { tools, transformShapes, type ShapeSession, type Gesture } from './shapes'

function PathHandles({ p, size }: { p: Shape; size: number }) {
  const segments = readPath(p.path) ?? [],
    [bx, by, bw, bh] = p.box,
    handles: ReactNode[] = []
  let previous: Point | undefined
  for (const [i, segment] of segments.entries()) {
    if (segment[0] === 'Z') continue
    const last = segment.length - 2,
      position = (k: number): Point => [((+segment[k] - bx) * p.w) / bw, ((+segment[k + 1] - by) * p.h) / bh]
    for (let k = segment[0] === 'A' ? 6 : 1; k <= last; k += 2) {
      const [cx, cy] = position(k),
        ctrl = k !== last,
        id = `${i}:${k}`
      if (ctrl) {
        const [x, y] = k === 1 && segment[0] !== 'S' && previous ? previous : position(last)
        handles.push(
          <line key={'line' + id} x1={x} y1={y} x2={cx} y2={cy} strokeDasharray="3 2" pointerEvents="none" />,
        )
      }
      handles.push(
        <circle
          key={id}
          cx={cx}
          cy={cy}
          r={size * 0.52}
          data-path={id}
          data-point="-1"
          className={ctrl ? 'active' : ''}
        />,
      )
    }
    previous = position(last)
  }
  return handles
}
function Handles({ s, size }: { s: ShapeSession; size: number }) {
  if (!s.current || !unlocked(s.current)) return null
  const multi = s.indices.length > 1,
    items = s.picked,
    p = multi ? bounds(items) : s.current
  return (
    <>
      {multi && (
        <g className="shapeSelection multiOutline" pointerEvents="none">
          {items.map((item, i) => (
            <rect key={i} width={item.w} height={item.h} transform={transform(item)} fill="none" />
          ))}
        </g>
      )}
      <g className="shapeSelection" transform={transform(p)}>
        <rect width={p.w} height={p.h} fill="none" pointerEvents="none" />
        {['nw', 'ne', 'sw', 'se'].map((c) => (
          <rect
            key={c}
            x={(c.endsWith('e') ? p.w : 0) - size / 2}
            y={(c.startsWith('s') ? p.h : 0) - size / 2}
            width={size}
            height={size}
            data-corner={c}
            style={{ cursor: c + '-resize' }}
          />
        ))}
        <line x1={p.w / 2} x2={p.w / 2} y1={0} y2={-size * 2.5} pointerEvents="none" />
        <circle cx={p.w / 2} cy={-size * 2.5} r={size * 0.55} data-corner="turn" />
        {!multi &&
          s.current.points.map(([x, y], i) => (
            <circle
              key={i}
              cx={(p.w * x) / 100}
              cy={(p.h * y) / 100}
              r={size * 0.58}
              data-point={i}
              className={s.point === i ? 'active' : ''}
            />
          ))}
        {!multi && s.current.kind === 'path' && <PathHandles p={s.current} size={size} />}
      </g>
    </>
  )
}
function Primitive({ p, i }: { p: Shape; i: number }) {
  const ref = useRef<SVGGElement>(null)
  useLayoutEffect(() => {
    const node = shapeNode(p)
    node.dataset.part = String(i)
    node.style.pointerEvents = p.locked ? 'none' : 'visiblePainted'
    ref.current!.replaceChildren(node)
  }, [i, JSON.stringify(p)])
  return <g ref={ref} />
}
export function Board({
  s,
  openPaste,
  pasting,
  finish,
}: {
  s: ShapeSession
  openPaste: () => void
  pasting: boolean
  finish: () => void
}) {
  const { w, h } = s.model.drawing,
    view = useViewport(w, h, true),
    drag = useRef<Gesture | null>(null)
  const grid = (s.snap || 1) * view.scale,
    interval = grid * Math.max(1, Math.ceil(10 / grid))
  function local(e: Pointer): Point {
    const r = view.board.current!.getBoundingClientRect()
    return [(e.clientX - r.left) / view.scale, (e.clientY - r.top) / view.scale]
  }
  function down(e: Pointer) {
    if (view.start(e)) return
    e.preventDefault()
    ;(document.activeElement as HTMLElement)?.blur()
    const target = e.target as SVGElement,
      { corner, point, path } = target.dataset,
      hit = target.closest<SVGElement>('[data-part]')?.dataset.part
    if (!corner && point === undefined) {
      if (hit === undefined) {
        const keep = extend(e) ? s.indices.filter((i) => unlocked(s.parts[i])) : []
        view.box(e, (rect) => {
          const hits = rect ? s.parts.flatMap((p, i) => (unlocked(p) && intersects(rect, p) ? [i] : [])) : []
          s.select([...new Set([...keep, ...hits])])
        })
        return
      }
      if (extend(e)) return s.choose(+hit, e)
      if (!s.indices.includes(+hit)) s.choose(+hit)
    }
    if (!s.current || s.current.locked) return
    e.currentTarget.setPointerCapture(e.pointerId)
    view.editing.current = true
    const [x, y] = local(e)
    s.point = point === undefined ? -1 : +point
    drag.current = {
      id: e.pointerId,
      x,
      y,
      corner,
      point: s.point,
      path,
      collapse: hit !== undefined && s.indices.length > 1 ? +hit : undefined,
      multi: s.indices.length > 1 ? bounds(s.picked) : undefined,
      before: s.snapshot(),
    }
    s.redraw()
  }
  function move(e: Pointer) {
    if (view.move(e)) return
    const g = drag.current
    if (!g || g.id !== e.pointerId) return
    const [x, y] = local(e)
    if (!g.moved && Math.hypot(x - g.x, y - g.y) * view.scale < 2) return
    g.moved = true
    transformShapes(s, g, x, y, e.shiftKey, e.altKey)
    s.redraw()
  }
  function end(e: Pointer, cancel = false) {
    if (view.end(e, cancel)) return
    const g = drag.current
    if (!g || g.id !== e.pointerId) return
    drag.current = null
    view.editing.current = false
    if (cancel) s.model = g.before.model
    else if (g.moved) s.record(g.before)
    else if (g.collapse !== undefined) s.choose(g.collapse)
    s.redraw()
  }
  useShortcuts(
    () => !pasting && !view.busy(),
    (e) => {
      const key = e.key.toLowerCase(),
        mod = e.ctrlKey || e.metaKey
      if (mod && key === 's') {
        e.preventDefault()
        ;(document.activeElement as HTMLElement)?.blur()
        finish()
        return
      }
      if (editable(e) || view.keydown(e)) return
      if (key === 'escape' && s.indices.length) {
        e.preventDefault()
        s.select([])
        return
      }
      if (!mod && (key === '[' || key === ']')) {
        e.preventDefault()
        s.reorder(key === '[' ? -1 : 1)
        return
      }
      if (mod && ['a', 'd', 'z', 'y'].includes(key)) {
        e.preventDefault()
        if (key === 'a') s.selectAll()
        else if (key === 'd') s.duplicate()
        else s.restore(e.shiftKey || key === 'y')
        return
      }
      if (key === 'delete' || key === 'backspace') s.remove()
      const d = arrow(key)
      if (!d || !s.current || s.current.locked) return
      e.preventDefault()
      const step = e.shiftKey ? 10 : 1
      s.edit(() => {
        for (const p of s.picked) {
          p.x = clamp(p.x + step * d[0], -4096, 4096)
          p.y = clamp(p.y + step * d[1], -4096, 4096)
        }
      })
    },
    async (e) => {
      if (e.type !== 'paste') {
        if ((e.type !== 'cut' || !s.current?.locked) && copyItems(e, 'shapes', s.picked)) {
          if (e.type === 'cut') s.remove()
          else s.hint(`Copied ${s.indices.length} shape(s).`)
        }
        return
      }
      const items = readItems(e, 'shapes')
      if (items) return s.insert(items, 4)
      const data = e.clipboardData
      if (!data) return
      const svgFile = Array.from(data.files).find((file) => file.type === 'image/svg+xml'),
        plain = data.getData('text/plain')
      const text =
        data.getData('image/svg+xml') ||
        (plain.trim().startsWith('<')
          ? plain
          : data.getData('text/html').match(/<svg\b[\s\S]*?<\/svg>/i)?.[0])
      if (!text && !svgFile) return
      e.preventDefault()
      try {
        if (!text && svgFile!.size > 512000) throw Error('Choose an SVG up to 500 KB.')
        const input = text || (await svgFile!.text())
        if (view.stage.current) s.pasteSVG(input)
      } catch (err) {
        s.hint(message(err), true)
      }
    },
  )
  return (
    <section className="drawingArea">
      <div className="tools">
        {(Object.keys(kinds) as Kind[]).map((k) => (
          <Button key={k} icon={tools[k]} title={'Add ' + kinds[k].toLowerCase()} onClick={() => s.add(k)} />
        ))}
        <Button className="pasteSvg" icon="copy" title="Paste SVG" onClick={openPaste}>
          Paste SVG
        </Button>
      </div>
      <div
        ref={view.stage}
        className={'drawingSpace ' + view.classes}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={(e) => end(e)}
        onLostPointerCapture={(e) => end(e)}
        onPointerCancel={(e) => end(e, true)}
      >
        <div
          className="drawingBoard"
          ref={view.board}
          style={{
            width: w * view.scale,
            height: h * view.scale,
            transform: `translate(${view.x}px,${view.y}px) translate(-50%,-50%)`,
            backgroundSize: `${interval}px ${interval}px`,
          }}
        >
          <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
            {s.parts.map((p, i) => !p.hidden && <Primitive key={i} p={p} i={i} />)}
            <Handles s={s} size={10 / view.scale} />
          </svg>
          {!s.parts.length && (
            <div className="makerEmpty">
              <Icon name="shapes" />
              <strong>Add your first shape</strong>
              <small>Choose a tool or paste SVG</small>
            </div>
          )}
        </div>
        {view.marquee}
      </div>
      <div className="drawingFoot">
        {view.tools}
        <label>
          Snap
          <select
            aria-label="Shape snap"
            value={s.snap}
            onChange={(e) => {
              s.snap = +e.target.value
              s.redraw()
            }}
          >
            {[0, 1, 2, 4, 8].map((n) => (
              <option key={n} value={n}>
                {n ? n + ' px' : 'Off'}
              </option>
            ))}
          </select>
        </label>
        <div className="space" />
        {view.zoom}
      </div>
    </section>
  )
}
