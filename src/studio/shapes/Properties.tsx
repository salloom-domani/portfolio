import { useState } from 'react'
import { kinds, fonts } from '../../../public/drawing.ts'
import { clamp } from '../../../public/model.ts'
import { alignmentTools, offsets } from '../selection.ts'
import { Button, Group, Input, fields } from '../controls'
import { fitPath, palette, round, type ShapeSession } from './shapes'

type Props = { s: ShapeSession }
function Color({ s, name }: { s: ShapeSession; name: 'fill' | 'stroke' }) {
  const items = s.picked,
    value = items[0][name],
    enabled = value !== 'none',
    mixed = items.some((p) => p[name] !== value)
  const resolved = value.startsWith('var(') ? s.colors[value.slice(6, -1)] : value,
    color = enabled ? resolved : '#89b4fa'
  const [raw, setRaw] = useState<string | null>(null)
  const update = (v: string) =>
    s.edit(() => {
      for (const p of items) p[name] = v
    })
  return (
    <div className="colorRow">
      <input
        aria-label={'Enable ' + name}
        type="checkbox"
        checked={enabled}
        ref={(node) => {
          if (node) node.indeterminate = mixed
        }}
        onChange={(e) => update(e.target.checked ? color : 'none')}
      />
      <span>{name === 'fill' ? 'Fill' : 'Stroke'}</span>
      <input
        type="color"
        aria-label={name + ' color'}
        value={color}
        onChange={(e) => update(e.target.value)}
      />
      <input
        aria-label={name + ' hex'}
        maxLength={7}
        placeholder={mixed ? 'Mixed' : ''}
        value={raw ?? (mixed ? '' : enabled ? color : 'none')}
        onChange={(e) => setRaw(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
        }}
        onBlur={() => {
          if (raw && /^(#[0-9a-f]{6}|none)$/i.test(raw)) update(raw.toLowerCase())
          setRaw(null)
        }}
      />
    </div>
  )
}
function Multi({ s }: Props) {
  const items = s.picked
  function batch(key: 'locked' | 'hidden') {
    s.edit(() => {
      for (const p of items) p[key] = true
      s.indices = []
    })
  }
  return (
    <>
      <Group shape title={`${items.length} shapes selected`}>
        <small>Drag to move. Corners scale the selection. The round handle rotates it.</small>
        <Button className="outline half" icon="copy" onClick={s.duplicate}>
          Duplicate
        </Button>
        <Button className="outline half" icon="trash" onClick={s.remove}>
          Delete
        </Button>
      </Group>
      <Group shape title="Align selection">
        {alignmentTools.map(([name, axis, factor]) => (
          <Button
            key={name}
            disabled={factor === null && items.length < 3}
            className={factor === null ? 'outline half' : 'outline third'}
            onClick={() =>
              s.edit(() => {
                const deltas = offsets(items, axis, factor)
                items.forEach((p, i) => (p[axis] = clamp(round(p[axis] + deltas[i]), -4096, 4096)))
              })
            }
          >
            {name}
          </Button>
        ))}
      </Group>
      <Group shape title="Shared appearance">
        <Color s={s} name="fill" />
        <Color s={s} name="stroke" />
        {(['weight', 'opacity'] as const).map((key) => (
          <Input
            key={key}
            name={key}
            label={key === 'weight' ? 'Stroke width' : 'Opacity %'}
            min={0}
            max={key === 'weight' ? 256 : 100}
            half
            mixed={items.some((p) => p[key] !== items[0][key])}
            value={items[0][key]}
            onEdit={(v, record) =>
              s.edit(() => {
                for (const p of items) p[key] = +v
              }, record)
            }
          />
        ))}
      </Group>
      <Group shape title="Selection">
        <Button className="outline half" icon="lock" onClick={() => batch('locked')}>
          Lock
        </Button>
        <Button className="outline half" icon="off" onClick={() => batch('hidden')}>
          Hide
        </Button>
        <Button className="outline" onClick={() => s.select([])}>
          Deselect all
        </Button>
      </Group>
    </>
  )
}
function Vertices({ s }: Props) {
  const p = s.current
  const add = () =>
    s.edit(() => {
      const i = s.point < 0 ? 0 : s.point,
        a = p.points[i],
        b = p.points[(i + 1) % p.points.length]
      p.points.splice(i + 1, 0, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])
    })
  return (
    <Group shape title="Vertices">
      <Button className="outline half" icon="plus" onClick={add} disabled={p.points.length >= 128}>
        Add point
      </Button>
      <Button
        className="outline half"
        icon="minus"
        onClick={() => s.edit(() => p.points.splice(s.point, 1))}
        disabled={p.points.length <= 3}
      >
        Remove
      </Button>
      <small>Drag the dots on the canvas. Click a dot to insert a point after it or remove it.</small>
    </Group>
  )
}
export function Properties({ s }: Props) {
  const p = s.current
  if (!p)
    return (
      <Group shape title="Shape properties">
        <p>
          Select a shape on the canvas or in the stack. Each shape has its own geometry, style and layer
          order.
        </p>
      </Group>
    )
  if (s.indices.length > 1) return <Multi s={s} />
  if (p.locked)
    return (
      <Group shape title={kinds[p.kind]}>
        <Button icon="unlock" className="outline" onClick={() => s.edit(() => (p.locked = false))}>
          Unlock shape
        </Button>
      </Group>
    )
  const field = fields(p, s.edit, (key) => {
    if (key === 'path') fitPath(p)
  })
  return (
    <>
      <Group shape title={kinds[p.kind]}>
        {field('name', 'Shape name')}
        {field('x', 'X', { half: true })}
        {field('y', 'Y', { half: true })}
        {field('w', 'Width', { min: 0.01, half: true })}
        {field('h', 'Height', { min: 0.01, half: true })}
        {field('angle', 'Rotation °', { min: -360, max: 360, half: true })}
        {field('opacity', 'Opacity %', { min: 0, max: 100, half: true })}
        {p.kind === 'rect' && field('radius', 'Corner radius', { min: 0, max: 2048 })}
        {field('flip', 'Mirror horizontally')}
        {p.kind === 'text' && (
          <>
            {field('text', 'Text', { limit: 500 })}
            {field('font', 'Typeface', { choices: fonts })}
            {field('bold', 'Bold')}
          </>
        )}
      </Group>
      {p.kind === 'polygon' && <Vertices s={s} />}
      {p.kind === 'path' && (
        <Group shape title="Vector path">
          {field('path', 'SVG path data', { kind: 'textarea', limit: 4096 })}
          <small>Drag mint anchors and orange curve controls, or edit the SVG path directly.</small>
          <Button className="outline" icon="fit" onClick={() => s.edit(() => fitPath(p))}>
            Fit path to bounds
          </Button>
        </Group>
      )}
      <Group shape title="Appearance">
        {p.kind !== 'line' && <Color s={s} name="fill" />}
        <Color s={s} name="stroke" />
        {field('weight', 'Stroke width', { min: 0, max: 256, step: 0.5 })}
        <div className="paintChips">
          {palette.map((color) => (
            <Button
              key={color}
              title={color}
              style={{ background: color }}
              onClick={() => s.edit(() => (p[p.kind === 'line' ? 'stroke' : 'fill'] = color))}
            />
          ))}
        </div>
      </Group>
      <Group shape title="Align to canvas">
        {alignmentTools.slice(0, 6).map(([label, axis, factor]) => (
          <Button
            key={label}
            className="outline third"
            onClick={() =>
              s.edit(() => {
                const dim = axis === 'x' ? 'w' : 'h'
                p[axis as 'x' | 'y'] = (s.model.drawing[dim] - p[dim]) * Number(factor)
              })
            }
          >
            {label}
          </Button>
        ))}
      </Group>
    </>
  )
}
