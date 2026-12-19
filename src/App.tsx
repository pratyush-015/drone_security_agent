import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUpRight,
  Bell,
  CalendarDays,
  Check,
  ChevronDown,
  ClipboardList,
  Database,
  Flame,
  LayoutDashboard,
  MapPin,
  Moon,
  Plus,
  RotateCcw,
  Settings2,
  ShieldCheck,
  Sparkles,
  UserRound,
} from 'lucide-react'
import { analyse, defaults, alerts, type Incident, type Policy, type RecordFrame } from './engine.ts'
import { type Frame, date, patrols, type Patrol } from './patrols.ts'
import { brief } from './analyst.ts'
import { writeIndex, searchIndex, filterFrames, type Query } from './indexer.ts'
import { Camera } from './Camera.tsx'
import { Feed, FrameIndex, AlertList, Evidence } from './History.tsx'
import { Dialog, Settings, Inject, Chat, type Turn } from './Dialogs.tsx'

const pages = [
  { name: 'Overview', title: 'Patrol overview', icon: LayoutDashboard },
  { name: 'Frame index', title: 'Frame index', icon: Database },
  { name: 'Alerts', title: 'Security alerts', icon: Bell },
]
const choices = { night: Moon, emergency: Flame, routine: ShieldCheck, custom: ClipboardList }
type Run = Patrol | 'custom'
type Pane = 'settings' | 'chat' | 'inject' | 'about' | 'details' | null
type Detail = { row: RecordFrame; incident?: Incident }
function read<T>(k: string, init: T): T {
  try {
    return JSON.parse(localStorage.getItem('perch:' + k) ?? 'null') ?? init
  } catch {
    return init
  }
}
function save(k: string, value: unknown) {
  try {
    localStorage.setItem('perch:' + k, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}
function App() {
  const [page, setPage] = useState(0)
  const [run, setRun] = useState<Run>('night')
  const [custom, setCustom] = useState<Frame[]>(() => read('custom', []))
  const [policy, setPolicy] = useState<Policy>(() => read('policy', defaults))
  const [acks, setAcks] = useState<string[]>(() => read('ack', []))
  const [cursor, setCursor] = useState(patrols.night.focus)
  const [playing, play] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [menu, setMenu] = useState(false)
  const [pane, setPane] = useState<Pane>(null)
  const [detail, setDetail] = useState<Detail>()
  const [back, setBack] = useState<Detail>()
  const [fromChat, setFromChat] = useState(false)
  const [turns, setTurns] = useState<Turn[]>([])
  const [session, setSession] = useState('')
  const [connected, setConnected] = useState(false)
  const [memory, setMemory] = useState(false)
  const selector = useRef<HTMLDivElement>(null)
  const frames = run === 'custom' ? custom : patrols[run].frames
  const rows = useMemo(() => analyse(frames.slice(0, cursor), policy), [frames, cursor, policy])
  const current = rows.at(-1)!
  const summary = brief(rows)
  const RunIcon = choices[run]
  const ackKey = (id: number, a: Incident) => [run, id, a.rule, a.why].join('-')
  const reviewed = (id: number, a: Incident) => acks.includes(ackKey(id, a))
  const pending = rows.reduce((n, r) => n + alerts(r).filter((a) => !reviewed(r.id, a)).length, 0)
  const writes = useRef(Promise.resolve())
  const prev = useRef<{ frames: Frame[]; policy: Policy; cursor: number } | null>(null)
  useEffect(() => {
    if (location.hostname.endsWith('github.io')) return
    fetch('./api/ask', { signal: AbortSignal.timeout(3000) })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => setConnected(!!data?.configured))
      .catch(() => {})
  }, [])
  useEffect(() => {
    const last = prev.current
    const batch =
      last?.frames === frames && last.policy === policy && last.cursor === cursor - 1
        ? rows.slice(-1)
        : rows
    prev.current = { frames, policy, cursor }
    writes.current = writes.current.then(() => writeIndex(run, batch)).catch(() => setMemory(true))
  }, [frames, rows, policy, run, cursor])
  const lookup = useCallback(
    async (q: Query) => {
      if (!memory) {
        try {
          await writes.current
          const result = await searchIndex(run, current.t, q)
          // Use the tab's policy and original rows, even if another tab re-indexed a patrol.
          if (run !== 'custom' && !q.search) return result.map((r) => rows[r.id - 1])
          const local = filterFrames(rows, q)
          if (result.length === local.length && result.every((r, i) => r.id === local[i].id))
            return result.map((r) => rows[r.id - 1])
          return local
        } catch {
          setMemory(true)
        }
      }
      return filterFrames(rows, q)
    },
    [current.t, rows, run, memory],
  )
  useEffect(() => {
    if (!playing) return
    if (cursor >= frames.length) {
      play(false)
      return
    }
    const timer = setTimeout(() => setCursor(cursor + 1), 2000 / speed)
    return () => clearTimeout(timer)
  }, [playing, cursor, speed, frames.length])
  useEffect(() => {
    setTurns([])
  }, [cursor, run, policy, frames])
  useEffect(() => {
    function outside(e: PointerEvent) {
      if (!selector.current?.contains(e.target as Node)) setMenu(false)
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') setMenu(false)
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [])
  function open(p: Pane) {
    play(false)
    setMenu(false)
    setBack(undefined)
    setFromChat(false)
    setPane(p)
  }
  function close() {
    setPane(null)
    setBack(undefined)
    setFromChat(false)
  }
  function jump(id: number) {
    play(false)
    setCursor(id)
    setPage(0)
    close()
    window.scrollTo(0, 0)
  }
  function inspect(row: RecordFrame, incident?: Incident) {
    open('details')
    setDetail({ row, incident })
  }
  function switchTo(id: Run) {
    setMenu(false)
    setRun(id)
    jump(id === 'custom' ? custom.length : 1)
    play(id !== 'custom')
  }
  function setReviews(next: string[]) {
    setAcks(next)
    if (!save('ack', next)) setMemory(true)
  }
  function add(f: Frame) {
    const next = [...frames.slice(0, cursor), f]
    setCustom(next)
    if (!save('custom', next)) setMemory(true)
    setReviews(
      acks.filter(
        (k) => !k.startsWith('custom-') || (run === 'custom' && Number(k.split('-')[1]) <= cursor),
      ),
    )
    setRun('custom')
    jump(next.length)
  }
  const view = { rows, open: inspect, reviewed }
  return (
    <>
      <header>
        <div className="wrap top">
          <button className="brand" onClick={() => setPage(0)}>
            <img alt="" src="./perch.svg" />
            Perch
          </button>
          <nav>
            {pages.map(({ name, icon: Icon }, i) => (
              <button
                aria-current={page === i ? 'page' : undefined}
                key={i}
                onClick={() => {
                  setPage(i)
                  play(false)
                }}
              >
                <Icon />
                {name}
                {i === 2 && pending > 0 && <span>{pending}</span>}
              </button>
            ))}
          </nav>
          <div className="utilities">
            <span className="status">
              <i />
              {memory ? 'In memory' : 'System online'}
            </span>
            <button
              className="icon"
              title="Settings"
              aria-label="Settings"
              onClick={() => open('settings')}
            >
              <Settings2 />
            </button>
            <button
              className="avatar"
              title="About Perch"
              aria-label="About Perch"
              onClick={() => open('about')}
            >
              PD
            </button>
          </div>
        </div>
      </header>
      <main className="wrap">
        <div className="heading">
          <div>
            <h1>{pages[page].title}</h1>
            <div className="meta">
              <MapPin />
              Northgate Logistics Park
              <span className="sep" />
              <CalendarDays />
              {date(current.t)}
            </div>
          </div>
          <div className="tools">
            <div className="selector" ref={selector}>
              <button
                className="secondary"
                aria-haspopup="true"
                aria-expanded={menu}
                onClick={() => setMenu(!menu)}
              >
                <RunIcon />
                {run === 'custom' ? 'Custom patrol' : patrols[run].name}
                <ChevronDown />
              </button>
              {menu && (
                <div className="dropdown">
                  <h3>Play a scenario</h3>
                  {(Object.keys(choices) as Run[])
                    .filter((id) => id !== 'custom' || custom.length)
                    .map((id) => {
                      const Icon = choices[id]
                      return (
                        <button key={id} onClick={() => switchTo(id)}>
                          <Icon />
                          <span>
                            {id === 'custom' ? 'Custom patrol' : patrols[id].name}
                            <small>
                              {id === 'custom'
                                ? custom.length + ' saved frames'
                                : patrols[id].description}
                            </small>
                          </span>
                          {run === id && <Check className="mint" />}
                        </button>
                      )
                    })}
                  <button
                    className="restart"
                    onClick={() => {
                      setMenu(false)
                      jump(1)
                      play(true)
                    }}
                  >
                    <RotateCcw />
                    Replay from start
                  </button>
                </div>
              )}
            </div>
            <button
              className="primary"
              disabled={cursor >= 250}
              onClick={() => open('inject')}
              title={cursor >= 250 ? 'Custom patrol limit reached' : 'Test with your own observation'}
            >
              <Plus />
              Add frame
            </button>
          </div>
        </div>
        {page === 0 && (
          <div className="workspace">
            <Camera
              rows={rows}
              length={frames.length}
              speed={speed}
              setSpeed={setSpeed}
              playing={playing}
              toggle={() => {
                if (cursor === frames.length) setCursor(1)
                play(!playing)
              }}
              seek={jump}
              inspect={inspect}
            />
            <Feed
              {...view}
              key={run}
              all={() => {
                play(false)
                setPage(1)
              }}
            />
          </div>
        )}
        {page === 1 && <FrameIndex rows={rows} lookup={lookup} open={inspect} />}
        {page === 2 && <AlertList {...view} />}
        <section className="summary card">
          <span className="glow">
            <Sparkles />
          </span>
          <div>
            <h2>Patrol summary</h2>
            <p>{summary.text}</p>
          </div>
          <button className="secondary" onClick={() => open('chat')}>
            Ask analyst
            <ArrowUpRight />
          </button>
        </section>
        <footer>
          <span>Simulated patrol · {rows.length} frames indexed</span>
          <button onClick={() => open('about')}>How it works</button>
        </footer>
      </main>
      {pane === 'settings' && (
        <Dialog title="Settings" close={close}>
          <Settings
            session={session}
            connected={connected}
            policy={policy}
            save={(p, k) => {
              if (p.dwell !== policy.dwell || p.battery !== policy.battery) {
                setPolicy(p)
                setReviews([])
                if (!save('policy', p)) setMemory(true)
              }
              setSession(k)
              close()
            }}
          />
        </Dialog>
      )}
      {pane === 'inject' && (
        <Dialog title="Add a simulated frame" close={close}>
          <Inject row={current} add={add} close={close} />
        </Dialog>
      )}
      {pane === 'details' && detail && (
        <Dialog
          key={detail.row.id + String(!!detail.incident)}
          title={detail.incident?.title || 'Frame ' + detail.row.id}
          close={() => {
            if (back) {
              setDetail(back)
              setBack(undefined)
            } else if (fromChat) open('chat')
            else close()
          }}
        >
          <Evidence
            {...detail}
            reviewed={reviewed}
            jump={() => jump(detail.row.id)}
            show={(id, a) => {
              setBack(detail)
              setDetail({ row: rows[id - 1], incident: a })
            }}
            ack={(id, a) => setReviews([...acks, ackKey(id, a)])}
          />
        </Dialog>
      )}
      {pane === 'chat' && (
        <Dialog
          title="Patrol analyst"
          subtitle={'Evidence through frame ' + cursor}
          className="chat"
          close={close}
        >
          <Chat
            rows={rows}
            turns={turns}
            append={(t) => setTurns([...turns, t])}
            session={session}
            connected={connected}
            show={(id) => {
              inspect(rows[id - 1])
              setFromChat(true)
            }}
            settings={() => open('settings')}
          />
        </Dialog>
      )}
      {pane === 'about' && (
        <Dialog title="About Perch" close={close}>
          <div className="form-body">
            <h3>
              <UserRound />
              Pratyush Deoghare · Drone security analyst
            </h3>
            <p>
              Perch joins simulated text frames with drone telemetry at a fictional logistics park. The
              camera views and boxes illustrate the captions. No camera or pixel recognition is involved.
            </p>
            <p>
              Choose a patrol to start at frame 1. Each replay step takes two seconds at 1× and typically
              covers 15 seconds on site. The opening view is paused at the first loitering alert. The
              frame index, summary and analyst follow the playhead.
            </p>
            <p>
              Rules run locally. Acknowledging an alert records a review on this device and never
              dispatches anyone. Ask analyst uses the local index unless you configure Groq in settings.
              Use simulated inputs only.
            </p>
          </div>
        </Dialog>
      )}
    </>
  )
}
export default App
