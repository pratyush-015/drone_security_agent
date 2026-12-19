import { openDB, type DBSchema } from 'idb'
import { clock, seconds } from './patrols.ts'
import type { RecordFrame } from './engine.ts'

interface LogDB extends DBSchema {
  frames: {
    key: [string, number]
    value: RecordFrame & { run: string; terms: string[] }
    indexes: { time: [string, number]; object: string }
  }
}
let pending: ReturnType<typeof openDB<LogDB>> | undefined
function db() {
  return (pending ??= openDB<LogDB>('perch-index', 1, {
    upgrade(database) {
      const store = database.createObjectStore('frames', { keyPath: ['run', 'id'] })
      store.createIndex('time', ['run', 't'])
      store.createIndex('object', 'terms', { multiEntry: true })
    },
  }))
}

export type Query = { search: string; object: string; from: string; to: string; zone: string }
export const emptyQuery: Query = { search: '', object: '', from: '', to: '', zone: '' }
export function filterFrames(rows: RecordFrame[], q: Query) {
  const lo = q.from ? seconds(q.from) : 0
  const hi = q.to ? seconds(q.to) + (q.to.length === 5 ? 59 : 0) : 86399
  const terms = q.search
    .toLowerCase()
    .replace(/f[ -]150/g, 'f150')
    .trim()
    .split(/\s+/)
    .filter((w) => !['show', 'all', 'the', 'me', 'frames', 'events', 'at', 'of', 'in'].includes(w))
  return rows.filter((r) => {
    const t = r.t % 86400
    if (lo <= hi ? t < lo || t > hi : t < lo && t > hi) return false
    if (q.zone && r.zone !== q.zone) return false
    if (q.object && !r.tags.includes(q.object)) return false
    const body = [r.caption, clock(r.t), r.zone, ...r.tags, ...r.events.map((e) => e.title), 'f' + r.id]
      .join(' ')
      .toLowerCase()
      .replace(/f[ -]150/g, 'f150')
    return terms.every((w) => body.includes(w))
  })
}

// The replay cursor bounds every query, including when the operator rewinds.
export async function writeIndex(run: string, rows: RecordFrame[]) {
  const database = await db()
  const tx = database.transaction('frames', 'readwrite')
  const writes = rows.map((r) => tx.store.put({ ...r, run, terms: r.tags.map((s) => run + '/' + s) }))
  await Promise.all([...writes, tx.done])
}
export async function searchIndex(run: string, through: number, q: Query) {
  const database = await db()
  const rows = q.object
    ? await database.getAllFromIndex('frames', 'object', run + '/' + q.object)
    : await database.getAllFromIndex('frames', 'time', IDBKeyRange.bound([run, 0], [run, through]))
  return filterFrames(
    rows.filter((r) => r.t <= through),
    q,
  )
}
