import { useStore } from 'zustand'
import { paths } from './icons.ts'
import { store } from './store'

type Commands = Record<'undo' | 'redo' | 'preview' | 'save' | 'publish' | 'logout', () => void>

export function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg viewBox="0 0 24 24" className="icon" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  )
}

export function Toolbar({ actions }: { actions: Commands }) {
  const { revision, subtitle, busy, dirty, past, future } = useStore(store)
  const loading = revision === null
  const message = loading ? 'Loading…' : busy ? 'Saving…' : dirty ? 'Unsaved changes' : 'Draft saved'
  return (
    <>
      <div className="brand">
        <b>
          <Icon name="room" />
        </b>
        Lab Studio
      </div>
      <span className="sep" />
      <strong id="roomName">{loading ? '' : subtitle || 'Untitled room'}</strong>
      <span id="status" role="status" className={dirty ? 'dirty' : ''}>
        {message}
      </span>
      <div className="space" />
      <button
        id="undo"
        title="Undo (Ctrl Z)"
        aria-label="Undo (Ctrl Z)"
        disabled={!past.length}
        onClick={actions.undo}
      >
        <Icon name="undo" />
      </button>
      <button
        id="redo"
        title="Redo (Ctrl Shift Z)"
        aria-label="Redo (Ctrl Shift Z)"
        disabled={!future.length}
        onClick={actions.redo}
      >
        <Icon name="redo" />
      </button>
      <span className="sep" />
      <button id="preview" className="outlined" disabled={loading} onClick={actions.preview}>
        <Icon name="play" />
        Preview
      </button>
      <button id="save" className="outlined" disabled={!dirty || busy} onClick={actions.save}>
        <Icon name="save" />
        Save draft
      </button>
      <button id="publish" className="primary" disabled={loading || busy} onClick={actions.publish}>
        <Icon name="publish" />
        Publish
      </button>
      <button id="logout" title="Sign out" aria-label="Sign out" disabled={busy} onClick={actions.logout}>
        <Icon name="logout" />
      </button>
    </>
  )
}
