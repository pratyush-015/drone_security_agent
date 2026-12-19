import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowUp, Cpu, KeyRound, Plus, Sparkles, X } from 'lucide-react'
import { clock, locations, type Frame, type Zone } from './patrols.ts'
import { defaults, type Policy, type RecordFrame } from './engine.ts'
import { answer, brief, evidence, type Answer } from './analyst.ts'
import { groq, validate } from './groq.ts'

export function Dialog({
  title,
  subtitle,
  close,
  children,
  className = '',
}: {
  title: string
  subtitle?: string
  close: () => void
  children: ReactNode
  className?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      className={className}
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="dialog-content">
        <div className="dialog-head">
          <div>
            <h2>{title}</h2>
            {subtitle && <span>{subtitle}</span>}
          </div>
          <button aria-label="Close" className="icon" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

export function Inject({
  row,
  add,
  close,
}: {
  row: RecordFrame
  add: (f: Frame) => void
  close: () => void
}) {
  const [caption, setCaption] = useState('')
  const [zone, setZone] = useState<Zone>(row.zone)
  const [gap, setGap] = useState(15)
  const [battery, setBattery] = useState(row.battery)
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        const form = new FormData(e.currentTarget)
        if (caption.trim())
          add({
            caption: caption.trim(),
            zone,
            t: row.t + gap,
            altitude: Number(form.get('altitude')),
            speed: Number(form.get('speed')),
            battery,
          })
      }}
    >
      <div className="form-body">
        <p>
          Continue from frame {row.id} in a custom patrol. This replaces the previous custom timeline and
          leaves the three built-in patrols intact.
        </p>
        <label>
          Frame description
          <textarea
            required
            maxLength={180}
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder="Person [P1] standing near the fence."
          />
        </label>
        <div className="samples">
          <button
            type="button"
            className="secondary"
            onClick={() => {
              setZone('Utility yard')
              setCaption('Smoke rising from a transformer.')
            }}
          >
            Smoke
          </button>
          <button
            type="button"
            className="secondary"
            onClick={() => {
              setZone('Main gate')
              setCaption('Person [P1] standing near the fence.')
            }}
          >
            Person at gate
          </button>
          <button
            type="button"
            className="secondary"
            onClick={() => {
              setZone('Utility yard')
              setCaption('Worker [P3] by the transformer.')
              setBattery(15)
            }}
          >
            Restricted entry + low battery
          </button>
        </div>
        <p className="hint">
          Use one subject per sentence. Try “Red truck [T2] enters.” Use the same [ID] to track a visit
          or dwell time.
        </p>
        <div className="form-grid">
          <label>
            Zone
            <select value={zone} onChange={(e) => setZone(e.target.value as Zone)}>
              {Object.keys(locations).map((z) => (
                <option key={z}>{z}</option>
              ))}
            </select>
          </label>
          <label>
            Next frame · {clock(row.t + gap)}
            <select value={gap} onChange={(e) => setGap(+e.target.value)}>
              {[5, 10, 15, 20, 30, 60].map((n) => (
                <option key={n} value={n}>
                  +{n} seconds
                </option>
              ))}
            </select>
          </label>
          <label>
            Altitude (m)
            <input
              required
              type="number"
              name="altitude"
              min="0"
              max="120"
              step="0.1"
              defaultValue={row.altitude}
            />
          </label>
          <label>
            Speed (m/s)
            <input
              required
              type="number"
              name="speed"
              min="0"
              max="50"
              step="0.1"
              defaultValue={row.speed}
            />
          </label>
          <label>
            Battery (%)
            <input
              required
              type="number"
              min="0"
              max="100"
              value={battery}
              onChange={(e) => setBattery(+e.target.value)}
            />
          </label>
        </div>
      </div>
      <div className="actions">
        <button className="secondary" type="button" onClick={close}>
          Cancel
        </button>
        <button className="primary" disabled={!caption.trim()}>
          <Plus />
          Process frame
        </button>
      </div>
    </form>
  )
}

export function Settings({
  policy,
  save,
  connected,
  session,
}: {
  policy: Policy
  save: (p: Policy, key: string) => void
  connected: boolean
  session: string
}) {
  const [draft, set] = useState(policy)
  const [key, setKey] = useState(session)
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        save(draft, key.trim())
      }}
    >
      <div className="form-body">
        <h3>Alert rules</h3>
        <div className="form-grid">
          <label>
            Loitering threshold
            <select value={draft.dwell} onChange={(e) => set({ ...draft, dwell: +e.target.value })}>
              {[30, 45, 60, 90, 120].map((n) => (
                <option key={n} value={n}>
                  {n} seconds
                </option>
              ))}
            </select>
          </label>
          <label>
            Low battery at or below
            <select value={draft.battery} onChange={(e) => set({ ...draft, battery: +e.target.value })}>
              {[10, 15, 20, 25, 30].map((n) => (
                <option key={n} value={n}>
                  {n}%
                </option>
              ))}
            </select>
          </label>
        </div>
        <p>
          Loitering requires the same person at the main gate between 22:00 and 06:00 IST, with no
          observation gap above 20 seconds. Changing thresholds replays the evidence and resets
          acknowledgements.
        </p>
        <p>
          Repeat vehicle entry requires an exit and a matching track ID. Fire, smoke and people in the
          utility yard prompt immediate review.
        </p>
        <h3>
          <KeyRound />
          Groq analysis
        </h3>
        {connected ? (
          <p>Server key configured. Only requests from Ask analyst send patrol evidence to Groq.</p>
        ) : (
          <>
            <label>
              Optional session key
              <input
                type="password"
                autoComplete="off"
                placeholder="gsk_…"
                value={key}
                onChange={(e) => setKey(e.target.value)}
                pattern="gsk_[a-zA-Z0-9_-]{12,}"
                title="Enter a Groq API key beginning with gsk_"
              />
            </label>
            <p>
              Without a key, summaries and answers use the local frame index. Use only your own temporary
              key on a trusted device. It stays in memory until reload and goes directly to Groq with
              your question and simulated evidence. Clear the field to disconnect.
            </p>
          </>
        )}
      </div>
      <div className="actions">
        <button
          type="button"
          className="secondary"
          onClick={() => {
            set(defaults)
            setKey('')
          }}
        >
          Reset defaults
        </button>
        <button className="primary">Save settings</button>
      </div>
    </form>
  )
}
export type Turn = { question: string; answer: Answer; source: string }
export function Chat({
  rows,
  session,
  connected,
  show,
  turns,
  append,
  settings,
}: {
  rows: RecordFrame[]
  session: string
  connected: boolean
  show: (n: number) => void
  turns: Turn[]
  append: (t: Turn) => void
  settings: () => void
}) {
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const bottom = useRef<HTMLDivElement>(null)
  const mounted = useRef(true)
  useEffect(
    () => () => {
      mounted.current = false
    },
    [],
  )
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'nearest' })
  }, [turns, busy])
  const enabled = connected || !!session
  async function ask(question: string) {
    if (!question || busy) return
    setInput('')
    const summary = /summari[sz]e|summary|recap|overview/i.test(question)
    const prev = turns.at(-1)
    const local = answer(rows, question, prev?.answer.topic)
    let response = local
    let source = 'Local index'
    if (enabled) {
      setBusy(true)
      const prompt = evidence(
        rows,
        question,
        prev ? (prev.question + ' ' + prev.answer.text).slice(0, 600) : '',
        local,
        summary,
      )
      try {
        if (connected) {
          const res = await fetch('./api/ask', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(prompt),
            signal: AbortSignal.timeout(15000),
          })
          if (!res.ok) throw Error()
          response = validate(await res.json(), prompt)
        } else response = await groq(session, prompt)
        source = 'Groq'
      } catch {
        source = 'Groq unavailable · Local index'
      }
      if (!mounted.current) return
      setBusy(false)
    }
    append({ question, answer: { ...response, topic: local.topic }, source })
  }
  const result = brief(rows)
  return (
    <>
      <div className="conversation">
        <div className="source">
          <Cpu />
          Local summary · {rows.length} frames
        </div>
        <p>{result.text}</p>
        {turns.map((t, i) => (
          <div key={i}>
            <div className="bubble">{t.question}</div>
            <div className="source">
              <Sparkles />
              {t.source}
            </div>
            <p>{t.answer.text}</p>
            <div className="citations">
              {t.answer.frames.map((id) => (
                <button className="secondary" key={id} onClick={() => show(id)}>
                  Frame {id}
                </button>
              ))}
            </div>
          </div>
        ))}
        {busy && <p role="status">Checking patrol evidence…</p>}
        <div ref={bottom} />
      </div>
      <div className="composer">
        <div className="samples">
          {[
            'What objects were in the video?',
            'When did the truck enter?',
            'What should I do?',
            'Summarize this patrol',
          ].map((q) => (
            <button key={q} disabled={busy} className="secondary" onClick={() => ask(q)}>
              {q}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            ask(input.trim())
          }}
        >
          <input
            autoFocus
            placeholder="Ask about this patrol…"
            aria-label="Question"
            value={input}
            maxLength={300}
            onChange={(e) => setInput(e.target.value)}
          />
          <button className="primary icon" aria-label="Send question" disabled={busy || !input.trim()}>
            <ArrowUp />
          </button>
        </form>
        <button className="mode" onClick={settings}>
          {enabled ? 'Groq enabled · verify citations' : 'Local answers · Configure Groq'}
        </button>
      </div>
    </>
  )
}
