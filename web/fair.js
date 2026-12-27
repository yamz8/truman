// What stands in a park while there is a festival or a market in it, where its guests are, and the
// fireworks over it. All of it follows from the park and the tick. town.js lends its tools for laying
// things out in `kit`; sizes are in tiles, as there.
import { lightAt } from "./light.js"

// A fair goes up in the last ticks before it starts, and comes down in the ticks after it ends. Each piece takes some of them.
const UP = 900, DOWN = 600, PIECE = 80
// The fireworks: at normal speed one may go up in every so many ticks, and it takes so many to fade.
const EVERY = 110, FADES = 190
// The first part of that it takes to climb. Then it opens into so many sparks.
export const CLIMB = 0.2, MANY_SPARKS = 150
// What the overhead lights are, as FAIRY in shaders.js knows them.
export const LIGHT = { bulb: 0, halo: 1, beam: 2, lantern: 3 }

const BULBS = [0xffb238, 0xff6a4d, 0xffc65a, 0x45d6c0, 0xffb238, 0xff6fb5, 0xffd070, 0x7f9dff]
const CANVAS = [0xd9484a, 0x2f8f83, 0xe79f2d, 0x3f6fb5, 0xc95a94]
const SPARKS = [[0xffb52e, 0xff5a36], [0xff4487, 0xffc46a], [0x2fe6b4, 0xf2ffd8], [0x9a6bff, 0xff74cf], [0xffd84a, 0xff9326], [0x4a9bff, 0xb8f0ff]]
const clamp = (v, low, high) => Math.min(high, Math.max(low, v)), mix = (a, b, t) => a + (b - a) * t
// A number between 0 and 1 for any whole number, the same every time.
const chanceOf = n => { let h = Math.imul(n ^ n >>> 15, 0x2c1b3c6d); h = Math.imul(h ^ h >>> 12, 0x297a2d39); return ((h ^ h >>> 15) >>> 0) / 2 ** 32 }

// Where things go in a park. `p` runs along its longer side from the end farthest from the gate, `q` across it.
// Every park keeps a lawn at that end, and a few pitches at the other, clear of trees: that's where its fairs are.
export function grounds({ wide, deep, door, at }) {
  const along = wide >= deep, long = along ? wide : deep, across = along ? deep : wide, big = across >= 4, pond = big ? Math.min(1, wide * 0.16) : 0
  const spot = (p, q) => along ? at(door < wide / 2 ? wide - p : p, q) : at(q, deep - p)
  const rect = (p0, q0, p1, q1) => {
    const [ax, ay] = spot(p0, q0), [bx, by] = spot(p1, q1)
    return [Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by)]
  }
  const half = Math.min(across / 2 - (big ? 0.8 : 0.4), 4.2), mid = across / 2
  const lawn = { p0: 0.3, p1: big ? Math.min(long / 2 - pond - 0.36, 5.4) : long * 0.62, q0: mid - half, q1: mid + half }
  const r = clamp(0.2 + across * 0.05, 0.36, 0.8), many = Math.max(2, Math.floor(across / 2.3)), tents = []
  for (let i = 0; i < many; i++) {
    const q = mix(r + 0.3, across - r - 0.3, i / (many - 1))
    // The gate's own path stays free.
    if (along || Math.abs(q - door) > r + 0.3) tents.push({ p: long - r - 0.3, q, r })
  }
  const [x0, y0, x1, y1] = rect(lawn.p0, lawn.q0, lawn.p1, lawn.q1), pitches = tents.map(t => [...spot(t.p, t.q), t.r])
  const clear = (x, y, reach) => Math.hypot(x - clamp(x, x0, x1), y - clamp(y, y0, y1)) > reach && pitches.every(([tx, ty, tr]) => Math.hypot(x - tx, y - ty) > tr + reach)
  return { long, across, mid, big, pond, lawn, tents, spot, rect, clear }
}

// Lays out a festival. `trees` are those of the park, as round tops.
export function festival(g, kit, trees) {
  const { long, across, mid, big, pond, lawn, tents, spot, rect } = g, { piece, patch, block, top, glow, light, chance, between, PATCH, ROOF, TOP } = kit
  const wide = clamp(across * 0.42, 1.15, 3.4), deep = clamp(long * 0.12, 0.6, 1.5), q0 = mid - wide / 2, q1 = mid + wide / 2, p0 = lawn.p0, p1 = p0 + deep
  const canvas = CANVAS[Math.floor(chance() * CANVAS.length)], solid = [rect(p0 - 0.1, q0 - 0.34, p1 + 0.02, q1 + 0.34)], round = pond ? [[...spot(long / 2, mid), pond + 0.12]] : []
  // The stage: boards, two towers with a beam of lamps between them, a roof over the back and a box of sound each side.
  const floor = Math.min(1.7, Math.max(0.5, lawn.p1 - p1 - 0.15))
  piece(0, () => patch(rect(p1 + 0.08, q0 - 0.1, p1 + 0.08 + floor, q1 + 0.1), 0xe9d3ab, { round: 0.1, fill: PATCH.paving }))
  piece(0.04, () => block(rect(p0, q0, p1, q1), 0, 0.1, 0xd19a68, 0x7d5336, { fill: ROOF.planks }))
  piece(0.14, () => {
    for (const q of [q0 + 0.05, q1 - 0.05]) block(rect(p1 - 0.12, q - 0.06, p1, q + 0.06), 0, 1.12, 0x5a6079, 0x434962)
    block(rect(p1 - 0.09, q0, p1 - 0.03, q1), 1.04, 1.12, 0x5a6079, 0x434962)
    for (const q of [q0 - 0.17, q1 + 0.17]) block(rect(p1 - 0.3, q - 0.12, p1 - 0.04, q + 0.12), 0, 0.55, 0x3a3f58, 0x2a2e44)
  })
  piece(0.22, () => {
    const roof = rect(p0 - 0.1, q0 - 0.1, p0 + deep * 0.46, q1 + 0.1)
    block(roof, 0.92, 0.97, canvas, 0xfff3dc, { rise: 0.26, ridge: ridgeOf(roof) + 2, fill: ROOF.canvas })
    const [x, y] = spot(p0 + deep * 0.62, mid + wide * 0.2)
    top(x, y, 0.13, 0.3, 0xc7523f, TOP.parasol)
    block(rect(p0 + deep * 0.66, mid - wide * 0.3, p0 + deep * 0.78, mid - wide * 0.3 + 0.34), 0.1, 0.3, 0xf3efe6, 0x2f2a33)
  })
  // Tents at the other end, and two small ones beside the stage when there is room.
  tents.forEach(({ p, q, r }, i) => piece(0.2 + i * 0.05, () => {
    const [x, y] = spot(p, q)
    top(x, y, r, 0.95, CANVAS[(i + 1) % CANVAS.length], TOP.tent)
    glow([x, y, x, y], 1.7, 0x9a5a2c)
    round.push([x, y, r + 0.06])
  }))
  if (q0 - lawn.q0 > 0.7) [lawn.q0 + 0.05, lawn.q1 - 0.8].forEach((q, i) => piece(0.32 + i * 0.05, () => {
    const box = rect(p0, q - 0.3, p0 + 0.8, q + 0.5)
    block(box, 0.4, 0.44, CANVAS[(i + 3) % CANVAS.length], 0xfff3dc, { rise: 0.34, ridge: 2, fill: ROOF.canvas })
    glow([...middle(box), ...middle(box)], 1.5, 0x9a5a2c)
    solid.push(box)
  }))
  // Strings of lights from pole to pole all round, and from there to a mast on a raft in the pond. A park without a pond
  // is so small that those would hang over everybody's head.
  const mast = spot(long / 2, mid), poles = ring(g, 0.2), high = 1.12, tall = 2
  if (pond) piece(0.3, () => {
    patch([mast[0] - 0.24, mast[1] - 0.24, mast[0] + 0.24, mast[1] + 0.24], 0xc99a6b, { round: 9 })
    block([mast[0] - 0.04, mast[1] - 0.04, mast[0] + 0.04, mast[1] + 0.04], 0, tall, 0xf3e2c6, 0xc7a27c)
  })
  poles.forEach(([x, y], i) => piece(0.34 + 0.2 * i / poles.length, () => pole(block, x, y, high)))
  poles.forEach(([x, y], i) => piece(0.56 + 0.12 * i / poles.length, () => string(light, [x, y, high], [...poles[(i + 1) % poles.length], high], 0.22, 0.16, i * 3)))
  const spokes = poles.filter((_, i) => pond && (poles.length < 20 || i % 2 === 0))
  spokes.forEach(([x, y], i) => piece(0.7 + 0.28 * i / spokes.length, () => string(light, [...mast, tall], [x, y, high], big ? 0.27 : 0.2, 0.3, i * 5, 0.3)))
  // Small lights in the trees, lanterns on the pond, and lamps on the beam that swing over the lawn.
  trees.forEach(([x, y, r, z], i) => piece(0.4 + 0.3 * i / trees.length, () => {
    for (let k = 0; k < 4 + r * 9; k++) { const turn = k * 2.4 + i, out = r * 0.82 * Math.sqrt((k + 0.5) / (4 + r * 9)); light(LIGHT.lantern, [x + Math.cos(turn) * out, y + Math.sin(turn) * out, z], 0xffb95a, [0.026, 0, 0]) }
  }))
  if (pond) piece(0.95, () => { for (let k = 0; k < 9; k++) { const turn = k * 2.4 + 1, out = pond * (0.36 + 0.5 * chance()); light(LIGHT.lantern, [mast[0] + Math.cos(turn) * out, mast[1] + Math.sin(turn) * out, 0.02], 0xffa04a, [0.05, 0, 0]) } })
  const lamps = Math.max(4, Math.round(wide / 0.38)), front = spot(p1 - 0.06, mid)
  piece(0.96, () => {
    for (let k = 0; k < lamps; k++) light(LIGHT.lantern, [...spot(p1 - 0.06, mix(q0 + 0.16, q1 - 0.16, k / (lamps - 1))), 1.02], [0xff6fae, 0xffd36a, 0x64e0d8][k % 3], [0.05, 0, 0])
    for (const [q, to, color] of [[q0 + 0.2, mid - wide * 0.55, 0xff4f9a], [q1 - 0.2, mid + wide * 0.55, 0x3fc8e0], [mid, mid, 0xffb04a]]) light(LIGHT.beam, [...spot(p1 - 0.06, q), 1.02], color, [...spot(p1 + clamp(long * 0.3, 1, 3), to), 0])
    const [cx, cy] = spot(long / 2, mid), pink = spot(p1 + 0.1, q0 + 0.1), blue = spot(p1 + 0.1, q1 - 0.1)
    glow(rect(0.5, 0.5, long - 0.5, across - 0.5), 3.6, 0x4c2a12, 1)
    glow([cx, cy, cx, cy], Math.max(2.2, across * 0.55), 0x5c3212)
    glow([...pink, ...pink], 2, 0xa02c6c)
    glow([...blue, ...blue], 2, 0x14708c)
    glow([...front, ...front], 2, 0x70400e)
    light(LIGHT.halo, [cx, cy, 0], 0xffa55c, [Math.max(long, across) * 0.7 + 4, 0, 0])
  })
  // The first few who come play on the stage, and the others look at them.
  const band = [[0.7, 0.06], [0.72, -0.1], [0.58, 0.34], [0.8, 0.26]].map(([p, q]) => [...spot(p0 + deep * p, mid + wide * q), ...spot(p1 + 2, mid)])
  const best = ([x, y]) => Math.hypot(x - front[0], y - front[1]) + between(0, 2.6)
  return { solid, round, band, look: front, best, dances: true }
}

// Lays out a market: stalls in rows that face each other over an aisle, and one on every pitch.
export function market(g, kit) {
  const { long, across, mid, big, pond, lawn, tents, spot, rect } = g, { piece, patch, block, top, glow, light, chance, between, ROOF, TOP } = kit
  const solid = [], round = pond ? [[...spot(long / 2, mid), pond + 0.12]] : [], fronts = [], stalls = []
  const each = 0.98, roof = 0.52, goods = 0.24, aisle = 1.05
  // `face` is 1 when customers stand on the far side of `p` and -1 on the near side.
  const row = (p, face) => {
    const many = Math.floor((lawn.q1 - lawn.q0 + 0.1) / each), from = mid - many * each / 2
    for (let i = 0; i < many; i++) stalls.push([p, from + i * each + 0.05, from + (i + 1) * each - 0.05, face])
  }
  row(0.32, 1)
  const last = big ? lawn.p1 : long
  for (let p = 0.32 + roof + goods + aisle; p + goods + roof < last + 0.12; p += (goods + roof) * 2 + aisle + 0.1) {
    row(p + goods, -1)
    if (p + (goods + roof) * 2 + 0.1 + aisle * 0.6 < last) row(p + goods + roof + 0.1, 1)
  }
  if (big) for (const { p, q } of tents) stalls.push([p + 0.02, q - 0.45, q + 0.45, -1])
  stalls.forEach(([p, qa, qb, face], i) => piece(0.05 + 0.75 * i / stalls.length, () => {
    const over = rect(p, qa, p + roof, qb), table = face > 0 ? rect(p + roof - 0.06, qa + 0.04, p + roof + goods, qb - 0.04) : rect(p - goods, qa + 0.04, p + 0.06, qb - 0.04), front = spot(face > 0 ? p + roof + goods : p - goods, (qa + qb) / 2)
    const color = CANVAS[Math.floor(chance() * CANVAS.length)]
    block(over, 0.46, 0.49, color, 0xfff6e6, { rise: 0.15, ridge: ridgeOf(over), fill: ROOF.canvas })
    block(table, 0, 0.2, 0xb98a5a, 0x8a5c3a, { fill: ROOF.goods, owner: -2 - Math.floor(chance() * 5) })
    // A basket or a bucket of flowers at the corner of some.
    if (chance() < 0.55) top(...spot(face > 0 ? p + roof + 0.1 : p - 0.1, qb + 0.01), 0.1, 0.16, [0xf2708a, 0xfbd45c, 0xf08a3c, 0xf5f1ea][Math.floor(chance() * 4)], TOP.leafy)
    glow([...front, ...front], 1.3, 0x8a5a2a)
    light(LIGHT.lantern, [...spot(p + roof / 2, (qa + qb) / 2), 0.6], 0xffc878, [0.04, 0, 0])
    solid.push(union(over, table))
    fronts.push(front)
  }))
  // Flags from pole to pole all round.
  const poles = ring(g, 0.16), high = 0.95
  poles.forEach(([x, y], i) => piece(0.1 + 0.5 * i / poles.length, () => pole(block, x, y, high)))
  poles.forEach(([x, y], i) => piece(0.66 + 0.3 * i / poles.length, () => string(light, [x, y, high], [...poles[(i + 1) % poles.length], high], 0.24, 0.14, i * 3)))
  const best = ([x, y]) => Math.min(...fronts.map(([fx, fy]) => Math.hypot(x - fx, y - fy))) * 1.6 + between(0, 0.9)
  return { solid, round, band: [], look: null, fronts, best, dances: false }
}

const middle = ([x0, y0, x1, y1]) => [(x0 + x1) / 2, (y0 + y1) / 2], union = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]
// A ridge along the longer side.
const ridgeOf = ([x0, y0, x1, y1]) => x1 - x0 >= y1 - y0 ? 0 : 1
const pole = (block, x, y, high) => block([x - 0.028, y - 0.028, x + 0.028, y + 0.028], 0, high, 0xf3e2c6, 0xb98f6a)
// Poles all round a park, this far from its edge.
function ring({ long, across, spot }, inset) {
  const n = Math.max(2, Math.round((long - inset * 2) / 2.4)), m = Math.max(2, Math.round((across - inset * 2) / 2.4)), p = t => mix(inset, long - inset, t), q = t => mix(inset, across - inset, t)
  return [...Array.from({ length: n }, (_, i) => spot(p(i / n), inset)), ...Array.from({ length: m }, (_, i) => spot(long - inset, q(i / m))),
    ...Array.from({ length: n }, (_, i) => spot(p(1 - i / n), across - inset)), ...Array.from({ length: m }, (_, i) => spot(inset, q(1 - i / m)))]
}
// A string of lights that sags from one point to another, each knowing where the next one hangs. By day they are flags.
function string(light, [ax, ay, az], [bx, by, bz], every, sag, first, skip = 0) {
  const far = Math.hypot(bx - ax, by - ay), many = Math.max(2, Math.round((far - skip) / every)), at = i => { const t = Math.min(1, (skip + i * (far - skip) / many) / far); return [mix(ax, bx, t), mix(ay, by, t), mix(az, bz, t) - sag * 4 * t * (1 - t)] }
  for (let i = 0; i < many; i++) light(LIGHT.bulb, at(i), BULBS[(first + i) % BULBS.length], at(i + 1))
}

// Where the guests of a fair can stand, the best places first, and which way they look from there: four numbers each.
export function places(g, fair, [x0, y0, x1, y1], trees, between) {
  const found = [], every = 0.3
  const free = (x, y) => fair.solid.every(([ax, ay, bx, by]) => x < ax - 0.13 || x > bx + 0.13 || y < ay - 0.13 || y > by + 0.13)
    && fair.round.every(([cx, cy, r]) => Math.hypot(x - cx, y - cy) > r + 0.1) && trees.every(([cx, cy, r]) => Math.hypot(x - cx, y - cy) > r + 0.05)
  for (let y = y0 + 0.35; y < y1 - 0.3; y += every) for (let x = x0 + 0.35; x < x1 - 0.3; x += every) {
    const spot = [x + between(-0.1, 0.1), y + between(-0.1, 0.1)]
    if (!free(...spot)) continue
    const at = fair.look ?? fair.fronts.reduce((a, b) => Math.hypot(a[0] - spot[0], a[1] - spot[1]) < Math.hypot(b[0] - spot[0], b[1] - spot[1]) ? a : b), turn = Math.atan2(at[1] - spot[1], at[0] - spot[0]) + between(-0.5, 0.5)
    found.push([fair.best(spot), ...spot, Math.cos(turn), Math.sin(turn)])
  }
  return new Float32Array(found.sort((a, b) => a[0] - b[0]).flatMap(spot => spot.slice(1)))
}

// Pushes a point out of whatever stands at a fair, by the shortest way. Gives back whether it had to, with the point in `at`.
export function keepOut({ solid, round }, at) {
  const [x, y] = at
  for (const [ax, ay, bx, by] of solid) if (at[0] > ax && at[0] < bx && at[1] > ay && at[1] < by) {
    const west = at[0] - ax, east = bx - at[0], north = at[1] - ay, south = by - at[1], least = Math.min(west, east, north, south)
    if (least === west) at[0] = ax; else if (least === east) at[0] = bx; else if (least === north) at[1] = ay; else at[1] = by
  }
  for (const [cx, cy, r] of round) {
    const dx = at[0] - cx, dy = at[1] - cy, far = Math.hypot(dx, dy)
    if (far < r) { at[0] = cx + (far ? dx / far : 1) * r; at[1] = cy + (far ? dy / far : 0) * r }
  }
  return at[0] !== x || at[1] !== y
}

// How far a piece of a fair is up at `tick`, from 0 to 1, or -1 long before and long after it. `order` says when its turn is.
export function grown(order, tick, { told, starts, ends }) {
  const up = Math.max(told, starts - UP), room = starts - up, takes = Math.min(PIECE, room * 0.4)
  if (tick < up || tick > ends + DOWN) return -1
  if (tick >= ends) { const t = clamp((tick - ends - (1 - order) * (DOWN - PIECE)) / PIECE, 0, 1); return 1 - t * t }
  if (tick >= starts) return 1
  const t = clamp((tick - up - order * (room - takes)) / takes, 0, 1)
  return 1 - (1 - t) ** 3
}

// The fireworks in the air at `time` over a park: where, how far each has got from 0 to 1, how wide it opens and its colours.
// They go by the ticks, so a paused town keeps its fireworks and a link shows them again. At a higher speed there are
// fewer, for `pace` times as long, so that the eye gets the same: never two of them within a second.
export function fireworks(park, { starts, ends }, seed, time, pace) {
  const found = [], every = EVERY * pace, fades = FADES * pace, now = Math.floor(time / every), [x0, y0, x1, y1] = park
  for (let n = now - Math.ceil(FADES / EVERY); n <= now; n++) {
    const roll = k => chanceOf(seed + n * 16 + k), born = (n + roll(0) * 0.35) * every, age = (time - born) / fades, last = ends - born < 500
    if (age <= 0 || age >= 1 || born < starts || born + fades * 0.5 > ends || roll(1) > (last ? 1 : 0.62) || lightAt(Math.max(0, born)).lamps < 0.88) continue
    for (let twin = 0; twin < (last || roll(2) < 0.3 ? 2 : 1); twin++) {
      const [one, two] = SPARKS[Math.floor(roll(3 + twin) * SPARKS.length)]
      found.push({ x: mix(x0, x1, 0.5 + (roll(5 + twin * 2) - 0.5) * 1.1), y: mix(y0, y1, 0.5 + (roll(6 + twin * 2) - 0.5) * 0.9), age, wide: mix(4, 6, roll(9 + twin)) * (twin ? 0.65 : 1), one, two, seed: n % 1000 + twin * 0.5 })
    }
  }
  return found
}
