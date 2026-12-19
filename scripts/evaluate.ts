import { analyse, alerts, defaults } from '../src/engine.ts'
import { patrols, type Frame } from '../src/patrols.ts'

const all = Object.values(patrols).map((p) => analyse(p.frames))
console.table(
  all.map((rows, i) => ({
    patrol: Object.values(patrols)[i].name,
    frames: rows.length,
    truckFrames: rows.filter((r) => r.tags.includes('truck')).length,
    truckEntries: rows.filter((r) =>
      r.detections.some((d) => d.kind === 'truck' && d.action === 'enters'),
    ).length,
    alerts:
      rows
        .flatMap(alerts)
        .map((a) => a.rule)
        .join(', ') || 'none',
  })),
)
const person: Frame = {
  t: 0,
  zone: 'Main gate',
  caption: 'Person [P1] waiting.',
  altitude: 30,
  speed: 0,
  battery: 90,
}
const observations = (t: number[]) => t.map((s) => ({ ...person, t: s }))
const fixtures = [
  { label: 'Short visit', rows: observations([0, 15, 30, 45]), expected: false },
  { label: 'At threshold', rows: observations([0, 15, 30, 45, 60]), expected: true },
  { label: 'Long visit', rows: observations([0, 15, 30, 45, 60, 75, 90]), expected: true },
  { label: 'Occlusion', rows: observations([0, 15, 45, 60, 75]), expected: false },
  {
    label: 'Track switch',
    rows: observations([0, 15, 30, 45, 60]).map((r, i) =>
      i < 3 ? r : { ...r, caption: 'Person [P2] waiting.' },
    ),
    expected: false,
  },
  { label: 'Daytime', rows: observations([43200, 43215, 43230, 43245, 43260]), expected: false },
  { label: 'Variable cadence', rows: observations([0, 20, 40, 60]), expected: true },
  { label: 'Many rapid samples', rows: observations([0, 5, 10, 15, 20, 25]), expected: false },
]
const methods = [
  { name: 'Any person', decide: (rows: Frame[]) => rows.some((r) => /Person/.test(r.caption)) },
  {
    name: 'Five person frames',
    decide: (rows: Frame[]) => rows.filter((r) => /Person/.test(r.caption)).length >= 5,
  },
  ...[30, 60, 90].map((dwell) => ({
    name: 'Temporal ' + dwell + 's',
    decide: (rows: Frame[]) =>
      analyse(rows, { ...defaults, dwell })
        .flatMap(alerts)
        .some((a) => a.rule === 'loiter'),
  })),
]
console.table(
  methods.map((m) => {
    let tp = 0,
      fp = 0,
      fn = 0,
      tn = 0
    for (const test of fixtures) {
      const detected = m.decide(test.rows)
      if (detected) test.expected ? tp++ : fp++
      else test.expected ? fn++ : tn++
    }
    return { method: m.name, tp, fp, fn, tn }
  }),
)
