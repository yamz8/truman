// Turns a city's arrays into the things to draw: flat patches, solid blocks, round tops (trees and
// parasols), lights, and a picture of how near every spot is to the water and the streets.
// All of it is made once for a town and measured in tiles.
import { B, KIND, MAP, N, S, TILE } from "./city.js"
import { hash } from "./words.js"

export const PAD = 24, TEXELS = 6
export const FIELD = { w: (MAP.w + PAD * 2) * TEXELS, h: (MAP.h + PAD * 2) * TEXELS }
// The names of streets are lettered this many pixels high and wide, for a road this many tiles wide.
export const NAME = { wide: 512, high: 32, tiles: 0.5 }
const FLOOR = 0.34, LAMP_EVERY = 3.4
// How a patch, a block's roof and a round top are filled in. shaders.js knows them by the same numbers.
const PATCH = { plain: 0, paving: 1, zebra: 2, court: 4, pond: 5, flowers: 6, lawn: 7, name: 10 }
const ROOF = { plain: 0, tiles: 1, flat: 2, planks: 3, stripes: 4, hedge: 5 }
const TOP = { leafy: 0, pine: 1, parasol: 2 }

const HOMES = [0xd8674a, 0xc7523f, 0xe58a5c, 0xb9484a, 0xe0a067, 0xd4735e, 0xcf6248, 0x7f6a8f]
const FLATS = [0xc77a63, 0xd49a7a, 0xb86a5e, 0xcfa48c]
const WORKS = [0x8c9fc6, 0xa9b5d6, 0x7388b8, 0xc2c9de, 0x9aa6bd, 0x6f7fa8]
const SHOPS = [0xf0b13c, 0xf5c456, 0xe79f2d]
const CAFES = [0xee7e96, 0xf397a5, 0xe26a86]
const SCHOOLS = [0x8a6cc2, 0x9a7dd0]
const LEAVES = [0x5f9a63, 0x6fa866, 0x4f8a5e, 0x82b36a, 0x5a9a78, 0x74a95a]
const GARDENS = [0xb5cf8f, 0xaac988, 0xbfd39a, 0xb0cc94, 0xc4d6a0]

// `lettered[n]` is how wide the name of street `n` came out, in pixels.
export function layOut(city, seed, words, lettered) {
  const patches = [], blocks = [], small = [], tops = [], glows = [], bulbs = [], entries = new Float32Array(city.buildingCount * 2)
  const { buildings: b, streets, nodes, tiles } = city, { ways } = words
  let salt = 0, thing = 0
  const chance = () => hash(seed, 200 + salt++, thing) / 2 ** 32
  const between = (low, high) => low + chance() * (high - low), one = from => from[Math.floor(chance() * from.length)]
  const tileAt = (x, y) => tiles[Math.min(MAP.h - 1, Math.max(0, Math.floor(y))) * MAP.w + Math.min(MAP.w - 1, Math.max(0, Math.floor(x)))]

  const patch = (r, color, { round = 0, fill = PATCH.plain, color2 = color } = {}) => patches.push(...r, color, round, fill, color2)
  const block = (r, low, high, roof, wall, { rise = 0, ridge = 0, fill = ROOF.plain, glass = 0, owner = -1 } = {}, into = blocks) =>
    into.push(...r, low, high, rise, ridge, roof, wall, fill + glass * 8, owner)
  const top = (x, y, r, high, color, kind = TOP.leafy) => tops.push(x, y, r, high, color, kind, chance(), 0)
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
    }
    if (tiny) return
    for (const u of [0.09, wide - 0.09]) if (chance() < 0.6) block(box(u - 0.06, 0.15, u + 0.06, deep - 0.12), 0, 0.14, 0x5f9561, 0x4d8052, { fill: ROOF.hedge }, small)
    if (chance() < 0.7) block(box(0.12, deep - 0.18, wide - 0.12, deep - 0.06), 0, 0.14, 0x5f9561, 0x4d8052, { fill: ROOF.hedge }, small)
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
    const { wide, deep, box, at, door } = l, big = Math.min(wide, deep) >= 4, path = 0xeadfc2, u = big ? wide / 2 : door
    patch(box(0.03, 0.03, wide - 0.03, deep - 0.03), 0x8fbf78, { round: 0.35, fill: PATCH.lawn })
    enter(n, l, 0.4)
    patch(box(door - 0.17, -0.1, door + 0.17, deep / 2), path, { round: 0.1 })
    patch(box(0.5, deep / 2 - 0.16, wide - 0.5, deep / 2 + 0.16), path, { round: 0.16 })
    if (big) {
      const ring = Math.min(1, wide * 0.16)
      patch(box(u - ring - 0.32, deep / 2 - ring - 0.32, u + ring + 0.32, deep / 2 + ring + 0.32), path, { round: 9 })
      patch(box(u - ring, deep / 2 - ring, u + ring, deep / 2 + ring), 0x57aeb6, { round: 9, fill: PATCH.pond, color2: 0xf4ecda })
      for (const [cu, cv] of [[0.24, 0.25], [0.76, 0.25], [0.24, 0.76], [0.76, 0.76]]) if (chance() < 0.7)
        patch(box(cu * wide - 0.55, cv * deep - 0.3, cu * wide + 0.55, cv * deep + 0.3), 0x7eb06c, { round: 0.3, fill: PATCH.flowers, color2: one([0xf2708a, 0xfbd45c, 0xf5f1ea, 0xc58ae0]) })
    }
    for (let k = 0; k < wide * deep * 0.55; k++) {
      const tu = between(0.4, wide - 0.4), tv = between(0.45, deep - 0.4), r = between(0.32, 0.62)
      const clear = Math.abs(tv - deep / 2) > r + 0.2 && Math.abs(tu - door) > r + 0.25 && (!big || Math.hypot(tu - u, tv - deep / 2) > Math.min(1, wide * 0.16) + r + 0.35)
      if (clear) tree(...at(tu, tv), r)
    }
    for (const bu of [0.28, 0.72]) block(box(bu * wide - 0.2, deep / 2 + 0.2, bu * wide + 0.2, deep / 2 + 0.3), 0, 0.1, 0xb07a4f, 0x8a5c3a, {}, small)
  }

  const build = { [KIND.home]: home, [KIND.work]: work, [KIND.park]: park, [KIND.shop]: shop, [KIND.cafe]: cafe, [KIND.school]: school }
  const glow = { [KIND.home]: 0xffb867, [KIND.work]: 0xcfe0ff, [KIND.shop]: 0xffd27a, [KIND.cafe]: 0xff9a7c, [KIND.school]: 0xffe2a8 }
  for (let n = 0, i = 0; n < city.buildingCount; n++, i += B.size) {
    thing = n
    salt = 0
    const l = lot(i), kind = b[i + B.kind]
    ;(build[kind] ?? home)(n, l, Math.max(1, b[i + B.height]))
    if (glow[kind]) glows.push(...l.box(0.3, 0.3, l.wide - 0.3, l.deep - 0.3), 1.15, glow[kind], n, 0)
  }

  // Streets: how far every spot is from the nearest, then what is painted on them and the lamps along them.
  const near = [new Float32Array(FIELD.w * FIELD.h).fill(9), new Float32Array(FIELD.w * FIELD.h).fill(9)], half = new Float32Array(city.streetCount)
  const spot = n => [nodes[n * N.size + N.x] / MAP.unit, nodes[n * N.size + N.y] / MAP.unit]
  const arms = n => [N.north, N.east, N.south, N.west].filter(way => nodes[n * N.size + way] >= 0).length
  const mark = (into, x0, y0, x1, y1, r) => {
    const tx = v => (v + PAD) * TEXELS
    for (let y = Math.max(0, Math.floor(tx(y0 - 1.6))); y < Math.min(FIELD.h, tx(y1 + 1.6)); y++) for (let x = Math.max(0, Math.floor(tx(x0 - 1.6))); x < Math.min(FIELD.w, tx(x1 + 1.6)); x++) {
      const px = (x + 0.5) / TEXELS - PAD, py = (y + 0.5) / TEXELS - PAD
      const d = Math.hypot(px - Math.min(x1, Math.max(x0, px)), py - Math.min(y1, Math.max(y0, py))) - r, at = y * FIELD.w + x
      if (d < into[at]) into[at] = d
    }
  }
  for (let s = 0; s < city.streetCount; s++) {
    thing = s + 100000
    salt = 0
    // The longest streets are the widest.
    const level = ways.level(s), wide = half[s] = ways.long[ways.of[s]] > (level ? MAP.w : MAP.h) * 0.55 ? 0.5 : 0.41
    const a = streets[s * S.size + S.a], z = streets[s * S.size + S.b], [x0, y0] = spot(a), [x1, y1] = spot(z), long = x1 - x0 + y1 - y0
    mark(near[level ? 0 : 1], x0, y0, x1, y1, wide)
    for (const end of [a, z]) if (arms(end) === 1) {
      // A road that ends at the edge of the map goes on into the country. Any other end has room to turn.
      const [x, y] = spot(end), out = end === a ? -PAD - 2 : PAD + 2, edge = level ? end === a ? x : MAP.w - x : end === a ? y : MAP.h - y
      if (edge < 2) mark(near[level ? 0 : 1], Math.min(x, x + (level ? out : 0)), Math.min(y, y + (level ? 0 : out)), Math.max(x, x + (level ? out : 0)), Math.max(y, y + (level ? 0 : out)), wide)
      else mark(near[level ? 0 : 1], x, y, x, y, wide + 0.16)
    }
    const across = (t0, t1, r) => level ? [x0 + t0, y0 - r, x0 + t1, y0 + r] : [x0 - r, y0 + t0, x0 + r, y0 + t1], road = wide - 0.17
        if (arms(a) > 2 && long > 2) patch(across(0.58, 0.82, road), 0xf4ede2, { fill: PATCH.zebra })
    if (arms(z) > 2 && long > 2) patch(across(long - 0.82, long - 0.58, road), 0xf4ede2, { fill: PATCH.zebra })
    // The name goes on every piece long enough to hold it between the crossings.
    const street = ways.of[s], reach = lettered[street] / NAME.high * NAME.tiles / 2
    if (long > reach * 2 + 2.6) patch(across(long / 2 - reach, long / 2 + reach, NAME.tiles / 2), 0xfffaf0, { round: street + Math.min(0.998, lettered[street] / NAME.wide), fill: PATCH.name })
    const lamps = Math.max(1, Math.round(long / LAMP_EVERY))
    for (let k = 0; k < lamps; k++) {
      const t = (k + 0.5) * long / lamps, r = (k % 2 ? 1 : -1) * (wide - 0.03), x = level ? x0 + t : x0 + r, y = level ? y0 + r : y0 + t
      bulbs.push(x, y, 0.055, 0.62, 0xffd9a0, 0, 0, 0)
      glows.push(x, y, x, y, 1.9, 0xffa95a, -1, 0)
    }
    // A bridge covers the tiles over water and reaches a little over both banks.
    let first = Infinity, last = -1
    for (let t = 0; t <= long; t++) if (tileAt(level ? x0 + t : x0, level ? y0 : y0 + t) === TILE.bridge) { first = Math.min(first, t); last = t }
    if (last < 0) continue
    const from = Math.max(0, first - 0.95), to = Math.min(long, last + 0.95), r = wide + 0.05
    block(across(from, to, r), 0, 0.1, 0xc99a6b, 0x8f6644, { fill: ROOF.planks, ridge: level ? 0 : 1 })
    for (const side of [-1, 1]) {
      const rail = (t0, t1, thick, high, color) => { const [ax, ay, bx, by] = across(t0, t1, 0); block(level ? [ax, y0 + side * r - thick, bx, y0 + side * r + thick] : [x0 + side * r - thick, ay, x0 + side * r + thick, by], 0, high, color, 0x9b5a45) }
      rail(from, to, 0.055, 0.34, 0xf3e2c6)
      const posts = Math.max(2, Math.round((to - from) / 1.9) + 1)
      for (let k = 0; k < posts; k++) { const t = from + (to - from) * k / (posts - 1); rail(t - 0.12, t + 0.12, 0.13, 0.46, 0xe07a54) }
    }
  }

  // The banks: the tiles of water, blurred until their steps are gone. Outside the town the river runs on.
  const water = new Float32Array(FIELD.w * FIELD.h), wood = new Float32Array(FIELD.w * FIELD.h)
  for (let y = 0, at = 0; y < FIELD.h; y++) for (let x = 0; x < FIELD.w; x++, at++) {
    const t = tileAt(x / TEXELS - PAD, y / TEXELS - PAD)
    water[at] = t === TILE.water || t === TILE.bridge ? 1 : 0
  }
  const shore = blur(water, 3, 3), deep = blur(shore, 10, 2)

  // Trees wherever nothing else is, in clumps, thinning out into the country around the town.
  for (let y = -PAD + 1; y < MAP.h + PAD - 1; y++) for (let x = -PAD + 1; x < MAP.w + PAD - 1; x++) {
    thing = (y + PAD) * 1000 + x + PAD + 200000
    salt = 0
    const inside = x >= 0 && y >= 0 && x < MAP.w && y < MAP.h
    if (inside && tileAt(x, y) !== TILE.grass) continue
    const clump = lump(seed, x / 7, y / 7), away = inside ? 0 : Math.max(-x, -y, x - MAP.w, y - MAP.h)
    if (chance() > (inside ? 0.12 + clump * 0.75 : clump * 1.1 - 0.3 - away * 0.008)) continue
    const tx = x + between(0.3, 0.7), ty = y + between(0.3, 0.7), at = Math.floor((ty + PAD) * TEXELS) * FIELD.w + Math.floor((tx + PAD) * TEXELS), open = !inside || [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dy]) => tileAt(x + dx, y + dy) === TILE.grass)
    const r = open ? between(0.34, 0.74) : between(0.24, 0.4)
    if (shore[at] > 0.12 || Math.min(near[0][at], near[1][at]) < r) continue
    tree(tx, ty, r)
    for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) if (wood[at + j * FIELD.w + i] !== undefined) wood[at + j * FIELD.w + i] = Math.max(wood[at + j * FIELD.w + i], r)
  }
  const shade = blur(wood, 5, 2), field = new Uint8Array(FIELD.w * FIELD.h * 4), byte = v => Math.min(255, Math.max(0, Math.round(v * 255)))
  for (let at = 0; at < water.length; at++) {
    // Where a level and an upright street meet, the kerb turns a round corner.
    const h = near[0][at], v = near[1][at], k = Math.max(0, 0.34 - Math.abs(h - v)) / 0.34
    field[at * 4] = byte(shore[at])
    field[at * 4 + 1] = byte((Math.min(h, v) - k * k * 0.085 + 0.7) / 2)
    field[at * 4 + 2] = byte(deep[at])
    field[at * 4 + 3] = byte(shade[at])
  }
  const floats = Object.fromEntries(Object.entries({ patches, blocks, small, tops, glows, bulbs }).map(([name, items]) => [name, new Float32Array(items)]))
  let tallest = 1
  for (let i = 0; i < blocks.length; i += 12) tallest = Math.max(tallest, blocks[i + 5] + blocks[i + 6])
  return { ...floats, field, entries, tallest }
}

// Smooth random hills between 0 and 1.
function lump(seed, x, y) {
  const x0 = Math.floor(x), y0 = Math.floor(y), ease = t => t * t * (3 - 2 * t), u = ease(x - x0), v = ease(y - y0)
  const at = (i, j) => hash(seed, 9, (y0 + j + 500) * 4096 + x0 + i + 500) / 2 ** 32
  return (at(0, 0) * (1 - u) + at(1, 0) * u) * (1 - v) + (at(0, 1) * (1 - u) + at(1, 1) * u) * v
}

// Averages every value with those up to `reach` away, `times` over, which comes close to a soft lens.
function blur(from, reach, times) {
  const { w, h } = FIELD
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
