import { useRef, useState } from 'react'
import { useStore } from 'zustand'
import { store } from './store'
import { themes } from '../../public/themes.ts'
import { catalog } from '../../public/catalog.ts'
import { actions, extras, HEIGHT, motions, shades, signs, triggers, WIDTH } from '../../public/model.ts'
import { colors, showPlatforms } from '../../public/render.ts'
import { COLS, ROWS, TILE, footprint, planes, setCell, snapToGrid } from '../../public/grid.ts'
import type { Layer } from '../../public/types.ts'
import { alignItems } from './move.ts'
import { alignmentTools } from './selection.ts'
import { floor, removable, type DocumentSession } from './document'
import { Art, Button, fields, Footprint, Group, Input } from './controls'

type Props = { doc: DocumentSession }
type Single = Props & { o: Layer }
function Multiple({ doc }: Props) {
  const items = doc.picked
  function batch(key: 'locked' | 'hidden') {
    doc.change(() => {
      for (const o of items) o[key] = true
      doc.selected = []
    })
  }
  return (
    <>
      <div className="insTitle">
        <strong>{items.length} objects selected</strong>
        <Button icon="copy" title="Duplicate selection" onClick={doc.duplicate} />
        <Button icon="trash" title="Delete selection" onClick={doc.remove} />
        <Button icon="close" title="Deselect all" onClick={() => doc.select([])} />
      </div>
      <Group title="Selection" icon="stack">
        <p>
          Shift-click to add or remove objects. Drag any selected object or use the arrow keys to move them
          together.
        </p>
        {items.some((o) => o.id === 'jev') && <p>Jev stays in the room when cutting or deleting.</p>}
        <Button icon="lock" className="outlined half" onClick={() => batch('locked')}>
          Lock
        </Button>
        <Button icon="off" className="outlined half" onClick={() => batch('hidden')}>
          Hide
        </Button>
      </Group>
      <Group title="Align footprints" icon="grid">
        {alignmentTools.map(([name, axis, factor]) => (
          <Button
            key={name}
            disabled={factor === null && items.length < 3}
            className="outlined half"
            onClick={() => doc.updatePicked(alignItems(items, axis, factor))}
          >
            {name}
          </Button>
        ))}
        <p>Alignment uses whole tiles. Changes that overlap occupied blocks are rejected.</p>
      </Group>
      <Group title="Shared appearance" icon="color">
        <Input
          name="opacity"
          label="Opacity %"
          min={0}
          max={100}
          integer
          defer
          mixed={items.some((o) => o.opacity !== items[0].opacity)}
          value={items[0].opacity}
          onEdit={(v) =>
            doc.change(() => {
              for (const o of items) o.opacity = +v
            })
          }
        />
        <Button
          icon="flip"
          className="outlined"
          onClick={() =>
            doc.change(() => {
              for (const o of items) o.flip = !o.flip
            })
          }
        >
          Mirror each
        </Button>
      </Group>
    </>
  )
}
function Design({ doc, o }: Single) {
  const base = footprint(o),
    field = fields(o, doc.change),
    defaults = colors(doc.room),
    sorted = !floor(o) && o.art !== 'wall-panels'
  function number(
    key: 'col' | 'row' | 'span' | 'depth' | 'w' | 'h' | 'angle',
    label: string,
    min: number,
    max: number,
  ) {
    const value = key === 'col' || key === 'row' ? base[key] + 1 : o[key]
    return (
      <Input
        name={key}
        label={label}
        value={value}
        min={min}
        max={max}
        integer
        half
        defer
        onEdit={(v) => {
          const next = { ...o }
          if (key === 'col' || key === 'row')
            setCell(next, key === 'col' ? +v - 1 : base.col, key === 'row' ? +v - 1 : base.row)
          else {
            next[key] = +v
            if (key === 'span' || key === 'depth') next.cutouts = []
            snapToGrid(next)
          }
          doc.update(o, next)
        }}
      />
    )
  }
  return (
    <>
      <Group title="Grid placement" icon="grid">
        {o.art !== 'image' && (
          <Button icon="shapes" className="outlined" onClick={() => doc.open(o)}>
            Edit shapes
          </Button>
        )}
        {o.id !== 'jev' && (
          <select
            aria-label="Placement layer"
            data-key="plane"
            value={o.plane}
            onChange={(e) => {
              const plane = e.target.value as Layer['plane']
              doc.update(
                o,
                snapToGrid({ ...o, plane, solid: plane === 'object', span: 0, depth: 0, cutouts: [] }),
              )
            }}
          >
            {Object.entries(planes).map(([v, n]) => (
              <option key={v} value={v}>
                {n}
              </option>
            ))}
          </select>
        )}
        {number('col', 'Column', 1, COLS - base.cols + 1)}
        {number('row', 'Row', 1, ROWS - base.rows + 1)}
        {o.plane !== 'decor' && o.id !== 'jev' && (
          <>
            {number('span', 'Blocks wide', 0, COLS)}
            {number('depth', 'Blocks deep', 0, ROWS)}
            <Footprint item={o} change={(patch) => doc.update(o, { ...o, ...patch })} />
            {field('solid', 'Blocks guide movement')}
          </>
        )}
      </Group>
      <Group title="Artwork">
        {field('name', 'Layer name')}
        {number('w', 'Width (px)', 8, WIDTH)}
        {number('h', 'Height (px)', 8, HEIGHT)}
        {number('angle', 'Rotation °', -360, 360)}
        {field('opacity', 'Opacity %', { min: 0, max: 100, half: true, integer: true })}
        {field('flip', 'Mirror horizontally')}
        {!o.drawing && (o.art === 'text' || Object.hasOwn(signs, o.art)) && (
          <>
            {field('text', 'Text', { kind: o.art === 'text' ? 'textarea' : undefined, limit: 500 })}
            {o.art === 'clock' && <p>Use {'{damascus}'} for live Damascus time (24-hour).</p>}
            {o.art === 'whiteboard' && field('detail', 'Right caption', { limit: 30 })}
            {field('fontSize', 'Font size', { min: 8, max: 240 })}
          </>
        )}
        {!o.drawing && o.art === 'box' && field('radius', 'Corner radius', { min: 0, max: 400 })}
      </Group>
      {o.art !== 'image' && o.art !== 'drawing' && (
        <Group title="Object colors" icon="color">
          <div className="swatches">
            {shades(o.art, !!o.drawing).map((key: string) =>
              fields(o.colors, doc.change)(key, '', {
                aria: 'Color ' + key,
                kind: 'color',
                value: o.colors[key] || defaults[key],
              }),
            )}
          </div>
          <Button className="small" onClick={() => doc.change(() => (o.colors = {}))}>
            Reset colors
          </Button>
        </Group>
      )}
      <Group title={sorted ? 'Y sorting' : 'Layer order'} icon="stack">
        {sorted && (
          <>
            {field('sortOffset', 'Depth offset (px)', { min: -HEIGHT, max: HEIGHT, integer: true })}
            <p>Positive brings the object forward, negative sends it back. Layer order breaks ties.</p>
          </>
        )}
        {[1, -1].map((delta) => {
          const other = doc.neighbor(o, delta)
          return (
            <Button
              key={delta}
              className="half outlined"
              icon={delta > 0 ? 'up' : 'down'}
              disabled={!other}
              onClick={() => doc.reorder(o, other, delta > 0)}
            >
              {delta > 0 ? 'Forward' : 'Backward'}
            </Button>
          )
        })}
      </Group>
    </>
  )
}
function Actions({ doc, o }: Single) {
  const field = fields(o, doc.change, (key) => {
    if (key === 'action' && ['none', 'delegate'].includes(o.action)) doc.disconnect(o.id)
  })
  const targets = doc.room.objects
    .filter((t) => !['none', 'delegate'].includes(t.action))
    .map((t) => [t.id, (t.label || t.name) + (t.hidden ? ' (hidden)' : '')])
  const station = ['visit', 'info', 'link'].includes(o.action)
  return (
    <>
      <Group title="Interaction" icon="bolt">
        {field('action', 'When clicked', { choices: actions })}
        {field('label', 'Visible label', { limit: 40, tip: 'Optional' })}
        {o.action === 'delegate' ? (
          <>
            {field('target', 'Target object', {
              choices: Object.fromEntries([['', 'Choose a target…'], ...targets]),
            })}
            <p>Uses the target’s action. Hidden targets are inactive.</p>
          </>
        ) : station ? (
          <>
            {o.action !== 'link' &&
              field('info', 'Information', {
                kind: 'textarea',
                limit: 4000,
                tip: 'What should visitors learn here?',
              })}
            {field('url', o.action === 'link' ? 'Destination' : 'Optional link', {
              limit: 2048,
              tip: 'https:// or mailto:',
            })}
          </>
        ) : (
          <p>
            {o.action === 'ask'
              ? 'Opens the question palette.'
              : o.action === 'home'
                ? 'Returns Jev to his saved starting position. Moving this object does not move his home.'
                : 'Choose an action to make this object interactive.'}
          </p>
        )}
      </Group>
      {station && (
        <Group title="Question palette">
          {field('question', 'Suggested question', { limit: 160, tip: 'What has he built?' })}
          {field('keywords', 'Keywords or phrases', {
            kind: 'textarea',
            limit: 500,
            tip: 'work, projects, built',
          })}
          <p>Separate phrases with commas. The label and layer name also match.</p>
        </Group>
      )}
      <Group title="Label position" icon="text">
        {field('labelX', 'Offset X', { min: -1440, max: 1440, half: true })}
        {field('labelY', 'Offset Y', { min: -760, max: 760, half: true })}
        {field('labelSize', 'Label size', { min: 8, max: 80 })}
      </Group>
    </>
  )
}
function Motion({ doc, o }: Single) {
  const field = fields(o, doc.change)
  function play() {
    const art = document.querySelector<HTMLElement>(`#world [data-id="${o.id}"] .art`)
    if (!art) return doc.notify('Unhide this layer to play the effect.')
    art.style.animation = 'none'
    void art.offsetWidth
    art.style.animation = `${o.motion} ${o.duration}s ease-in-out`
    art.onanimationend = () => {
      art.style.animation = ''
      art.onanimationend = null
    }
  }
  return (
    <Group title="Animation" icon="motion">
      {field('motion', 'Effect', { choices: motions })}
      {o.motion !== 'none' && (
        <>
          {field('trigger', 'Trigger', { choices: triggers })}
          {field('duration', 'Duration (s)', { min: 0.1, max: 60, step: 0.1, half: true })}
          {!['spin', 'blink'].includes(o.motion) &&
            field('amount', 'Intensity', { min: 1, max: 100, half: true })}
          <Button icon="play" className="outlined" onClick={play}>
            Play effect
          </Button>
        </>
      )}
    </Group>
  )
}
function Settings({ doc }: Props) {
  const backup = useRef<HTMLInputElement>(null)
  const fresh = useStore(store, (s) => s.revision === 0)
  const edited = useStore(store, (s) => s.dirty || s.busy)
  const room = doc.room,
    field = fields(room, doc.change),
    defaults = colors(room)
  return (
    <>
      <div className="insTitle">
        <strong>Room settings</strong>
      </div>
      {fresh && (
        <Group title="Existing lab" icon="stack">
          <input
            type="file"
            hidden
            ref={backup}
            accept=".json"
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) void doc.importRoom(file)
            }}
          />
          <Button className="outlined" disabled={edited} onClick={() => backup.current?.click()}>
            Import room.json
          </Button>
          <p>Bring over a draft and published room before your first save.</p>
        </Group>
      )}
      <Group title="Portfolio" icon="room">
        {field('title', 'Title')}
        {field('subtitle', 'Room name', { limit: 80 })}
      </Group>
      <Group title="Appearance" icon="color">
        {field('theme', 'Color theme', { choices: themes.map((t) => t.n) })}
        <Input
          label="Show grid to visitors"
          name="gridSize"
          value={!!room.gridSize}
          onEdit={(v) => doc.change(() => (room.gridSize = v ? TILE : 0))}
        />
        <Input
          label="Show lab platforms"
          name="platforms"
          value={showPlatforms(room)}
          onEdit={(v) =>
            doc.change(() => {
              room.platforms = { visible: !!v, drawing: room.platforms?.drawing ?? null }
            })
          }
        />
        {showPlatforms(room) && (
          <Button className="outlined" icon="shapes" onClick={doc.openPlatforms}>
            Edit floor shapes
          </Button>
        )}
        {room.platforms?.drawing && (
          <Button
            className="small"
            onClick={() =>
              doc.change(() => {
                room.platforms!.drawing = null
              })
            }
          >
            Reset platform artwork
          </Button>
        )}
        {(['accent', 'floor', 'grid'] as const).map((key) =>
          field(key, key[0].toUpperCase() + key.slice(1), {
            kind: 'color',
            value: room[key] || defaults[key],
            half: true,
          }),
        )}
        <Button
          className="small"
          onClick={() => doc.change(() => (room.accent = room.floor = room.grid = ''))}
        >
          Reset theme colors
        </Button>
      </Group>
      <Group title="Guide" icon="motion">
        {field('intro', 'Play landing intro')}
        {field('speed', 'Walk speed (px/s)', { min: 60, max: 1200 })}
        {field('greeting', 'Greeting', { kind: 'textarea', limit: 250 })}
        {field('fallback', 'Unknown answer', { kind: 'textarea', limit: 500 })}
      </Group>
    </>
  )
}
function SingleLayer({ doc, o }: Single) {
  const [tab, setTab] = useState('Design')
  const names: Record<string, string> = { ...extras }
  const type =
    o.id === 'jev'
      ? 'Guide entity'
      : o.drawing
        ? 'Custom object'
        : catalog[o.art as keyof typeof catalog]?.name || names[o.art]
  return (
    <>
      <div className="insTitle">
        <strong>Inspector</strong>
        <Button icon="copy" title="Duplicate (Ctrl D)" onClick={doc.duplicate} />
        <Button
          icon={o.locked ? 'lock' : 'unlock'}
          title={o.locked ? 'Unlock' : 'Lock'}
          onClick={() => doc.toggle(o, 'locked')}
        />
        <Button icon="trash" title="Delete layer (Delete)" disabled={!removable(o)} onClick={doc.remove} />
      </div>
      <div className="identity">
        <Art o={o} size={40} />
        <div>
          <strong>{o.name}</strong>
          <small>{type}</small>
        </div>
      </div>
      {o.locked ? (
        <Group title="Layer locked" icon="lock">
          <Button icon="unlock" className="outlined" onClick={() => doc.toggle(o, 'locked')}>
            Unlock to edit
          </Button>
        </Group>
      ) : (
        <>
          <div className="tabs">
            {['Design', 'Actions', 'Motion'].map((name) => (
              <Button key={name} className={tab === name ? 'active' : ''} onClick={() => setTab(name)}>
                {name}
              </Button>
            ))}
          </div>
          {tab === 'Design' ? (
            <Design doc={doc} o={o} />
          ) : tab === 'Motion' ? (
            <Motion doc={doc} o={o} />
          ) : (
            <Actions doc={doc} o={o} />
          )}
        </>
      )}
    </>
  )
}
export function Inspector({ doc }: Props) {
  return (
    <aside className="right panel" key={doc.selected.join(',')}>
      <div id="inspector">
        {doc.selected.length > 1 ? (
          <Multiple doc={doc} />
        ) : doc.current ? (
          <SingleLayer doc={doc} o={doc.current} />
        ) : (
          <Settings doc={doc} />
        )}
      </div>
    </aside>
  )
}
