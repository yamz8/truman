// The streets as a walker or a postman knows them: which pieces make one street, and the way to a door.
import { B, N, P, S, MAP } from "./city.js"

const FAR = 65535

// Which pieces make one street. What is known of a street never changes, so its name and its house
// numbers stay when the town does: a piece cut in two stays part of its street, and a new road that
// runs on from the end of a street belongs to it as well.
export class Ways {
  // The street that a piece belongs to, and how many tiles up that street it starts.
  of = []
  from = []
  // How many tiles long each street is, and whether it is one of the long ones, which are wider.
  long = []
  main = []
  #spans = []
  constructor(city) {
    this.city = city
    this.grow()
  }
  // Both ends of piece `s`, in tiles.
  span(s) {
    const { streets, nodes } = this.city, end = way => { const n = streets[s * S.size + way] * N.size; return [nodes[n + N.x], nodes[n + N.y]].map(v => Math.floor(v / MAP.unit)) }
    return [...end(S.a), ...end(S.b)]
  }
  // The piece that a tile belongs to, or -1.
  at(x, y) { return this.#spans.findIndex(([x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1) }
  level(s) { const [, y0, , y1] = this.span(s); return y0 === y1 }
  save() { return structuredClone({ of: this.of, from: this.from, long: this.long, main: this.main, spans: this.#spans }) }
  restore({ spans, ...rest }) {
    Object.assign(this, rest)
    this.#spans = spans
  }
  // Takes in the pieces that are new, and those that were cut.
  grow() {
    const { streets, nodes, streetCount } = this.city, { of, from, long } = this, old = this.#spans, known = [...from], spans = Array.from({ length: streetCount }, (_, s) => this.span(s))
    const tiles = ([x0, y0, x1, y1]) => x1 - x0 + y1 - y0
    const within = ([x0, y0, x1, y1], [u0, v0, u1, v1]) => x0 >= u0 && y0 >= v0 && x1 <= u1 && y1 <= v1
    for (let s = 0; s < streetCount; s++) {
      const whole = s < old.length ? s : old.findIndex(span => within(spans[s], span))
      if (whole < 0) continue
      of[s] = of[whole]
      from[s] = known[whole] + Math.max(0, tiles([...old[whole].slice(0, 2), ...spans[s].slice(0, 2)]))
    }
    const next = (s, end, level, on) => nodes[streets[s * S.size + end] * N.size + (level ? on ? N.east : N.west : on ? N.south : N.north)]
    for (let s = 0; s < streetCount; s++) {
      const level = spans[s][1] === spans[s][3], before = next(s, S.a, level, false)
      if (of[s] !== undefined || before >= 0 && of[before] === undefined) continue
      const run = []
      let on = s
      for (; on >= 0 && of[on] === undefined; on = next(on, S.b, level, true)) run.push(on)
      const joins = before >= 0 ? of[before] : on >= 0 ? of[on] : -1, street = joins < 0 ? long.push(0) - 1 : joins
      for (const piece of run) {
        of[piece] = street
        from[piece] = long[street]
        long[street] += tiles(spans[piece])
      }
      if (joins < 0) this.main.push(long[street] > (level ? MAP.w : MAP.h) * 0.55)
    }
    this.#spans = spans
  }
}

// The corners between person `i` and the door they walk to, in units, and how long the way is. The
// tables hold only the next step, so this takes the same decisions as walk.blood, one crossing at a time.
export function wayAhead(city, i) {
  const { people, streets, nodes, buildings, nodeCount, next, dist } = city, k = i * P.size
  if (!people[k + P.walking]) return null
  const g = people[k + P.place] * B.size, goal = buildings[g + B.street], along = buildings[g + B.along]
  const end = s => [streets[s * S.size + S.a], streets[s * S.size + S.b]], points = [[people[k + P.x], people[k + P.y]]]
  const [goalA, goalB] = end(goal), goalLength = streets[goal * S.size + S.length]
  let node = people[k + P.ahead], street = people[k + P.street], length = 0, ticks = 0
  const go = (x, y) => {
    const [px, py] = points.at(-1), part = Math.abs(x - px) + Math.abs(y - py)
    length += part
    // Estimate each stretch at today's pace, including an actual ride but never a future connection.
    if (part) ticks += part / city.pace(street, i)
    points.push([x, y])
  }
  for (let steps = 0; node >= 0 && steps < nodeCount; steps++) {
    go(nodes[node * N.size + N.x], nodes[node * N.size + N.y])
    const byA = dist[node * nodeCount + goalA], byB = dist[node * nodeCount + goalB]
    if (byA === FAR && byB === FAR) return null
    const to = byB === FAR || byA !== FAR && byA * MAP.unit + along <= byB * MAP.unit + goalLength - along ? goalA : goalB
    if (to === node) { street = goal; break }
    street = nodes[node * N.size + N.north + next[node * nodeCount + to]]
    const [a, b] = end(street)
    node = a === node ? b : a
  }
  go(buildings[g + B.doorX], buildings[g + B.doorY])
  return { points, length, ticks: Math.ceil(ticks) }
}

// Whether there is any way from where person `i` is to the door of building `to`, as `is_way` in people_cut_off.blood has it.
export function isWay(city, i, to) {
  const { people, streets, buildings, nodeCount, dist } = city, k = i * P.size, on = n => buildings[n * B.size + B.street]
  const from = people[k + P.walking] ? people[k + P.street] : on(people[k + P.place]), goal = on(to)
  const ends = s => [streets[s * S.size + S.a], streets[s * S.size + S.b]]
  return from === goal || ends(from).some(a => ends(goal).some(b => dist[a * nodeCount + b] !== FAR))
}

// Whether person `i` stands at a crossing with no way on: `is_stopped` in walk.blood.
export function isStopped(city, i) {
  const { people, streets } = city, k = i * P.size, s = people[k + P.street] * S.size, ahead = people[k + P.ahead]
  return people[k + P.walking] === 1 && ahead >= 0 && people[k + P.along] === (ahead === streets[s + S.a] ? 0 : streets[s + S.length]) && !wayAhead(city, i)
}
