// Sync KV and SQL share the Durable Object's SQLite database. Store UTF-8
// chunks so even two full 6 MiB snapshots never need to fit in one row.
const chunkSize = 1024 * 1024
export function roomStorage(storage) {
  const { kv, sql } = storage
  const revision = kv.get('revision')
  function read(name) {
    const decoder = new TextDecoder()
    let text = ''
    const count = kv.get(name)
    for (let i = 0; i < count; i++) text += decoder.decode(kv.get(`${name}:${i}`), { stream: true })
    return JSON.parse(text + decoder.decode())
  }
  function write(name, snapshot) {
    const bytes = new TextEncoder().encode(JSON.stringify(snapshot))
    const count = Math.ceil(bytes.length / chunkSize)
    const previous = kv.get(name) ?? 0
    for (let i = 0; i < count; i++) kv.put(`${name}:${i}`, bytes.slice(i * chunkSize, (i + 1) * chunkSize))
    for (let i = count; i < previous; i++) kv.delete(`${name}:${i}`)
    kv.put(name, count)
  }
  sql.exec('CREATE TABLE IF NOT EXISTS auth (key TEXT PRIMARY KEY, value, until INTEGER NOT NULL)')
  return {
    saved: revision === undefined ? null : { revision, draft: read('draft'), published: read('published') },
    commit(next, publish) {
      storage.transactionSync(() => {
        write('draft', next.draft)
        if (publish || kv.get('published') === undefined) write('published', next.published)
        kv.put('revision', next.revision)
      })
    },
    auth: {
      get: (key) => sql.exec('SELECT value, until FROM auth WHERE key = ?', key).toArray()[0],
      set: (key, entry) =>
        sql.exec('INSERT OR REPLACE INTO auth VALUES (?, ?, ?)', key, entry.value, entry.until),
      delete: (key) => sql.exec('DELETE FROM auth WHERE key = ?', key),
      prune: () => sql.exec('DELETE FROM auth WHERE until <= ?', Date.now()),
    },
  }
}
