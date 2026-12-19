import test from 'node:test'
import assert from 'node:assert/strict'
import 'fake-indexeddb/auto'
import { analyse, alerts, detect, defaults } from '../src/engine.ts'
import { patrols, clock, date, type Frame } from '../src/patrols.ts'
import { answer, brief, evidence } from '../src/analyst.ts'
import { emptyQuery, filterFrames, writeIndex, searchIndex } from '../src/indexer.ts'
import { validate, groq } from '../src/groq.ts'

const night = analyse(patrols.night.frames)
const through = night.slice(0, 17)
const one = (t: number, caption: string): Frame => ({
  t,
  zone: 'Main gate',
  caption,
  battery: 80,
  speed: 1,
  altitude: 44,
})
const wait = 'Person [P1] at gate.'
const watch = (seconds: number[]) => seconds.map((t) => one(t, wait))
const rules = (rows: Frame[]) =>
  analyse(rows)
    .flatMap(alerts)
    .map((a) => a.rule)
test('joins vehicle identity, zone and telemetry without treating a parked truck as another visit', () => {
  const r = night[3]
  assert.equal(r.detections[0].name, 'Blue Ford F-150')
  assert.equal(r.detections[0].track, 'T1')
  assert.equal(r.zone, 'Loading bay')
  assert.equal(clock(r.t), '23:57:45')
  assert.equal(r.battery, 89)
  assert.ok(r.events.some((e) => e.title === 'Blue Ford F-150 spotted'))
  assert.deepEqual(alerts(night[15])[0].evidence, [2, 8, 16])
})
test('exactly two incidents in 24 night frames, at explicit event times', () => {
  assert.deepEqual(
    night.flatMap((r) => alerts(r).map((a) => [a.rule, clock(r.t)])),
    [
      ['repeat', '00:00:45'],
      ['loiter', '00:01:00'],
    ],
  )
  assert.deepEqual(alerts(night[16])[0].evidence, [13, 14, 15, 16, 17])
  assert.notEqual(date(night[0].t), date(night.at(-1)!.t))
})
test('no identity matching from color alone or from a different ID', () => {
  for (const id of ['', '[B]']) {
    assert.deepEqual(
      rules([
        one(1, 'Blue truck [A] enters'),
        one(2, 'Blue truck [A] exits'),
        one(3, 'Blue truck ' + id + ' enters'),
      ]),
      [],
    )
  }
})
test('repeated entry captions without an exit count once', () => {
  const r = analyse([one(1, 'Truck [T] enters'), one(2, 'Truck [T] enters')])
  assert.deepEqual(r.flatMap(alerts), [])
  assert.deepEqual(answer(r, 'When did the truck enter?').frames, [1])
})
test('midnight boundary preserves dwell, fires once at 60s', () => {
  assert.deepEqual(rules(watch([86370, 86385, 86400, 86415, 86430, 86445, 86460])), ['loiter'])
})
test('missing, departed, switched person or changed zone breaks continuity', () => {
  for (const change of [
    one(40, 'Empty'),
    one(40, 'Person [P1] exits'),
    one(40, 'Person [P2]'),
    { ...one(40, wait), zone: 'East fence' as const },
  ]) {
    assert.deepEqual(rules([...watch([0, 20]), change, ...watch([60, 80])]), [])
  }
})
test('no inference across a 21s gap and no false alarm at 59s', () => {
  assert.deepEqual(rules(watch([0, 20, 41, 60, 80])), [])
  assert.deepEqual(rules(watch([0, 20, 40, 59])), [])
})
test('does not join anonymous people or start a daytime timer', () => {
  assert.deepEqual(rules(watch([0, 20, 40, 60]).map((r) => ({ ...r, caption: 'Person at gate' }))), [])
  assert.deepEqual(rules(watch([21600, 21620, 21640, 21660])), [])
})
test('using a 90s threshold removes night loitering alert', () => {
  assert.deepEqual(
    analyse(patrols.night.frames, { ...defaults, dwell: 90 })
      .flatMap(alerts)
      .map((a) => a.rule),
    ['repeat'],
  )
})
test('routine patrol does not prompt an intervention', () =>
  assert.deepEqual(rules(patrols.routine.frames), []))
test('first fire observation and exact battery threshold, no repeated alerts', () => {
  const r = analyse(patrols.emergency.frames)
  assert.deepEqual(
    r.flatMap((f) => alerts(f).map((a) => [f.id, a.rule])),
    [
      [5, 'fire'],
      [7, 'low'],
    ],
  )
  assert.equal(r[6].battery, 20)
})
test('critical fire first among simultaneous hazards, then clear and recur', () => {
  const f = { ...one(1, 'Worker [P5]. Smoke.'), zone: 'Utility yard' as const, battery: 15 }
  assert.deepEqual(rules([f, one(2, 'Clear'), { ...f, t: 3 }]), [
    'fire',
    'low',
    'restricted',
    'fire',
    'low',
    'restricted',
  ])
})
test('caption syntax handles multiple objects, false fire mentions and negation', () => {
  assert.deepEqual(
    detect('No smoke or fire. Fire extinguisher. No person. Truck [T2] exits.').map((d) => d.kind),
    ['truck'],
  )
  assert.equal(detect('A blue Ford F150 entered. Person [A] standing.').length, 2)
})
test('duplicate or late input rejected', () => {
  assert.throws(() => analyse(watch([1, 1])))
  assert.throws(() => analyse(watch([4, 2])))
})
test('intersect a wrapping time range with object, caption and location', () => {
  assert.deepEqual(
    filterFrames(night, {
      ...emptyQuery,
      from: '23:58:45',
      to: '00:01:00',
      object: 'truck',
      zone: 'Main gate',
      search: 'show all truck events',
    }).map((r) => r.id),
    [8, 16, 17],
  )
})
test('IndexedDB persists every frame, isolates scenarios, handles retries and excludes future evidence', async () => {
  await writeIndex('night', night)
  await writeIndex('night', night)
  await writeIndex('other', analyse(patrols.emergency.frames))
  assert.equal((await searchIndex('night', night.at(-1)!.t, emptyQuery)).length, 24)
  assert.deepEqual(
    (await searchIndex('night', through.at(-1)!.t, { ...emptyQuery, object: 'person' })).map(
      (r) => r.id,
    ),
    [13, 14, 15, 16, 17],
  )
  assert.equal((await searchIndex('night', night[5].t, { ...emptyQuery, object: 'person' })).length, 0)
})
test('questions inherit a subject and cite only observed entries', () => {
  const first = answer(through, 'Where was the blue truck?')
  const follow = answer(through, 'When did it enter?', first.topic)
  assert.deepEqual(follow.frames, [2, 16])
  assert.match(follow.text, /23:57:15.*00:00:45/)
  assert.deepEqual(answer(night.slice(0, 9), 'When did the truck enter?').frames, [2])
  assert.match(answer(through, 'How long did the person stay?').text, /60s/)
  assert.deepEqual(answer(through, 'What objects were in the video?').frames, [2, 13])
  assert.match(answer(through, 'Who is the person?').text, /cannot establish/)
})
test('no future events in summaries or Groq evidence', () => {
  const early = night.slice(0, 6)
  const prompt = evidence(early, 'Summary', '', brief(early), true)
  assert.doesNotMatch(prompt.facts, /loiter|twice|P1/)
  assert.match(brief(through).text, /twice/)
})
test('Groq adapter rejects out-of-scope citations, empty output and long summaries', () => {
  const p = evidence(through, 'Summary', '', brief(through), true)
  for (const a of [
    { text: 'Test.', frames: [20] },
    { text: '', frames: [2] },
    { text: 'First. Second.', frames: [1] },
  ])
    assert.throws(() => validate(a, p))
})
test('mock Groq response contract and provider failure', async (context) => {
  const p = evidence(through, 'Summary', '', brief(through), true)
  const mock = context.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    assert.equal(url, 'https://api.groq.com/openai/v1/chat/completions')
    assert.match(String(options.body), /Blue Ford/)
    return Response.json({
      choices: [
        { message: { content: JSON.stringify({ text: 'A truck entered twice.', frames: [2, 16] }) } },
      ],
    })
  })
  assert.deepEqual((await groq('fixture', p)).frames, [2, 16])
  mock.mock.mockImplementation(async () => new Response(null, { status: 429 }))
  await assert.rejects(groq('fixture', p))
})
