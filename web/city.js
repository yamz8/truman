// The Blood city, as the page sees it: loads the module, owns its arrays and reads them in place.
export const TICKS_PER_DAY = 14400
export const MAP = { w: 161, h: 101, block: 10, unit: 256 }
export const KIND = { home: 0, work: 1, park: 2 }
const MAX_BUILDINGS = 2000
// Order of the 32-bit fields of tinycity.Building and tinycity.Person.
export const B = { x: 0, y: 1, w: 2, h: 3, kind: 4, height: 5, doorX: 6, doorY: 7, size: 8 }
export const P = { x: 0, y: 1, home: 2, work: 3, state: 4, size: 10 }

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
  if (e.tc_building_size() !== B.size * 4 || e.tc_person_size() !== P.size * 4)
    throw new Error("city.js and city.wasm disagree about the size of a building or a person. Run bin/build again.")
  return e
}

export class City {
  constructor(exports, code, count) {
    this.e = exports
    this.code = code
    this.count = count
    this.tick = 390 * 10
    this.walking = 0
    const seed = seedOf(code)
    this.buildingsAt = this.reserve(MAX_BUILDINGS * B.size * 4)
    this.peopleAt = this.reserve(count * P.size * 4)
    this.buildingCount = exports.tc_generate(seed, this.buildingsAt, MAX_BUILDINGS)
    exports.tc_populate(seed, this.buildingsAt, this.buildingCount, this.peopleAt, count)
  }
  reserve(bytes) {
    const at = this.e.blood_alloc(bytes, 16) >>> 0
    if (!at) throw new Error("Not enough memory for this many people.")
    new Uint8Array(this.e.memory.buffer, at, bytes).fill(0)
    return at
  }
  free() {
    this.e.blood_free(this.buildingsAt, MAX_BUILDINGS * B.size * 4)
    this.e.blood_free(this.peopleAt, this.count * P.size * 4)
  }
  run(ticks) {
    if (ticks < 1) return
    this.walking = this.e.tc_run(this.peopleAt, this.count, this.buildingsAt, this.buildingCount, this.tick % TICKS_PER_DAY, ticks)
    this.tick += ticks
  }
  // Views are made each time: growing the memory detaches old ones.
  get buildings() { return new Int32Array(this.e.memory.buffer, this.buildingsAt, this.buildingCount * B.size) }
  get people() { return new Int32Array(this.e.memory.buffer, this.peopleAt, this.count * P.size) }
  get checksum() { return this.e.tc_checksum(this.peopleAt, this.count) >>> 0 }
}
