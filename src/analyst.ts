import { alerts, type RecordFrame, type Detection, vehicle, keyOf } from './engine.ts'
import { clock } from './patrols.ts'
import { emptyQuery, filterFrames } from './indexer.ts'

export type Answer = { text: string; frames: number[]; topic?: string }
const distinct = <T>(items: T[]) => [...new Set(items)]
const countText = (n: number, singular: string) => n + ' ' + singular + (n === 1 ? '' : 's')
const list = (items: string[]) => new Intl.ListFormat('en').format(items)
const objects = (rows: RecordFrame[]) => distinct(rows.flatMap((r) => r.detections.map((d) => d.name)))
const entries = (rows: RecordFrame[]) => {
  const inside = new Set<string>()
  const found: { id: number; t: number; d: Detection }[] = []
  for (const r of rows) {
    if (r.zone !== 'Main gate') continue
    for (const d of r.detections) {
      if (!vehicle(d.kind)) continue
      if (d.action === 'exits') inside.delete(keyOf(d))
      if (d.action === 'enters' && !inside.has(keyOf(d))) {
        if (d.track) inside.add(keyOf(d))
        found.push({ id: r.id, t: r.t, d })
      }
    }
  }
  return found
}
export function brief(rows: RecordFrame[]): Answer {
  const alarms = rows.flatMap((r) => alerts(r).map((a) => ({ a, id: r.id })))
  const repeat = alarms.find((x) => x.a.rule === 'repeat')
  const loiter = alarms.find((x) => x.a.rule === 'loiter')
  const all = objects(rows)
  let text: string
  if (repeat && loiter && alarms.length === 2) {
    const name = repeat.a.why.split(' ·')[0]
    text = `A ${name[0].toLowerCase() + name.slice(1)} entered twice during this patrol, and a person lingered at the main gate for ${loiter.a.elapsed} seconds before triggering an alert.`
  } else if (alarms.length) {
    text = `${countText(alarms.length, 'alert')} across ${countText(rows.length, 'frame')} — ${list(distinct(alarms.map((x) => x.a.title.toLowerCase())))}.`
  } else {
    text = all.length
      ? `${list(all)} observed across ${countText(rows.length, 'frame')} with no security or safety alerts so far.`
      : `No tracked objects or alerts in the first ${countText(rows.length, 'frame')} of this patrol.`
  }
  return { text, frames: alarms.length ? alarms.map((x) => x.id) : [rows.length] }
}

const topics: [RegExp, string][] = [
  [/\b(?:trucks?|pickups?|ford|f[ -]?150|lorry)\b/, 'truck'],
  [/\b(?:person|people|human|loiter\w*|pedestrian|someone|man|woman)\b/, 'person'],
  [/\b(?:car|van|vehicle|dog|smoke|fire|motorcycle)s?\b/, ''],
]
export function answer(rows: RecordFrame[], question: string, previous?: string): Answer {
  const q = question.toLowerCase()
  const alarms = rows.flatMap((r) => alerts(r).map((a) => ({ a, r })))
  const topicMatch = topics.find(([re]) => re.test(q))
  const topic = topicMatch
    ? topicMatch[1] || q.match(topicMatch[0])![0].replace(/s$/, '')
    : /\b(it|he|she|that|they|them|its|their|there|when|how long|what about)\b/.test(q)
      ? previous
      : undefined
  const stamp = q.match(/\b(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?\b/g)
  const color = q.match(/\b(blue|red|black|white|green|silver|grey|gray|yellow|orange)\b/)?.[0]
  const zone = ['Main gate', 'Loading bay', 'Utility yard', 'East fence'].find((z) =>
    q.includes(z.toLowerCase()),
  )
  const matches = filterFrames(rows, {
    ...emptyQuery,
    object: topic || '',
    search: color || '',
    zone: zone || '',
    from: stamp?.[0] || '',
    to: stamp?.at(-1) || '',
  })
  const ids = matches.map((r) => r.id)
  if (/\bhow many (?:times|entries|visits)\b/.test(q) && !topic && /enter|vehicle|truck/.test(q))
    return answer(rows, question + ' vehicle')
  const none = { text: 'No matching evidence in the indexed frames so far.', frames: [], topic }
  if (/\b(who|identity|plate|criminal|thief|armed|authorized|unauthorized|suspicious|intent)\b/.test(q))
    return {
      text: 'The captions cannot establish identity, authorisation or intent. Verify against the site register.',
      frames: [],
      topic,
    }
  if (/summari[sz]e|summary|overview|recap/.test(q)) return brief(rows)
  if (
    /\b(alerts?|why|risk|danger|emergency|recommend\w*|should|action|respond|incident\w*|safe)\b/.test(q)
  ) {
    const related = alarms.filter(
      ({ r, a }) =>
        ids.includes(r.id) &&
        (!topic ||
          (topic === 'person' && ['loiter', 'restricted'].includes(a.rule)) ||
          (['fire', 'smoke'].includes(topic) && a.rule === 'fire') ||
          (a.rule === 'repeat' && ['truck', 'car', 'van', 'vehicle', 'motorcycle'].includes(topic))),
    )
    if (!related.length)
      return { text: 'No matching alerts in the indexed frames so far.', frames: [], topic }
    return {
      text: related
        .slice()
        .reverse()
        .slice(0, 4)
        .map(({ a, r }) => `${clock(r.t)} · ${a.title}. ${a.why} ${a.advice}`)
        .join('\n\n'),
      frames: distinct(related.flatMap((x) => x.a.evidence)),
      topic,
    }
  }
  if (!matches.length) return none
  if (
    topic &&
    /enter|return|arriv|visits?|time[s]? did|twice/.test(q) &&
    ['truck', 'vehicle', 'van', 'car', 'motorcycle'].includes(topic)
  ) {
    const hits = entries(rows).filter(
      (e) => ids.includes(e.id) && (topic === 'vehicle' || e.d.kind === topic),
    )
    if (!hits.length)
      return { text: 'No matching vehicle entry was recorded at the gate.', frames: [], topic }
    return {
      text: `${hits.length} recorded ${hits.length === 1 ? 'entry' : 'entries'} at the main gate — ${list(hits.map((e) => clock(e.t) + (e.d.track ? ' (' + e.d.track + ')' : '')))}. Repeated sightings in between do not count as new entries.`,
      frames: hits.map((e) => e.id),
      topic,
    }
  }
  if (topic === 'person' && /how long|duration|loiter|stay/.test(q)) {
    const longest = matches.reduce((a, b) => (b.dwell > a.dwell ? b : a))
    return {
      text: `Longest confirmed after-hours gate presence was ${longest.dwell}s through ${clock(longest.t)}. Missing observations and departures reset the timer.`,
      frames: matches
        .filter((r) => r.t >= longest.t - longest.dwell && r.t <= longest.t)
        .map((r) => r.id),
      topic,
    }
  }
  if (/battery|altitude|speed|telemetry/.test(q)) {
    const r = matches.at(-1)!
    return {
      text: `${clock(r.t)} · ${r.zone}. Battery ${r.battery}%, altitude ${r.altitude} m, speed ${r.speed} m/s.`,
      frames: [r.id],
    }
  }
  if (
    topic ||
    stamp ||
    zone ||
    /objects?|detected|see|seen|spotted|happened|observed|video|activity|visible/.test(q)
  ) {
    const names = distinct(
      matches.flatMap((r) =>
        r.detections
          .filter((d) => !topic || d.kind === topic || (topic === 'vehicle' && vehicle(d.kind)))
          .map((d) => d.name),
      ),
    )
    if (!topic && !stamp && !zone && names.length) {
      const findings = names.map((name) => {
        const hits = matches.filter((r) => r.detections.some((d) => d.name === name))
        return {
          text:
            name +
            ' · ' +
            countText(hits.length, 'frame') +
            ' · ' +
            list(distinct(hits.map((r) => r.zone))) +
            '.',
          id: hits[0].id,
        }
      })
      return {
        text: findings.map((x) => x.text).join('\n'),
        frames: distinct(findings.map((x) => x.id)),
      }
    }
    const places = distinct(matches.map((r) => r.zone))
    const examples = new Map<string, number>()
    matches.forEach((r) =>
      r.detections.forEach((d) => {
        if (!examples.has(d.name)) examples.set(d.name, r.id)
      }),
    )
    return {
      text: `${names.length ? list(names) : 'No tracked objects'} in ${countText(matches.length, 'frame')} at ${list(places)} (${clock(matches[0].t)}${matches.length === 1 ? '' : ' – ' + clock(matches.at(-1)!.t)}).`,
      frames: topic || stamp ? ids : distinct([...examples.values()]),
      topic,
    }
  }
  return {
    text: 'I can check objects, entry times, telemetry and alert reasons. Try “When did the truck enter?”',
    frames: [],
  }
}

export type Prompt = {
  question: string
  prior: string
  facts: string
  allowed: number[]
  summary: boolean
}
export function evidence(
  rows: RecordFrame[],
  question: string,
  prior: string,
  local: Answer,
  summary: boolean,
): Prompt {
  const chosen = new Set([
    rows.length,
    ...local.frames.slice(0, 10),
    ...rows.filter((r) => alerts(r).length).map((r) => r.id),
  ])
  for (let i = rows.length; i >= 1 && chosen.size < 32; i--) chosen.add(i)
  const selected = rows.filter((r) => chosen.has(r.id)).slice(-36)
  const facts = selected.map((r) => [
    r.id,
    clock(r.t),
    r.zone,
    r.caption,
    r.battery + '%',
    r.altitude + 'm',
    r.speed + 'm/s',
    ...alerts(r).map((a) => [a.title, a.why, a.advice]),
  ])
  return {
    question,
    prior,
    summary,
    allowed: selected.map((r) => r.id),
    facts: JSON.stringify({
      indexed: rows.length,
      rollup: brief(rows).text,
      localFinding: local.text,
      observations: facts,
    }),
  }
}
