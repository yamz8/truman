// Draws a city with WebGL2: the town as it was laid out once, and the light and the people anew every frame.
import { B, E, EVENT, KIND, MAP, P, S, STATE, TICKS_PER_DAY } from "./city.js"
import { CLIMB, fireworks, grown, keepOut, LIGHT, MANY_SPARKS } from "./fair.js"
import { hash } from "./words.js"
import { lightAt } from "./light.js"
import { lookOf, SKIN } from "./look.js"
import { FAIR_SIZES, FIELD, layOut, MAX_BUILDINGS, NAME, PATCH, placeWalkers, RISING, SIZES } from "./town.js"
import * as SHADERS from "./shaders.js"

// How long the picture of the town may stand while the view does, in milliseconds, and in how many strips a new one is
// drawn, one each frame. All of it at once takes a small graphics chip longer than a frame has, and every redraw would show as a hitch.
const REDRAW = 70, STRIPS = 4
// How far around a fair its roofs, its shade and what stands there may reach, in tiles, and how high.
const AROUND = 1.6, HIGH = 2.2
// How long a building takes to go up or down, and its dust to settle, in milliseconds.
const RISE = 700, SINK = 380, DUST = 1100
// How long the water takes to run over a bridge, or off it, in milliseconds.
const SPILL = 900
// How many ticks after the river began to rise the first bridge is shut, and the second, by the levels in events.blood,
// and how many more until everybody has got off and it may be shown under water.
const SHUT_AT = [1500, 2400], GETTING_OFF = 300
// What part of the pixels along a side the picture gives up, one step after the other, and the fewest it keeps to one of the page.
const STEPS = [1, 0.85, 0.72, 0.6], FEWEST = 1.2
// A frame is late when fewer than 48 come in a second, and this is how long frames must come in time before the picture gets sharper again, in milliseconds.
const LATE = 21, PATIENCE = 20000
const calm = matchMedia("(prefers-reduced-motion: reduce)")
const NOTHING_APART = { lots: new Set(), trees: new Set() }

// The eight faces of a block, four corners each: x, y, the level and the face. See BLOCK in shaders.js.
const ENDS = [[0, 0, 1, 0], [1, 0, 1, 1], [1, 1, 0, 1], [0, 1, 0, 0]]
const CORNERS = [0, 1, 2, 3, 4, 5, 6, 7].flatMap(face => {
  const [ax, ay, bx, by] = ENDS[face % 4], low = face < 4 ? 0 : 1
  return [ax, ay, low, face, bx, by, low, face, bx, by, low + 1, face, ax, ay, low + 1, face]
})
const FACES = [0, 1, 2, 3, 4, 5, 6, 7].flatMap(face => [0, 1, 2, 0, 2, 3].map(corner => face * 4 + corner))

// How many pixels the picture has to one of the page: as many as the screen, up to two, as long as frames come in time.
// When they don't it takes fewer, in steps too small to jump at the eye, and holds on to them for long, so that it never
// goes back and forth. A graphics chip can't be asked how busy it is, so this goes by the time from one frame to the next.
export class Sharpness {
  #step = 0
  #seen = { frames: 0, late: 0, time: 0 }
  // How long a frame took before the first step down.
  #before = 0
  // How long it has been calm, how long it must be before a step up, and how much is still to pass unseen, in milliseconds.
  #calm = 0
  #patience = PATIENCE
  #rest = 0
  constructor() { this.restart() }
  // Another town, or another size of the page, may be easier to draw. The first moments are slow whatever the size.
  restart() {
    this.#step = 0
    this.#patience = PATIENCE
    this.#settle(1500)
  }
  #settle(ms) {
    this.#seen = { frames: 0, late: 0, time: 0 }
    this.#calm = 0
    this.#rest = ms
  }
  // The pixels for one of the page on a screen that has `ratio`.
  at(ratio) {
    const most = Math.min(ratio, 2)
    return Math.max(Math.min(most, FEWEST), most * STEPS[this.#step])
  }
  // One frame on: it came `passed` ms after the one before, and the page itself worked `busy` ms on that one.
  note(passed, busy, ratio) {
    // A page that was hidden, or worked for long itself, says nothing about the graphics chip.
    if (passed > 250) this.#settle(Math.max(this.#rest, 1000))
    if (passed > 250 || busy > 11) return
    if (this.#rest > 0) { this.#rest -= passed; return }
    const seen = this.#seen
    seen.frames++
    seen.time += passed
    if (passed > LATE) seen.late++
    if (seen.frames < 45) return
    const took = seen.time / seen.frames, slow = seen.late > seen.frames * 0.1, calm = this.#calm + seen.time
    this.#settle(0)
    if (slow) {
      const now = this.at(ratio)
      if (!this.#step) this.#before = took
      if (this.#step < STEPS.length - 1) this.#step++
      // At the last step and hardly faster for it: the pixels aren't what takes so long, or the screen shows no more
      // frames than this, as a phone does to save its battery. Then the picture may as well be sharp.
      if (this.at(ratio) === now && this.#step) {
        if (took > this.#before * 0.9) { this.#step = 0; this.#rest = this.#patience *= 3 }
      } else this.#settle(200)
    } else if (this.#step) {
      this.#calm = calm
      if (calm < this.#patience) return
      // Each time that this turns out too much, it takes longer before the next.
      this.#step--
      this.#patience *= 3
      this.#settle(200)
    }
  }
}

export class Painter {
  // Where everybody was before the last ticks and after them, and how far aside of the middle of
  // the street they are shown, all in units. A person shown now sits between the first two.
  #from = new Int32Array(0)
  #to = new Int32Array(0)
  #aside = new Float32Array(0)
  #ticks = 0
  shown = 0
  walkers = new Uint32Array(7)
  // What is going up or down now, and the dust in the air.
  #moving = []
  #puffs = []
  // The festivals and markets that stand now, by their park. The river's level, and the bridges that are shut for it:
  // since when, and whether they are under water by now.
  #fairs = new Map()
  #level = 0
  #wet = new Map()
  // How many ticks went by since `at`, and from that how many times faster than normal the town lives.
  #pace = { ticks: 0, at: 0, times: 1 }
  gpuMs = 0

  constructor(canvas) {
    this.canvas = canvas
    // The graphics chip can be taken away, by sleep for one: everything on it is then made again.
    // Until then the calls to it do nothing, but asking it for a number gives none, so nothing is drawn.
    canvas.addEventListener("webglcontextlost", e => { e.preventDefault(); this.lost = true })
    canvas.addEventListener("webglcontextrestored", () => { this.lost = false; this.#start(); if (this.city) this.show(this.city, this.words) })
    this.#start()
  }
  #start() {
    const gl = this.canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "low-power" })
    if (!gl) throw new Error("This browser can’t draw the city: it needs WebGL 2.")
    this.programs = Object.fromEntries(Object.entries(SHADERS).map(([name, [vertex, fragment]]) => [name, program(gl, name, vertex, fragment)]))
    this.frame = new Float32Array(44)
    this.frameBuffer = gl.createBuffer()
    this.stripBuffer = gl.createBuffer()
    for (const buffer of [this.stripBuffer, this.frameBuffer]) {
      gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, buffer)
      gl.bufferData(gl.UNIFORM_BUFFER, this.frame.byteLength, gl.DYNAMIC_DRAW)
    }
    this.corners = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, this.corners)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(CORNERS), gl.STATIC_DRAW)
    this.faces = gl.createBuffer()
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.faces)
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(FACES), gl.STATIC_DRAW)
    const noise = new Uint8Array(256 * 256)
    for (let y = 0, i = 0; y < 256; y++) for (let x = 0; x < 256; x++, i++) noise[i] = grain(x, y)
    this.textures = [
      picture(gl, 0, gl.RGBA8, FIELD.w, FIELD.h, gl.RGBA, null, gl.LINEAR, gl.CLAMP_TO_EDGE),
      picture(gl, 1, gl.RGBA8, FIELD.w, FIELD.h, gl.RGBA, null, gl.LINEAR, gl.CLAMP_TO_EDGE),
      picture(gl, 2, gl.R8, 256, 256, gl.RED, noise, gl.LINEAR, gl.REPEAT),
      picture(gl, 3, gl.R8, MAX_BUILDINGS, 1, gl.RED, null, gl.NEAREST, gl.CLAMP_TO_EDGE),
      // These two are only made at the first flood: see #soak.
      picture(gl, 5, gl.RG8, 1, 1, gl.RG, new Uint8Array(2), gl.LINEAR, gl.CLAMP_TO_EDGE),
      picture(gl, 6, gl.RG8, 1, 1, gl.RG, new Uint8Array(2), gl.LINEAR, gl.CLAMP_TO_EDGE),
    ]
    this.wetTarget = this.course = null
    this.glowTarget = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.glowTarget)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.textures[1], 0)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    this.crowd = gl.createVertexArray()
    this.crowdBuffer = gl.createBuffer()
    this.nothing = gl.createVertexArray()
    this.pictures = this.parts = this.names = this.query = null
    this.layers = {}
    this.timer = gl.getExtension("EXT_disjoint_timer_query_webgl2")
    this.gl = gl
  }

  // Shows a new town, or one that the graphics chip forgot. After a change to it, `changed` is enough.
  show(city, words) {
    this.city = city
    this.words = words
    this.gl.deleteTexture(this.names)
    this.names = null
    this.lettered = []
    this.#letter()
    const seed = city.seed, town = this.town = layOut(city, seed, words, this.lettered)
    this.#moving = []
    this.#puffs = []
    this.#fairs.clear()
    this.#wet.clear()
    this.#level = 0
    this.#pace = { ticks: 0, at: performance.now(), times: 1 }
    // Another town has another river, and stands in it already if it floods.
    this.course = null
    this.settled = this.soaked = this.placed = false
    this.crowded = Math.max(4, city.count / city.buildingCount)
    this.#ground([0, 0, FIELD.w, FIELD.h])
    // This packs the town as well. Nothing has changed, but the first time takes twice as long as the next,
    // and here nobody waits for it with a finger on the button.
    this.changed(-1, true)
    for (const name of ["way", "plan", "dust", "waves", "bursts"]) this.#layer(name, new Float32Array(0), 2)
    for (const [sort, size] of Object.entries(FAIR_SIZES)) this.#layer(`fair-${sort}`, new Float32Array(0), size / 4)
    const { gl } = this, { count, people: p } = city
    this.#from = new Int32Array(count * 2)
    this.#to = new Int32Array(count * 2)
    this.#aside = new Float32Array(count * 2)
    this.lane = new Float32Array(count)
    this.looks = new Uint32Array(count)
    this.#faces()
    this.ids = new Int32Array(count)
    this.packed = new ArrayBuffer(count * 12)
    this.floats = new Float32Array(this.packed)
    this.words32 = new Uint32Array(this.packed)
    for (let i = 0, k = 0; i < count; i++, k += P.size) {
      const place = p[k + P.place]
      // Most keep to the pavement on their right, and a crowd fills the road as well.
      this.lane[i] = MAP.unit * (0.36 - 0.24 * (hash(seed, 12, i) / 2 ** 32) ** (count > 5000 ? 1 : 2.5))
      this.#from[i * 2] = this.#to[i * 2] = p[k]
      this.#from[i * 2 + 1] = this.#to[i * 2 + 1] = p[k + 1]
      if (p[k + P.walking]) continue
      this.#aside[i * 2] = town.entries[place * 2] + this.#apart(i)
      this.#aside[i * 2 + 1] = town.entries[place * 2 + 1] + this.#apart(i)
    }
    placeWalkers(city, this.lane, this.#aside)
    this.lit = new Uint8Array(MAX_BUILDINGS)
    this.litAt = this.drawnAt = -Infinity
    gl.bindVertexArray(this.crowd)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.crowdBuffer)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 12, 0)
    gl.vertexAttribDivisor(0, 1)
    gl.enableVertexAttribArray(1)
    gl.vertexAttribIPointer(1, 1, gl.UNSIGNED_INT, 12, 8)
    gl.vertexAttribDivisor(1, 1)
    gl.bindVertexArray(null)
  }

  // How many people each building lights all its windows for: those who belong there, or a good crowd.
  #count() {
    const { buildingCount, buildings: b, people: p, count } = this.city, room = this.room = new Float32Array(buildingCount).fill(this.crowded)
    for (let i = 0, k = 0; i < count; i++, k += P.size) {
      room[p[k + P.home]] += 0.8
      if (p[k + P.work] >= 0) room[p[k + P.work]] += 0.7
    }
    this.isPark = Uint8Array.from({ length: buildingCount }, (_, n) => b[n * B.size + B.kind] === KIND.park)
  }

  // Shows what a change did to the town: building `n` came or went, or with -1 the streets are others.
  // The rest stays as it lies, and so do the people. With `still` nothing moves on the way.
  changed(n, still) {
    this.#letter()
    const { town } = this, was = town.lots[n], { come, gone, windows } = n < 0 ? town.pave() : town.raise(n), lot = town.lots[n], now = performance.now()
    for (const window of windows) this.#ground(window)
    this.#count()
    // The river goes round other lots now.
    this.soaked = false
    // Cleared while it was still going up: it goes down from its full height, but only once.
    if (was) this.#moving = this.#moving.filter(m => !m.lots?.has(n))
    if (!still) {
      const apart = { lots: new Set(was ? [] : [n]), trees: new Set(come) }
      this.#moving.push({ since: now, lasts: RISE, up: true, ...apart, items: sort => [...was || !lot ? [] : lot[sort], ...sort === "tops" ? come.flatMap(tile => [...town.tree(tile)]) : []] },
        { since: now, lasts: SINK, up: false, items: sort => [...was ? was[sort] : [], ...sort === "tops" ? gone : []] })
      if (lot) this.#dust(was?.rect ?? lot.rect, was ? 1 : 0.6, now)
    }
    this.#pack()
  }
  // Dust all round a lot, `thick` from 0 to 1.
  #dust([x0, y0, x1, y1], thick, since) {
    const w = x1 - x0, h = y1 - y0, puffs = Math.round((w + h) * 2.5)
    for (let i = 0; i < puffs; i++) {
      const turn = i * 2.4, out = 0.3 + 0.7 * (i * 0.618 % 1), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2
      this.#puffs.push({ since: since + i % 4 * 40, x: cx + Math.cos(turn) * w * 0.5 * out, y: cy + Math.sin(turn) * h * 0.5 * out, dx: Math.cos(turn), dy: Math.sin(turn), wide: 0.5 + 0.5 * (i * 0.755 % 1), thick })
    }
  }
  // Sends a part of the picture of the ground to the graphics chip.
  #ground([x0, y0, x1, y1]) {
    const { gl } = this
    gl.activeTexture(gl.TEXTURE0)
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, FIELD.w)
    gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, x0)
    gl.pixelStorei(gl.UNPACK_SKIP_ROWS, y0)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, x0, y0, x1 - x0, y1 - y0, gl.RGBA, gl.UNSIGNED_BYTE, this.town.field)
    for (const what of [gl.UNPACK_ROW_LENGTH, gl.UNPACK_SKIP_PIXELS, gl.UNPACK_SKIP_ROWS]) gl.pixelStorei(what, 0)
  }
  // Sends the whole town, with whatever is going up or down at the end of each list, where #move finds it.
  #pack() {
    const apart = this.#moving.length ? { lots: new Set(this.#moving.flatMap(m => [...m.lots ?? []])), trees: new Set(this.#moving.flatMap(m => [...m.trees ?? []])) } : NOTHING_APART
    this.risen = {}
    for (const [sort, size] of Object.entries(SIZES)) {
      const rest = this.town.all(sort, apart), moving = RISING.has(sort) ? this.#moving.map(m => m.items(sort)) : [], all = new Float32Array(rest.length + moving.reduce((sum, m) => sum + m.length, 0))
      all.set(rest)
      this.risen[sort] = { at: rest.length, moving }
      this.#layer(sort, all, size / 4)
    }
    this.tallest = this.town.tallest()
    this.drawnAt = -Infinity
  }
  // Moves what goes up or down on to where it is by now.
  #move(now) {
    const { gl } = this, over = this.#moving.filter(m => now - m.since >= m.lasts)
    if (over.length) {
      this.#moving = this.#moving.filter(m => !over.includes(m))
      this.#pack()
    }
    if (!this.#moving.length) return
    for (const [sort, { at, moving }] of Object.entries(this.risen)) {
      const all = []
      moving.forEach((items, i) => {
        const { since, lasts, up } = this.#moving[i], t = (now - since) / lasts, part = up ? 1 - (1 - t) ** 3 : 1 - t * t, size = SIZES[sort]
        // How high a block starts and ends and how far its roof rises, or how wide and how high a tree is.
        const grown = sort === "tops" ? [2, 3] : [4, 5, 6]
        items.forEach((v, k) => all.push(grown.includes(k % size) ? v * part : v))
      })
      if (!all.length) continue
      gl.bindBuffer(gl.ARRAY_BUFFER, this.layers[sort].buffer)
      gl.bufferSubData(gl.ARRAY_BUFFER, at * 4, new Float32Array(all))
    }
    this.drawnAt = -Infinity
  }
  #blow(now) {
    if (!this.#puffs.length) return
    this.#puffs = this.#puffs.filter(p => now - p.since < DUST)
    this.#layer("dust", new Float32Array(this.#puffs.flatMap(({ since, x, y, dx, dy, wide, thick }) => {
      const t = Math.max(0, now - since) / DUST, far = 0.9 * (1 - (1 - t) ** 2), r = wide * (0.35 + 0.9 * t)
      return [x + dx * far - r, y + dy * far - r, x + dx * far + r, y + dy * far + r, 0xe6d9bd, thick * 0.6 * (1 - t) ** 1.5 * Math.min(1, t * 9), PATCH.dust, 0]
    })), 2)
  }

  // Looks up what happens in the town: which fairs stand in its parks, or go up or come down, and how high the river is.
  #happen(now) {
    const { city, town, isPark } = this, events = city.events, buildings = city.buildings, streets = city.streets, fairs = this.#fairs, on = new Set()
    const standing = fairs.size > 0, changed = []
    let rose = 0
    this.#level = 0
    for (let at = 0; at < events.length; at += E.size) {
      const [kind, n, told, starts, ends, state, , level] = events.subarray(at, at + E.size), times = { told, starts, ends }
      if (kind === EVENT.flood && state === STATE.now) {
        this.#level = level / 1000
        rose = starts
      }
      if (kind !== EVENT.festival && kind !== EVENT.market || grown(0, city.tick, times) < 0) continue
      const key = `${n} ${kind} ${starts}`, cleared = buildings[n * B.size + B.kind] === KIND.gone
      if (!fairs.has(key)) {
        if (cleared) continue
        fairs.set(key, { ...town.fair(n, kind), n, kind, times, parts: [], cleared: 0 })
      }
      const fair = fairs.get(key)
      on.add(key)
      if (cleared) fair.cleared ||= now
      fair.open = !cleared && city.tick >= starts && city.tick < ends
      // Up as far as its hour says, and gone as fast as its park when that is cleared away under it. The event then ends at
      // once, even one that was to begin later, so this goes by the hours it had.
      const left = fair.cleared ? Math.max(0, 1 - ((now - fair.cleared) / SINK) ** 2) : 1, parts = fair.pieces.map(({ order }) => left * Math.max(0, grown(order, city.tick, fair.times)))
      if (parts.some((part, i) => part !== fair.parts[i])) { fair.parts = parts; changed.push(fair.rect) }
      if (!cleared) isPark[n] = 2
    }
    for (const [key, { n, rect }] of fairs) if (!on.has(key)) {
      fairs.delete(key)
      if (isPark[n]) isPark[n] = 1
      changed.push(rect)
    }
    if (changed.length) {
      this.#pitch()
      this.pitched = { rects: new Set([...this.pitched?.rects ?? [], ...changed]), at: now }
    }
    // With the first fair or without the last one, all depths are others: see `low` in draw.
    if (standing !== fairs.size > 0) this.drawnAt = -Infinity

    // A bridge is shut first, and has its sign. The water comes over it from the middle once everybody has got off, and leaves it the other way round.
    const wet = this.#wet, since = this.settled ? now : -Infinity, shut = []
    for (let s = 0; s < city.streetCount; s++) if (streets[s * S.size + S.wet]) shut.push(s)
    for (const s of shut) if (!wet.get(s)?.shut) {
      wet.set(s, { shut: true, signed: since, due: rose + SHUT_AT[Math.min(shut.length, SHUT_AT.length) - 1] + GETTING_OFF, under: false, since: -Infinity })
      this.soaked = false
    }
    for (const [s, bridge] of wet) {
      if (bridge.shut && !shut.includes(s)) { bridge.shut = false; bridge.signed = since; this.soaked = false }
      const under = bridge.shut && city.tick >= bridge.due
      if (under !== bridge.under) { bridge.under = under; bridge.since = since; this.soaked = false }
    }
    this.settled = true
    if (!this.soaked && (this.#level || wet.size)) this.#soak(now)
  }
  // Sends all that stands at the fairs, each piece as far up as it is by now.
  #pitch() {
    const grow = {
      // How high a block starts and ends and how far its roof rises, how wide and high a tent is, how far a light reaches, and how high a string hangs.
      blocks: [4, 5, 6], tops: [2, 3], glows: [4], patches: [], lights: [2],
    }
    for (const [sort, size] of Object.entries(FAIR_SIZES)) {
      const all = []
      for (const { pieces, parts } of this.#fairs.values()) pieces.forEach(({ part }, i) => {
        const g = parts[i], items = part[sort]
        if (g > 0) for (let at = 0; at < items.length; at += size) {
          const item = items.slice(at, at + size)
          if (g < 1) {
            for (const k of grow[sort]) item[k] *= g
            // A patch spreads from its middle. A string ends as high as it hangs, and any other light is as large as it is far up.
            if (sort === "patches") for (const k of [0, 1]) { const mid = (item[k] + item[k + 2]) / 2; item[k] = mid + (item[k] - mid) * g; item[k + 2] = mid + (item[k + 2] - mid) * g }
            if (sort === "lights" && item[7] !== LIGHT.beam) item[item[7] === LIGHT.bulb ? 6 : 4] *= g
          }
          all.push(...item)
        }
      })
      this.#layer(`fair-${sort}`, new Float32Array(all), size / 4)
    }
    this.litAt = -Infinity
  }
  // Draws the picture of where the river stands on bridges, and which lots it goes round.
  #soak(now) {
    const { gl, town } = this, items = [], waves = [], wet = this.#wet
    if (!this.wetTarget) {
      this.wetTarget = gl.createFramebuffer()
      gl.deleteTexture(this.textures[4])
      this.textures[4] = picture(gl, 5, gl.RG8, FIELD.w, FIELD.h, gl.RG, null, gl.LINEAR, gl.CLAMP_TO_EDGE)
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.wetTarget)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.textures[4], 0)
    }
    if (!this.course) {
      this.course = town.stream()
      gl.deleteTexture(this.textures[5])
      this.textures[5] = picture(gl, 6, gl.RG8, MAP.w, MAP.h, gl.RG, this.course, gl.LINEAR, gl.CLAMP_TO_EDGE)
    }
    for (const { rect, patches } of town.lots) if (patches.length) items.push(...rect, 1, 0, 0, 0)
    this.soaked = true
    for (const [s, { shut, signed, under, since }] of wet) {
      const [sign, water] = [[shut, signed], [under, since]].map(([on, from]) => {
        const t = Math.min(1, (now - from) / SPILL)
        if (t < 1) this.soaked = false
        return on ? 1 - (1 - t) ** 2 : 1 - t * t
      })
      const { rect, mid: [x, y] } = town.drowned(s, water), r = 0.36 * sign
      if (water > 0) items.push(...rect, 0, 0, 0, 0)
      if (sign > 0) waves.push(x - r, y - r, x + r, y + r, 0xffd147, sign, PATCH.drowned, 0x23304f)
      else if (!shut) wet.delete(s)
    }
    this.#layer("drowned", new Float32Array(items), 2)
    this.#layer("waves", new Float32Array(waves), 2)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.wetTarget)
    gl.viewport(0, 0, FIELD.w, FIELD.h)
    gl.clearColor(0, 0, 0, 1)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.disable(gl.DEPTH_TEST)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE)
    gl.blendEquation(gl.MAX)
    this.#paint("DROWNED", "drowned")
    gl.blendEquation(gl.FUNC_ADD)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    this.drawnAt = -Infinity
  }
  // The fireworks at `time`, in ticks, and the light they throw on the town: where it comes from, and its colour.
  #celebrate(time) {
    const items = [], from = [0, 0], light = [0, 0, 0]
    let most = 0
    if (!calm.matches && this.#pace.times) for (const { rect, kind, times, n, cleared } of this.#fairs.values()) {
      if (kind !== EVENT.festival || cleared) continue
      for (const { x, y, age, wide, one, two, seed } of fireworks(rect, times, this.city.seed + n * 7919, time, this.#pace.times)) {
        items.push(x, y, 5.5, wide, age, one, two, seed)
        const t = (age - CLIMB) / (1 - CLIMB), shine = t > 0 ? Math.min(1, t / 0.07) * Math.exp(-t * 4.5) : 0
        most += shine
        from[0] += x * shine
        from[1] += y * shine
        for (const k of [0, 1, 2]) light[k] += (0.3 + 0.7 * (one >> 16 - k * 8 & 255) / 255) * shine * 0.75
      }
    }
    if (items.length || this.layers.bursts.count) this.#layer("bursts", new Float32Array(items), 2)
    return most ? [from[0] / most, from[1] / most, 1 / 90, 0, ...light.map(v => Math.min(0.8, v)), 1] : [0, 0, 1, 0, 0, 0, 0, 0]
  }
  // How many times faster than normal the town lives, from the ticks that went by. It stays when the town is paused, so that nothing jumps then.
  #timed(now) {
    const pace = this.#pace, passed = now - pace.at
    if (passed < 250) return
    const rate = pace.ticks / passed * 1000
    // While a town catches up its days fly by, too fast for fireworks.
    if (rate || !pace.times) pace.times = rate < 100 ? 1 : rate < 400 ? 4 : rate < 1700 ? 16 : 0
    pace.at = now
    pace.ticks = 0
  }

  // The pictures the size of the page. The town is drawn on `stage` with two samples to a pixel,
  // which smooths the edges of roofs and shade; four cost twice as much and look hardly better.
  // `kept` holds the result, and `next` the one that comes after it, strip by strip. Every frame `now` takes a copy of what
  // is kept and gets the people on top. It shares the depth of `kept`, so buildings still hide people, and there is one for each.
  #size(width, height) {
    const { gl, canvas } = this, samples = Math.min(2, gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGB8, gl.SAMPLES)[0])
    canvas.width = width
    canvas.height = height
    for (const picture of this.pictures ?? []) gl.deleteFramebuffer(picture)
    for (const part of this.parts ?? []) gl.deleteRenderbuffer(part)
    this.parts = []
    const part = (format, samples) => {
      const made = gl.createRenderbuffer()
      gl.bindRenderbuffer(gl.RENDERBUFFER, made)
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, width, height)
      this.parts.push(made)
      return made
    }
    const picture = (samples, depth) => {
      const made = gl.createFramebuffer(), color = part(gl.RGB8, samples)
      gl.bindFramebuffer(gl.FRAMEBUFFER, made)
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, color)
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, depth)
      return made
    }
    this.stage = picture(samples, part(gl.DEPTH24_STENCIL8, samples))
    ;[this.kept, this.next] = [0, 1].map(() => { const depth = part(gl.DEPTH24_STENCIL8, 0); return { town: picture(0, depth), now: picture(0, depth) } })
    this.pictures = [this.stage, ...[this.kept, this.next].flatMap(({ town, now }) => [town, now])]
    this.drawnAt = -Infinity
  }
  #copy(from, to, what, x0 = 0, y0 = 0, x1 = this.canvas.width, y1 = this.canvas.height) {
    const { gl } = this
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from)
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to)
    gl.blitFramebuffer(x0, y0, x1, y1, x0, y0, x1, y1, what, gl.NEAREST)
    // The stage always starts empty. A phone, which draws in tiles, needn't write it to memory and read it back when told so.
    if (from === this.stage) gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_STENCIL_ATTACHMENT])
  }
  // Letters the names of the streets that have none on the picture yet, one above the other, and
  // notes how wide each came out. There is room for some more, since a town can get new streets.
  #letter() {
    const { gl, lettered, words: { streets } } = this, most = Math.floor(gl.getParameter(gl.MAX_TEXTURE_SIZE) / NAME.high)
    if (!this.names || streets.length > this.rows && this.rows < most) {
      this.rows = Math.min(most, streets.length + 30)
      gl.deleteTexture(this.names)
      this.names = picture(gl, 4, gl.R8, NAME.wide, NAME.high * this.rows, gl.RED, new Uint8Array(NAME.wide * NAME.high * this.rows), gl.LINEAR, gl.CLAMP_TO_EDGE)
      lettered.length = 0
    }
    const first = lettered.length, names = streets.slice(first, this.rows)
    // The chip has no room for more: those streets do without their name on the road.
    while (lettered.length < streets.length) lettered.push(0)
    if (!names.length) return
    const page = new OffscreenCanvas(NAME.wide, NAME.high * names.length), g = page.getContext("2d", { willReadFrequently: true })
    g.font = `600 ${NAME.high * 0.72}px "Avenir Next", Avenir, "Century Gothic", "Trebuchet MS", "Adwaita Sans", sans-serif`
    g.letterSpacing = "3px"
    g.textBaseline = "middle"
    g.fillStyle = "#fff"
    names.forEach((name, i) => {
      g.fillText(name.toUpperCase(), 2, (i + 0.54) * NAME.high, NAME.wide - 4)
      lettered[first + i] = Math.min(NAME.wide, Math.ceil(g.measureText(name.toUpperCase()).width) + 4)
    })
    const pixels = g.getImageData(0, 0, page.width, page.height).data, ink = new Uint8Array(page.width * page.height)
    for (let i = 0; i < ink.length; i++) ink[i] = pixels[i * 4 + 3]
    gl.activeTexture(gl.TEXTURE4)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, first * NAME.high, page.width, page.height, gl.RED, gl.UNSIGNED_BYTE, ink)
  }
  // A buffer of things to draw many of, each `size` groups of four numbers.
  #layer(name, items, size) {
    const { gl } = this, layer = this.layers[name] ??= { array: gl.createVertexArray(), buffer: gl.createBuffer() }
    gl.bindVertexArray(layer.array)
    gl.bindBuffer(gl.ARRAY_BUFFER, layer.buffer)
    gl.bufferData(gl.ARRAY_BUFFER, items, gl.STATIC_DRAW)
    for (let i = 0; i < size; i++) {
      gl.enableVertexAttribArray(i)
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, size * 16, i * 16)
      gl.vertexAttribDivisor(i, 1)
    }
    if (size === 3) {
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.faces)
      gl.bindBuffer(gl.ARRAY_BUFFER, this.corners)
      gl.enableVertexAttribArray(3)
      gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 0, 0)
    }
    gl.bindVertexArray(null)
    layer.count = items.length / (size * 4)
  }
  #paint(shader, name, vertices = 6) {
    const { gl } = this, { array, count } = this.layers[name]
    if (!count) return
    gl.useProgram(this.programs[shader])
    gl.bindVertexArray(array)
    if (shader === "BLOCK") gl.drawElementsInstanced(gl.TRIANGLES, FACES.length, gl.UNSIGNED_SHORT, 0, count)
    else gl.drawArraysInstanced(gl.TRIANGLES, 0, vertices, count)
  }

  // Marks the way to a door, a strip along each piece of street, and puts a frame around some lots.
  mark(points, color, lots) {
    const out = [], r = 0.075, unit = MAP.unit, b = this.city.buildings
    for (let i = 1; i < points.length; i++) {
      const [ax, ay] = points[i - 1], [bx, by] = points[i]
      if (ax === bx && ay === by) continue
      out.push(Math.min(ax, bx) / unit - r, Math.min(ay, by) / unit - r, Math.max(ax, bx) / unit + r, Math.max(ay, by) / unit + r, color, bx < ax || by < ay ? -1 : 0, 8, color)
    }
    for (const n of lots) {
      if (b[n * B.size + B.kind] === KIND.gone) continue
      const x = b[n * B.size + B.x], y = b[n * B.size + B.y]
      out.push(x - 0.08, y - 0.08, x + b[n * B.size + B.w] + 0.08, y + b[n * B.size + B.h] + 0.08, 0xffffff, 0.2, 9, 0)
    }
    this.#layer("way", new Float32Array(out), 2)
  }
  // Shows what a tool is about to do: areas in tiles, each with the colour of its rim and of the rest.
  plan(areas) {
    this.#layer("plan", new Float32Array(areas.flatMap(({ area, rim, fill, round = 0.15 }) => [...area, rim, round, PATCH.plan, fill])), 2)
  }

  // Birthdays can change both hair and height.
  #faces() {
    const { count, seed, people } = this.city
    for (let i = 0; i < count; i++) {
      const age = people[i * P.size + P.age], look = lookOf(seed, i, age)
      this.looks[i] = (look.hair * SKIN.length + look.skin | (age < 18 ? 128 : 0)) << 24 >>> 0
    }
  }
  // The city moved on by `ticks`. Drawing goes from where people were to where they are.
  moved(ticks) {
    const last = this.city.tick - 1
    if (last >= TICKS_PER_DAY && last % TICKS_PER_DAY < ticks) this.#faces()
    const p = this.city.people, from = this.#to, to = this.#from
    for (let i = 0, k = 0; i < to.length; i += 2, k += P.size) { to[i] = p[k]; to[i + 1] = p[k + 1] }
    this.#from = from
    this.#to = to
    this.#ticks = ticks
    this.#pace.ticks += ticks
    this.fresh = true
  }
  // Where person `i` is shown, in tiles.
  spot(i, part) {
    const t = this.#ticks ? (this.#ticks - 1 + part) / this.#ticks : 1
    return [0, 1].map(d => (this.#from[i * 2 + d] + (this.#to[i * 2 + d] - this.#from[i * 2 + d]) * t + this.#aside[i * 2 + d]) / MAP.unit)
  }
  // The person shown nearest to a spot, or -1 when nobody is within `reach` tiles.
  personAt(x, y, reach) {
    let best = -1, near = reach * reach
    for (let i = 0; i < this.shown; i++) {
      const d = (this.floats[i * 3] - x) ** 2 + (this.floats[i * 3 + 1] - y) ** 2
      if (d < near) { near = d; best = this.ids[i] }
    }
    return best
  }

  // People go through a door side by side, not all along one line.
  #apart(i) { return i & 1 ? this.lane[i] : -this.lane[i] }

  // Puts everybody who is out, or in a park, in the list to draw.
  #gather(part, view, beat) {
    const { people: p, count } = this.city, from = this.#from, to = this.#to, aside = this.#aside, { floats, words32, looks, lane, ids, isPark, walkers } = this
    const { entries } = this.town, parks = this.city.buildings, ticks = this.fresh ? this.#ticks : 0, t = this.#ticks ? (this.#ticks - 1 + part) / this.#ticks : 1
    // The first time everybody is where they belong at once.
    const quick = this.placed ? 1 - Math.exp(-ticks * 0.16) : 1, slow = this.placed ? 1 - Math.exp(-ticks * 0.035) : 1, time = this.city.tick * 0.0011
    const fairs = [...this.#fairs.values()].filter(fair => !fair.cleared), hosts = new Map(fairs.map(fair => [fair.n, fair])), tick = this.city.tick, sway = calm.matches ? 0 : 0.05, at = [0, 0]
    for (const fair of fairs) {
      fair.playing = 0
      // A few guests keep to the best places. As more come they spread out, now and then rather than each time somebody comes in.
      fair.among = Math.min(fair.spots.length / 4, 2 ** Math.ceil(Math.log2(8 + 2.5 * parks[fair.n * B.size + B.inside])))
    }
    this.fresh = false
    this.placed = true
    walkers.fill(0)
    let n = 0
    for (let i = 0, k = 0, j = 0; i < count; i++, k += P.size, j += 2) {
      const out = p[k + P.walking] === 1, place = p[k + P.place], doing = p[k + P.doing], dx = to[j] - from[j], dy = to[j + 1] - from[j + 1]
      let ax = aside[j], ay = aside[j + 1], goX, goY, fair = null, stands = null, lookX = 0, lookY = 0, coat = doing << 16
      if (out) {
        walkers[doing]++
        // On the right of the way they go. Standing still they stay where they are.
        if (dx === 0 && dy === 0) { goX = ax; goY = ay }
        else if (Math.abs(dx) > Math.abs(dy)) { goX = 0; goY = dx > 0 ? lane[i] : -lane[i] }
        else { goX = dy > 0 ? -lane[i] : lane[i]; goY = 0 }
        // Somebody who has just left a fair still goes round what stands there.
        if (fairs.length && Math.abs(ax) + Math.abs(ay) > 200) stands = fairs.find(({ rect }) => p[k] + ax > rect[0] * MAP.unit && p[k] + ax < rect[2] * MAP.unit && p[k + 1] + ay > rect[1] * MAP.unit && p[k + 1] + ay < rect[3] * MAP.unit) ?? null
      } else if (isPark[place] === 2) {
        // A guest has a place at the fair, clear of whatever stands there: the first few play on the stage, and at a market everybody goes from stall to stall.
        fair = hosts.get(place)
        stands = fair
        const { spots, band, open, among } = fair, late = i % 64 * 4
        let x, y
        if (open && fair.playing < band.length) {
          [x, y, lookX, lookY] = band[fair.playing++]
          lookX -= x
          lookY -= y
          stands = null
        } else {
          const step = open && !fair.dances ? Math.floor((tick + i * 97) / 420) : 0, s = Math.min(among - 1, Math.max(0, Math.floor((i * 0.618034 % 1) ** 1.3 * among) + (step ? (step * 7 + i) % 9 - 4 : 0))) * 4
          x = spots[s] + (i * 0.754878 % 1 - 0.5) * 0.24
          y = spots[s + 1] + (i * 0.56984 % 1 - 0.5) * 0.24
          lookX = spots[s + 2]
          lookY = spots[s + 3]
        }
        goX = x * MAP.unit - p[k]
        goY = y * MAP.unit - p[k + 1]
        // Everybody has come in a colour of their own, and it shows a little after the start for one, and later for another.
        if (tick >= fair.times.starts + late && tick < fair.times.ends + late) coat = 7 << 16 | (i * 5 + (i >> 3)) % 8 << 19
      } else if (isPark[place]) {
        // Everyone in a park has a corner of their own and strolls about it, round the pond in the middle.
        const b = place * B.size, w = parks[b + B.w], h = parks[b + B.h], u = looks[i] >>> 24
        goX = (w - 1) * (i * 0.754878 % 1 - 0.5) + 0.4 * Math.sin(time * 9 + i + u)
        goY = (h - 1) * (i * 0.56984 % 1 - 0.5) + 0.4 * Math.cos(time * 7 + i * 1.7)
        const dry = Math.max(1, w < 4 || h < 4 ? 1 : 1.2 / Math.sqrt(goX * goX + goY * goY))
        goX = (parks[b + B.x] + w / 2 + goX * dry) * MAP.unit - p[k]
        goY = (parks[b + B.y] + h / 2 + goY * dry) * MAP.unit - p[k + 1]
      } else {
        const apart = this.#apart(i)
        goX = entries[place * 2] + apart
        goY = entries[place * 2 + 1] + apart
        if (Math.abs(goX - ax) + Math.abs(goY - ay) < 24) continue
      }
      const ease = Math.abs(goX - ax) + Math.abs(goY - ay) > 200 ? slow : quick, mx = (goX - ax) * ease, my = (goY - ay) * ease
      ax += mx
      ay += my
      if (stands && Math.abs(mx) + Math.abs(my) > 1) {
        at[0] = (p[k] + ax) / MAP.unit
        at[1] = (p[k + 1] + ay) / MAP.unit
        if (keepOut(stands, at)) { ax = at[0] * MAP.unit - p[k]; ay = at[1] * MAP.unit - p[k + 1] }
      }
      aside[j] = ax
      aside[j + 1] = ay
      let x = (from[j] + dx * t + ax) / MAP.unit, y = (from[j + 1] + dy * t + ay) / MAP.unit
      if (fair?.open && fair.dances) { x += sway * Math.sin(beat * (0.08 + 0.03 * (i % 5)) + i); y += sway * 0.7 * Math.cos(beat * (0.07 + 0.03 * (i % 3)) + i) }
      if (x < view[0] || x > view[2] || y < view[1] || y > view[3]) continue
      let hx = dx + mx, hy = dy + my
      // An unmoving walker faces along the pavement with the street on their left.
      if (out && !hx && !hy) { hx = ay; hy = -ax }
      const long = Math.sqrt(hx * hx + hy * hy)
      if (long > 0.5) { hx = hx / long * 127; hy = hy / long * 127 } else if (lookX || lookY) { const far = Math.hypot(lookX, lookY); hx = lookX / far * 127; hy = lookY / far * 127 } else if (out) { hx = 0; hy = 127 } else { hx = 127 * Math.sin(i); hy = 127 * Math.cos(i) }
      floats[n * 3] = x
      floats[n * 3 + 1] = y
      words32[n * 3 + 2] = (hx & 255 | (hy & 255) << 8 | coat | looks[i]) >>> 0
      ids[n++] = i
    }
    this.shown = n
  }

  // Occupied homes can send up smoke by day too. Only draw the map of lamp glows after dusk.
  #shine(light, now) {
    if (now - this.litAt <= 200) return
    this.litAt = now
    const { tick } = this.city
    const { gl, lit, room } = this, b = this.city.buildings, hour = tick % 14400 / 600, asleep = hour > 22.5 || hour < 5.5 ? 0.45 : 1
    for (let n = 0, i = 0; n < room.length; n++, i += B.size) {
      const inside = b[i + B.inside]
      lit[n] = inside > 0 ? Math.round(255 * Math.min(1, 0.22 + 0.78 * inside / room[n] * (b[i + B.kind] === KIND.home ? asleep : 1))) : 0
    }
    gl.activeTexture(gl.TEXTURE3)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, MAX_BUILDINGS, 1, gl.RED, gl.UNSIGNED_BYTE, lit)
    if (!light.lamps) return
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.glowTarget)
    gl.viewport(0, 0, FIELD.w, FIELD.h)
    gl.clearColor(0, 0, 0, 1)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE)
    this.#paint("GLOW", "glows")
    this.#paint("GLOW", "fair-glows")
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  }

  // Draws the city as `camera` sees it, `part` of the way through the last tick. `seconds` moves the water.
  draw(camera, part, seconds, density, sky) {
    const { gl, canvas, city, frame } = this
    if (this.lost) return
    const width = Math.round(camera.width * density), height = Math.round(camera.height * density), scale = camera.scale * density
    if (canvas.width !== width || canvas.height !== height || !this.pictures) this.#size(width, height)
    const now = performance.now()
    this.#timed(now)
    this.#happen(now)
    // What moves at a fair goes by the ticks, at the same pace whatever the speed.
    const time = city.tick - 1 + part, beat = time / (this.#pace.times || 1) % 36000, burst = this.#celebrate(time), wet = this.#wet.size > 0
    const light = lightAt(city.tick, Math.max(sky.gloom, this.#level)), corners = [[0, 0], [camera.width, camera.height]].map(([x, y]) => camera.toTown(x, y)), margin = 1 + 20 / scale
    this.#gather(part, [Math.min(corners[0][0], corners[1][0]) - margin, Math.min(corners[0][1], corners[1][1]) - margin, Math.max(corners[0][0], corners[1][0]) + margin, Math.max(corners[0][1], corners[1][1]) + margin], beat)

    const [a, b, c, d] = camera.turn, kx = 2 * scale / width, ky = -2 * scale / height, { lean } = camera
    const low = 1 - (Math.max(this.tallest, this.#fairs.size ? 2 : 0) + 0.5) * lean, deep = -2 * low / (1 - low), dot = (city.count > 20000 ? 2.3 : city.count > 4000 ? 3.5 : 5) * density
    const view = [a * kx, b * ky, c * kx, d * ky, camera.x, camera.y, camera.middle.x / camera.width * 2 - 1, 1 - camera.middle.y / camera.height * 2]
    const moved = view.some((v, i) => Math.abs(v - frame[i]) > 1e-6)
    frame.set([...view, lean, 0.999 - deep, deep, 1 / scale, ...light.sky, light.lamps, ...light.sun, seconds % 5000, ...light.toSun, density,
      ...light.cast, dot * Math.min(1.7, Math.max(1, scale / 14 / density) ** 0.5), light.lamps,
      this.#level, this.#level || wet ? 1 : 0, Math.max(this.#level, wet ? 0.5 : 0), calm.matches ? 0 : beat, ...burst])
    // Individual plumes disappear into the roofs when the camera pulls back.
    const smoke = Math.max(0, Math.min(1, (camera.scale - 10) / 14)) * [.58, 0, .72, 1][sky.season]
    frame.set([sky.season, sky.snow, smoke, sky.gloom], 40)
    gl.bufferSubData(gl.UNIFORM_BUFFER, 0, frame)

    const query = this.measure && this.timer && !this.query ? gl.createQuery() : null
    if (query) gl.beginQuery(this.timer.TIME_ELAPSED_EXT, query)
    this.#move(now)
    this.#blow(now)
    // While the view stands still only the people move from frame to frame. The light and the water
    // are slow, so the town itself is drawn again only so often. While the view moves there is
    // nothing to keep, and the people go straight on the stage.
    if (moved || this.drawnAt === -Infinity) {
      this.#shine(light, now)
      this.#town(light, 1 / scale, 0, 0, width, height)
      if (!moved) this.#copy(this.stage, this.kept.town, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
      this.drawnAt = moved ? -Infinity : now
      this.strips = null
    } else this.#renew(light, 1 / scale, now)
    this.pitched = this.strips && this.pitched
    if (!moved) this.#copy(this.kept.town, this.kept.now, gl.COLOR_BUFFER_BIT)
    const on = moved ? this.stage : this.kept.now
    gl.bindFramebuffer(gl.FRAMEBUFFER, on)
    gl.viewport(0, 0, width, height)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.depthMask(false)
    if (this.shown) {
      gl.enable(gl.DEPTH_TEST)
      gl.useProgram(this.programs.PEOPLE)
      gl.bindVertexArray(this.crowd)
      gl.bindBuffer(gl.ARRAY_BUFFER, this.crowdBuffer)
      gl.bufferData(gl.ARRAY_BUFFER, this.floats, gl.STREAM_DRAW, 0, this.shown * 3)
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.shown)
      gl.disable(gl.DEPTH_TEST)
    }
    if (smoke) {
      gl.enable(gl.DEPTH_TEST)
      this.#paint("SMOKE", "chimneys", 30)
      gl.disable(gl.DEPTH_TEST)
    }
    if (this.#fairs.size) {
      gl.enable(gl.DEPTH_TEST)
      this.#paint("WIRE", "fair-lights")
      this.#paint("FAIRY", "fair-lights")
      gl.disable(gl.DEPTH_TEST)
      this.#paint("SPARK", "bursts", MANY_SPARKS * 6)
    }
    for (const layer of ["dust", "signs", "waves", "way", "plan"]) this.#paint("PATCH", layer)
    this.#copy(on, null, gl.COLOR_BUFFER_BIT)
    if (query) { gl.endQuery(this.timer.TIME_ELAPSED_EXT); this.query = query }
    else if (this.query && gl.getQueryParameter(this.query, gl.QUERY_RESULT_AVAILABLE)) {
      this.gpuMs = gl.getQueryParameter(this.query, gl.QUERY_RESULT) / 1e6
      gl.deleteQuery(this.query)
      this.query = null
    }
  }

  // Draws the next strip of the next picture of the town, and shows it when it's whole.
  #renew(light, tiles, now) {
    const { gl, canvas: { width, height } } = this, both = gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT
    if (!this.strips && now - this.drawnAt > REDRAW) {
      this.#shine(light, now)
      // All strips have the light and the water of the first one.
      gl.bindBuffer(gl.UNIFORM_BUFFER, this.stripBuffer)
      gl.bufferSubData(gl.UNIFORM_BUFFER, 0, this.frame)
      this.strips = { light, done: 0 }
      this.drawnAt = now
    }
    let again = this.pitched?.at === now
    if (this.strips) {
      const { strips } = this, [y0, y1] = [strips.done, ++strips.done].map(n => Math.round(height * n / STRIPS))
      gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, this.stripBuffer)
      this.#town(strips.light, tiles, 0, y0, width, y1)
      gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, this.frameBuffer)
      this.#copy(this.stage, this.next.town, both, 0, y0, width, y1)
      if (strips.done === STRIPS) {
        ;[this.kept, this.next] = [this.next, this.kept]
        // What grew at a fair since the first strip isn't on all of them.
        again ||= Boolean(this.pitched)
        this.strips = null
      }
    }
    // A fair goes up and comes down in every frame. Only its own part of the picture is drawn again for that.
    if (again) for (const rect of this.pitched.rects) {
      const [x0, y0, x1, y1] = this.#reach(rect, light.cast)
      if (x0 >= x1 || y0 >= y1) continue
      this.#town(light, tiles, x0, y0, x1, y1)
      this.#copy(this.stage, this.kept.town, both, x0, y0, x1, y1)
    }
  }
  // The part of the screen that a fair on `rect` can show in, with its shade, in pixels from the bottom left.
  #reach([x0, y0, x1, y1], cast) {
    const { frame: f, canvas: { width, height } } = this, xs = [], ys = []
    for (const x of [x0 - AROUND, x1 + AROUND]) for (const y of [y0 - AROUND, y1 + AROUND]) for (const [z, fall] of [[0, 0], [HIGH, 0], [0, HIGH]]) {
      // As `project` in shaders.js.
      const dx = x + cast[0] * fall - f[4], dy = y + cast[1] * fall - f[5], w = 1 - z * f[8]
      xs.push(((f[0] * dx + f[2] * dy) / w + f[6] + 1) / 2 * width)
      ys.push(((f[1] * dx + f[3] * dy) / w + f[7] + 1) / 2 * height)
    }
    const within = (v, most) => Math.max(0, Math.min(most, v))
    return [within(Math.floor(Math.min(...xs)), width), within(Math.floor(Math.min(...ys)), height), within(Math.ceil(Math.max(...xs)), width), within(Math.ceil(Math.max(...ys)), height)]
  }
  // Draws all that stands still on a part of the stage. With few `tiles` to a pixel small things are big enough to see.
  #town(light, tiles, x0, y0, x1, y1) {
    const { gl, canvas } = this, close = tiles < 0.075
    const blocks = shader => { this.#paint(shader, "blocks", 18); this.#paint(shader, "fair-blocks", 18); if (close) this.#paint(shader, "small", 18) }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.stage)
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.depthMask(true)
    gl.clear(gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT)
    gl.enable(gl.SCISSOR_TEST)
    gl.scissor(x0, y0, x1 - x0, y1 - y0)
    // Buildings first: they hide a third of the ground, which then needn't be worked out.
    gl.disable(gl.BLEND)
    gl.enable(gl.DEPTH_TEST)
    gl.depthFunc(gl.LEQUAL)
    gl.enable(gl.CULL_FACE)
    gl.frontFace(gl.CW)
    blocks("BLOCK")
    gl.disable(gl.CULL_FACE)
    gl.depthMask(false)
    gl.useProgram(this.programs.GROUND)
    gl.bindVertexArray(this.nothing)
    gl.drawArrays(gl.TRIANGLES, 0, 6)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    this.#paint("PATCH", "patches")
    this.#paint("PATCH", "fair-patches")
    if (light.sun[0] > 0) {
      gl.enable(gl.STENCIL_TEST)
      gl.stencilFunc(gl.NOTEQUAL, 1, 255)
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE)
      gl.blendFunc(gl.DST_COLOR, gl.ZERO)
      blocks("SHADE")
      for (const layer of ["tops", "fair-tops"]) this.#paint("TOP_SHADE", layer, close ? 60 : 24)
      gl.disable(gl.STENCIL_TEST)
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    }
    this.#paint("TOP", "tops")
    this.#paint("TOP", "fair-tops")
    this.#paint("BULB", "bulbs")
    gl.disable(gl.DEPTH_TEST)
    gl.disable(gl.SCISSOR_TEST)
  }
}

function program(gl, name, vertex, fragment) {
  const made = gl.createProgram()
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type)
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(`${name}: ${gl.getShaderInfoLog(shader)}`)
    gl.attachShader(made, shader)
  }
  gl.linkProgram(made)
  if (!gl.getProgramParameter(made, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`${name}: ${gl.getProgramInfoLog(made)}`)
  gl.useProgram(made)
  gl.uniformBlockBinding(made, gl.getUniformBlockIndex(made, "Frame"), 0)
  ;["field", "glow", "grain", "litNow", "names", "drowned", "stream"].forEach((texture, unit) => gl.uniform1i(gl.getUniformLocation(made, texture), unit))
  return made
}

function picture(gl, unit, inside, width, height, format, bytes, filter, wrap) {
  const made = gl.createTexture()
  gl.activeTexture(gl.TEXTURE0 + unit)
  gl.bindTexture(gl.TEXTURE_2D, made)
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
  gl.texImage2D(gl.TEXTURE_2D, 0, inside, width, height, 0, format, gl.UNSIGNED_BYTE, bytes)
  for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, filter)
  for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, wrap)
  return made
}

// Soft random hills that repeat every 256 texels, in three sizes.
function grain(x, y) {
  let sum = 0
  for (const [cell, weight] of [[32, 0.5], [16, 0.3], [8, 0.2]]) {
    const wrap = 256 / cell, x0 = Math.floor(x / cell), y0 = Math.floor(y / cell), ease = t => t * t * (3 - 2 * t), u = ease(x / cell - x0), v = ease(y / cell - y0)
    const at = (i, j) => hash(7, cell, (y0 + j) % wrap * wrap + (x0 + i) % wrap) / 2 ** 32
    sum += weight * ((at(0, 0) * (1 - u) + at(1, 0) * u) * (1 - v) + (at(0, 1) * (1 - u) + at(1, 1) * u) * v)
  }
  return Math.round(sum * 255)
}
