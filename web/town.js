// Turns a city's arrays into the things to draw: flat patches, solid blocks, round tops (trees and
// parasols), lights, and a picture of how near every spot is to the water and the streets.
// All of it is measured in tiles, and made once for a town. After a change only what is new or gone
// is laid out again. Every lot, street and tree takes its random numbers from what it is, never from
// how many came before it, so the rest of the town stays as it was.
import { B, EVENT, KIND, MAP, N, P, S, TILE } from "./city.js"
import { festival, grounds, market, places } from "./fair.js"
import { hash } from "./words.js"

export const PAD = 24, TEXELS = 6
export const FIELD = { w: (MAP.w + PAD * 2) * TEXELS, h: (MAP.h + PAD * 2) * TEXELS }
// The names of streets are lettered this many pixels high and wide, for a road this many tiles wide.
export const NAME = { wide: 512, high: 32, tiles: 0.5 }
const FLOOR = 0.34, LAMP_EVERY = 3.4
// As many as the city can hold.
export const MAX_BUILDINGS = 2500
// How a patch, a block's roof and a round top are filled in. shaders.js knows them by the same numbers.
export const PATCH = { plain: 0, paving: 1, zebra: 2, closed: 3, court: 4, pond: 5, flowers: 6, lawn: 7, way: 8, frame: 9, name: 10, plan: 11, sign: 12, dust: 13, drowned: 14 }
// `canvas` is the roof of a tent, and `goods` what lies on the table of a stall.
const ROOF = { plain: 0, tiles: 1, flat: 2, planks: 3, stripes: 4, hedge: 5, closed: 7, canvas: 8, goods: 10 }
const TOP = { leafy: 0, pine: 1, parasol: 2, tent: 3 }

const HOMES = [0xd8674a, 0xc7523f, 0xe58a5c, 0xb9484a, 0xe0a067, 0xd4735e, 0xcf6248, 0x7f6a8f]
const FLATS = [0xc77a63, 0xd49a7a, 0xb86a5e, 0xcfa48c]
const WORKS = [0x8c9fc6, 0xa9b5d6, 0x7388b8, 0xc2c9de, 0x9aa6bd, 0x6f7fa8]
const SHOPS = [0xf0b13c, 0xf5c456, 0xe79f2d]
const CAFES = [0xee7e96, 0xf397a5, 0xe26a86]
const SCHOOLS = [0x8a6cc2, 0x9a7dd0]
const LEAVES = [0x5f9a63, 0x6fa866, 0x4f8a5e, 0x82b36a, 0x5a9a78, 0x74a95a]
const GARDENS = [0xb5cf8f, 0xaac988, 0xbfd39a, 0xb0cc94, 0xc4d6a0]

// The sorts of things a building or a street is made of, and how many numbers each takes.
export const SIZES = { patches: 8, blocks: 12, small: 12, tops: 8, glows: 8, bulbs: 8, signs: 8, chimneys: 4 }
const empty = () => Object.fromEntries(Object.keys(SIZES).map(name => [name, []]))
// Trees stand on a grid of tiles that goes on into the country around the town, at most one on each.
// The sorts that a festival or a market is made of: `lights` are those that hang overhead.
export const FAIR_SIZES = { patches: 8, blocks: 12, tops: 8, glows: 8, lights: 8 }
const WOODS = { x: 1 - PAD, y: 1 - PAD, w: MAP.w + PAD * 2 - 2, h: MAP.h + PAD * 2 - 2 }

// A paused town has no previous frame to show which way somebody walks. Put them on
// the right of the street they are on, even if their destination's door is on the left.
export function placeWalkers(city, lane, aside) {
  const { people: p, streets, nodes, buildings } = city
  for (let i = 0, k = 0; i < city.count; i++, k += P.size) {
    if (!p[k + P.walking]) continue
    const s = p[k + P.street] * S.size, a = streets[s + S.a], b = streets[s + S.b], ahead = p[k + P.ahead]
    const forward = ahead < 0 ? buildings[p[k + P.place] * B.size + B.along] > p[k + P.along] : ahead === b
    const level = nodes[a * N.size + N.y] === nodes[b * N.size + N.y], side = forward ? lane[i] : -lane[i]
    aside[i * 2] = level ? 0 : -side
    aside[i * 2 + 1] = level ? side : 0
  }
}

// `lettered[n]` is how wide the name of street `n` came out, in pixels.
export function layOut(city, seed, words, lettered) {
  const entries = new Float32Array(MAX_BUILDINGS * 2), { ways } = words
  // What each building, each piece of street and each tile of grass is made of.
  const lots = [], roads = [], woods = new Float32Array(WOODS.w * WOODS.h * SIZES.tops)
  let b, streets, nodes, tiles, part = empty(), salt = 0, thing = 0
  // The arrays move when the city needs more memory, so they are looked up before every use.
  const look = () => ({ buildings: b, streets, nodes, tiles } = city)
  const chance = () => hash(seed, 200 + salt++, thing) / 2 ** 32
  const between = (low, high) => low + chance() * (high - low), one = from => from[Math.floor(chance() * from.length)]
  const tileAt = (x, y) => tiles[Math.min(MAP.h - 1, Math.max(0, Math.floor(y))) * MAP.w + Math.min(MAP.w - 1, Math.max(0, Math.floor(x)))]

  const patch = (r, color, { round = 0, fill = PATCH.plain, color2 = color } = {}, into = "patches") => part[into].push(...r, color, round, fill, color2)
  const block = (r, low, high, roof, wall, { rise = 0, ridge = 0, fill = ROOF.plain, glass = 0, owner = -1 } = {}, into = "blocks") =>
    part[into].push(...r, low, high, rise, ridge, roof, wall, fill + glass * 16, owner)
  const top = (x, y, r, high, color, kind = TOP.leafy) => part.tops.push(x, y, r, high, color, kind, chance(), 0)
  const tree = (x, y, r, pine = chance() < 0.16) => top(x, y, r, r * (pine ? 2.6 : 1.7), chance() < 0.035 ? 0xe9a3b4 : pine ? 0x3f7a62 : one(LEAVES), pine ? TOP.pine : TOP.leafy)

  // A lot seen from its street: u runs along the front from 0 to `wide`, v away from the street from 0 to `deep`.
  const lot = i => {
    const [x, y, w, h] = [B.x, B.y, B.w, B.h].map(f => b[i + f]), doorX = b[i + B.doorX] / MAP.unit, doorY = b[i + B.doorY] / MAP.unit
    const side = doorY < y ? 0 : doorX > x + w ? 1 : doorY > y + h ? 2 : 3, level = side % 2 === 0, wide = level ? w : h, deep = level ? h : w
    const at = (u, v) => level ? [x + u, side ? y + h - v : y + v] : [side === 1 ? x + w - v : x + v, y + u]
    const box = (u0, v0, u1, v1) => {
      const [ax, ay] = at(u0, v0), [bx, by] = at(u1, v1)
      return [Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by)]
    }
    const door = Math.min(wide - 0.3, Math.max(0.3, level ? doorX - x : doorY - y))
    return { wide, deep, at, box, door, level, doorX, doorY }
  }
  // Where people come out: this far from the middle of the street, at the front of the building.
  const enter = (n, l, v) => {
    const [x, y] = l.at(l.door, v)
    entries[n * 2] = (x - l.doorX) * MAP.unit
    entries[n * 2 + 1] = (y - l.doorY) * MAP.unit
  }

  const home = (n, l, height) => {
    const { wide, deep, box, door, level } = l, tiny = Math.min(wide, deep) < 3
    patch(box(0.05, 0.05, wide - 0.05, deep - 0.05), one(GARDENS), { round: 0.22, fill: PATCH.lawn })
    const front = tiny ? 0.22 : between(0.35, 0.7), flats = height > 2
    const v1 = flats ? deep - 0.35 : Math.min(deep - 0.25, front + between(1.5, 2.2)), left = flats ? 0.3 : between(0.2, Math.min(0.6, wide * 0.16)), right = wide - (flats ? 0.3 : between(0.2, Math.min(0.6, wide * 0.16)))
    patch(box(door - 0.14, -0.1, door + 0.14, front + 0.1), 0xe9dfc9)
    enter(n, l, front)
    const roof = one(flats ? FLATS : HOMES), wall = one([0xf3e6cf, 0xefd9c0, 0xe9e2d6, 0xf0dcd2]), high = height * FLOOR
    if (flats) {
      block(box(left, front, right, v1), 0, high, roof, wall, { fill: ROOF.flat, glass: 1, owner: n })
      block(box(left + 0.4, front + 0.4, left + 0.8, front + 0.75), high, high + 0.18, 0xb9b0ad, 0x9c9492)
    } else {
      // The ridge runs along the longer side, and some houses have a wing out to the back.
      const long = right - left >= v1 - front, ridge = long === level ? 0 : 1, hipped = chance() < 0.3 ? 2 : 0
      block(box(left, front, right, v1), 0, high, roof, wall, { rise: 0.42, ridge: ridge + hipped, fill: ROOF.tiles, glass: 1, owner: n })
      if (deep - v1 > 1.3 && right - left > 1.6) block(chance() < 0.5 ? box(left, v1 - 0.6, left + 0.85, v1 + 0.6) : box(right - 0.85, v1 - 0.6, right, v1 + 0.6), 0, high * 0.9, roof, wall, { rise: 0.3, ridge: level ? 1 : 0, fill: ROOF.tiles, glass: 1, owner: n })
      const [cx, cy] = l.at(left + (right - left) * between(0.2, 0.8), front + (v1 - front) * 0.62)
      block([cx - 0.09, cy - 0.09, cx + 0.09, cy + 0.09], high, high + 0.62, 0x8d5a4c, 0xa66f5d)
      part.chimneys.push(cx, cy, high + 0.62, n)
    }
    if (tiny) return
    for (const u of [0.09, wide - 0.09]) if (chance() < 0.6) block(box(u - 0.06, 0.15, u + 0.06, deep - 0.12), 0, 0.14, 0x5f9561, 0x4d8052, { fill: ROOF.hedge }, "small")
    if (chance() < 0.7) block(box(0.12, deep - 0.18, wide - 0.12, deep - 0.06), 0, 0.14, 0x5f9561, 0x4d8052, { fill: ROOF.hedge }, "small")
    for (let k = Math.floor((deep - v1) * wide * 0.32 + chance()); k > 0; k--) tree(...l.at(between(0.45, wide - 0.45), between(Math.min(v1 + 0.35, deep - 0.4), deep - 0.4)), between(0.26, 0.42))
    if (deep - v1 > 1 && chance() < 0.12) patch(box(0.5, v1 + 0.3, Math.min(wide - 0.5, 1.7), deep - 0.35), 0x6cc3c9, { round: 0.16, fill: PATCH.pond, color2: 0xf2ead9 })
  }

  const work = (n, l, height) => {
    const { wide, deep, box } = l, roof = one(WORKS), high = height * FLOOR, wall = one([0xdfe3ee, 0xcfd6e6, 0xe8e4e2]), tower = height > 5 && Math.min(wide, deep) > 2.4
    patch(box(0.04, 0.04, wide - 0.04, deep - 0.04), one([0xd3cfd2, 0xcac9d1, 0xd9d3cd]), { round: 0.08, fill: PATCH.paving })
    enter(n, l, 0.28)
    const body = box(0.22, 0.28, wide - 0.22, deep - 0.22)
    if (tower) block(body, 0, FLOOR * 2, one(WORKS), wall, { fill: ROOF.flat, glass: 2, owner: n })
    const [x0, y0, x1, y1] = tower ? box(0.5, 0.6, wide - 0.5, deep - 0.5) : body
    block([x0, y0, x1, y1], tower ? FLOOR * 2 : 0, high, roof, wall, { fill: ROOF.flat, glass: 2, owner: n })
    for (let k = 0; k < 2 + wide * deep / 6; k++) {
      const w = between(0.22, 0.5), h = between(0.22, 0.5), x = between(x0 + 0.2, Math.max(x0 + 0.2, x1 - w - 0.2)), y = between(y0 + 0.2, Math.max(y0 + 0.2, y1 - h - 0.2))
      block([x, y, x + w, y + h], high, high + between(0.1, 0.26), one([0xd9dce4, 0xb8bfd0, 0xe5e2de]), 0x8f97ab)
    }
    if (wide > 3 && !tower) tree(...l.at(0.22, 0.2), 0.2, false)
  }

  const shop = (n, l, height) => {
    const { wide, deep, box } = l, high = height * FLOOR + 0.1, roof = one(SHOPS)
    patch(box(0.04, 0.04, wide - 0.04, deep - 0.04), 0xe3d6bd, { round: 0.08, fill: PATCH.paving })
    enter(n, l, 0.5)
    block(box(0.16, 0.5, wide - 0.16, deep - 0.18), 0, high, roof, 0xf6ead0, { fill: ROOF.flat, glass: 3, owner: n })
    block(box(0.22, 0.08, wide - 0.22, 0.5), 0.3, 0.36, one([0xd9484a, 0x2f8f83, 0x3f6fb5, 0xd9484a]), 0xfff6e6, { fill: ROOF.stripes, ridge: l.level ? 0 : 1 })
    for (let k = 0; k < 2; k++) {
      const u = between(0.3, wide - 0.7), v = between(0.9, Math.max(1, deep - 0.8))
      block(box(u, v, u + 0.36, v + 0.3), high, high + 0.14, 0xfbe3a4, 0xb98a36)
    }
  }

  const cafe = (n, l, height) => {
    const { wide, deep, box, at } = l, high = height * FLOOR + 0.06, terrace = Math.min(1.5, deep * 0.42)
    patch(box(0.04, 0.04, wide - 0.04, deep - 0.04), 0xeed9cc, { round: 0.12, fill: PATCH.paving })
    enter(n, l, terrace)
    block(box(0.16, terrace, wide - 0.16, deep - 0.16), 0, high, one(CAFES), 0xfbe9e2, { fill: ROOF.flat, glass: 3, owner: n })
    const canvas = one([0xfff3dc, 0xd9484a, 0x3e8f86, 0xf2b84b])
    for (let u = 0.5; u < wide - 0.3; u += 0.85) if (Math.abs(u - l.door) > 0.3) top(...at(u, terrace * 0.45), 0.31, 0.32, canvas, TOP.parasol)
    block(box(wide / 2 - 0.3, terrace + 0.4, wide / 2 + 0.1, terrace + 0.7), high, high + 0.16, 0xf6d3d0, 0xb7606f)
  }

  const school = (n, l, height) => {
    const { wide, deep, box, at } = l, high = height * FLOOR + 0.1, roof = one(SCHOOLS), look = { rise: 0.4, fill: ROOF.tiles, glass: 1, owner: n }, thick = Math.min(1.5, deep * 0.36), across = l.level ? 0 : 1
    patch(box(0.05, 0.05, wide - 0.05, deep - 0.05), 0xd8c3a5, { round: 0.12, fill: PATCH.paving })
    enter(n, l, 0.4)
    // A long front with a wing back from each end, around the playground.
    block(box(0.25, 0.4, wide - 0.25, 0.4 + thick), 0, high, roof, 0xf3e3d3, { ...look, ridge: across + 2 })
    if (wide >= 4 && deep >= 4) for (const u of [0.25, wide - 0.25 - thick * 0.8]) block(box(u, 0.4 + thick * 0.7, u + thick * 0.8, deep - 0.3), 0, high * 0.85, roof, 0xf3e3d3, { ...look, rise: 0.3, ridge: 1 - across + 2 })
    const left = wide >= 4 && deep >= 4 ? 0.5 + thick * 0.8 : 0.3
    if (deep - thick > 1.6) patch(box(left, 0.75 + thick, wide - left, deep - 0.35), 0xd77f5c, { round: 0.06, fill: PATCH.court, color2: 0xfff1de })
    top(...at(wide / 2, 0.2), 0.12, 0.8, 0xf2b84b, TOP.parasol)
  }

  const park = (n, l) => {
    const { wide, deep, box, at, door } = l, g = grounds(l), { big, pond, long, across } = g, path = 0xeadfc2, u = big ? wide / 2 : door
    patch(box(0.03, 0.03, wide - 0.03, deep - 0.03), 0x8fbf78, { round: 0.35, fill: PATCH.lawn })
    enter(n, l, 0.4)
    patch(box(door - 0.17, -0.1, door + 0.17, deep / 2), path, { round: 0.1 })
    patch(box(0.5, deep / 2 - 0.16, wide - 0.5, deep / 2 + 0.16), path, { round: 0.16 })
    if (big) {
      patch(box(u - pond - 0.32, deep / 2 - pond - 0.32, u + pond + 0.32, deep / 2 + pond + 0.32), path, { round: 9 })
      patch(box(u - pond, deep / 2 - pond, u + pond, deep / 2 + pond), 0x57aeb6, { round: 9, fill: PATCH.pond, color2: 0xf4ecda })
      // The beds by the lawn lie along its edge.
      for (const [p, q] of [[long * 0.26, 0.42], [long * 0.26, across - 0.42], [long * 0.74, across * 0.25], [long * 0.74, across * 0.75]]) if (chance() < 0.7)
        patch(g.rect(p - 0.55, q - 0.3, p + 0.55, q + 0.3), 0x7eb06c, { round: 0.3, fill: PATCH.flowers, color2: one([0xf2708a, 0xfbd45c, 0xf5f1ea, 0xc58ae0]) })
    }
    for (let k = 0; k < wide * deep * 0.8; k++) {
      const tu = between(0.4, wide - 0.4), tv = between(0.45, deep - 0.4), r = between(0.32, 0.62)
      const clear = Math.abs(tv - deep / 2) > r + 0.2 && Math.abs(tu - door) > r + 0.25 && (!big || Math.hypot(tu - u, tv - deep / 2) > pond + r + 0.35)
      if (clear && g.clear(...at(tu, tv), r * 0.8)) tree(...at(tu, tv), r)
    }
    for (const bu of [0.28, 0.72]) block(box(bu * wide - 0.2, deep / 2 + 0.2, bu * wide + 0.2, deep / 2 + 0.3), 0, 0.1, 0xb07a4f, 0x8a5c3a, {}, "small")
  }

  const build = { [KIND.home]: home, [KIND.work]: work, [KIND.park]: park, [KIND.shop]: shop, [KIND.cafe]: cafe, [KIND.school]: school }
  const glow = { [KIND.home]: 0xffb867, [KIND.work]: 0xcfe0ff, [KIND.shop]: 0xffd27a, [KIND.cafe]: 0xff9a7c, [KIND.school]: 0xffe2a8 }
  const raise = n => {
    const i = n * B.size, kind = b[i + B.kind]
    part = lots[n] = Object.assign(empty(), { rect: [b[i + B.x], b[i + B.y], b[i + B.x] + b[i + B.w], b[i + B.y] + b[i + B.h]] })
    if (kind === KIND.gone) return
    thing = words.like[n]
    salt = 0
    const l = lot(i)
    build[kind](n, l, Math.max(1, b[i + B.height]))
    if (glow[kind]) part.glows.push(...l.box(0.3, 0.3, l.wide - 0.3, l.deep - 0.3), 1.15, glow[kind], n, 0)
  }

  // Lays out the festival or the market in park `n`, piece by piece: what each piece is made of and when
  // its turn is to go up. The park stays as it lies.
  const fair = (n, kind) => {
    look()
    const i = n * B.size, l = lot(i), g = grounds(l), pieces = [], { rect, tops } = lots[n], trees = []
    thing = 100000 + kind * 4000 + words.like[n]
    salt = 0
    for (let at = 0; at < tops.length; at += SIZES.tops) trees.push(tops.slice(at, at + 4))
    const piece = (order, act) => {
      part = Object.fromEntries(Object.keys(FAIR_SIZES).map(sort => [sort, []]))
      act()
      pieces.push({ order, part })
    }
    const kit = { piece, patch, block, top, chance, between, PATCH, ROOF, TOP,
      glow: (r, reach, color, inside = 0) => part.glows.push(...r, reach, color, -1, inside),
      light: (sort, [x, y, z], color, [a, b, c]) => part.lights.push(x, y, z, color, a, b, c, sort) }
    const laid = kind === EVENT.festival ? festival(g, kit, trees) : market(g, kit)
    return { ...laid, rect, pieces, spots: places(g, laid, rect, trees, between) }
  }

  // Streets: what is painted on them, what bars them and the lamps along them.
  const spot = n => [nodes[n * N.size + N.x] / MAP.unit, nodes[n * N.size + N.y] / MAP.unit]
  const arms = n => [N.north, N.east, N.south, N.west].filter(way => nodes[n * N.size + way] >= 0).length
  const halfWidth = s => ways.main[ways.of[s]] ? 0.5 : 0.41
  const bridgeRadius = (n, way) => {
    const s = nodes[n * N.size + way]
    return s >= 0 && streets[s * S.size + S.bridge] ? halfWidth(s) + 0.05 : 0
  }
  // Everything paved, as a line and how far it reaches to each side, by a text that says the same.
  let paved = new Map()
  const pave = () => {
    const shapes = new Map(), shape = (...line) => shapes.set(line.join(), line)
    for (let s = 0; s < city.streetCount; s++) {
      part = roads[s] = empty()
      // The longest streets are the widest.
      const level = ways.level(s), wide = halfWidth(s), axis = level ? 0 : 1
      const a = streets[s * S.size + S.a], z = streets[s * S.size + S.b], [x0, y0] = spot(a), [x1, y1] = spot(z), long = x1 - x0 + y1 - y0
      shape(axis, x0, y0, x1, y1, wide)
      for (const end of [a, z]) if (arms(end) === 1) {
        // A road that ends at the edge of the map goes on into the country. Any other end has room to turn.
        const [x, y] = spot(end), out = end === a ? -PAD - 2 : PAD + 2, edge = level ? end === a ? x : MAP.w - x : end === a ? y : MAP.h - y
        if (edge < 2) shape(axis, Math.min(x, x + (level ? out : 0)), Math.min(y, y + (level ? 0 : out)), Math.max(x, x + (level ? out : 0)), Math.max(y, y + (level ? 0 : out)), wide)
        else shape(axis, x, y, x, y, wide + 0.16)
      }
      const across = (t0, t1, r) => level ? [x0 + t0, y0 - r, x0 + t1, y0 + r] : [x0 - r, y0 + t0, x0 + r, y0 + t1], road = wide - 0.17
      if (arms(a) > 2 && long > 2) patch(across(0.58, 0.82, road), 0xf4ede2, { fill: PATCH.zebra })
      if (arms(z) > 2 && long > 2) patch(across(long - 0.82, long - 0.58, road), 0xf4ede2, { fill: PATCH.zebra })
      // The name goes on every piece long enough to hold it between the crossings.
      const street = ways.of[s], reach = lettered[street] / NAME.high * NAME.tiles / 2
      if (reach && long > reach * 2 + 2.6) patch(across(long / 2 - reach, long / 2 + reach, NAME.tiles / 2), 0xfffaf0, { round: street + Math.min(0.998, lettered[street] / NAME.wide), fill: PATCH.name })
      const lamps = Math.max(1, Math.round(long / LAMP_EVERY))
      for (let k = 0; k < lamps; k++) {
        const t = (k + 0.5) * long / lamps, r = (k % 2 ? 1 : -1) * (wide - 0.03), x = level ? x0 + t : x0 + r, y = level ? y0 + r : y0 + t
        part.bulbs.push(x, y, 0.055, 0.62, 0xffd9a0, 0, 0, 0)
        part.glows.push(x, y, x, y, 1.9, 0xffa95a, -1, 0)
      }
      // A bridge covers the tiles over water and reaches a little over both banks.
      let first = Infinity, last = -1
      for (let t = 0; t <= long; t++) if (tileAt(level ? x0 + t : x0, level ? y0 : y0 + t) === TILE.bridge) { first = Math.min(first, t); last = t }
      const open = streets[s * S.size + S.open] === 1, beam = (t0, t1, side, thick, high, roof, wall = 0x9b5a45) => {
        const [ax, ay, bx, by] = across(t0, t1, 0)
        block(level ? [ax, y0 + side - thick, bx, y0 + side + thick] : [x0 + side - thick, ay, x0 + side + thick, by], 0, high, roof, wall)
      }
      if (last >= 0) {
        // At a bend the two decks stop at the edges of the same dry landing.
        const turns = n => (level ? [N.north, N.south] : [N.west, N.east]).map(way => bridgeRadius(n, way))
        const start = turns(a), end = turns(z), r = wide + 0.05, post = 0.13
        const from = Math.max(first - 0.95, ...start), to = Math.min(last + 0.95, long - Math.max(...end))
        block(across(from, to, r), 0, 0.1, 0xc99a6b, 0x8f6644, { fill: ROOF.planks, ridge: level ? 0 : 1 })
        for (const side of [-r, r]) {
          // The east-west bridge supplies the shared corner post. The other rail ends at its face.
          const i = side < 0 ? 0 : 1, joinA = !level && start[i], joinZ = !level && end[i]
          beam(joinA ? joinA + post : from, joinZ ? long - joinZ - post : to, side, 0.055, 0.34, 0xf3e2c6)
          const posts = Math.max(2, Math.round((to - from) / 1.9) + 1)
          for (let k = joinA ? 1 : 0; k < posts - (joinZ ? 1 : 0); k++) { const t = from + (to - from) * k / (posts - 1); beam(t - 0.12, t + 0.12, side, post, 0.46, 0xe07a54) }
        }
      }
      if (open) continue
      // A closed street has a striped bar across each end, with a sign that says no entry.
      const back = Math.min(1.05, long * 0.3)
      if (last >= 0) block(across(back, long - back, wide - 0.05), 0.1, 0.11, 0xb9525a, 0xb9525a, { fill: ROOF.closed })
      else patch(across(back, long - back, road), 0xb9525a, { fill: PATCH.closed })
      // On a very short one they would stand in each other.
      for (const t of long < 1.7 ? [long / 2] : [back, long - back]) {
        for (const side of [-road, road]) beam(t - 0.09, t + 0.09, side, 0.06, 0.3, 0x5d6377, 0x474c5e)
        block(across(t - 0.07, t + 0.07, wide - 0.05), 0.2, 0.36, 0xd2322d, 0xb52a27, { fill: ROOF.stripes, ridge: level ? 1 : 0 })
        const [x, y] = level ? [x0 + t, y0] : [x0, y0 + t]
        patch([x - 0.3, y - 0.3, x + 0.3, y + 0.3], 0xd2322d, { fill: PATCH.sign, color2: 0xffffff }, "signs")
      }
    }
    const changed = [...shapes, ...paved].filter(([key]) => !shapes.has(key) || !paved.has(key)).map(([, line]) => line)
    paved = shapes
    return changed
  }

  // The ground is a picture with a few texels to a tile: how near every spot is to a street, level or
  // upright, how near to the water and how much in the shade of trees. A window is a part of it.
  const near = [new Float32Array(FIELD.w * FIELD.h).fill(9), new Float32Array(FIELD.w * FIELD.h).fill(9)], wood = new Float32Array(FIELD.w * FIELD.h)
  const field = new Uint8Array(FIELD.w * FIELD.h * 4), byte = v => Math.min(255, Math.max(0, Math.round(v * 255)))
  const windowOf = ([x0, y0, x1, y1]) => [Math.max(0, Math.floor((x0 + PAD) * TEXELS)), Math.max(0, Math.floor((y0 + PAD) * TEXELS)), Math.min(FIELD.w, Math.ceil((x1 + PAD) * TEXELS)), Math.min(FIELD.h, Math.ceil((y1 + PAD) * TEXELS))]
  const wider = ([x0, y0, x1, y1], by) => [x0 - by, y0 - by, x1 + by, y1 + by]
  const each = ([x0, y0, x1, y1], act) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) act(y * FIELD.w + x, x, y) }
  const KERB = 1.6
  const measure = area => {
    const all = windowOf(area)
    each(all, at => { near[0][at] = near[1][at] = 9 })
    for (const [axis, x0, y0, x1, y1, r] of paved.values()) {
      const into = near[axis], own = windowOf([x0 - KERB, y0 - KERB, x1 + KERB, y1 + KERB])
      each([Math.max(all[0], own[0]), Math.max(all[1], own[1]), Math.min(all[2], own[2]), Math.min(all[3], own[3])], (at, x, y) => {
        const px = (x + 0.5) / TEXELS - PAD, py = (y + 0.5) / TEXELS - PAD, d = Math.hypot(px - Math.min(x1, Math.max(x0, px)), py - Math.min(y1, Math.max(y0, py))) - r
        if (d < into[at]) into[at] = d
      })
    }
    each(all, at => {
      // Where a level and an upright street meet, the kerb turns a round corner.
      const h = near[0][at], v = near[1][at], k = Math.max(0, 0.34 - Math.abs(h - v)) / 0.34
      field[at * 4 + 1] = byte((Math.min(h, v) - k * k * 0.085 + 0.7) / 2)
    })
    return all
  }
  // The banks: the tiles of water, blurred until their steps are gone. Outside the town the river runs on.
  let shore
  const flood = () => {
    const water = wood.slice()
    each([0, 0, FIELD.w, FIELD.h], (at, x, y) => {
      const t = tileAt(x / TEXELS - PAD, y / TEXELS - PAD)
      water[at] = t === TILE.water || t === TILE.bridge ? 1 : 0
    })
    shore = blur(water, FIELD.w, FIELD.h, 3, 3)
    const deep = blur(shore, FIELD.w, FIELD.h, 10, 2)
    for (let at = 0; at < water.length; at++) { field[at * 4] = byte(shore[at]); field[at * 4 + 2] = byte(deep[at]) }
  }

  // Trees wherever nothing else is, in clumps, thinning out into the country around the town.
  const grows = (x, y) => {
    thing = (y + PAD) * 1000 + x + PAD + 200000
    salt = 0
    part.tops.length = 0
    const inside = x >= 0 && y >= 0 && x < MAP.w && y < MAP.h
    if (inside && tileAt(x, y) !== TILE.grass) return
    const clump = lump(seed, x / 7, y / 7), away = inside ? 0 : Math.max(-x, -y, x - MAP.w, y - MAP.h)
    if (chance() > (inside ? 0.12 + clump * 0.75 : clump * 1.1 - 0.3 - away * 0.008)) return
    const tx = x + between(0.3, 0.7), ty = y + between(0.3, 0.7), at = Math.floor((ty + PAD) * TEXELS) * FIELD.w + Math.floor((tx + PAD) * TEXELS), open = !inside || [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dy]) => tileAt(x + dx, y + dy) === TILE.grass)
    const r = open ? between(0.34, 0.74) : between(0.24, 0.4)
    if (shore[at] <= 0.12 && Math.min(near[0][at], near[1][at]) >= r) tree(tx, ty, r)
  }
  const plots = ([x0, y0, x1, y1], act) => {
    for (let y = Math.max(WOODS.y, Math.floor(y0)); y < Math.min(WOODS.y + WOODS.h, y1); y++) for (let x = Math.max(WOODS.x, Math.floor(x0)); x < Math.min(WOODS.x + WOODS.w, x1); x++)
      act((y - WOODS.y) * WOODS.w + x - WOODS.x, x, y)
  }
  // Plants the tiles of `area` anew and says which trees are new there, and which are gone.
  const plant = area => {
    const come = [], gone = []
    part = empty()
    plots(area, (tile, x, y) => {
      const at = tile * SIZES.tops, old = woods.subarray(at, at + SIZES.tops)
      grows(x, y)
      if (part.tops.length ? part.tops.every((v, i) => Math.fround(v) === old[i]) : !old[2]) return
      if (old[2]) gone.push(...old)
      if (part.tops.length) { old.set(part.tops); come.push(tile) } else old.fill(0)
    })
    // The shade under them, which reaches further than the trees do.
    const under = windowOf(wider(area, 1))
    each(under, at => { wood[at] = 0 })
    plots(wider(area, 2), tile => {
      const [x, y, r] = woods.subarray(tile * SIZES.tops, tile * SIZES.tops + 3), cx = Math.floor((x + PAD) * TEXELS), cy = Math.floor((y + PAD) * TEXELS)
      if (r) each([Math.max(under[0], cx - 4), Math.max(under[1], cy - 4), Math.min(under[2], cx + 5), Math.min(under[3], cy + 5)], at => { wood[at] = Math.max(wood[at], r) })
    })
    const soft = 10, clip = by => [Math.max(0, under[0] - by), Math.max(0, under[1] - by), Math.min(FIELD.w, under[2] + by), Math.min(FIELD.h, under[3] + by)]
    const from = clip(soft * 2), to = clip(soft), w = from[2] - from[0], piece = new Float32Array(w * (from[3] - from[1]))
    for (let y = from[1]; y < from[3]; y++) piece.set(wood.subarray(y * FIELD.w + from[0], y * FIELD.w + from[2]), (y - from[1]) * w)
    const shade = blur(piece, w, from[3] - from[1], soft / 2, 2)
    each(to, (at, x, y) => { field[at * 4 + 3] = byte(shade[(y - from[1]) * w + x - from[0]]) })
    return { come, gone, window: to }
  }

  look()
  for (let n = 0; n < city.buildingCount; n++) raise(n)
  pave()
  const whole = [-PAD, -PAD, MAP.w + PAD, MAP.h + PAD]
  measure(whole)
  flood()
  plant(whole)

  return {
    field, entries, lots, fair,
    // How high the tallest thing stands.
    tallest() {
      let most = 1
      for (const { blocks } of [...lots, ...roads]) for (let i = 0; i < blocks.length; i += SIZES.blocks) most = Math.max(most, blocks[i + 5] + blocks[i + 6])
      return most
    },
    // Lays out building `n` again, or for the first time, and the ground around its lot.
    raise(n) {
      look()
      const was = lots[n]?.rect ?? null
      raise(n)
      const { come, gone, window } = plant(wider(was ?? lots[n].rect, 1))
      return { come, gone, windows: [window] }
    },
    // Lays out all the streets again, and the ground along those that are new.
    pave() {
      look()
      const areas = pave().map(([, x0, y0, x1, y1]) => wider([x0, y0, x1, y1], 2.2)), windows = areas.map(measure), planted = areas.map(plant)
      return { come: planted.flatMap(p => p.come), gone: planted.flatMap(p => p.gone), windows: [...windows, ...planted.map(p => p.window)] }
    },
    // Which way the river runs on every tile, as two bytes that point there. Beside the river it's the way of the water nearest by.
    stream() {
      look()
      const { w, h } = MAP, ways = new Float32Array(w * h * 2), far = new Int32Array(w * h).fill(-1), wet = at => tiles[at] === TILE.water || tiles[at] === TILE.bridge
      const around = (at, reach, act) => { const x = at % w, y = Math.floor(at / w); for (let j = Math.max(0, y - reach); j <= Math.min(h - 1, y + reach); j++) for (let i = Math.max(0, x - reach); i <= Math.min(w - 1, x + reach); i++) act(j * w + i, i - x, j - y) }
      const rim = [...Array.from({ length: w }, (_, x) => [x, (h - 1) * w + x]).flat(), ...Array.from({ length: h }, (_, y) => [y * w, y * w + w - 1]).flat()]
      const line = [rim.find(wet)].filter(at => at !== undefined)
      for (const at of line) far[at] = 0
      // How far down the river each tile of water is, from one of its ends.
      for (let next = 0; next < line.length; next++) around(line[next], 1, to => { if (far[to] < 0 && wet(to)) { far[to] = far[line[next]] + 1; line.push(to) } })
      for (const at of line) around(at, 3, (to, dx, dy) => { if (far[to] >= 0) { ways[at * 2] += dx * (far[to] - far[at]); ways[at * 2 + 1] += dy * (far[to] - far[at]) } })
      for (let ring = 0, edge = line; ring < 5; ring++) {
        const next = new Set()
        for (const at of edge) around(at, 1, to => { if (far[to] < 0) next.add(to) })
        for (const at of next) around(at, 1, to => { if (far[to] >= 0) { ways[at * 2] += ways[to * 2]; ways[at * 2 + 1] += ways[to * 2 + 1] } })
        edge = [...next]
        for (const at of edge) far[at] = 0
      }
      return Uint8Array.from(ways, (v, i) => { const long = Math.hypot(ways[i & ~1], ways[i | 1]); return 128 + (long ? v / long * 127 : 0) })
    },
    // The piece of bridge `s` that the river covers when it stands there, with `part` of its width under water, and its middle.
    drowned(s, part) {
      look()
      const a = streets[s * S.size + S.a], z = streets[s * S.size + S.b], [x0, y0] = spot(a), [x1, y1] = spot(z), level = ways.level(s), r = (halfWidth(s) + 0.12) * part
      // Its ends rise out of the water.
      const dry = Math.min(0.62, (x1 - x0 + y1 - y0) * 0.2)
      return { rect: level ? [x0 + dry, y0 - r, x1 - dry, y0 + r] : [x0 - r, y0 + dry, x0 + r, y1 - dry], mid: [(x0 + x1) / 2, (y0 + y1) / 2] }
    },
    tree: tile => woods.subarray(tile * SIZES.tops, (tile + 1) * SIZES.tops),
    // Everything of one sort in one list, but for the buildings and the trees in `apart`.
    all(sort, apart) {
      // Smoke waits for a new chimney to finish rising.
      const separate = RISING.has(sort) || sort === "chimneys"
      const parts = [...lots.filter((_, n) => !separate || !apart.lots.has(n)), ...roads].map(part => part[sort])
      let size = parts.reduce((sum, items) => sum + items.length, 0)
      if (sort === "tops") for (let at = 2; at < woods.length; at += SIZES.tops) if (woods[at]) size += SIZES.tops
      const list = new Float32Array(size)
      let end = 0
      for (const items of parts) { list.set(items, end); end += items.length }
      if (sort === "tops") for (let tile = 0, at = 0; at < woods.length; tile++, at += SIZES.tops) if (woods[at + 2] && !apart.trees.has(tile)) { list.set(woods.subarray(at, at + SIZES.tops), end); end += SIZES.tops }
      return end < size ? list.subarray(0, end) : list
    },
  }
}
// What of a building grows when it goes up. Its lot is there at once.
export const RISING = new Set(["blocks", "small", "tops"])

// Smooth random hills between 0 and 1.
function lump(seed, x, y) {
  const x0 = Math.floor(x), y0 = Math.floor(y), ease = t => t * t * (3 - 2 * t), u = ease(x - x0), v = ease(y - y0)
  const at = (i, j) => hash(seed, 9, (y0 + j + 500) * 4096 + x0 + i + 500) / 2 ** 32
  return (at(0, 0) * (1 - u) + at(1, 0) * u) * (1 - v) + (at(0, 1) * (1 - u) + at(1, 1) * u) * v
}

// Averages every value of a picture `w` by `h` with those up to `reach` away, `times` over, which comes close to a soft lens.
function blur(from, w, h, reach, times) {
  let a = from, b = new Float32Array(a.length)
  const pass = (count, length, step, stride) => {
    const part = 1 / (reach * 2 + 1), last = (length - 1) * step
    for (let line = 0; line < count; line++) {
      const start = line * stride, end = start + last
      let sum = a[start] * (reach + 1), ahead = start, behind = start - reach * step
      for (let i = 0; i < reach; i++) sum += a[start + i * step]
      ahead += reach * step
      for (let at = start; at <= end; at += step, ahead += step, behind += step) {
        // Beyond either end the last value goes on.
        sum += a[ahead < end ? ahead : end] - a[behind - step > start ? behind - step : start]
        b[at] = sum * part
      }
    }
    ;[a, b] = [b, a === from ? new Float32Array(a.length) : a]
  }
  for (let t = 0; t < times; t++) {
    pass(h, w, 1, w)
    pass(w, h, w, 1)
  }
  return a
}
