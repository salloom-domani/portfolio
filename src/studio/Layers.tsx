import { useLayoutEffect, useRef, useState, type DragEvent } from 'react'
import { catalog } from '../../public/catalog.ts'
import { layer, extras } from '../../public/model.ts'
import { drawDepth } from '../../public/render.ts'
import type { Art as ArtKey, Layer } from '../../public/types.ts'
import type { DocumentSession, Asset } from './document'
import { Art, Button, message } from './controls'
import { Icon } from './Toolbar'

async function imageAsset(file: File): Promise<Asset> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 12000000)
    throw Error('Choose a PNG, JPEG or WebP under 12 MB.')
  const bitmap = await createImageBitmap(file),
    surface = document.createElement('canvas')
  try {
    const ratio = Math.min(1, 1024 / Math.max(bitmap.width, bitmap.height))
    surface.width = Math.max(1, Math.round(bitmap.width * ratio))
    surface.height = Math.max(1, Math.round(bitmap.height * ratio))
    surface.getContext('2d')!.drawImage(bitmap, 0, 0, surface.width, surface.height)
  } finally {
    bitmap.close()
  }
  const image = surface.toDataURL('image/webp', 0.83)
  if (image.length > 900000 || !image.startsWith('data:image/webp;'))
    throw Error('Image too large or WebP not supported.')
  const scale = Math.min(1, 300 / Math.max(surface.width, surface.height))
  return {
    art: 'image',
    props: {
      image,
      name: file.name.slice(0, 60),
      w: Math.max(8, Math.round(surface.width * scale)),
      h: Math.max(8, Math.round(surface.height * scale)),
    },
  }
}
function Library({ doc, q }: { doc: DocumentSession; q: string }) {
  const upload = useRef<HTMLInputElement>(null)
  const drag = (asset: Asset) => ({
    draggable: asset.art !== 'image',
    onDragStart: (e: DragEvent) => {
      doc.asset = asset
      e.dataTransfer.effectAllowed = 'copy'
      e.dataTransfer.setData('text/plain', asset.art)
    },
    onDragEnd: () => {
      doc.asset = undefined
      doc.redraw()
    },
  })
  const designs = doc.room.designs.filter((d) => d.name.toLowerCase().includes(q))
  const groups = (
    [
      ['Create', extras],
      ['Lab objects', catalog],
    ] as const
  ).map(([name, source]) => ({
    name,
    items: Object.keys(source)
      .map((key) => layer(key as ArtKey, ''))
      .filter((o) => o.name.toLowerCase().includes(q)),
  }))
  return (
    <>
      <input
        ref={upload}
        type="file"
        id="upload"
        accept="image/png,image/jpeg,image/webp"
        hidden
        onChange={async (e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (!file) return
          try {
            doc.add(await imageAsset(file))
          } catch (err) {
            doc.notify(message(err))
          }
        }}
      />
      {!!designs.length && <h4>My objects</h4>}
      {designs.map((d) => {
        const asset: Asset = { art: 'drawing', props: d }
        return (
          <div className="row" key={d.id}>
            <Button {...drag(asset)} className="pick" title={'Add ' + d.name} onClick={() => doc.add(asset)}>
              <Art o={{ ...layer('drawing', d.id), ...d, w: d.drawing.w, h: d.drawing.h }} size={24} />
              <span>{d.name}</span>
            </Button>
            <Button title="Edit template" icon="sliders" onClick={() => doc.open(undefined, d)} />
            <Button
              title="Delete template"
              icon="trash"
              onClick={() =>
                doc.confirm('Delete template?', 'Placed objects will not change.', 'Delete', () =>
                  doc.change(() => doc.room.designs.splice(doc.room.designs.indexOf(d), 1)),
                )
              }
            />
          </div>
        )
      })}
      {groups.map(
        ({ name, items }) =>
          items.length > 0 && (
            <div key={name}>
              <h4>{name}</h4>
              <div className="cards">
                {items.map((o) => {
                  const asset = { art: o.art }
                  return (
                    <Button
                      key={o.art}
                      {...drag(asset)}
                      onClick={() => (o.art === 'image' ? upload.current?.click() : doc.add(asset))}
                    >
                      <Art o={o} size={51} />
                      {o.name}
                    </Button>
                  )
                })}
              </div>
            </div>
          ),
      )}
      {!designs.length && groups.every((g) => !g.items.length) && <p>No matches</p>}
    </>
  )
}
function Stack({ doc, q }: { doc: DocumentSession; q: string }) {
  const dragging = useRef<Layer | null>(null)
  const [drop, setDrop] = useState<{ id: string; side: string } | null>(null)
  const items = doc.room.objects
    .filter((o) => `${o.name} ${o.label} ${o.art}`.toLowerCase().includes(q))
    .reverse()
    .sort((a, b) => drawDepth(b) - drawDepth(a))
  const above = (e: DragEvent<HTMLDivElement>) =>
    e.clientY < e.currentTarget.getBoundingClientRect().top + e.currentTarget.offsetHeight / 2
  const clear = () => {
    dragging.current = null
    setDrop(null)
  }
  return (
    <>
      <h4>
        Scene · Y-sorted<span>{items.length}</span>
      </h4>
      {!items.length && <p>No matches</p>}
      {items.map((o) => {
        const active = doc.selected.includes(o.id)
        return (
          <div
            key={o.id}
            className={`row ${active ? 'current' : ''} ${o.hidden ? 'faded' : ''} ${drop?.id === o.id ? drop.side : ''}`}
            onDragOver={(e) => {
              const from = dragging.current
              if (!from || from === o || drawDepth(from) !== drawDepth(o)) return
              e.preventDefault()
              setDrop({ id: o.id, side: above(e) ? 'above' : 'below' })
            }}
            onDragLeave={() => setDrop(null)}
            onDrop={(e) => {
              if (!dragging.current) return
              e.preventDefault()
              doc.reorder(dragging.current, o, above(e))
              clear()
            }}
          >
            <Button
              draggable={!o.locked}
              onDragStart={(e) => {
                dragging.current = o
                e.dataTransfer.effectAllowed = 'move'
                e.dataTransfer.setData('text/plain', o.name)
              }}
              onDragEnd={clear}
              title={o.name}
              aria-pressed={active}
              className="pick"
              onClick={(e) => doc.choose(o.id, e)}
            >
              <Art o={o} size={24} />
              <span>{o.name || 'Untitled'}</span>
            </Button>
            {o.action !== 'none' && <Icon name="bolt" />}
            <Button
              icon={o.locked ? 'lock' : 'unlock'}
              title={o.locked ? 'Unlock' : 'Lock'}
              className={o.locked ? '' : 'rest'}
              onClick={() => doc.toggle(o, 'locked')}
            />
            <Button
              icon={o.hidden ? 'off' : 'eye'}
              title={o.hidden ? 'Show' : 'Hide'}
              onClick={() => doc.toggle(o, 'hidden')}
            />
          </div>
        )
      })}
    </>
  )
}
export function Layers({ doc }: { doc: DocumentSession }) {
  const [search, setSearch] = useState(''),
    list = useRef<HTMLDivElement>(null)
  const { library } = doc,
    placeholder = library ? 'Search library' : 'Search layers'
  function mode(show: boolean) {
    doc.library = show
    doc.redraw()
  }
  useLayoutEffect(() => {
    setSearch('')
    list.current!.scrollTop = 0
  }, [library])
  const q = search.trim().toLowerCase()
  return (
    <aside className="left panel">
      <div className="tabs">
        <Button id="layers" icon="stack" className={!library ? 'active' : ''} onClick={() => mode(false)}>
          Layers
        </Button>
        <Button id="assets" icon="grid" className={library ? 'active' : ''} onClick={() => mode(true)}>
          Library
        </Button>
      </div>
      <label className="search">
        <Icon name="search" />
        <input
          id="filter"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={placeholder}
          aria-label={placeholder}
          type="search"
        />
      </label>
      <Button
        id="settings"
        icon="sliders"
        className={!doc.selected.length ? 'active' : ''}
        onClick={() => doc.select([])}
      >
        Room settings
      </Button>
      <div id="list" ref={list}>
        <div>{library ? <Library doc={doc} q={q} /> : <Stack doc={doc} q={q} />}</div>
      </div>
      <Button id="add" className="outlined" icon={library ? 'stack' : 'plus'} onClick={() => mode(!library)}>
        {library ? 'Back to layers' : 'Add object'}
      </Button>
      <Button id="create" className="primary" icon="shapes" onClick={() => doc.open()}>
        Create object
      </Button>
    </aside>
  )
}
