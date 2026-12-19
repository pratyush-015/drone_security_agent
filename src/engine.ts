import { clock, type Frame } from './patrols.ts'

export const defaults = { dwell: 60, battery: 20 }
export type Policy = typeof defaults
export type Kind = 'truck' | 'person' | 'car' | 'van' | 'motorcycle' | 'dog' | 'fire' | 'smoke'
export type Detection = {
  kind: Kind
  name: string
  track: string
  action: 'enters' | 'exits' | 'seen'
}
export type Incident = {
  rule: 'loiter' | 'repeat' | 'fire' | 'low' | 'restricted'
  severity: 'Critical' | 'High' | 'Medium'
  title: string
  why: string
  advice: string
  evidence: number[]
  visit?: number
  elapsed?: number
}
export type Event = {
  title: string
  detail: string
  kind: Kind | 'system'
  alert?: Incident
}
export type RecordFrame = Frame & {
  id: number
  tags: string[]
  detections: Detection[]
  events: Event[]
  dwell: number
}

const nouns: [Kind, RegExp][] = [
  ['truck', /\b(?:ford\s+f[ -]?150|f[ -]?150|pick[ -]?up(?: truck)?|truck|lorry)\b/i],
  ['person', /\b(?:person|people|pedestrian|man|woman|individual|worker|someone|guard)\b/i],
  ['van', /\bvan\b/i],
  ['car', /\b(?:car|suv|sedan|vehicle)\b/i],
  ['motorcycle', /\b(?:motorcycle|motorbike)\b/i],
  ['dog', /\bdog\b/i],
  ['fire', /\b(?:fire(?!\s+(?:truck|hydrant|extinguisher|alarm))|flames?|burning)\b/i],
  ['smoke', /\bsmoke(?!\s+(?:detector|alarm))\b/i],
]
const colors = /\b(blue|red|black|white|green|silver|grey|gray|yellow|orange)\b/i
const leaving =
  /\b(?:exit(?:s|ed|ing)?|leaves?|left(?! side)|leaving|depart(?:s|ed)?|walks? away|drove out|drives? out)\b/i
const entering = /\b(?:enter(?:s|ed|ing)?|arriv(?:es|ed|ing)|returns?|drives? in|came in)\b/i
const upper = (s: string) => s[0].toUpperCase() + s.slice(1)
export const vehicle = (kind: Kind) => ['truck', 'car', 'van', 'motorcycle'].includes(kind)

// One clause per track. Bracketed IDs come from the simulator, never from appearance.
export function detect(text: string): Detection[] {
  const found = new Map<string, Detection>()
  for (const clause of text.split(/[.;,!?]|\b(?:and|but|while)\b/i)) {
    if (/\b(?:no|without|not|neither|absent|false alarm|no longer|extinguished)\b/i.test(clause))
      continue
    for (const [kind, regex] of nouns) {
      const match = clause.match(regex)
      if (!match) continue
      const track = clause.match(/\[([a-z0-9_-]{1,12})\]/i)?.[1].toUpperCase() ?? ''
      const color = vehicle(kind) ? clause.match(colors)?.[1].toLowerCase() : undefined
      const label = /f[ -]?150/i.test(match[0]) ? 'Ford F-150' : kind
      const name = upper(color ? color + ' ' + label : label)
      const action = leaving.test(clause) ? 'exits' : entering.test(clause) ? 'enters' : 'seen'
      found.set(kind + ':' + track, { kind, track, name, action })
    }
  }
  return [...found.values()]
}
export const keyOf = (d: Detection) => d.kind + ':' + (d.track || d.name)
export const alerts = (r: RecordFrame) => r.events.flatMap((e) => (e.alert ? [e.alert] : []))
export const tagOf = (d: Detection) =>
  [
    d.kind,
    d.name.toLowerCase(),
    d.track.toLowerCase(),
    ...(vehicle(d.kind) ? ['vehicle'] : []),
    ...(d.kind === 'truck' ? ['pickup'] : []),
  ].filter(Boolean)

type Visit = { inside: boolean; entries: number[]; exit?: number }
type Stay = { start: number; first: number; raised: boolean }
export function analyse(frames: Frame[], policy = defaults): RecordFrame[] {
  const visits = new Map<string, Visit>()
  let stays = new Map<string, Stay>()
  let active = new Set<string>()
  let previous = new Set<string>()
  let last = -1
  return frames.map((f, index) => {
    if (!Number.isInteger(f.t) || f.t <= last)
      throw Error('Frames must be in strictly increasing time order')
    const id = index + 1
    const events: Event[] = []
    const detections = detect(f.caption)
    const currentStays = new Map<string, Stay>()
    const now = new Set<string>()
    let dwell = 0
    const emit = (kind: Event['kind'], title: string, detail: string) =>
      events.push({ kind, title, detail })
    const raise = (alert: Incident, kind: Event['kind'] = 'system', key: string = alert.rule) => {
      now.add(key)
      if (!active.has(key)) events.push({ kind, title: alert.title, detail: alert.why, alert })
    }
    if (index === 0) emit('system', 'Patrol started', 'Drone 01 left the dock')
    if (last >= 0 && f.t - last > 20) {
      stays.clear()
      previous.clear()
      active.clear()
      emit('system', 'Observation gap', 'Dwell timers reset')
    }
    last = f.t
    if (f.battery <= policy.battery)
      raise({
        rule: 'low',
        severity: 'High',
        title: 'Low drone battery',
        why: `Battery at ${f.battery}% (limit ${policy.battery}%).`,
        advice:
          'Check the return path and arrange a safe landing with the pilot. Switch to ground coverage.',
        evidence: [id],
      })
    if (detections.some((d) => d.kind === 'fire' || d.kind === 'smoke'))
      raise(
        {
          rule: 'fire',
          severity: 'Critical',
          title: 'Possible fire',
          why: `Smoke or flame reported at the ${f.zone.toLowerCase()}.`,
          advice:
            'Notify site emergency response immediately. Keep people and the drone clear of the area. Follow the site fire plan.',
          evidence: [id],
        },
        'fire',
        'fire' + f.zone,
      )
    for (const d of detections) {
      const key = keyOf(d)
      const place = f.zone.toLowerCase()
      const first = !previous.has(key) || frames[index - 1]?.zone !== f.zone
      let duplicate = false
      if (vehicle(d.kind) && d.track && f.zone === 'Main gate') {
        const visit: Visit = visits.get(key) ?? { inside: false, entries: [] }
        duplicate = d.action === 'enters' && visit.inside
        if (d.action === 'enters' && !visit.inside) {
          visit.inside = true
          visit.entries.push(id)
          if (visit.entries.length > 1 && visit.exit) {
            raise(
              {
                rule: 'repeat',
                severity: 'Medium',
                title: 'Repeat vehicle entry',
                visit: visit.entries.length,
                why: `${d.name} · visit ${visit.entries.length} this patrol.`,
                advice: `Compare track ${d.track} with the gate register and confirm both visits. A repeat visit alone does not establish intent.`,
                evidence: [visit.entries.at(-2)!, visit.exit, id],
              },
              d.kind,
              'repeat' + key,
            )
          }
        }
        if (d.action === 'exits' && visit.inside) {
          visit.inside = false
          visit.exit = id
        }
        visits.set(key, visit)
      }
      if (!duplicate && (first || d.action !== 'seen')) {
        const verb = d.action === 'seen' ? 'spotted' : d.action === 'exits' ? 'departed' : 'entered'
        emit(d.kind, `${d.name} ${verb}`, `${f.zone}${d.track ? ' · Track ' + d.track : ''}`)
      }
      if (d.kind !== 'person' || d.action === 'exits') continue
      if (f.zone === 'Utility yard')
        raise(
          {
            rule: 'restricted',
            severity: 'High',
            title: 'Restricted zone entry',
            why: 'Person observed inside the utility yard.',
            advice: 'Check the maintenance roster and request a safe verification by site security.',
            evidence: [id],
          },
          d.kind,
          'restricted' + key,
        )
      const hour = Math.floor(f.t / 3600) % 24
      if (!d.track || f.zone !== 'Main gate' || (hour >= 6 && hour < 22)) continue
      const stay = stays.get(key) ?? { start: f.t, first: id, raised: false }
      const elapsed = f.t - stay.start
      dwell = Math.max(dwell, elapsed)
      if (!stay.raised && elapsed >= policy.dwell) {
        stay.raised = true
        raise(
          {
            rule: 'loiter',
            severity: 'High',
            title: 'Person loitering',
            elapsed,
            why: `Track ${d.track} at the ${place} for ${elapsed}s since ${clock(stay.start)} (limit ${policy.dwell}s).`,
            advice:
              'Check the gate camera and visitor log. Ask the guard to verify from a safe distance if the visit is unexpected.',
            evidence: Array.from({ length: id - stay.first + 1 }, (_, i) => stay.first + i),
          },
          d.kind,
          'loiter' + key,
        )
      }
      currentStays.set(key, stay)
    }
    stays = currentStays
    active = now
    previous = new Set(detections.filter((d) => d.action !== 'exits').map(keyOf))
    const tags = [...new Set(detections.flatMap(tagOf))]
    const priority = { Critical: 0, High: 1, Medium: 2 }
    const rank = (event: Event) => (event.alert ? priority[event.alert.severity] : 3)
    events.sort((a, b) => rank(a) - rank(b))
    return { ...f, id, tags, detections, events, dwell }
  })
}
