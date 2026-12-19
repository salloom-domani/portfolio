import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { api, colors } from '../../public/render.ts'
import { visit } from '../../public/visitor.ts'
import { validate } from '../../public/model.ts'
import type { Room } from '../../public/types.ts'
import { Canvas } from './Canvas'
import { Inspector } from './Inspector'
import { Layers } from './Layers'
import { Toolbar } from './Toolbar'
import { ShapeEditor } from './shapes/ShapeEditor'
import { DocumentSession } from './document'
import { studio } from './store'
import { Button, message, variables } from './controls'

function Preview({ doc }: { doc: DocumentSession }) {
  const host = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => visit(host.current!, doc.room), [doc])
  return (
    <div id="testing">
      <div className="previewBar">
        <b>Draft preview</b>
        <Button
          id="back"
          icon="close"
          className="outlined"
          onClick={() => {
            doc.preview = false
            doc.redraw()
          }}
        >
          Back to editor
        </Button>
      </div>
      <div id="visitor" ref={host} />
    </div>
  )
}
function Confirm({ doc }: { doc: DocumentSession }) {
  const modal = useRef<HTMLDialogElement>(null),
    request = doc.confirmation!
  useLayoutEffect(() => {
    modal.current!.showModal()
  }, [])
  return (
    <dialog
      id="confirm"
      ref={modal}
      onClose={(e) => {
        doc.confirmation = undefined
        doc.redraw()
        if (e.currentTarget.returnValue === 'ok') request.action()
      }}
    >
      <h2>{request.title}</h2>
      <p>{request.text}</p>
      <form method="dialog">
        <button className="outlined" value="cancel">
          Cancel
        </button>
        <button className="primary" value="ok">
          {request.label}
        </button>
      </form>
    </dialog>
  )
}
function Editor({ initial }: { initial: Room }) {
  const [, redraw] = useReducer((v) => v + 1, 0)
  const [doc] = useState(() => new DocumentSession(initial, redraw))
  useEffect(() => {
    const prevent = (e: BeforeUnloadEvent) => {
      if (doc.creator || studio().saved !== JSON.stringify(doc.room)) {
        e.preventDefault()
        e.returnValue = true
      }
    }
    window.addEventListener('beforeunload', prevent)
    return () => {
      window.removeEventListener('beforeunload', prevent)
      window.clearTimeout(doc.timer)
    }
  }, [doc])
  async function logout() {
    try {
      await api('logout', {})
      studio().load(doc.room, 0)
      location.replace('/admin')
    } catch (e) {
      doc.notify(message(e))
    }
  }
  const actions = {
    undo: () => doc.restore('undo'),
    redo: () => doc.restore('redo'),
    save: () => doc.persist(),
    preview: () => {
      try {
        validate(doc.room)
        doc.preview = true
        redraw()
      } catch (e) {
        doc.notify(message(e))
      }
    },
    publish: () =>
      doc.confirm(
        'Publish this room?',
        'This saves your current edits and replaces the public room. Hidden layers stay private.',
        'Publish',
        () => doc.persist(true),
      ),
    logout: () =>
      studio().dirty
        ? doc.confirm(
            'Discard unsaved edits?',
            'Your last saved draft will still be available.',
            'Sign out',
            logout,
          )
        : logout(),
  }
  return (
    <>
      <main id="editor" inert={doc.preview || doc.importing} style={variables(colors(doc.room))}>
        <nav className="top" id="studioToolbar" aria-label="Studio actions">
          <Toolbar actions={actions} />
        </nav>
        <Layers doc={doc} />
        <Canvas doc={doc} />
        <Inspector doc={doc} />
      </main>
      {doc.creator && <ShapeEditor doc={doc} request={doc.creator} />}
      <div id="notice" role="alert" hidden={!doc.notice} className={doc.notice?.error ? 'error' : ''}>
        {doc.notice?.text}
      </div>
      {doc.preview && <Preview doc={doc} />}
      {doc.confirmation && <Confirm doc={doc} />}
    </>
  )
}
const root = document.getElementById('studio')!
api<{ room: Room; revision: number }>('draft')
  .then(({ room, revision }) => {
    studio().load(room, revision)
    createRoot(root).render(<Editor initial={room} />)
  })
  .catch((error) => {
    root.textContent = message(error)
  })
  .finally(() => root.removeAttribute('aria-busy'))
