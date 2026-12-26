// The streets as a walker or a postman knows them: which pieces make one street, and the way to a door.
import { B, N, P, S, MAP } from "./city.js"

const FAR = 65535

// Joins the pieces that run straight on into each other. `of[s]` is the street that piece `s` belongs
// to, and `from[s]` how many tiles up that street the piece starts.
export function wholeStreets(city) {
  const { streets, nodes, streetCount } = city, of = new Int32Array(streetCount).fill(-1), from = new Int32Array(streetCount), long = []
  const level = s => nodes[streets[s * S.size + S.a] * N.size + N.y] === nodes[streets[s * S.size + S.b] * N.size + N.y]
  for (let s = 0; s < streetCount; s++) {
    const on = level(s) ? N.east : N.south, back = level(s) ? N.west : N.north
    if (of[s] >= 0 || nodes[streets[s * S.size + S.a] * N.size + back] >= 0) continue
    let tiles = 0
    for (let piece = s; piece >= 0; piece = nodes[streets[piece * S.size + S.b] * N.size + on]) {
      of[piece] = long.length
      from[piece] = tiles
      tiles += streets[piece * S.size + S.length] / MAP.unit
    }
    long.push(tiles)
  }
  return { of, from, long, level }
}

// The corners between person `i` and the door they walk to, in units, and how long the way is. The
// tables hold only the next step, so this takes the same decisions as walk.blood, one crossing at a time.
export function wayAhead(city, i) {
  const { people, streets, nodes, buildings, nodeCount, at } = city, k = i * P.size, memory = city.e.memory.buffer
  if (!people[k + P.walking]) return null
  const next = new Uint8Array(memory, at.next, city.pairs), dist = new Uint16Array(memory, at.dist, city.pairs)
  const g = people[k + P.place] * B.size, goal = buildings[g + B.street], along = buildings[g + B.along]
  const end = s => [streets[s * S.size + S.a], streets[s * S.size + S.b]], points = [[people[k + P.x], people[k + P.y]]]
  const [goalA, goalB] = end(goal), goalLength = streets[goal * S.size + S.length]
  let node = people[k + P.ahead], length = 0
  const go = (x, y) => {
    const [px, py] = points.at(-1)
    length += Math.abs(x - px) + Math.abs(y - py)
    points.push([x, y])
  }
  for (let steps = 0; node >= 0 && steps < nodeCount; steps++) {
    go(nodes[node * N.size + N.x], nodes[node * N.size + N.y])
    const byA = dist[node * nodeCount + goalA], byB = dist[node * nodeCount + goalB]
    if (byA === FAR && byB === FAR) return null
    const to = byB === FAR || byA !== FAR && byA * MAP.unit + along <= byB * MAP.unit + goalLength - along ? goalA : goalB
    if (to === node) break
    const [a, b] = end(nodes[node * N.size + N.north + next[node * nodeCount + to]])
    node = a === node ? b : a
  }
  go(buildings[g + B.doorX], buildings[g + B.doorY])
  return { points, length }
}
