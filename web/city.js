// The Blood city, as the page sees it: loads the module, owns its arrays and reads them in place.
// The order of each list below is the order of the fields in types.blood; all are 32 bits.
export const MAP = { w: 160, h: 100, unit: 256 }
export const TICKS_PER_DAY = 14400
export const TILE = { grass: 0, street: 1, bridge: 2, water: 3, lot: 4, park: 5 }
export const KIND = { home: 0, work: 1, park: 2, shop: 3, cafe: 4, school: 5 }
export const DO = { rest: 0, work: 1, learn: 2, shop: 3, eat: 4, play: 5, visit: 6 }

const fields = (...names) => Object.freeze({ ...Object.fromEntries(names.map((n, i) => [n, i])), size: names.length })
export const N = fields("x", "y", "north", "east", "south", "west")
export const S = fields("a", "b", "length", "open", "bridge", "load")
export const B = fields("x", "y", "w", "h", "kind", "height", "street", "along", "doorX", "doorY", "inside")
export const P = fields("x", "y", "walking", "street", "along", "ahead", "place", "doing", "until", "home", "work", "shop", "cafe", "park",
  "friend", "age", "speed", "starts", "ends", "food", "energy", "joy", "supplies", "rng")
const C = fields("nodes", "streets", "buildings")
const MAX = { nodes: 400, streets: 800, buildings: 2500 }

// A city code is any text; its hash (FNV-1a) is the seed.
export function seedOf(code) {
  let h = 0x811c9dc5
  for (const byte of new TextEncoder().encode(code)) h = Math.imul(h ^ byte, 0x01000193)
  return h >>> 0
}

export async function load(bytes) {
  const { instance } = await WebAssembly.instantiate(bytes, {})
  const e = instance.exports
  e.__wasm_call_ctors?.()
  if ([N, S, B, P, C].some((shape, i) => e.tc_size(i) !== shape.size * 4))
    throw new Error("city.js and city.wasm disagree about the shape of the city. Run bin/build again.")
  return e
}

export class City {
  #held = []

  // A new town for `code` with `count` people, at midnight.
  constructor(exports, code, count) {
    this.e = exports
    this.code = code
    this.count = count
    this.tick = 0
    this.walking = 0
    const seed = seedOf(code)
    this.at = {
      tiles: this.#reserve(MAP.w * MAP.h),
      nodes: this.#reserve(MAX.nodes * N.size * 4),
      streets: this.#reserve(MAX.streets * S.size * 4),
      buildings: this.#reserve(MAX.buildings * B.size * 4),
      people: this.#reserve(count * P.size * 4),
    }
    const counts = this.#reserve(C.size * 4), { at } = this
    exports.tc_generate(seed, at.tiles, MAP.w * MAP.h, at.nodes, MAX.nodes, at.streets, MAX.streets, at.buildings, MAX.buildings, counts, 1)
    ;[this.nodeCount, this.streetCount, this.buildingCount] = new Uint32Array(exports.memory.buffer, counts, C.size)
    this.pairs = this.nodeCount ** 2
    at.next = this.#reserve(this.pairs)
    at.dist = this.#reserve(this.pairs * 2)
    this.findRoutes()
    exports.tc_populate(seed, at.buildings, this.buildingCount, at.people, count)
  }
  #reserve(bytes) {
    const at = this.e.blood_alloc(bytes, 16) >>> 0
    if (!at) throw new Error("Not enough memory for this many people.")
    new Uint8Array(this.e.memory.buffer, at, bytes).fill(0)
    this.#held.push([at, bytes])
    return at
  }
  free() {
    for (const [at, bytes] of this.#held.splice(0)) this.e.blood_free(at, bytes)
  }
  // Works the ways out again: needed after opening or closing a street.
  findRoutes() {
    this.e.tc_routes(this.at.nodes, this.nodeCount, this.at.streets, this.streetCount, this.at.next, this.pairs, this.at.dist, this.pairs)
  }
  run(ticks) {
    if (ticks < 1) return
    const { at } = this
    this.walking = this.e.tc_run(at.people, this.count, at.nodes, this.nodeCount, at.streets, this.streetCount, at.buildings, this.buildingCount,
      at.next, this.pairs, at.dist, this.pairs, this.tick, ticks)
    this.tick += ticks
  }
  // Views of the arrays, to read. They are made each time: growing the memory detaches old ones.
  #view(at, count) { return new Int32Array(this.e.memory.buffer, at, count) }
  get tiles() { return new Uint8Array(this.e.memory.buffer, this.at.tiles, MAP.w * MAP.h) }
  get nodes() { return this.#view(this.at.nodes, this.nodeCount * N.size) }
  get streets() { return this.#view(this.at.streets, this.streetCount * S.size) }
  get buildings() { return this.#view(this.at.buildings, this.buildingCount * B.size) }
  get people() { return this.#view(this.at.people, this.count * P.size) }
  // The route tables, by node to node: the way to leave and how many tiles it is. See routes.blood.
  get next() { return new Uint8Array(this.e.memory.buffer, this.at.next, this.pairs) }
  get dist() { return new Uint16Array(this.e.memory.buffer, this.at.dist, this.pairs) }
  get checksum() { return this.e.tc_checksum(this.at.people, this.count) >>> 0 }
}
