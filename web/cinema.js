// A second camera lets the player come back to exactly the view they left.
import { Camera } from "./camera.js"
import { B, E, EVENT, KIND, MAP, P, S, STATE, TICKS_PER_DAY } from "./city.js"
import { hash } from "./words.js"

const DURATION = 12
const room = (at, span, limit) => {
  const margin = Math.min(span * .3, limit / 2)
  return Math.max(margin, Math.min(at, limit - margin))
}

// Choose a view when the shot begins. Only the position of a person needs watching between cuts.
export class Cinema {
  camera = new Camera()
  number = 0
  #shot
  #elapsed
  #lastBridge
  #seenFairs = new Map()
  #lastLot
  #track = true

  constructor(city, words, whereIs, picked) {
    Object.assign(this, { city, words, whereIs })
    if (picked?.sort === "person") this.#cut(this.#person(picked.number))
    else if (picked?.sort === "building") this.#cut(this.#lot(picked.number))
    else this.next()
  }

  get title() {
    const shot = this.#shot
    if (shot.ends != null && this.city.tick >= shot.ends) return this.words.building(shot.lot)
    return shot.title
  }

  #cut(shot) {
    this.#shot = shot
    this.#elapsed = 0
    this.number++
  }

  next() {
    // Vary the distance from the ground. Give the river a turn even during a long festival.
    const fair = this.#fair()
    if (fair) return this.#cut(fair)
    switch (this.number % 4) {
      case 0: return this.#cut(this.#street(true))
      case 1: return this.#cut((this.#track && this.#shot.person == null && this.#walker()) || this.#street(false))
      case 2: return this.#cut(this.#neighborhood())
      case 3: return this.#cut({ title: this.city.code, wide: true })
    }
  }

  #fair() {
    const events = this.city.events
    for (let k = 0; k < events.length; k += E.size) {
      const kind = events[k + E.kind], n = events[k + E.place]
      if (kind !== EVENT.festival && kind !== EVENT.market || events[k + E.state] !== STATE.now) continue
      if (events[k + E.ends] <= this.city.tick || events[k + E.starts] === this.#seenFairs.get(k)) continue
      this.#seenFairs.set(k, events[k + E.starts])
      const what = kind === EVENT.festival ? "Festival" : "Market"
      return { ...this.#lot(n), lot: n, title: what + " at " + this.words.building(n), ends: events[k + E.ends] }
    }
  }

  #street(bridge) {
    const { city, words } = this, s = city.streets
    let best = -Infinity, street = -1
    for (let i = 0, k = 0; i < city.streetCount; i++, k += S.size) {
      if (Boolean(s[k + S.bridge]) !== bridge) continue
      // A flooded crossing comes first even when nobody can walk across it.
      const score = (s[k + S.wet] ? 100 : 0) + Math.sqrt(s[k + S.load]) + hash(city.seed, this.number, i) / 2 ** 31 - (i === this.#lastBridge ? 3 : 0)
      if (score > best) { best = score; street = i }
    }
    if (street < 0) return this.#neighborhood()
    if (bridge) this.#lastBridge = street
    const [x, y, u, v] = words.ways.span(street), w = u - x, h = v - y
    return { title: words.street(street), x: (x + u + 1) / 2, y: (y + v + 1) / 2,
      w: Math.max(13, w + 7), h: Math.max(13, h + 7), dx: w ? 4 : 0, dy: h ? 4 : 0 }
  }

  #lot(n) {
    this.#lastLot = n
    const { x, y, w, h } = this.words.plots[n]
    return { title: this.words.building(n), x: x + w / 2, y: y + h / 2,
      w: Math.max(12, w + 7), h: Math.max(12, h + 7), dx: 3, dy: 1 }
  }

  #neighborhood() {
    const { city } = this, b = city.buildings, hour = city.tick % TICKS_PER_DAY / 600
    const night = hour < 6 || hour >= 20
    let best = -Infinity, lot
    for (let n = 0, k = 0; n < city.buildingCount; n++, k += B.size) {
      const kind = b[k + B.kind]
      if (kind === KIND.gone) continue
      // By day look for gatherings. At night, find the lights of an occupied home.
      const favorite = night ? kind === KIND.home : kind === KIND.park || kind === KIND.cafe
      const score = Math.log1p(b[k + B.inside]) * (favorite ? 2 : 1) + hash(city.seed, this.number, n) / 2 ** 30 - (n === this.#lastLot ? 5 : 0)
      if (score > best) { best = score; lot = n }
    }
    return this.#lot(lot)
  }

  #person(i) {
    const [x, y] = this.whereIs(i)
    return { title: this.words.person(i), x, y, w: 18, h: 18, dx: 0, dy: 0, person: i }
  }

  #walker() {
    const { city } = this, p = city.people, b = city.buildings
    const start = hash(city.seed, this.number, city.tick) % city.count
    let walker, best = Infinity
    // A long walk leaves time for the camera to settle in before arriving at the door.
    for (let offset = 0; offset < city.count; offset++) {
      const i = (start + offset) % city.count, k = i * P.size
      if (!p[k + P.walking] || p[k + P.riding] || p[k + P.speed] > 35) continue
      const goal = p[k + P.place] * B.size
      const x = p[k + P.x], y = p[k + P.y]
      if (Math.abs(x - b[goal + B.doorX]) + Math.abs(y - b[goal + B.doorY]) < 32 * MAP.unit) continue
      // Come down to a walker from the previous scene when possible.
      const near = Math.abs(x / MAP.unit - this.camera.x) + Math.abs(y / MAP.unit - this.camera.y)
      if (near < best) { best = near; walker = i }
      if (near < 5) break
    }
    if (walker != null) return this.#person(walker)
  }

  step(seconds, still, width, height, speed = 1) {
    const c = this.camera
    if (width !== c.width || height !== c.height) c.resize(width, height, { left: 0, top: 0, right: width, bottom: height }, true)
    // At 16× a walker can cross the whole map in a second. Let the traffic pass a fixed point instead.
    this.#track = !still && speed <= 1
    if (!still) {
      this.#elapsed += seconds
      if (this.#elapsed >= DURATION || this.city.tick >= this.#shot.ends) this.next()
    }
    const shot = this.#shot
    // Ease into and out of a dolly along a street or across a square, then cut to the next scene.
    const t = (1 - Math.cos(Math.PI * this.#elapsed / DURATION)) / 2
    if (shot.wide) {
      c.x = MAP.w / 2
      c.y = MAP.h / 2
      c.span = c.fitSpan * (.7 + .3 * t)
      return
    }
    if (shot.person != null) {
      const [x, y] = this.whereIs(shot.person), p = this.city.people, k = shot.person * P.size
      if (this.#track && !p[k + P.riding]) {
        const ease = 1 - Math.exp(-seconds * 5)
        shot.x += (x - shot.x) * ease
        shot.y += (y - shot.y) * ease
        shot.place = null
      } else {
        // If they leave by shuttle, finish the shot at the boarding point.
        shot.place ??= p[k + P.walking] ? this.words.street(p[k + P.street]) : this.words.building(p[k + P.place])
        if (Math.abs(x - shot.x) + Math.abs(y - shot.y) > 5) {
          shot.title = shot.place
          shot.person = null
        }
      }
    }
    // Keep the same subject in view when a phone turns sideways. Near the outskirts, leave more room towards town.
    const w = c.turned ? height : width, h = c.turned ? width : height
    c.span = Math.max(1 / 90, shot.w / w, shot.h / h) * (1 - .12 * t)
    const along = (this.number % 3 ? 1 : -1) * (t - .5)
    c.x = room(shot.x + shot.dx * along, w * c.span, MAP.w)
    c.y = room(shot.y + shot.dy * along, h * c.span, MAP.h)
  }
}
