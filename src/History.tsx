import { useEffect, useState } from 'react'
import {
  Activity,
  ArrowRight,
  Bell,
  CarFront,
  Check,
  ChevronRight,
  Dog,
  Download,
  Drone,
  Flame,
  ListFilter,
  MapPin,
  Search,
  ShieldAlert,
  Truck,
  TriangleAlert,
  UserRound,
  type LucideIcon,
} from 'lucide-react'
import { alerts, type Event, type RecordFrame, type Incident, type Kind } from './engine.ts'
import { clock, date, locations } from './patrols.ts'
import { Empty, Scene, Telemetry } from './Camera.tsx'
import { type Query, emptyQuery } from './indexer.ts'

const icons: Record<Kind | 'system', LucideIcon> = {
  truck: Truck,
  person: UserRound,
  car: CarFront,
  van: Truck,
  motorcycle: CarFront,
  dog: Dog,
  fire: Flame,
  smoke: Flame,
  system: Drone,
}
type ViewProps = {
  rows: RecordFrame[]
  open: (row: RecordFrame, alert?: Incident) => void
  reviewed: (id: number, incident: Incident) => boolean
}
function Badge({ event }: { event: Event }) {
  const Icon = event.alert
    ? event.alert.rule === 'loiter'
      ? TriangleAlert
      : ShieldAlert
    : icons[event.kind]
  return (
    <span className={'badge ' + (event.alert?.severity ?? event.kind)}>
      <Icon />
    </span>
  )
}
export function Feed({ rows, open, reviewed, all }: ViewProps & { all: () => void }) {
  const [filter, setFilter] = useState('All')
  const events = rows
    .slice()
    .reverse()
    .flatMap((row) => row.events.map((event) => ({ row, event })))
  const filtered = events.filter(
    ({ event: e }) => filter === 'All' || (filter === 'Alerts' ? !!e.alert : !e.alert),
  )
  const n = events.filter((x) => x.event.alert).length
  return (
    <section className="card feed">
      <div className="feed-head">
        <h2>
          <Activity className="mint" />
          Activity feed
        </h2>
        <span className="count">{events.length} events</span>
      </div>
      <div className="tabs">
        {['All', 'Alerts', 'Logs'].map((t) => (
          <button key={t} aria-pressed={filter === t} onClick={() => setFilter(t)}>
            {t}
            {t === 'Alerts' && n > 0 && <span>{n}</span>}
          </button>
        ))}
      </div>
      <div className="events" key={rows.length + filter}>
        {filtered.map(({ row: r, event: e }, i) => (
          <button
            key={r.id + '-' + i}
            className={'event ' + (e.alert ? 'incident ' + e.alert.severity : '')}
            onClick={() => open(r, e.alert)}
          >
            <Badge event={e} />
            <span className="event-main">
              <span className="event-top">
                <strong>{e.title}</strong>
                <time>{clock(r.t)}</time>
              </span>
              <span className="muted">
                {e.alert
                  ? r.zone +
                    ' · ' +
                    (e.alert.rule === 'loiter'
                      ? e.alert.elapsed + 's presence'
                      : e.alert.rule === 'repeat'
                        ? e.alert.visit === 2
                          ? 'Second visit'
                          : 'Visit ' + e.alert.visit
                        : e.alert.severity + ' priority')
                  : e.detail}
              </span>
              {e.alert && (
                <span className="action">
                  {reviewed(r.id, e.alert) ? (
                    <>
                      <Check />
                      Acknowledged
                    </>
                  ) : (
                    <>
                      Review alert
                      <ArrowRight />
                    </>
                  )}
                </span>
              )}
            </span>
          </button>
        ))}
        {!filtered.length && <Empty>No {filter.toLowerCase()} through this frame.</Empty>}
      </div>
      <button className="feed-footer" onClick={all}>
        View frame index <ArrowRight />
      </button>
    </section>
  )
}

export function AlertList({ rows, open, reviewed }: ViewProps) {
  const [only, setOnly] = useState(false)
  const all = rows
    .slice()
    .reverse()
    .flatMap((r) => alerts(r).map((a) => ({ r, a })))
  const list = all.filter(({ r, a }) => !only || !reviewed(r.id, a))
  return (
    <section className="card alert-list">
      <div className="toolbar">
        <h2>
          <Bell />
          {all.length} recorded alert{all.length === 1 ? '' : 's'}
        </h2>
        <label className="checkbox">
          <input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} />
          Needs review only
        </label>
      </div>
      {!list.length && (
        <Empty>
          {only ? 'Nothing needs review.' : 'No alerts yet. Advance the patrol to see new incidents.'}
        </Empty>
      )}
      {list.map(({ r, a }, i) => (
        <button className="alert-row" key={i} onClick={() => open(r, a)}>
          <div className="thumb">
            <Scene row={r} />
          </div>
          <span className="details">
            <span className={'priority ' + a.severity}>{a.severity}</span>
            <strong>{a.title}</strong>
            <span className="muted">{a.why}</span>
          </span>
          <span className="alert-date">
            {r.zone}
            <br />
            <time>
              {date(r.t)} · {clock(r.t)}
            </time>
          </span>
          {reviewed(r.id, a) ? (
            <span className="mint action">
              <Check />
              Acknowledged
            </span>
          ) : (
            <span className="action">
              Review alert
              <ChevronRight />
            </span>
          )}
        </button>
      ))}
    </section>
  )
}

export function FrameIndex({
  rows,
  open,
  lookup,
}: Pick<ViewProps, 'rows' | 'open'> & { lookup: (q: Query) => Promise<RecordFrame[]> }) {
  const [q, setQ] = useState(emptyQuery)
  const [matches, setMatches] = useState<RecordFrame[]>(rows)
  useEffect(() => {
    let active = true
    lookup(q).then((result) => {
      if (active) setMatches(result)
    })
    return () => {
      active = false
    }
  }, [lookup, q])
  const change = (key: keyof Query, value: string) => setQ({ ...q, [key]: value })
  function download() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(matches, null, 2)], { type: 'application/json' }),
    )
    const a = document.createElement('a')
    a.href = url
    a.download = 'perch-frames.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return (
    <section className="card index">
      <div className="filters">
        <label className="search">
          <Search />
          <input
            type="search"
            aria-label="Search frame captions"
            placeholder="Search objects, IDs or time…"
            value={q.search}
            onChange={(e) => change('search', e.target.value)}
          />
        </label>
        <select
          aria-label="Filter by object"
          value={q.object}
          onChange={(e) => change('object', e.target.value)}
        >
          <option value="">All objects</option>
          {['truck', 'person', 'vehicle', 'car', 'van', 'motorcycle', 'dog', 'fire', 'smoke'].map(
            (x) => (
              <option value={x} key={x}>
                {x[0].toUpperCase() + x.slice(1)}
              </option>
            ),
          )}
        </select>
        <select
          aria-label="Filter by location"
          value={q.zone}
          onChange={(e) => change('zone', e.target.value)}
        >
          <option value="">All zones</option>
          {Object.keys(locations).map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <label>
          From
          <input type="time" step="1" value={q.from} onChange={(e) => change('from', e.target.value)} />
        </label>
        <label>
          To
          <input type="time" step="1" value={q.to} onChange={(e) => change('to', e.target.value)} />
        </label>
        <button className="secondary" onClick={() => setQ(emptyQuery)}>
          Reset
        </button>
      </div>
      <div className="toolbar">
        <span>
          <ListFilter />
          {matches.length} of {rows.length} indexed frames
        </span>
        <button className="secondary" disabled={!matches.length} onClick={download}>
          <Download />
          Export JSON
        </button>
      </div>
      {!matches.length && <Empty>No frames match these filters.</Empty>}
      <div className="results">
        {matches
          .slice()
          .reverse()
          .map((r) => (
            <button key={r.id} className="result" onClick={() => open(r)}>
              <div className="thumb">
                <Scene row={r} />
              </div>
              <span>
                <strong>Frame {String(r.id).padStart(2, '0')}</strong>
                <time>{clock(r.t)} IST</time>
              </span>
              <span className="result-zone">
                <MapPin />
                {r.zone}
              </span>
              <span className="result-caption">{r.caption}</span>
              <span className="result-status">
                {alerts(r).length > 0 && (
                  <span className="priority High">
                    <TriangleAlert />
                    Alert
                  </span>
                )}
              </span>
              <ChevronRight />
            </button>
          ))}
      </div>
    </section>
  )
}

export function Evidence({
  row,
  incident,
  jump,
  show,
  ack,
  reviewed,
}: {
  row: RecordFrame
  incident?: Incident
  jump: () => void
  show: (id: number, a?: Incident) => void
  ack: (id: number, a: Incident) => void
  reviewed: ViewProps['reviewed']
}) {
  return (
    <>
      <div className="preview">
        <Scene row={row} overlays />
      </div>
      <div className="evidence-body">
        <div className="meta">
          <MapPin />
          {row.zone}
          <span>·</span>
          {date(row.t)}
          <span>·</span>
          {clock(row.t)} IST
        </div>
        <p className="caption">{row.caption}</p>
        {incident ? (
          <>
            <div className={'reason ' + incident.severity}>
              <strong>
                <ShieldAlert />
                {incident.severity} priority
              </strong>
              <p>{incident.why}</p>
            </div>
            <h3>Recommended response</h3>
            <p>{incident.advice}</p>
            <h3>Supporting frames</h3>
            <div className="citations">
              {incident.evidence.map((i) => (
                <button className="secondary" key={i} onClick={() => show(i)}>
                  Frame {i}
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            <Telemetry row={row} />
            <h3>Frame log</h3>
            {row.events.map((e, i) =>
              e.alert ? (
                <button key={i} className="secondary log-link" onClick={() => show(row.id, e.alert)}>
                  <TriangleAlert />
                  {e.title}
                  <ChevronRight />
                </button>
              ) : (
                <p key={i}>
                  {e.title} · {e.detail}
                </p>
              ),
            )}
            {!row.events.length && <p>No change to tracked activity.</p>}
          </>
        )}
      </div>
      <div className="actions">
        <button className="secondary" onClick={jump}>
          Jump to frame {row.id}
        </button>
        {incident && (
          <button
            className="primary"
            disabled={reviewed(row.id, incident)}
            onClick={() => ack(row.id, incident)}
          >
            <Check />
            {reviewed(row.id, incident) ? 'Acknowledged' : 'Acknowledge'}
          </button>
        )}
      </div>
    </>
  )
}
