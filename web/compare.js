// Each side has its own streets, light, crowds and weather. The two clocks always agree.
import { Camera } from "./camera.js"
import { B, MAP, P } from "./city.js"
import { Painter } from "./draw.js"
import { Futures } from "./futures.js"
import { StreetView, weather } from "./living.js"
import { portrait } from "./look.js"
import { wayAhead } from "./ways.js"
import { clock, weekday } from "./words.js"
import { writeLink } from "./replay.js"
import { download } from "./book.js"

const $ = id => document.getElementById(id)
const say = (node, text) => { if (node.textContent !== text) node.textContent = text }
const time = tick => weekday(tick) + " " + clock(tick)

class View {
  camera = new Camera()
  constructor(side) {
    const root = this.root = $("future").content.firstElementChild.cloneNode(true)
    this.side = side
    root.classList.add(side)
    this.scene = root.querySelector(".scene")
    this.pin = root.querySelector(".pin")
    this.numbers = root.querySelectorAll(".numbers span")
    this.caption = root.querySelector(".caption")
    this.memory = root.querySelector(".memory")
    this.painter = new Painter(root.querySelector(".land"))
    this.street = new StreetView(root.querySelector(".street"))
    $("worlds").append(root)
  }
  show(pair) {
    const { city, words, title } = pair[this.side]
    this.painter.show(city, words)
    this.root.querySelector("h3").textContent = title
    const save = this.root.querySelector(".export-future")
    save.ariaLabel = "Save replay · " + title
    save.onclick = () => download(writeLink(city, { sort: "person", number: pair.person, tab: "diary" }, 0))
  }
  update({ caption, memory, cutOff, commute, joy }) {
    say(this.caption, caption)
    say(this.memory, memory)
    say(this.numbers[0], cutOff.toLocaleString("en") + " cut off")
    say(this.numbers[1], commute + " min commute")
    say(this.numbers[2], Math.round(joy / 10) + "% joy")
  }
  draw(pair, lens, seconds, ticks) {
    const { city } = pair[this.side], { camera, painter, scene } = this
    const w = scene.clientWidth, h = scene.clientHeight
    if (!w || !h) return
    if (ticks) painter.moved(ticks)
    if (camera.width !== w || camera.height !== h)
      camera.resize(w, h, { left: 0, right: w, top: 0, bottom: h }, true)
    const i = pair.person, k = i * P.size, p = city.people, b = city.buildings, place = p[k + P.place], at = place * B.size
    const walks = p[k + P.walking], park = painter.isPark[place]
    const position = () => walks || park ? painter.spot(i, 1) : [b[at + B.x] + b[at + B.w] / 2, b[at + B.y] + b[at + B.h] / 2]
    // The same tile is at the centre of both maps unless we're following two different journeys.
    const whole = lens === "town", follow = lens === "person"
    const [x, y] = follow ? position() : whole || !pair.focus ? [MAP.w / 2, MAP.h / 2] : pair.focus
    camera.x = x
    camera.y = y
    camera.span = whole ? camera.fitSpan : Math.max(1 / 55, (follow ? 16 : 27) / Math.min(w, h))
    if (follow || this.following) painter.mark(follow ? wayAhead(city, i)?.points ?? [] : [], 0xffcb52, follow ? [place] : [])
    this.following = follow
    const sky = weather(city)
    painter.draw(camera, 1, seconds, Math.min(1.5, devicePixelRatio), sky)
    this.street.draw(city, camera, sky, seconds, 1)
    const [sx, sy] = camera.toScreen(...position())
    this.pin.hidden = sx < 0 || sy < 0 || sx > w || sy > h
    this.pin.style.transform = `translate(${sx}px, ${sy}px)`
  }
  remove() {
    // Discard the two extra drawing buffers when returning to the full-screen town.
    this.painter.city = null
    this.painter.gl.getExtension("WEBGL_lose_context")?.loseContext()
    this.root.remove()
  }
}

export class Comparison {
  dialog = $("comparison")
  views = []
  constructor(still, note) {
    this.still = still
    this.note = note
    $("back").onclick = this.dialog.oncancel = () => this.close()
    $("rewind").onclick = () => this.restart()
    $("fork-play").onclick = () => this.toggle()
    $("dawn").onclick = () => {
      this.target = this.morning
      this.playing = true
      this.controls()
    }
    $("next-person").onclick = () => {
      this.pair.next()
      this.refresh()
    }
    for (const button of this.dialog.querySelectorAll("[data-rate]")) button.onclick = () => {
      this.rate = Number(button.dataset.rate)
      this.target = null
      this.playing = true
      this.controls()
    }
    for (const button of this.dialog.querySelectorAll("[data-lens]")) button.onclick = () => {
      this.lens = button.dataset.lens
      this.controls()
    }
    this.dialog.onkeydown = e => {
      if (!e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === "q") { e.stopPropagation(); this.close() }
    }
  }

  open(wasm, tools, person) {
    this.create = () => new Futures(wasm, tools, person)
    this.lens = person == null ? "change" : "person"
    this.rate = 4
    this.restart()
    this.dialog.showModal()
    $("back").focus()
  }
  close() {
    this.dialog.close()
    for (const view of this.views) view.remove()
    this.views = []
    this.pair?.free()
    this.pair = this.create = null
  }

  restart() {
    this.pair?.free()
    this.pair = null
    this.target = null
    this.owed = 0
    this.skipped = 0
    this.playing = !this.still.matches
    this.dialog.classList.add("loading")
    $("preparing").hidden = false
    say($("fork-source"), "Your town is paused")
    // Give the browser a chance to paint the dialog before building the two towns.
    this.preparing = true
  }
  prepare() {
    const pair = this.pair = this.create()
    if (!this.views.length) for (const side of ["left", "right"]) this.views.push(new View(side))
    for (const view of this.views) view.show(pair)
    say($("fork-start"), time(pair.start))
    say($("fork-source"), (pair.preview ? "Trial change" : "Last change") + " · Your town is paused")
    $("fork-progress").max = pair.end - pair.start
    $("preparing").hidden = true
    $("next-person").disabled = pair.left.city.count === 1
    this.dialog.classList.remove("loading")
    this.drawn = -Infinity
    this.refresh()
    this.controls()
  }

  get morning() {
    const { tick, end } = this.pair, day = end - this.pair.start
    return (Math.floor((tick - 3600) / day) + 1) * day + 3600
  }
  toggle() {
    if (!this.pair) return
    if (this.pair.tick === this.pair.end) return this.restart()
    this.playing = !this.playing
    this.target = null
    this.controls()
  }
  controls() {
    const done = this.pair.tick === this.pair.end
    say($("fork-play"), done ? "Replay" : this.playing ? "Pause" : "Play")
    $("dawn").disabled = Boolean(this.target) || this.morning > this.pair.end
    for (const b of this.dialog.querySelectorAll("[data-rate]")) {
      b.ariaPressed = !this.target && Number(b.dataset.rate) === this.rate
      b.disabled = done
    }
    for (const b of this.dialog.querySelectorAll("[data-lens]")) b.ariaPressed = b.dataset.lens === this.lens
  }
  refresh() {
    const { pair } = this, report = pair.report()
    for (const view of this.views) view.update(report[view.side])
    say($("witness-name"), pair.name)
    const { city } = pair.left, age = city.people[pair.person * P.size + P.age]
    const face = portrait(city.seed, pair.person, age, 0x2447a8)
    if (face !== this.face) $("witness-face").innerHTML = this.face = face
    $("dawn").disabled = Boolean(this.target) || this.morning > pair.end
    this.reported = performance.now()
    this.reportedTick = pair.tick
    this.shown = pair.person
  }

  frame(now, passed) {
    try {
      if (this.preparing) { this.preparing = false; return }
      if (!this.pair) { this.prepare(); passed = 0 }
      const { pair, target } = this
      let ticks = 0
      if (this.playing) {
        // Spend at most a frame's work on both simulations together, even when skipping to morning.
        this.owed += passed * .06 * this.rate
        const due = target ? target - pair.tick : Math.floor(this.owed)
        this.owed %= 1
        const batch = Math.max(2, Math.min(80, Math.floor(400000 / pair.left.city.count)))
        const deadline = performance.now() + 12
        while (ticks < due && pair.tick < pair.end && performance.now() < deadline)
          ticks += pair.run(Math.min(due - ticks, batch))
        if (pair.tick === target || pair.tick === pair.end) {
          this.playing = false
          this.target = null
          this.controls()
        }
      }
      // While jumping to the next edition, spend more of the time on the towns than on painting them.
      this.skipped += ticks
      if (this.target && now - this.drawn < 160) return
      if (this.reportedTick !== pair.tick && (now - this.reported >= 200 || !this.playing || this.shown !== pair.person)) this.refresh()
      $("fork-progress").value = pair.tick - pair.start
      say($("fork-time"), time(pair.tick))
      for (const view of this.views) view.draw(pair, this.lens, this.still.matches ? 0 : now / 1000, this.skipped)
      this.drawn = now
      this.skipped = 0
    } catch (error) {
      this.close()
      this.note("Couldn’t compare these towns. " + error.message)
      console.error(error)
    }
  }
}
