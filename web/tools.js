// The tools that change the town: which one is in hand, what it would do where it points, and doing it.
import { B, E, EVENT, KIND, MAP, N, P, REASON, S, STATE, TILE } from "./city.js"
import { EVENT_NAME, FULL, MAX_CHANGES, make, people, told } from "./changes.js"
import { KIND_ICON } from "./panel.js"
import { clock, dayOf, KIND_NAME, weekday } from "./words.js"

const built = (kind, id, key, name, about, how) => ({ id, kind, key, name, about, how: `Press where ${how} should stand.`, icon: KIND_ICON[kind] })
// `key` is the key that takes a tool, and Escape puts it away again.
export const TOOLS = [
  { id: "look", name: "Look", key: "Escape", about: "Look around, and meet people and buildings", icon: "M5 3l15 8.500-6.500 1.700 3.700 6.300-2.600 1.500-3.700-6.300L6 19.500z" },
  { id: "close", name: "Close", key: "c", about: "Close a street or a bridge, or open it again", how: "Press a street or a bridge to close it, or to open it again.", icon: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM6.500 10.300h11v3.400h-11z" },
  { id: "road", name: "Road", key: "r", about: "Lay a road, with a bridge where it crosses the river", how: "Press on a street and drag. Anywhere else, dragging moves the map.", icon: "M8 3h8l5 18H3zM11.200 5v3h1.600V5zm-.2 5v4h2v-4zm-.3 6v4h2.600v-4z" },
  { id: "clear", name: "Clear", key: "x", about: "Clear a building away", how: "Press a building to clear it away.", icon: "M9 3h6l1 2h4v2.500H4V5h4zM5.500 9h13l-1 12h-11zM9 11.500l.4 7H11l-.4-7zm4.400 0-.4 7h1.600l.4-7z" },
  built(KIND.home, "home", "h", "Home", "Build a home", "the home"),
  built(KIND.work, "work", "w", "Work", "Build a workplace", "the workplace"),
  built(KIND.shop, "shop", "s", "Shop", "Build a shop", "the shop"),
  built(KIND.cafe, "cafe", "f", "Café", "Build a café", "the café"),
  built(KIND.school, "school", "o", "School", "Build a school", "the school"),
  built(KIND.park, "park", "p", "Park", "Lay out a park", "the park"),
  { id: "festival", event: EVENT.festival, key: "e", name: "Festival", about: "Call for a festival in a park", how: "Press the park where the music should play.", icon: "M9 4l11-2v13.500a3 3 0 1 1-2-2.830V6.900l-7 1.300v9.300a3 3 0 1 1-2-2.830z" },
  { id: "market", event: EVENT.market, key: "k", name: "Market", about: "Call for a market in a park", how: "Press the park where the stalls should stand.", icon: "M3 10h18l-1.800 10H4.800zM8 3l1.700 1-3 5H4.400zm8 0-1.700 1 3 5h2.300z" },
  { id: "flood", event: EVENT.flood, key: "l", name: "Flood", about: "Let the river rise over its banks", how: "Press the river to let it rise.", icon: "M2 8q2.500-3 5 0t5 0 5 0 5 0v3q-2.500 3-5 0t-5 0-5 0-5 0zm0 7q2.500-3 5 0t5 0 5 0 5 0v3q-2.500 3-5 0t-5 0-5 0-5 0z" },
]

// Blue for what will stand, amber for what closes or goes, red for what can't be.
const YES = { rim: 0xffffff, fill: 0x2f6fe0 }, GOES = { rim: 0xffc64a, fill: 0xd98a1e }, NO = { rim: 0xff6a55, fill: 0xc23b2c }, PLANKS = { rim: 0xc99a6b, fill: 0xc99a6b }
// How many tiles away another place may be to be offered instead.
const NEARBY = 5
// The tiles around one, the nearest first.
const AROUND = Array.from({ length: (NEARBY * 2 + 1) ** 2 }, (_, i) => [i % (NEARBY * 2 + 1) - NEARBY, Math.floor(i / (NEARBY * 2 + 1)) - NEARBY]).filter(([x, y]) => Math.hypot(x, y) <= NEARBY).sort((a, b) => Math.hypot(...a) - Math.hypot(...b))
// A second press this soon after a change was meant for the same one.
const TWICE = 350
// How much memory the towns to go back to may take, in bytes, and how many ticks the numbers show what a change did: an hour.
const MEMORY = 1.2e8, HOUR = 600

export class Tools {
  tool = TOOLS[0]
  // What pressing now would do: `text` says it, `areas` shows it, and `change` is the change, if it can be.
  plan = null
  // Where it points, in pixels of the page, and whether that is by "mouse", "touch" or "keys".
  at = null
  // The tile a road starts from.
  start = null
  // The town as it was before each change, to go back to, and what the change was.
  history = []
  // How the town was doing just before the last change and just after it, for as long as that is news.
  #effect = null
  #last = -Infinity
  #still = null

  // `say` shows a note, `update` is called when the tool or its plan changes, `changed` after every change to
  // the town, and `building` finds the one at a point of the page.
  constructor({ camera, painter, calm, say, update, changed, building }) {
    Object.assign(this, { camera, painter, calm, say, update, changed, building })
  }
  // Another town: nothing is in hand, and nothing to undo.
  open(city, words) {
    Object.assign(this, { city, words, history: [], most: Math.max(1, Math.min(60, Math.floor(MEMORY / (city.count * 380 + 500000)))) })
    this.#effect = null
    this.take("look")
  }
  get effect() { return this.#effect && this.city.tick < this.#effect.until ? this.#effect : null }
  get inHand() { return this.tool !== TOOLS[0] }
  take(id) {
    this.tool = TOOLS.find(tool => tool.id === id)
    this.start = null
    this.rest()
    this.update()
  }
  // Points nowhere.
  rest() {
    this.at = this.#still = null
    this.#show(null)
  }
  // Drops the road that was being drawn. False when there was none.
  drop() {
    if (!this.start) return false
    this.start = null
    this.rest()
    return true
  }
  #show(plan) {
    if (plan?.key === this.plan?.key) return
    this.plan = plan
    this.painter.plan(plan?.areas ?? [])
    this.update()
  }

  // Points at a spot of the page.
  point(sx, sy, by) {
    if (!this.inHand) return
    // After a change the mouse still rests on what it made. That is no wish for another one next to it.
    if (by === "mouse" && this.#rests(sx, sy)) return
    this.#still = null
    this.at = { sx, sy, by }
    const [x, y] = this.camera.toTown(sx, sy), reach = (by === "touch" ? 20 : 10) * this.camera.span, { id, kind, event } = this.tool
    this.#show(kind !== undefined ? this.#building(x, y, kind) : event ? this.#calling(x, y, reach, event) : id === "close" ? this.#closing(x, y, reach) : id === "clear" ? this.#clearing(sx, sy, x, y, reach) : this.#road(x, y, reach))
  }
  #rests(sx, sy) { return this.#still !== null && Math.hypot(sx - this.#still[0], sy - this.#still[1]) < 12 }
  // A press that stayed put. The mouse shows what will happen before it, a finger can't, so its first
  // tap shows it and the second does it.
  press(sx, sy, by) {
    if (by === "touch" && this.at?.by === by && this.plan?.change && this.#covers(sx, sy)) return this.act()
    // Right after a change nothing is shown under the mouse, so the next press shows it and the one after does it.
    const unseen = by === "mouse" && this.#rests(sx, sy)
    this.#still = null
    this.point(sx, sy, by)
    if (unseen ? this.plan && !this.plan.change : by !== "touch" || this.plan?.start) this.act()
  }
  #covers(sx, sy) {
    const [x, y] = this.camera.toTown(sx, sy), reach = 12 * this.camera.span
    return this.plan.areas.some(({ area: [x0, y0, x1, y1] }) => x > x0 - reach && x < x1 + reach && y > y0 - reach && y < y1 + reach)
  }
  // Whether a drag from here draws a road. Any other drag moves the map.
  draws(sx, sy, by) {
    if (this.tool.id !== "road") return false
    const from = this.#paved(...this.camera.toTown(sx, sy), (by === "touch" ? 20 : 10) * this.camera.span)
    if (from) this.next = from
    return from !== null
  }
  draw(sx, sy, by) {
    this.start = this.next
    this.point(sx, sy, by)
  }
  // The end of a drag. A finger lies on what it draws, so its road waits for a second tap.
  release(by) {
    if (by === "touch" && this.plan?.change) return
    if (this.plan?.change) this.act()
    else {
      if (this.plan?.text && !this.plan.start) this.say(this.plan.text)
      this.drop()
    }
  }
  // Does what the plan says.
  act() {
    const { plan } = this
    if (!plan || performance.now() - this.#last < TWICE) return
    if (plan.start) {
      this.start = plan.start
      const { sx, sy, by } = this.at
      this.point(sx, sy, by)
    } else if (plan.change) this.make(plan.change)
    else if (plan.text) this.say(plan.text)
  }
  make(change) {
    const { city, words, at } = this
    if (city.changes.length >= MAX_CHANGES) return this.say(FULL)
    const previous = this.beforeChange?.(change), before = city.pulse(), made = this.repeat(change, true)
    if (!made || made.outcome.reason) return this.say(made ? WHY[made.outcome.reason] : "That can’t be done any more")
    const after = city.pulse(), { text } = told(change, made, city, words, before, after)
    this.#effect = { before, after, until: city.tick + HOUR }
    this.painter.changed(made.about, this.calm.matches)
    this.start = null
    this.rest()
    // What closes can open again, so that is shown at once.
    if (at?.by === "keys" || at?.by === "mouse" && this.tool.id === "close") this.point(at.sx, at.sy, at.by)
    else if (at) this.#still = [at.sx, at.sy]
    this.#last = performance.now()
    this.changed(false, previous)
    this.say(text)
  }
  // Makes a change without a word, as for a link. With `keep` it can be undone.
  repeat(change, keep) {
    const { city, words, history } = this, was = keep && { city: city.save(), words: words.save() }, made = make(city, words, change)
    if (keep && made && !made.outcome.reason) {
      const { tick } = city
      history.push({ ...was, about: `Back to ${weekday(tick)} ${clock(tick)}, before you ${told(change, made, city, words, NOTHING, NOTHING).short}` })
      if (history.length > this.most) history.shift()
    }
    return made
  }
  // Goes back to the moment before the last change: the same time, with everybody where they were.
  undo() {
    if (this.drop()) return
    const last = this.history.pop()
    if (!last) return this.say(this.city.changes.length ? "That’s as far back as undo goes" : "There’s nothing to undo")
    this.city.restore(last.city)
    this.words.restore(last.words)
    this.#effect = null
    this.rest()
    this.painter.show(this.city, this.words)
    this.changed(true)
    this.update()
    this.say(last.about)
  }

  #tileAt(x, y) { return x < 0 || y < 0 || x >= MAP.w || y >= MAP.h ? -1 : this.city.tiles[y * MAP.w + x] }
  #buildingOn(x, y) {
    const b = this.city.buildings
    for (let k = 0; k < b.length; k += B.size) if (x >= b[k + B.x] && x < b[k + B.x] + b[k + B.w] && y >= b[k + B.y] && y < b[k + B.y] + b[k + B.h]) return k / B.size
    return -1
  }
  #lot(n) { const b = this.city.buildings, k = n * B.size; return [b[k + B.x], b[k + B.y], b[k + B.x] + b[k + B.w], b[k + B.y] + b[k + B.h]] }

  #building(px, py, kind) {
    const { city, words } = this, x = Math.floor(px), y = Math.floor(py), key = `${kind} ${x} ${y} ${city.changes.length}`
    if (this.plan?.key === key) return this.plan
    const { reason } = city.findLot(x, y, kind), near = reason ? AROUND.find(([dx, dy]) => this.#tileAt(x + dx, y + dy) === TILE.grass && !city.findLot(x + dx, y + dy, kind).reason) : [0, 0]
    const areas = reason ? [{ area: [x, y, x + 1, y + 1], ...NO }] : []
    let why = WHY[reason]
    if (reason === REASON.taken) why = this.#tileAt(x, y) === TILE.street ? "That’s the street" : `${words.building(this.#buildingOn(x, y)) ?? "Something"} is here`
    if (reason === REASON.noRoom && !AROUND.some(([dx, dy]) => Math.hypot(dx, dy) < 4 && this.#tileAt(x + dx, y + dy) === TILE.street)) why = "No street beside it"
    if (!near) return { key, areas, text: why }
    const change = ["build", x + near[0], y + near[1], kind], lot = city.findLot(...change.slice(1)), dx = lot.doorX / MAP.unit, dy = lot.doorY / MAP.unit, street = words.streets[words.ways.of[lot.street]]
    // The lot, the way to its door, and the spot on the street where people turn in.
    areas.push({ area: [lot.x + 0.04, lot.y + 0.04, lot.x + lot.w - 0.04, lot.y + lot.h - 0.04], ...YES, round: 0.25 },
      { area: [Math.min(dx - 0.13, lot.x + lot.w), Math.min(dy - 0.13, lot.y + lot.h), Math.max(dx + 0.13, lot.x), Math.max(dy + 0.13, lot.y)], ...YES, fill: YES.rim },
      { area: [dx - 0.24, dy - 0.24, dx + 0.24, dy + 0.24], ...YES, fill: YES.rim, round: 1 })
    return { key, areas, change, lot: areas.at(-3).area, verb: "Build", text: reason ? `${why}. The nearest place is on ${street}` : `${KIND_NAME[kind]} on ${street}` }
  }

  #closing(x, y, reach) {
    const { city, words } = this, { ways } = words
    let found = -1, least = Math.max(0.9, reach)
    for (let s = 0; s < city.streetCount; s++) {
      const [x0, y0, x1, y1] = ways.span(s).map(v => v + 0.5), far = Math.hypot(x - Math.min(x1, Math.max(x0, x)), y - Math.min(y1, Math.max(y0, y)))
      if (far < least) { least = far; found = s }
    }
    if (found < 0) return null
    const open = city.streets[found * S.size + S.open] === 1, [x0, y0, x1, y1] = ways.span(found), level = y0 === y1, name = words.street(found)
    const ends = [S.a, S.b].map(end => {
      const n = city.streets[found * S.size + end] * N.size, other = (level ? [N.north, N.south] : [N.west, N.east]).map(way => city.nodes[n + way]).find(s => s >= 0)
      return other === undefined ? "" : words.street(other)
    })
    const part = words.bridges[found] ? "" : ends[0] && ends[1] ? `, from ${ends[0]} to ${ends[1]}` : ends[0] || ends[1] ? `, from ${ends[0] || ends[1]} on` : ""
    return { key: `close ${found} ${city.changes.length}`, areas: [{ area: level ? [x0 + 0.5, y0, x1 + 0.5, y0 + 1] : [x0, y0 + 0.5, x0 + 1, y1 + 0.5], ...open ? GOES : YES, round: 0.4 }],
      change: [open ? "close" : "open", found], verb: open ? "Close" : "Open", text: `${open ? "Close" : "Open"} ${name}${part}` }
  }

  #clearing(sx, sy, x, y, reach) {
    const { city, words } = this
    let n = this.building(sx, sy)
    if (n < 0) {
      let least = Math.max(0.5, reach)
      for (let i = 0; i < city.buildingCount; i++) {
        const [x0, y0, x1, y1] = this.#lot(i), far = x1 > x0 ? Math.hypot(x - Math.min(x1, Math.max(x0, x)), y - Math.min(y1, Math.max(y0, y))) : Infinity
        if (far < least) { least = far; n = i }
      }
    }
    if (n < 0) return null
    const key = `clear ${n} ${city.changes.length}`, b = city.buildings, kind = b[n * B.size + B.kind], area = this.#lot(n)
    if (this.plan?.key === key) return this.plan
    if (kind === KIND.home && !this.#others(n, kind)) return { key, areas: [{ area, ...NO, round: 0.25 }], text: WHY[REASON.lastHome] }
    const p = city.people, tie = { [KIND.home]: P.home, [KIND.shop]: P.shop, [KIND.cafe]: P.cafe, [KIND.park]: P.park }[kind] ?? P.work
    let count = 0
    for (let k = tie; k < p.length; k += P.size) if (p[k] === n) count++
    const does = { [KIND.home]: ["lives", "live"], [KIND.work]: ["works", "work"], [KIND.school]: ["learns or works", "learn or work"], [KIND.shop]: ["shops", "shop"], [KIND.cafe]: ["eats", "eat"], [KIND.park]: ["comes", "come"] }[kind][count === 1 ? 0 : 1]
    return { key, areas: [{ area, ...GOES, round: 0.25 }], change: ["clear", n], verb: "Clear", text: `Clear ${words.building(n)} away: ${count ? people(count) : "nobody"} ${count ? does : { [KIND.home]: "lives", [KIND.work]: "works" }[kind] ?? "goes"} here` }
  }
  #others(n, kind) {
    const b = this.city.buildings
    for (let i = 0; i < this.city.buildingCount; i++) if (i !== n && b[i * B.size + B.kind] === kind) return true
    return false
  }

  // An event where it points: a flood on the river, any other in the park there.
  #calling(x, y, reach, event) {
    const { city, words } = this
    if (event === EVENT.flood) {
      const tx = Math.floor(x), ty = Math.floor(y), at = this.#tileAt(tx, ty)
      if (at !== TILE.water && at !== TILE.bridge) return null
      const reason = city.canCallEvent(event), text = reason ? this.#busy(event, -1) : "Let the river rise"
      return { key: `flood ${tx} ${ty} ${text}`, text, areas: [{ area: [tx, ty, tx + 1, ty + 1], ...reason ? NO : YES, round: 1 }], ...reason ? {} : { change: ["event", event, -1], verb: "Flood" } }
    }
    let n = -1, least = Math.max(0.5, reach)
    for (let i = 0; i < city.buildingCount; i++) {
      if (city.buildings[i * B.size + B.kind] !== KIND.park) continue
      const [x0, y0, x1, y1] = this.#lot(i), far = Math.hypot(x - Math.min(x1, Math.max(x0, x)), y - Math.min(y1, Math.max(y0, y)))
      if (far < least) { least = far; n = i }
    }
    if (n < 0) return null
    const reason = city.canCallEvent(event, n), starts = city.eventStart(event)
    const text = reason ? this.#busy(event, n) : `A ${EVENT_NAME[event]} in ${words.building(n)} ${dayOf(starts, city.tick)} at ${clock(starts)}`
    return { key: `${event} ${n} ${text}`, text, areas: [{ area: this.#lot(n), ...reason ? NO : YES, round: 0.25 }], ...reason ? {} : { change: ["event", event, n], verb: "Call" } }
  }
  // When the timetable is full, point to the next event the player can see.
  #busy(kind, place) {
    const { events: all, tick } = this.city
    let next = -1
    for (let k = 0; k < all.length; k += E.size) {
      if (!all[k + E.kind] || all[k + E.state] === STATE.over || all[k + E.told] > tick) continue
      if (all[k + E.kind] !== kind && all[k + E.place] !== place) continue
      if (next < 0 || all[k + E.starts] < all[next + E.starts]) next = k
    }
    if (next < 0) return WHY[REASON.notNow]
    const where = all[next + E.place], name = where < 0 ? "flood" : `${EVENT_NAME[all[next + E.kind]]} in ${this.words.building(where)}`
    const start = all[next + E.starts], end = all[next + E.ends]
    return `There’s a ${name} ${start <= tick ? "until " + clock(end) : dayOf(start, tick) + " at " + clock(start)}`
  }

  // The tile of street nearest to a spot, but no bridge: nothing can start on one.
  #paved(x, y, reach) {
    const far = Math.min(2.2, Math.max(0.8, reach))
    let found = null, least = far
    for (let ty = Math.floor(y - far); ty <= y + far; ty++) for (let tx = Math.floor(x - far); tx <= x + far; tx++) {
      const d = Math.hypot(tx + 0.5 - x, ty + 0.5 - y)
      if (d < least && this.#tileAt(tx, ty) === TILE.street) { least = d; found = [tx, ty] }
    }
    return found
  }
  #road(x, y, reach) {
    const { city, words, start } = this, changes = city.changes.length
    if (!start) {
      const from = this.#paved(x, y, reach)
      return from && { key: `from ${from} ${changes}`, start: from, verb: "Start here", text: "Drag from here to where the road should end", areas: [{ area: [from[0] + 0.1, from[1] + 0.1, from[0] + 0.9, from[1] + 0.9], ...YES, round: 1 }] }
    }
    const [x0, y0] = start, dx = x - x0 - 0.5, dy = y - y0 - 0.5, level = Math.abs(dx) >= Math.abs(dy), way = level ? Math.sign(dx) : Math.sign(dy)
    const wished = Math.floor(level ? x : y), first = level ? x0 : y0, tile = t => level ? [t, y0] : [x0, t], key = `road ${start} ${level} ${wished} ${changes}`
    if (this.plan?.key === key) return this.plan
    if (wished === first) return { key, start, text: "Now the other end: drag or press there", areas: [{ area: [x0 + 0.1, y0 + 0.1, x0 + 0.9, y0 + 0.9], ...YES, round: 1 }] }
    // A road can't stop just anywhere, so it goes to the nearest end that will do.
    const reason = city.planRoad(x0, y0, ...tile(wished)), by = [0, 1, 2, 3, 4, 5].flatMap(d => d ? [-d, d] : [0]).find(d => (wished + d - first) * way > 0 && !city.planRoad(x0, y0, ...tile(wished + d)))
    const end = wished + (by ?? 0), from = Math.min(first, end), to = Math.max(first, end)
    const strip = (t0, t1, inset = 0.05) => level ? [t0, y0 + inset, t1 + 1, y0 + 1 - inset] : [x0 + inset, t0, x0 + 1 - inset, t1 + 1], areas = [{ area: strip(from, to), ...by === undefined ? NO : YES }]
    let wet = 0, run = 0
    for (let t = from; t <= to + 1; t++) {
      const water = t <= to && this.#tileAt(...tile(t)) === TILE.water
      if (water) { run++; wet++ } else if (run) {
        if (by !== undefined) areas.push({ area: strip(t - run, t - 1, 0.17), ...PLANKS, round: 0 })
        run = 0
      }
    }
    // What stands in the way first, which can be cleared, or the first street, which it can only join.
    let hit = -1, street = -1
    for (let t = first + way; hit < 0 && street < 0 && (t - wished) * way <= 0; t += way) {
      hit = this.#buildingOn(...tile(t))
      if (t !== end) street = words.ways.at(...tile(t))
    }
    if (by !== undefined) {
      const long = to - from, short = (wished - end) * way > 0 && (hit >= 0 ? words.building(hit) : street >= 0 ? words.street(street) : "")
      return { key, areas, change: ["road", x0, y0, ...tile(end)], verb: "Build", text: `Road, ${long} ${long === 1 ? "tile" : "tiles"} long${wet ? `, with a bridge of ${wet}` : ""}${short ? `, as far as ${short}` : ""}` }
    }
    const last = this.#tileAt(...tile(wished))
    if (hit >= 0) areas.push({ area: this.#lot(hit), ...NO, round: 0.25 })
    return { key, areas, text: hit >= 0 ? `${words.building(hit)} is in the way. Clear it first` : street >= 0 ? `It can’t cross ${words.street(street)}, only end there` : last === TILE.water ? "It can’t end in the river" : last === TILE.bridge ? "It can’t end on a bridge"
      : reason === REASON.taken ? "Too close beside another street" : WHY[reason] }
  }
}

const NOTHING = { cutOff: 0, commute: 0, jobless: 0 }
// Why something can't be, by the city's reason for it.
const WHY = { [REASON.offMap]: "That’s outside the town", [REASON.onWater]: "That’s the river", [REASON.taken]: "Something is here already", [REASON.noRoom]: "There’s no room for it",
  [REASON.tooMany]: "The town is as big as it can get", [REASON.lastHome]: "People have to live somewhere", [REASON.notARoad]: "It has to run straight from a street",
  [REASON.noPark]: "It needs a park", [REASON.notNow]: "There is one already, or there soon will be" }
