// Watch one day twice, from the instant just before the last edit. Neither copy owns the player's history.
import { City, EVENT, P, S, TICKS_PER_DAY } from "./city.js"
import { EVENT_NAME, make } from "./changes.js"
import { diary } from "./diary.js"
import { News } from "./news.js"
import { wayAhead } from "./ways.js"
import { clock, Words } from "./words.js"

// On a first visit, try closing the busiest bridge that isn't already closed or under water.
function example(city) {
  const s = city.streets
  let best = -1, score = -1
  for (let i = 0, k = 0; i < city.streetCount; i++, k += S.size) {
    if (s[k + S.wet]) continue
    const rank = (2 * s[k + S.open] + s[k + S.bridge]) * (city.count + 1) + s[k + S.load]
    if (rank > score) { best = i; score = rank }
  }
  if (best < 0) throw new Error("There is no dry street to compare.")
  return [s[best * S.size + S.open] ? "close" : "open", best]
}

const middle = (x, y, u, v) => [(x + u + 1) / 2, (y + v + 1) / 2]

function describe({ change, left: { words } }, made) {
  const [sort, n] = change
  if (sort === "close" || sort === "open") {
    const street = words.street(n), open = street + " open", shut = street + " closed"
    return [sort === "open" ? open : shut, sort === "open" ? shut : open, middle(...words.ways.span(n))]
  }
  if (sort === "road") return ["New road", "No new road", middle(...change.slice(1))]
  if (sort === "event" && n === EVENT.flood) {
    const bridge = words.bridges.findIndex(Boolean)
    return ["Flood called", "No flood called", bridge < 0 ? null : middle(...words.ways.span(bridge))]
  }
  // A cleared lot keeps its old plot and name.
  const lot = sort === "event" ? change[2] : made.about, plot = words.plots[lot], name = words.building(lot)
  const focus = [plot.x + plot.w / 2, plot.y + plot.h / 2]
  if (sort === "event") return [(n === EVENT.market ? "Market" : "Festival") + " in " + name, "No extra " + EVENT_NAME[n], focus]
  if (sort === "clear") return [name + " cleared", name + " kept", focus]
  return [name + " built", "Lot left empty", focus]
}

// Closing a bridge can add an hour to a walk before anybody takes a different step.
function detour(a, b, previous) {
  const p = a.people
  let most = 0, person = null, checked = 0
  // Sample a crowd, so a preview doesn't have to trace 50,000 separate routes.
  for (let n = 1; n <= a.count && checked < 300; n++) {
    const i = (previous + n) % a.count
    if (i === previous) break
    if (!p[i * P.size + P.walking]) continue
    checked++
    const left = wayAhead(a, i), right = wayAhead(b, i)
    if (!left || !right) {
      if (left !== right) return i
      continue
    }
    const difference = Math.abs(left.ticks - right.ticks)
    if (previous >= 0 && difference >= 10) return i
    if (difference > most) { most = difference; person = i }
  }
  return person
}

function witness({ left, right, change }, routes, previous = -1) {
  const a = left.city, b = right.city, p = a.people, q = b.people
  const street = routes && ["close", "open", "road"].includes(change[0])
  const stranded = street && a.pulse().cutOff !== b.pulse().cutOff
  for (let n = 1; n <= a.count; n++) {
    const i = (previous + n) % a.count, k = i * P.size
    if (i === previous) break
    if (stranded && left.words.cutOff(i) !== right.words.cutOff(i)) return i
    if (p[k + P.place] !== q[k + P.place] || p[k + P.doing] !== q[k + P.doing] || p[k + P.walking] !== q[k + P.walking] ||
      p[k + P.home] !== q[k + P.home] || p[k + P.work] !== q[k + P.work]) return i
  }
  return street ? detour(a, b, previous) : null
}

function report({ city, words }, i) {
  const now = words.doing(i).now, route = wayAhead(city, i)
  const detail = words.cutOff(i) ? " · Cut off from home" : route ? " · Due around " + clock(city.tick + route.ticks) : ""
  return { ...city.pulse(), caption: now + detail }
}

// Even after everyone returns home, the diaries can still show how their days differed.
function entries({ city, words }, i, start) {
  return diary(city, words, i).filter(entry => entry.tick >= start)
    .map(({ tick, text }) => clock(tick) + " · " + text.map(part => part.name ?? part).join(""))
}

export class Futures {
  #seeking
  constructor(wasm, { city, words, history }, person = null) {
    const undo = history.at(-1)
    this.preview = !undo
    const before = undo ?? { city: city.save(), words: words.save() }
    this.start = before.city.is.tick
    this.end = this.start + TICKS_PER_DAY
    this.change = undo ? city.changes.at(-1).slice() : example(city)
    const plan = city.changes.slice(0, before.city.changes).map((change, i) => ({ change, time: city.times[i] }))
    try {
      this.left = { city: new City(wasm, city.code, city.count) }
      this.right = { city: new City(wasm, city.code, city.count) }
      for (const town of [this.left, this.right]) {
        // Family names come from the original population, even if the children have since grown up.
        town.words = new Words(town.city)
        town.news = new News(town.city, town.words)
        town.city.restore(before.city, plan)
        town.words.restore(before.words)
      }
      const a = this.left, b = this.right, made = make(a.city, a.words, this.change)
      if (!made || made.outcome.reason) throw new Error("Could not replay this change.")
      ;[a.title, b.title, this.focus] = describe(this, made)
      const chosen = person ?? witness(this, true)
      this.#seeking = chosen == null
      this.person = chosen ?? 0
    } catch (error) {
      this.free()
      throw error
    }
  }
  get tick() { return this.left.city.tick }
  get name() { return this.left.words.person(this.person) }
  run(ticks) {
    const step = Math.min(Math.floor(ticks), this.end - this.tick)
    if (!(step > 0)) return 0
    // A festival may be hours away. Look for the first changed plans at fixed ten-minute
    // intervals, so skipping to morning follows the same person as watching at normal speed.
    const until = this.tick + step
    while (this.tick < until) {
      const check = 100 - (this.tick - this.start) % 100
      const length = this.#seeking ? Math.min(until - this.tick, check) : until - this.tick
      this.left.news.run(length)
      this.right.news.run(length)
      if (this.#seeking && length === check) {
        const found = witness(this, false)
        if (found != null) { this.person = found; this.#seeking = false }
      }
    }
    return step
  }
  next() {
    this.#seeking = false
    this.person = witness(this, true, this.person) ?? (this.person + 1) % this.left.city.count
    return this.person
  }
  report() {
    const left = report(this.left, this.person), right = report(this.right, this.person)
    const a = entries(this.left, this.person, this.start), b = entries(this.right, this.person, this.start)
    left.memory = a.find(entry => !b.includes(entry)) ?? ""
    right.memory = b.find(entry => !a.includes(entry)) ?? ""
    return { left, right }
  }
  free() {
    this.left?.city.free()
    this.right?.city.free()
  }
}
