// The Blood city, as the page sees it: loads the module, owns its arrays and reads them in place.
// The order of each list below is the order of the fields in types.blood; all are 32 bits.
export const MAP = { w: 160, h: 100, unit: 256 }
export const TICKS_PER_DAY = 14400
export const TILE = { grass: 0, street: 1, bridge: 2, water: 3, lot: 4, park: 5 }
export const KIND = { home: 0, work: 1, park: 2, shop: 3, cafe: 4, school: 5, gone: 6 }
export const DO = { rest: 0, work: 1, learn: 2, shop: 3, eat: 4, play: 5, visit: 6 }

const fields = (...names) => Object.freeze({ ...Object.fromEntries(names.map((n, i) => [n, i])), size: names.length })
export const N = fields("x", "y", "north", "east", "south", "west")
export const S = fields("a", "b", "length", "open", "bridge", "load", "wet")
export const B = fields("x", "y", "w", "h", "kind", "height", "street", "along", "doorX", "doorY", "inside", "built", "takings")
export const P = fields("x", "y", "walking", "street", "along", "ahead", "place", "doing", "until", "home", "work", "shop", "cafe", "park",
  "friend", "age", "speed", "starts", "ends", "food", "energy", "joy", "supplies", "rng", "family", "balance", "riding", "oldFriend")
// What a person remembers, `MEMORIES` slots each, and what happens in the town. types.blood says what the numbers mean.
export const MEMORIES = 16
export const M = fields("tick", "what", "place", "other")
export const MEMORY = { none: 0, moved: 1, duty: 2, idle: 3, turnedOut: 4, cutOff: 5, stayed: 6, hosted: 7, homeAgain: 8, visit: 9, missed: 10, late: 11, tried: 12, hungry: 13, festival: 14, market: 15, friend: 16, retired: 17, birthday: 18 }
export const E = fields("kind", "place", "told", "starts", "ends", "state", "guests", "level")
export const EVENT = { none: 0, festival: 1, market: 2, flood: 3 }
export const STATE = { toCome: 0, now: 1, over: 2 }
const C = fields("nodes", "streets", "buildings")
const O = fields("reason", "number", "moved", "duties", "regulars")
const U = fields("cutOff", "waiting", "jobless", "hungry", "commute", "joy")
// Why a change can't be made, by the number the city gives for it. Nothing is wrong when it is 0.
export const REASON = { possible: 0, offMap: 1, onWater: 2, taken: 3, noRoom: 4, tooMany: 5, lastHome: 6, notARoad: 7, noPark: 8, notNow: 9 }
export const MAX = { nodes: 400, streets: 800, buildings: 2500, events: 32 }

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
  if ([N, S, B, P, C, O, U, { size: M.size * MEMORIES }, E].some((shape, i) => e.tc_size(i) !== shape.size * 4))
    throw new Error("city.js and city.wasm disagree about the shape of the city. Run bin/build again.")
  return e
}

// What a town is made of, for `save`. The route tables follow from the streets.
const PARTS = ["tiles", "nodes", "streets", "buildings", "people", "memories", "events", "counts"]

export class City {
  #held = []

  // A new town for `code` with `count` people, at midnight.
  constructor(exports, code, count) {
    this.e = exports
    this.code = code
    this.count = count
    this.tick = 0
    this.walking = 0
    // Every change made to the town so far and the tick it was made at, for the link.
    this.changes = []
    this.times = []
    const seed = this.seed = seedOf(code)
    this.at = {
      tiles: this.#reserve(MAP.w * MAP.h),
      nodes: this.#reserve(MAX.nodes * N.size * 4),
      streets: this.#reserve(MAX.streets * S.size * 4),
      buildings: this.#reserve(MAX.buildings * B.size * 4),
      people: this.#reserve(count * P.size * 4),
      memories: this.#reserve(count * MEMORIES * M.size * 4),
      events: this.#reserve(MAX.events * E.size * 4),
    }
    const counts = this.#reserve(C.size * 4), { at } = this
    exports.tc_generate(seed, at.tiles, MAP.w * MAP.h, at.nodes, MAX.nodes, at.streets, MAX.streets, at.buildings, MAX.buildings, counts, 1)
    ;[this.nodeCount, this.streetCount, this.buildingCount] = new Uint32Array(exports.memory.buffer, counts, C.size)
    at.counts = counts
    at.answer = this.#reserve(Math.max(B.size, O.size, U.size) * 4)
    // As large as they can get, since new roads bring new crossings.
    at.next = this.#reserve(MAX.nodes ** 2)
    at.dist = this.#reserve(MAX.nodes ** 2 * 2)
    this.findRoutes()
    exports.tc_populate(seed, at.buildings, this.buildingCount, at.people, count)
  }
  #reserve(bytes) {
    const at = this.e.blood_alloc(bytes, 16) >>> 0
    if (!at) {
      this.free()
      throw new Error("Not enough memory for this many people.")
    }
    new Uint8Array(this.e.memory.buffer, at, bytes).fill(0)
    this.#held.push([at, bytes])
    return at
  }
  free() {
    for (const [at, bytes] of this.#held.splice(0)) this.e.blood_free(at, bytes)
  }
  get pairs() { return this.nodeCount ** 2 }
  // Works the ways out again: needed after any change to the streets.
  findRoutes() {
    this.e.tc_routes(this.at.nodes, this.nodeCount, this.at.streets, this.streetCount, this.at.next, this.pairs, this.at.dist, this.pairs)
  }
  run(ticks) {
    if (ticks < 1) return
    const { at } = this
    this.walking = this.e.tc_run(at.people, this.count, at.memories, this.count * MEMORIES, at.events, MAX.events, at.tiles, MAP.w * MAP.h, at.nodes, this.nodeCount, at.streets, this.streetCount,
      at.buildings, this.buildingCount, at.next, this.pairs, at.dist, this.pairs, this.seed, this.tick, ticks)
    this.tick += ticks
  }
  #answer(shape) {
    const words = new Int32Array(this.e.memory.buffer, this.at.answer, shape.size)
    return Object.fromEntries(Object.entries(shape).filter(([name]) => name !== "size").map(([name, i]) => [name, words[i]]))
  }
  // Notes a change that was made, and gives back what it did.
  #done(...change) {
    const outcome = this.#answer(O)
    if (outcome.reason === REASON.possible) this.#note(change)
    return outcome
  }
  #note(change) {
    this.changes.push(change)
    this.times.push(this.tick)
  }

  // Where a building of `kind` would stand around tile `x`, `y`: why it can't, and otherwise its lot in tiles and its door in units.
  findLot(x, y, kind) {
    const { at } = this, reason = this.e.tc_find_lot(at.tiles, MAP.w * MAP.h, at.nodes, this.nodeCount, at.streets, this.streetCount, x, y, kind, at.answer, 1)
    return { ...this.#answer(B), reason }
  }
  // Each of these changes the town and says what it did, as `Outcome` in types.blood.
  build(x, y, kind) {
    const { at } = this
    this.e.tc_build(at.tiles, MAP.w * MAP.h, at.nodes, this.nodeCount, at.streets, this.streetCount, at.buildings, MAX.buildings, this.buildingCount, at.people, this.count,
      at.memories, this.count * MEMORIES, at.dist, this.pairs, x, y, kind, this.tick, at.answer, 1)
    const outcome = this.#done("build", x, y, kind)
    if (outcome.reason === REASON.possible) this.buildingCount++
    return outcome
  }
  clear(building) {
    const { at } = this
    this.e.tc_clear(at.tiles, MAP.w * MAP.h, at.nodes, this.nodeCount, at.streets, this.streetCount, at.buildings, this.buildingCount, at.people, this.count,
      at.memories, this.count * MEMORIES, at.events, MAX.events, at.dist, this.pairs, building, this.tick, at.answer, 1)
    return this.#done("clear", building)
  }
  setOpen(street, open) {
    this.e.tc_set_open(this.at.streets, this.streetCount, this.at.people, this.count, street, open ? 1 : 0)
    this.findRoutes()
    this.#note([open ? "open" : "close", street])
  }
  // Why no road can run from tile `x0`, `y0` to `x1`, `y1`, or `REASON.possible`.
  planRoad(x0, y0, x1, y1) {
    return this.e.tc_plan_road(this.at.tiles, MAP.w * MAP.h, this.at.nodes, this.nodeCount, this.at.streets, this.streetCount, x0, y0, x1, y1)
  }
  buildRoad(x0, y0, x1, y1) {
    const { at } = this
    this.e.tc_build_road(at.tiles, MAP.w * MAP.h, at.nodes, MAX.nodes, at.streets, MAX.streets, at.buildings, this.buildingCount, at.people, this.count, at.counts, 1, x0, y0, x1, y1, at.answer, 1)
    const outcome = this.#done("road", x0, y0, x1, y1)
    if (outcome.reason !== REASON.possible) return outcome
    ;[this.nodeCount, this.streetCount] = new Uint32Array(this.e.memory.buffer, at.counts, 2)
    this.findRoutes()
    return outcome
  }
  busPosition(street, reverse, tick) {
    return this.e.tc_bus_position(this.at.streets, this.streetCount, street, Number(reverse), tick)
  }
  pace(street, person) {
    return this.e.tc_pace(this.at.streets, this.streetCount, street, this.at.people, this.count, person)
  }
  canCallEvent(kind, place = -1) {
    return this.e.tc_can_call_event(this.at.events, MAX.events, this.at.buildings, this.buildingCount, kind, place, this.tick)
  }
  eventStart(kind) { return this.e.tc_event_start(kind, this.tick) }
  // Calls for an event of `kind`, in the park `place` when it needs one. Gives back why it can't be, or `REASON.possible`.
  callEvent(kind, place = -1) {
    const reason = this.e.tc_call_event(this.at.events, MAX.events, this.at.buildings, this.buildingCount, kind, place, this.tick)
    if (reason === REASON.possible) this.#note(["event", kind, place])
    return reason
  }
  get snapshotBytes() {
    const sizes = new Map(this.#held)
    return PARTS.reduce((n, name) => n + sizes.get(this.at[name]), 0)
  }
  // The whole town as it is at this moment, to come back to with `restore`.
  save() {
    const { tick, walking, nodeCount, streetCount, buildingCount, changes } = this, sizes = new Map(this.#held)
    return { is: { tick, walking, nodeCount, streetCount, buildingCount }, changes: changes.length, parts: PARTS.map(name => new Uint8Array(this.e.memory.buffer, this.at[name], sizes.get(this.at[name])).slice()) }
  }
  restore({ is, changes, parts }, plan) {
    Object.assign(this, is)
    // Undo has the original history to shorten. A new town needs it from the saved link.
    if (plan) {
      this.changes = plan.map(entry => entry.change)
      this.times = plan.map(entry => entry.time)
    } else this.changes.length = this.times.length = changes
    PARTS.forEach((name, i) => new Uint8Array(this.e.memory.buffer).set(parts[i], this.at[name]))
    this.findRoutes()
  }
  // How the town is doing now, as `Pulse` in types.blood.
  pulse() {
    const { at } = this
    this.e.tc_pulse(at.people, this.count, at.nodes, this.nodeCount, at.streets, this.streetCount, at.buildings, this.buildingCount, at.dist, this.pairs, this.tick, at.answer, 1)
    return this.#answer(U)
  }

  // Views of the arrays, to read. They are made each time: growing the memory detaches old ones.
  #view(at, count) { return new Int32Array(this.e.memory.buffer, at, count) }
  get tiles() { return new Uint8Array(this.e.memory.buffer, this.at.tiles, MAP.w * MAP.h) }
  get nodes() { return this.#view(this.at.nodes, this.nodeCount * N.size) }
  get streets() { return this.#view(this.at.streets, this.streetCount * S.size) }
  get buildings() { return this.#view(this.at.buildings, this.buildingCount * B.size) }
  get people() { return this.#view(this.at.people, this.count * P.size) }
  get memories() { return this.#view(this.at.memories, this.count * MEMORIES * M.size) }
  get events() { return this.#view(this.at.events, MAX.events * E.size) }
  // The route tables, by node to node: the way to leave and how many tiles it is. See routes.blood.
  get next() { return new Uint8Array(this.e.memory.buffer, this.at.next, this.pairs) }
  get dist() { return new Uint16Array(this.e.memory.buffer, this.at.dist, this.pairs) }
  get checksum() { return this.e.tc_checksum(this.at.people, this.count) >>> 0 }
}
