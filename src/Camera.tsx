import { useState, type ReactNode } from 'react'
import {
  ArrowUpFromLine,
  BatteryFull,
  Cctv,
  ChevronDown,
  Crosshair,
  Drone,
  Gauge,
  MapPin,
  Maximize,
  Minimize,
  Pause,
  Play,
  RotateCcw,
  ScanLine,
  SkipBack,
  SkipForward,
} from 'lucide-react'
import { clock, locations } from './patrols.ts'
import { alerts, type RecordFrame } from './engine.ts'

export function Scene({ row, overlays = false }: { row: RecordFrame; overlays?: boolean }) {
  const person = row.tags.includes('person')
  const truck = row.tags.includes('truck')
  if (!row.scene)
    return (
      <div className="manual">
        <ScanLine />
        <span>Custom text frame</span>
        <strong>{row.caption}</strong>
      </div>
    )
  return (
    <div className="scene">
      {row.scene === 'gate' ? (
        <>
          <img src="./scenes/empty.webp" alt="Simulated gate camera" />
          {(person || truck) && (
            <img
              src="./scenes/gate.webp"
              alt=""
              style={{
                clipPath: person && truck ? '' : person ? 'inset(0 0 0 62%)' : 'inset(0 38% 0 0)',
              }}
            />
          )}
        </>
      ) : (
        <img src={'./scenes/' + row.scene + '.webp'} alt={'Simulated ' + row.zone} />
      )}
      {overlays && (
        <>
          {truck && (
            <div className={'target ' + (row.scene === 'bay' ? 'bay' : 'pickup')}>
              <b>Ford F-150</b>
            </div>
          )}
          {person && (
            <div className="target person">
              <b>Person{row.dwell > 0 && ' · ' + row.dwell + 's'}</b>
            </div>
          )}
          {row.scene === 'yard' && (
            <div className="target flame">
              <b>Fire risk</b>
            </div>
          )}
          <div className="reticle">
            <Crosshair size={26} />
          </div>
        </>
      )}
    </div>
  )
}
export function Telemetry({ row }: { row: RecordFrame }) {
  const [lat, lng] = locations[row.zone]
  return (
    <div className="telemetry">
      <div>
        <ArrowUpFromLine />
        <span>
          Altitude
          <strong>
            {row.altitude.toFixed(1)} <small>m</small>
          </strong>
        </span>
      </div>
      <div>
        <Gauge />
        <span>
          Speed
          <strong>
            {row.speed.toFixed(1)} <small>m/s</small>
          </strong>
        </span>
      </div>
      <div>
        <BatteryFull className={row.battery <= 20 ? 'danger' : 'mint'} />
        <span>
          Battery
          <strong>
            {row.battery}
            <small>%</small>
          </strong>
        </span>
      </div>
      <div>
        <MapPin />
        <span>
          Coordinates
          <strong>
            {lat.toFixed(5)}°, {lng.toFixed(5)}°
          </strong>
        </span>
      </div>
    </div>
  )
}
type PlayerProps = {
  rows: RecordFrame[]
  length: number
  playing: boolean
  toggle: () => void
  seek: (id: number) => void
  speed: number
  setSpeed: (n: number) => void
  inspect: (r: RecordFrame) => void
}
export function Camera({ rows, length, playing, toggle, seek, speed, setSpeed, inspect }: PlayerProps) {
  const [full, setFull] = useState(false)
  const [boxes, setBoxes] = useState(true)
  const row = rows.at(-1)!
  const progress = ((row.id - 1) * 100) / Math.max(1, length - 1)
  const atEnd = row.id === length
  const marks = rows.filter((r) => alerts(r).length)
  const panel = (
    <div className="camera card">
      <div className="screen">
        <Scene row={row} overlays={boxes} />
        <div className="hud-top">
          <div>
            <span className="chip sim">
              <i />
              {playing ? 'PLAYING' : 'SIMULATED'}
            </span>
            <span className="chip drone">
              <Drone /> Drone 01
            </span>
          </div>
          <span className="chip time">
            {clock(row.t)} <small>IST</small>
          </span>
        </div>
        <div className="hud-bottom">
          <button
            onClick={() => {
              setFull(false)
              inspect(row)
            }}
            title="Inspect current frame"
            className="place"
          >
            <MapPin />
            {row.zone}
          </button>
          <div>
            <button
              className={'icon chip ' + (boxes ? 'enabled' : '')}
              onClick={() => setBoxes(!boxes)}
              aria-pressed={boxes}
              aria-label="Detection overlays"
              title="Toggle detection overlays"
            >
              <ScanLine />
            </button>
            <button
              className="icon chip"
              onClick={() => setFull(!full)}
              aria-label={full ? 'Exit expanded view' : 'Expand camera'}
              title="Expand camera"
            >
              {full ? <Minimize /> : <Maximize />}
            </button>
          </div>
        </div>
      </div>
      <div className="controls">
        <button
          className="icon"
          aria-label="Previous frame"
          title="Previous frame"
          disabled={row.id === 1}
          onClick={() => seek(row.id - 1)}
        >
          <SkipBack />
        </button>
        <button
          className="icon play"
          aria-label={playing ? 'Pause' : atEnd ? 'Replay' : 'Play'}
          title={playing ? 'Pause' : atEnd ? 'Replay' : 'Play'}
          onClick={toggle}
        >
          {playing ? <Pause /> : atEnd ? <RotateCcw style={{ fill: 'none' }} /> : <Play />}
        </button>
        <button
          className="icon"
          aria-label="Next frame"
          title="Next frame"
          disabled={atEnd}
          onClick={() => seek(row.id + 1)}
        >
          <SkipForward />
        </button>
        <div className="timeline">
          <div className="line">
            <div style={{ width: progress + '%' }} />
            {marks.map((m) => (
              <span
                className={alerts(m)[0].severity}
                key={m.id}
                style={{ left: ((m.id - 1) * 100) / Math.max(1, length - 1) + '%' }}
              />
            ))}
          </div>
          <input
            type="range"
            aria-label="Patrol timeline"
            min={1}
            max={length}
            value={row.id}
            onChange={(e) => seek(+e.target.value)}
          />
        </div>
        <button
          className="frame-counter"
          title="Frame details"
          onClick={() => {
            setFull(false)
            inspect(row)
          }}
        >
          {' '}
          <span>Frame </span>
          {String(row.id).padStart(2, '0')} <small>/ {length}</small>
        </button>
        <label className="speed">
          {speed}× <ChevronDown />
          <select aria-label="Replay speed" value={speed} onChange={(e) => setSpeed(+e.target.value)}>
            {[0.5, 1, 2, 4].map((n) => (
              <option key={n} value={n}>
                {n}×
              </option>
            ))}
          </select>
        </label>
      </div>
      <Telemetry row={row} />
    </div>
  )
  return full ? (
    <div
      className="expanded"
      role="dialog"
      aria-label="Expanded camera"
      ref={(node) => {
        if (node) node.focus()
      }}
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === 'Escape') setFull(false)
      }}
    >
      {panel}
    </div>
  ) : (
    panel
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="empty">
      <Cctv />
      {children}
    </div>
  )
}
