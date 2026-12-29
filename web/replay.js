// A link describes one history. Every change happens at its own tick, even when loading takes many frames.
import { MAX, TICKS_PER_DAY } from "./city.js"
import { FULL, MAX_CHANGES, pack, unpack } from "./changes.js"

// Blood uses signed 32-bit ticks, with room needed for schedules beyond the present day.
const LAST = 2 ** 30, VERSION = "1"
const SETTINGS = new Set(["v", "code", "people", "changes", "skip", "speed", "person", "building", "tab", "stats", "edition"])

export function readLink(hash) {
  try { decodeURIComponent(hash) } catch { throw new Error("This link contains invalid text.") }
  const params = new URLSearchParams(hash.replace(/^#/, ""))
  // Links from the first release have no version and use the same change alphabet.
  if (params.has("v") && params.get("v") !== VERSION) throw new Error("This link is for another version of Truman.")
  const keys = new Set()
  for (const key of params.keys()) {
    if (!SETTINGS.has(key)) throw new Error("This link has an unknown setting.")
    if (keys.has(key)) throw new Error("This link has more than one value for the same setting.")
    keys.add(key)
  }
  const number = (key, fallback, low, high) => {
    const value = params.get(key)
    if (value === null) return fallback
    if (!/^\d+$/.test(value) || Number(value) < low || Number(value) > high) throw new Error(`Invalid ${key} in this link.`)
    return Number(value)
  }
  const code = params.get("code")?.trim() || "truman", people = number("people", 1000, 1, 200000)
  if (code.length > 24 || /[\r\n]/.test(code)) throw new Error("The city code must fit on one line of 24 characters.")
  const plan = unpack(params.get("changes") ?? ""), last = plan.at(-1)?.time ?? 0
  const skip = number("skip", Math.max(3900, last), 0, LAST), speed = number("speed", 1, 0, 16)
  if (last > LAST || skip < last) throw new Error("A change in this link falls outside its replay.")
  if (![0, 1, 4, 16].includes(speed)) throw new Error("Invalid speed in this link.")
  const person = number("person", null, 0, people - 1), building = number("building", null, 0, MAX.buildings - 1)
  const tab = params.get("tab") ?? "now", stats = number("stats", 0, 0, 1) === 1
  if (person !== null && building !== null || tab !== "now" && (tab !== "diary" || person === null)) throw new Error("Invalid selection in this link.")
  const edition = number("edition", null, 1, Math.floor((skip - 3600) / TICKS_PER_DAY))
  return { code, people, skip, plan, speed, person, building, tab, stats, edition }
}

export function writeLink(city, picked, speed = 1, stats = false, edition = null) {
  if (city.tick > LAST) throw new Error("This town is too old to share in a link.")
  const params = new URLSearchParams({ v: VERSION, code: city.code, people: city.count, skip: city.tick })
  if (city.changes.length) params.set("changes", pack(city))
  if (speed !== 1) params.set("speed", speed)
  if (stats) params.set("stats", 1)
  if (picked) {
    params.set(picked.sort, picked.number)
    if (picked.sort === "person" && picked.tab === "diary") params.set("tab", picked.tab)
  }
  if (edition != null) params.set("edition", edition)
  return `#${params}`
}

// Undoing an edit or interrupting a long replay can leave fewer snapshots than a fresh replay would make.
export const missingUndo = ({ city, history, most }) => history.length !== Math.min(city.changes.length, most)

// A named save always has a complete link on disk. Keep one exact copy in this tab for quick
// return visits. Count the arrays held by undo too, since they otherwise disappear on changing towns.
export class RecentSave {
  #saved
  keep(hash, tools) {
    this.#saved = null
    if (missingUndo(tools)) return
    const { city, words, history } = tools
    // All snapshots of this population reserve the same amount of space for simulation arrays.
    if (city.snapshotBytes * (history.length + 1) > 64 * 1024 * 1024) return
    try {
      this.#saved = { hash, code: city.code, count: city.count, city: city.save(), words: words.save(), history: history.slice() }
    } catch (error) {
      // The link is already saved even when the browser cannot allocate another copy.
      if (!(error instanceof RangeError)) throw error
    }
  }
  forget(hash) {
    if (this.#saved?.hash === hash) this.#saved = null
  }
  resume(hash, tools) {
    const saved = this.#saved, { city, words } = tools
    // Changing the population reuses the old link until the new town is ready.
    if (!saved || hash !== saved.hash || saved.code !== city.code || saved.count !== city.count) return false
    city.restore(saved.city, readLink(hash).plan)
    words.restore(saved.words)
    tools.history = saved.history.slice()
    return true
  }
}

export class Replay {
  done = false
  #index = 0
  #changes
  constructor(until, plan = []) {
    if (plan.length > MAX_CHANGES) throw new Error(FULL)
    if (!Number.isInteger(until) || until < 0 || until > LAST) throw new Error("Invalid replay time.")
    let previous = 0
    for (const { time } of plan) {
      if (!Number.isInteger(time) || time < previous || time > until) throw new Error("The changes in this link are out of order.")
      previous = time
    }
    this.until = until
    this.#changes = plan
  }
  // A change of population during catch-up needs the rest of the original plan.
  get plan() { return this.#changes.slice(this.#index) }
  advance(city, news, tools, ms, show = () => {}) {
    const start = city.tick, deadline = performance.now() + ms
    const step = Math.max(5, Math.min(100, Math.floor(1e6 / city.count)))
    do {
      const next = this.#changes[this.#index], ticks = (next?.time ?? this.until) - city.tick
      if (ticks < 0) throw new Error("The town has already passed a change in this link.")
      if (ticks > 0) news.run(Math.min(step, ticks))
      else if (next) {
        const made = tools.repeat(next.change, this.#changes.length - this.#index <= tools.most)
        if (!made || made.outcome.reason) throw new Error(`The town could not make change ${this.#index + 1} in this link.`)
        this.#index++
        show(made.about)
      }
      this.done = city.tick === this.until && this.#index === this.#changes.length
    } while (!this.done && performance.now() < deadline)
    return city.tick - start
  }
}
