export const locations = {
  'Main gate': [18.59714, 73.88245],
  'Loading bay': [18.59792, 73.88314],
  'Utility yard': [18.59805, 73.88227],
  'East fence': [18.59756, 73.88381],
}
export type Zone = keyof typeof locations
export type Frame = {
  t: number
  zone: Zone
  caption: string
  altitude: number
  speed: number
  battery: number
  scene?: 'gate' | 'bay' | 'yard'
}
export const pad = (n: number) => String(n).padStart(2, '0')
export function clock(t: number) {
  return [Math.floor(t / 3600) % 24, Math.floor(t / 60) % 60, t % 60].map(pad).join(':')
}
export function date(t: number) {
  return new Date(Date.UTC(2026, 11, 13, 0, 0, t)).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
}
export function seconds(time: string) {
  const [h, m, s = 0] = time.split(':').map(Number)
  return h * 3600 + m * 60 + s
}

const clear = 'Entrance clear. Barrier down.'
const enter = 'Blue Ford F-150 [T1] enters through the gate.'
const stop = 'Blue Ford F-150 [T1] stopped beside the booth.'
const leave = 'Blue Ford F-150 [T1] exits the property.'
const wait = 'Person [P1] standing near the fence.'
const away = 'Person [P1] walks away from the gate.'
const bay = 'Blue Ford F-150 [T1] parked by the loading doors.'
const smoke = 'Smoke and flame visible at the transformer.'
const join = (...texts: string[]) => texts.join(' ')

function simulate(start: string, captions: string[], battery: number): Frame[] {
  return captions.map((caption, i) => {
    const scene = caption === bay ? 'bay' : caption === smoke ? 'yard' : 'gate'
    return {
      t: seconds(start) + i * 15,
      caption,
      scene,
      zone: scene === 'bay' ? 'Loading bay' : scene === 'yard' ? 'Utility yard' : 'Main gate',
      altitude: [32, 32.5, 33, 34, 33.5, 32, 31.5, 31][i % 8],
      speed: [1.2, 0.8, 0.3, 0, 0.6, 1.4, 1.8, 1.5][i % 8],
      battery: battery - Math.floor(i / 2),
    }
  })
}

export const patrols = {
  night: {
    name: 'Night patrol',
    description: 'Repeat entry & loitering',
    focus: 17,
    frames: simulate(
      '23:57:00',
      [
        clear,
        enter,
        stop,
        bay,
        bay,
        bay,
        stop,
        leave,
        clear,
        clear,
        clear,
        clear,
        wait,
        wait,
        wait,
        join(enter, wait),
        join(stop, wait),
        join(stop, wait),
        join(stop, away),
        stop,
        bay,
        bay,
        leave,
        clear,
      ],
      90,
    ),
  },
  emergency: {
    name: 'Safety incident',
    description: 'Transformer fire & low battery',
    focus: 3,
    frames: simulate('21:30:00', [clear, enter, bay, bay, smoke, smoke, smoke, smoke, smoke, smoke], 23),
  },
  routine: {
    name: 'Routine patrol',
    description: 'Short visit, no incidents',
    focus: 1,
    frames: simulate('19:15:00', [clear, enter, stop, bay, bay, wait, away, leave, clear], 96),
  },
}
export type Patrol = keyof typeof patrols
