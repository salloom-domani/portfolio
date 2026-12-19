import {
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type ReactNode,
} from 'react'
import { Icon } from './Toolbar'
import type { SymbolName } from './icons.ts'
import type { Box, Layer, Palette, Placement } from '../../public/types.ts'
import { artwork, artStyle } from '../../public/render.ts'
import { clamp, extras } from '../../public/model.ts'
import { footprint } from '../../public/grid.ts'

export type Edit = (update: () => void, record?: boolean) => void
export function variables(colors: Palette) {
  return Object.fromEntries(Object.entries(colors).map(([k, v]) => ['--' + k, v])) as CSSProperties
}
export function Button({
  icon,
  title,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { icon?: SymbolName }) {
  return (
    <button type="button" title={title} aria-label={title} {...rest}>
      {icon && <Icon name={icon} />}
      {children}
    </button>
  )
}
export function Group({
  title,
  icon,
  children,
  shape = false,
}: {
  title: string
  icon?: SymbolName
  children: ReactNode
  shape?: boolean
}) {
  return (
    <section className={shape ? 'shapeFields' : 'group'}>
      <h3>
        {icon && <Icon name={icon} />}
        {title}
      </h3>
      {children}
    </section>
  )
}
// Keep the SVG renderer shared with visitors. React owns the containing node;
// only rebuild its artwork when rendering inputs change, not during movement.
export function Art({ o, size }: { o: Layer; size?: number }) {
  const ref = useRef<HTMLSpanElement>(null)
  const simple = size && Object.hasOwn(extras, o.art) && !o.image && !o.drawing
  useLayoutEffect(() => {
    if (simple) return
    const node = artwork(o)
    if (size) {
      const ratio = size / Math.max(o.w, o.h)
      Object.assign(node.style, { width: o.w * ratio + 'px', height: o.h * ratio + 'px' })
    }
    ref.current!.replaceChildren(node)
  }, [
    simple,
    size,
    o.art,
    o.image,
    o.drawing,
    o.fontSize,
    o.radius,
    o.text,
    o.detail,
    JSON.stringify(o.colors),
    size && o.w,
    size && o.h,
  ])
  if (size)
    return (
      <span className={size === 40 ? 'portrait' : 'thumb'} ref={ref}>
        {simple ? <Icon name={o.art as SymbolName} /> : null}
      </span>
    )
  return <span className={`art ${o.trigger}`} style={artStyle(o)} ref={ref} />
}
export function Footprint({
  item,
  change,
}: {
  item: Box & Placement
  change: (patch: Partial<Placement>) => void
}) {
  const { cols, rows } = footprint(item),
    total = cols * rows,
    skipped = new Set(item.cutouts),
    count = total - skipped.size
  return (
    <div className="footprintEditor">
      <div className="footprintTitle">
        {cols} × {rows} · {count} reserved
        {!!skipped.size && <Button onClick={() => change({ cutouts: [] })}>Fill all</Button>}
      </div>
      <div className="footprintScroll">
        <div
          className="footprintMap"
          style={{
            gridTemplateColumns: `repeat(${cols},1fr)`,
            width: Math.max(cols * 13, Math.min(cols * 21, 190, (110 * cols) / rows)),
          }}
        >
          {Array.from({ length: total }, (_, i) => (
            <Button
              key={i}
              title={`Block ${(i % cols) + 1}, ${Math.floor(i / cols) + 1}`}
              aria-pressed={!skipped.has(i)}
              disabled={count === 1 && !skipped.has(i)}
              onClick={() => {
                const holes = new Set(skipped)
                if (!holes.delete(i)) holes.add(i)
                change({ span: cols, depth: rows, cutouts: [...holes] })
              }}
            />
          ))}
        </div>
      </div>
      <small>
        {total === 1 ? '0 = automatic size.' : 'Click tiles to reserve or release. 0 = auto size.'}
      </small>
    </div>
  )
}

type Scalar = string | boolean | number
interface InputProps {
  name: string
  label: string
  value: Scalar
  onEdit: (value: Scalar, first: boolean) => void
  choices?: Record<string, string> | string[]
  kind?: 'color' | 'textarea' | 'number'
  half?: boolean
  min?: number
  max?: number
  step?: number
  limit?: number
  tip?: string
  defer?: boolean
  integer?: boolean
  aria?: string
  mixed?: boolean
}
// Buffer partially typed numbers, and group a continuous field edit into one
// undo step. Geometry fields can defer collision checks until commit.
export function Input({
  name,
  label,
  value,
  onEdit,
  choices,
  kind,
  half,
  min = -4096,
  max = 4096,
  step = 1,
  limit = 60,
  tip,
  defer,
  integer,
  aria,
  mixed,
}: InputProps) {
  const editing = useRef(false),
    [raw, setRaw] = useState<string | null>(null)
  const type = choices
    ? 'select'
    : (kind ?? (typeof value === 'boolean' ? 'checkbox' : typeof value === 'number' ? 'number' : 'text'))
  const attr = { 'data-key': name, 'aria-label': aria || label }
  const update = (v: Scalar) => {
    onEdit(v, !editing.current)
    editing.current = true
  }
  const number = (s: string) => clamp(integer ? Math.round(+s) : +s, min, max)
  const blur = () => {
    if (raw && defer) onEdit(number(raw), true)
    setRaw(null)
    editing.current = false
  }
  const text = { ...attr, placeholder: tip, maxLength: limit, value: String(value), onBlur: blur }
  return (
    <label className={`${half ? 'half' : ''} ${type === 'checkbox' ? 'check inline' : ''}`}>
      {label}
      {choices ? (
        <select
          {...attr}
          value={String(value)}
          onChange={(e) => onEdit(typeof value === 'number' ? +e.target.value : e.target.value, true)}
        >
          {Object.entries(choices).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      ) : type === 'checkbox' ? (
        <input {...attr} type="checkbox" checked={!!value} onChange={(e) => onEdit(e.target.checked, true)} />
      ) : type === 'textarea' ? (
        <textarea {...text} onChange={(e) => update(e.target.value)} />
      ) : type === 'number' ? (
        <input
          {...attr}
          type="number"
          value={raw ?? (mixed ? '' : String(value))}
          placeholder={mixed ? 'Mixed' : tip}
          min={min}
          max={max}
          step={step}
          onBlur={blur}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
          }}
          onChange={(e) => {
            const s = e.target.value
            setRaw(s)
            if (!defer && s) update(number(s))
          }}
        />
      ) : (
        <input {...text} type={type} title={aria} onChange={(e) => update(e.target.value)} />
      )}
    </label>
  )
}
export function fields<T extends object>(obj: T, edit: Edit, after?: (key: keyof T) => void) {
  return (
    key: keyof T & string,
    label: string,
    props: Partial<Omit<InputProps, 'name' | 'label' | 'onEdit'>> = {},
  ) => (
    <Input
      key={key}
      name={key}
      value={obj[key] as Scalar}
      label={label}
      {...props}
      onEdit={(v, first) =>
        edit(() => {
          Object.assign(obj, { [key]: v })
          after?.(key)
        }, first)
      }
    />
  )
}
export { message } from './document.ts'
