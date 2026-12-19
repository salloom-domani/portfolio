import { useLayoutEffect, useReducer, useRef, useState } from 'react'
import { colors } from '../../../public/render.ts'
import { planes, COLS, ROWS } from '../../../public/grid.ts'
import { kinds } from '../../../public/drawing.ts'
import { WIDTH, HEIGHT } from '../../../public/model.ts'
import type { Layer } from '../../../public/types.ts'
import type { DocumentSession, CreatorRequest } from '../document'
import { Icon } from '../Toolbar'
import { Button, fields, Footprint, variables, message } from '../controls'
import { ShapeSession, tools } from './shapes'
import { Properties } from './Properties'
import { Board } from './Board'

function PasteSVG({ s, close }: { s: ShapeSession; close: () => void }) {
  const modal = useRef<HTMLDialogElement>(null),
    file = useRef<HTMLInputElement>(null),
    text = useRef<HTMLTextAreaElement>(null)
  const [error, setError] = useState('')
  useLayoutEffect(() => {
    modal.current!.showModal()
    text.current!.focus()
  }, [])
  function submit() {
    try {
      s.pasteSVG(text.current!.value)
      close()
    } catch (e) {
      setError(message(e))
    }
  }
  return (
    <dialog
      ref={modal}
      className="pasteDialog"
      onCancel={(e) => {
        e.preventDefault()
        e.stopPropagation()
        close()
      }}
      onKeyDown={(e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') submit()
        e.stopPropagation()
      }}
    >
      <h3>Paste SVG</h3>
      <p>Paste SVG markup or choose a vector file. Shapes will be fitted to the canvas.</p>
      <textarea
        ref={text}
        aria-label="SVG markup"
        placeholder={'<svg viewBox="0 0 24 24">…</svg>'}
        spellCheck={false}
      />
      <small role="alert">{error}</small>
      <div>
        <input
          hidden
          ref={file}
          type="file"
          accept=".svg,image/svg+xml"
          onChange={async (e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (!f) return
            if (f.size > 512000) return setError('Choose an SVG up to 500 KB.')
            try {
              const input = await f.text()
              if (text.current) text.current.value = input
              setError('')
            } catch (error) {
              setError(message(error))
            }
          }}
        />
        <Button className="outline" onClick={() => file.current!.click()}>
          Choose file
        </Button>
        <div className="space" />
        <Button className="outline" onClick={close}>
          Cancel
        </Button>
        <Button icon="check" className="apply" onClick={submit}>
          Import SVG
        </Button>
      </div>
    </dialog>
  )
}
function Parts({ s, source, platforms }: { s: ShapeSession; source?: Layer; platforms?: boolean }) {
  const list = useRef<HTMLDivElement>(null),
    m = s.model
  const field = fields(m, s.edit, (key) => {
      if (key === 'plane') m.solid = m.plane === 'object'
      if (['plane', 'span', 'depth'].includes(key)) m.cutouts = []
    }),
    canvas = fields(m.drawing, s.edit)
  const { w, h } = source ?? m.drawing,
    ratio = Math.min(1, WIDTH / w, HEIGHT / h)
  const toggle = (i: number, key: 'locked' | 'hidden') =>
    s.edit(() => {
      s.parts[i][key] = !s.parts[i][key]
      s.indices = [i]
    })
  useLayoutEffect(() => {
    list.current!.querySelector('.active')?.scrollIntoView({ block: 'nearest' })
  }, [s.indices])
  return (
    <aside className="partsPanel">
      <div className="makerFields">
        {platforms ? (
          <p>
            Lab platforms · {WIDTH} × {HEIGHT} px. This artwork is behind all objects and does not reserve
            squares.
          </p>
        ) : (
          <>
            {field('name', 'Object name')}
            {canvas('w', 'Canvas width', { min: 8, max: 2048, half: true })}
            {canvas('h', 'Canvas height', { min: 8, max: 2048, half: true })}
          </>
        )}
        {!platforms && source?.id !== 'jev' && (
          <>
            {field('plane', 'Placement', { choices: planes })}
            {m.plane !== 'decor' && (
              <>
                {field('span', 'Blocks wide', { min: 0, max: COLS, half: true, integer: true })}
                {field('depth', 'Blocks deep', { min: 0, max: ROWS, half: true, integer: true })}
                <div className="makerMap">
                  <Footprint
                    item={{
                      ...m,
                      x: 0,
                      y: 0,
                      w: Math.round(w * ratio),
                      h: Math.round(h * ratio),
                      angle: source?.angle ?? 0,
                    }}
                    change={(patch) => s.edit(() => Object.assign(m, patch))}
                  />
                </div>
                {field('solid', 'Blocks guide movement')}
              </>
            )}
          </>
        )}
      </div>
      <div className="partCount">
        SHAPES / {s.parts.length}
        <Button title="Select all shapes" onClick={s.selectAll}>
          Select all
        </Button>
      </div>
      <div className="partList" ref={list}>
        {s.parts
          .map((p, i) => (
            <div key={i} className={'partRow' + (s.indices.includes(i) ? ' active' : '')}>
              <Button
                className="pick"
                icon={tools[p.kind]}
                title={p.name}
                aria-pressed={s.indices.includes(i)}
                onClick={(e) => s.choose(i, e)}
              >
                <span>{p.name || kinds[p.kind]}</span>
              </Button>
              <Button
                icon={p.locked ? 'lock' : 'unlock'}
                title={p.locked ? 'Unlock shape' : 'Lock shape'}
                onClick={() => toggle(i, 'locked')}
              />
              <Button
                icon={p.hidden ? 'off' : 'eye'}
                title={p.hidden ? 'Show shape' : 'Hide shape'}
                onClick={() => toggle(i, 'hidden')}
              />
            </div>
          ))
          .reverse()}
        {!s.parts.length && <p>Use the shape tools above the canvas to start.</p>}
      </div>
      <div className="partOrder">
        <Button icon="up" title="Bring forward" disabled={!s.canOrder(1)} onClick={() => s.reorder(1)} />
        <Button icon="down" title="Send backward" disabled={!s.canOrder(-1)} onClick={() => s.reorder(-1)} />
        <Button icon="copy" title="Duplicate shape" disabled={!s.current} onClick={s.duplicate} />
        <Button
          icon="trash"
          title="Delete shape"
          disabled={!s.current || s.current.locked}
          onClick={s.remove}
        />
      </div>
    </aside>
  )
}
export function ShapeEditor({ doc, request }: { doc: DocumentSession; request: CreatorRequest }) {
  const [, redraw] = useReducer((v) => v + 1, 0),
    [s] = useState(() => new ShapeSession(request, colors(doc.room), redraw))
  const { source, template, platforms } = request,
    modal = useRef<HTMLDialogElement>(null),
    [pasting, setPasting] = useState(false)
  useLayoutEffect(() => {
    modal.current!.showModal()
  }, [])
  function close() {
    modal.current!.close()
    doc.creator = undefined
    doc.redraw()
  }
  function cancel() {
    if (!s.discard && JSON.stringify(request.initial) !== JSON.stringify(s.model)) {
      s.discard = true
      s.hint('Unsaved shape edits. Click Discard edits to close.', true)
    } else close()
  }
  function finish() {
    try {
      doc.apply(s.output(request), s.saveTemplate)
      close()
    } catch (error) {
      s.hint(message(error), true)
    }
  }
  return (
    <dialog
      ref={modal}
      id="creator"
      style={variables(s.colors)}
      onCancel={(e) => {
        e.preventDefault()
        if (!pasting) cancel()
      }}
    >
      <div className="maker">
        <header>
          <span className="brand">
            <b>
              <Icon name="shapes" />
            </b>
            Object creator
          </span>
          <span className="sep" />
          <span className="makerMode">
            {platforms
              ? 'Edit floor shapes'
              : template
                ? 'Edit template'
                : source
                  ? 'Edit room object'
                  : 'New room object'}
          </span>
          <div className="space" />
          <div className="makerActions">
            <Button
              title="Undo shape edit"
              icon="undo"
              disabled={!s.past.length}
              onClick={() => s.restore()}
            />
            <Button
              title="Redo shape edit"
              icon="redo"
              disabled={!s.future.length}
              onClick={() => s.restore(true)}
            />
            <Button className="outline" onClick={cancel}>
              {s.discard ? 'Discard edits' : 'Cancel'}
            </Button>
            <Button className="apply" icon="check" onClick={finish}>
              {template ? 'Save template' : source || platforms ? 'Apply changes' : 'Place object'}
            </Button>
          </div>
        </header>
        <Parts s={s} source={source} platforms={platforms} />
        <Board s={s} openPaste={() => setPasting(true)} pasting={pasting} finish={finish} />
        <aside className="shapePanel">
          <Properties key={s.indices.join(',')} s={s} />
        </aside>
        <footer>
          <span className={'makerMessage' + (s.error ? ' error' : '')} role="status">
            {s.info || 'Shift-click to add · Space-drag to pan · Wheel to zoom · F to fit'}
          </span>
          <div className="space" />
          <label className="saveTemplate" hidden={!!template || !!platforms}>
            <input
              type="checkbox"
              checked={s.saveTemplate}
              onChange={(e) => {
                s.saveTemplate = e.target.checked
                redraw()
              }}
            />
            Save a copy to My objects
          </label>
        </footer>
        {pasting && <PasteSVG s={s} close={() => setPasting(false)} />}
      </div>
    </dialog>
  )
}
