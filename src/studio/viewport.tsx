import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointer,
} from 'react'
import { editable } from './selection.ts'
import { clamp } from '../../public/model.ts'
import { Button } from './controls'

export type Pointer = ReactPointer<HTMLDivElement>
export type Rect = { x: number; y: number; w: number; h: number }
type Pos = { x: number; y: number }
type Pan = Pos & { id: number; origin: Pos }
type Band = Pos & { id: number; origin: DOMRect; complete: (r: Rect | null) => void; rect?: Rect }
export function useViewport(w: number, h: number, shape = false, fitVersion = 0) {
  const stage = useRef<HTMLDivElement>(null),
    board = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 1, h: 1 }),
    [view, setView] = useState({ x: 0, y: 0, ratio: 1 })
  const [hand, setHand] = useState(false),
    [space, setSpace] = useState(false),
    [panning, setPanning] = useState(false)
  const [band, setBand] = useState<Rect | null>(null)
  const pan = useRef<Pan | null>(null),
    marquee = useRef<Band | null>(null),
    editing = useRef(false)
  const fitScale = Math.max(
    0.02,
    Math.min((size.w - (shape ? 90 : 64)) / w, (size.h - (shape ? 90 : 85)) / h),
  )
  const scale = fitScale * view.ratio,
    active = hand || space || panning
  const fit = () => setView({ x: 0, y: 0, ratio: 1 })
  const busy = () => !!(pan.current || marquee.current || editing.current)
  function magnify(ratio: number, x = 0, y = 0) {
    setView((old) => {
      const next = shape ? clamp(ratio, 0.2, 8) : clamp(ratio * fitScale, 0.1, 4) / fitScale
      return { ratio: next, x: x - ((x - old.x) * next) / old.ratio, y: y - ((y - old.y) * next) / old.ratio }
    })
  }
  const wheel = useEffectEvent((e: WheelEvent) => {
    e.preventDefault()
    if (busy()) return
    const r = stage.current!.getBoundingClientRect()
    magnify(
      view.ratio * Math.exp(-e.deltaY * 0.0015),
      e.clientX - r.left - r.width / 2,
      e.clientY - r.top - r.height / 2,
    )
  })
  useLayoutEffect(() => {
    const s = stage.current!,
      measure = () => {
        setSize({ w: s.clientWidth, h: s.clientHeight })
        if (!shape) fit()
      }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(s)
    const release = () => setSpace(false),
      up = (e: KeyboardEvent) => {
        if (e.key === ' ') release()
      }
    const onWheel = (e: WheelEvent) => wheel(e)
    s.addEventListener('wheel', onWheel, { passive: false })
    window.addEventListener('keyup', up)
    window.addEventListener('blur', release)
    return () => {
      observer.disconnect()
      s.removeEventListener('wheel', onWheel)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', release)
    }
  }, [shape, fitVersion])
  function keydown(e: KeyboardEvent) {
    if (e.ctrlKey || e.metaKey || e.altKey || editable(e)) return false
    const key = e.key.toLowerCase()
    if (key === ' ') {
      e.preventDefault()
      setSpace(true)
    } else if (key === 'h' || key === 'v') setHand(key === 'h')
    else if (key === 'f') fit()
    else return false
    return true
  }
  function start(e: Pointer) {
    if (e.button > 1 || busy() || !e.isPrimary) return true
    if (!active && e.button !== 1) return false
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    pan.current = { id: e.pointerId, x: e.clientX, y: e.clientY, origin: view }
    setPanning(true)
    return true
  }
  function box(e: Pointer, complete: Band['complete']) {
    e.currentTarget.setPointerCapture(e.pointerId)
    marquee.current = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      origin: board.current!.getBoundingClientRect(),
      complete,
    }
  }
  function move(e: Pointer) {
    const p = pan.current,
      m = marquee.current
    if (p && e.pointerId === p.id) {
      setView({ ...view, x: p.origin.x + e.clientX - p.x, y: p.origin.y + e.clientY - p.y })
      return true
    }
    if (m && e.pointerId === m.id) {
      const rect = {
        x: Math.min(m.x, e.clientX),
        y: Math.min(m.y, e.clientY),
        w: Math.abs(m.x - e.clientX),
        h: Math.abs(m.y - e.clientY),
      }
      m.rect = rect
      setBand(rect)
      return true
    }
    return false
  }
  function end(e: Pointer, cancel = false) {
    const m = marquee.current
    if (pan.current?.id === e.pointerId) {
      pan.current = null
      setPanning(false)
      return true
    }
    if (m?.id === e.pointerId) {
      marquee.current = null
      setBand(null)
      const r = m.rect
      if (!cancel)
        m.complete(
          r && r.w > 3 && r.h > 3
            ? {
                x: (r.x - m.origin.left) / scale,
                y: (r.y - m.origin.top) / scale,
                w: r.w / scale,
                h: r.h / scale,
              }
            : null,
        )
      return true
    }
    return false
  }
  const tools = (
    <>
      <Button
        id={shape ? undefined : 'select'}
        icon="select"
        title="Select (V)"
        className={active ? '' : 'active'}
        aria-pressed={!active}
        onClick={() => setHand(false)}
      />
      <Button
        id={shape ? undefined : 'hand'}
        icon="hand"
        title="Pan (H or Space)"
        aria-pressed={active}
        className={active ? 'active' : ''}
        onClick={() => setHand(!hand)}
      >
        Pan
      </Button>
      <span className="sep" />
    </>
  )
  const zoom = (
    <>
      <Button
        id={shape ? undefined : 'out'}
        icon="minus"
        title="Zoom out"
        onClick={() => magnify(view.ratio / 1.2)}
      />
      <Button
        id={shape ? undefined : 'zoom'}
        title={shape ? 'Fit artboard (F)' : 'Actual size'}
        onClick={() => (shape ? fit() : magnify(1 / fitScale))}
      >
        {Math.round(scale * 100)}%
      </Button>
      <Button
        id={shape ? undefined : 'in'}
        icon="plus"
        title="Zoom in"
        onClick={() => magnify(view.ratio * 1.2)}
      />
      <Button
        id={shape ? undefined : 'fit'}
        icon="fit"
        title={shape ? 'Fit and center (F)' : 'Fit room (F)'}
        onClick={fit}
      />
    </>
  )
  return {
    stage,
    board,
    scale,
    tools,
    zoom,
    keydown,
    busy,
    start,
    box,
    move,
    end,
    editing,
    classes: `${active ? 'pan' : ''} ${panning ? 'panning' : ''}`,
    x: view.x,
    y: view.y,
    size,
    marquee: band && (
      <div className="marquee" style={{ left: band.x, top: band.y, width: band.w, height: band.h }} />
    ),
  }
}

// Read fresh state without registering extra document listeners on every frame.
export function useShortcuts(
  active: () => boolean,
  key: (e: KeyboardEvent) => void,
  clip: (e: ClipboardEvent) => void,
) {
  const handleKey = useEffectEvent((e: KeyboardEvent) => {
    if (active()) key(e)
  })
  const handleClip = useEffectEvent((e: ClipboardEvent) => {
    if (active() && !editable(e)) clip(e)
  })
  useEffect(() => {
    const abort = new AbortController(),
      opts = { signal: abort.signal }
    document.addEventListener('keydown', (e) => handleKey(e), opts)
    for (const type of ['copy', 'cut', 'paste'] as const)
      document.addEventListener(type, (e) => handleClip(e), opts)
    return () => abort.abort()
  }, [])
}
export function arrow(key: string): [number, number] | undefined {
  return (
    { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] } as Record<
      string,
      [number, number]
    >
  )[key]
}
