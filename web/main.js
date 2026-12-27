// Runs the city and joins the map, the panel and the controls.
import { B, City, KIND, load, P, TICKS_PER_DAY } from "./city.js"
import { Camera } from "./camera.js"
import { Painter, Sharpness } from "./draw.js"
import { daySky, lightAt } from "./light.js"
import { DOING, hex, portrait } from "./look.js"
import { pack, unpack } from "./changes.js"
import { News } from "./news.js"
import { Panel } from "./panel.js"
import { Paper } from "./paper.js"
import { Pulse } from "./pulse.js"
import { Tools, TOOLS } from "./tools.js"
import { wayAhead } from "./ways.js"
import { clock, weekday, Words } from "./words.js"

const $ = id => document.getElementById(id)
const map = $("map"), camera = new Camera(), still = matchMedia("(prefers-reduced-motion: reduce)")
const MOST = 200000, FLOOR = 0.34
// The latest a link can start, in ticks, and how much of a town's life it can catch up with, in ticks for each person.
const LATEST = 28 * TICKS_PER_DAY, LIVES = 6e8
// Whoever opens the page before noon still finds the morning's paper on the doorstep, in ticks.
const NOON = 7200
let city, words, news, painter, panel, paper, tools, pulse, wasm
const sharpness = new Sharpness()
let speed = 1, before = 1, last = 0, worked = 0, owed = 0, picked = null, pointer = null, slow = 0, felt = 0
// What a new town still has to live through: up to which tick, and the changes to make on the way.
let ahead = null
// How many days of a link were too long to live through.
let skipped = 0
// Opens whoever or whatever the link names. It may be a building that is only built on the way.
let wanted = () => {}
// How long the city may take of a frame, and what one tick takes lately, in milliseconds.
const TICKING = 12
let tickMs = 0.05
const spent = { frames: 0, city: 0, draw: 0, since: 0 }

const say = (id, text) => { if ($(id).textContent !== text) $(id).textContent = text }
let hush
function note(text) {
  say("note", text)
  $("note").classList.add("on")
  clearTimeout(hush)
  // Long enough to read it.
  hush = setTimeout(() => $("note").classList.remove("on"), 1800 + text.length * 50)
}

function setSpeed(next) {
  if (speed) before = speed
  speed = next
  for (const b of document.querySelectorAll("[data-speed]")) b.setAttribute("aria-pressed", Number(b.dataset.speed) === speed)
}

// The link names the town, what was changed in it, and whoever or whatever is open in the panel.
// With changes, or when it's to be `exact`, it names the moment as well.
function link(exact) {
  const params = new URLSearchParams({ code: city.code, people: city.count })
  if (city.changes.length) params.set("changes", pack(city))
  if (city.changes.length || exact) params.set("skip", city.tick)
  if (picked) params.set(picked.sort, picked.number)
  history.replaceState(null, "", `#${params}`)
}
const codeNow = () => $("code").value.trim() || "tiny-city"
// A new town at tick `until`, when everybody has got up by default. `plan` has the changes to make on the way there, and when.
function build(until = 390 * 10, plan = []) {
  wanted = () => {}
  const code = codeNow(), count = Number($("people").value)
  pick(null)
  city?.free()
  city = new City(wasm, code, count)
  words = new Words(city)
  news = new News(city, words)
  tools.open(city, words)
  paper.open(city, words)
  // A life too long to wait for loses its first days. What was changed in them is changed at the start.
  until = Math.max(until, plan.at(-1)?.time ?? 0)
  const lost = Math.ceil(Math.max(0, until - Math.min(LATEST, LIVES / count)) / TICKS_PER_DAY) * TICKS_PER_DAY
  skipped = Math.min(lost, until) / TICKS_PER_DAY
  ahead = { until: Math.max(0, until - lost), plan: plan.map(({ time, change }) => ({ time: Math.max(0, time - lost), change })) }
  catchUp(400)
  painter.show(city, words)
  pulse.show(city.pulse(), null)
  owed = 0
  sharpness.restart()
  tickMs = count * 5e-5
  camera.fit()
  busy()
}
// Lives on towards what is ahead for about `ms`, and gives back how many ticks that was. `show` gets the building each change was about.
function catchUp(ms, show = () => {}) {
  const end = performance.now() + ms, from = city.tick, step = Math.max(5, Math.min(100, Math.floor(1e6 / city.count)))
  while (ahead && performance.now() < end) {
    const next = ahead.plan[0], ticks = Math.min(step, (next?.time ?? ahead.until) - city.tick)
    if (ticks > 0) news.run(ticks)
    else if (next) {
      ahead.plan.shift()
      const made = tools.repeat(next.change, ahead.plan.length < tools.most)
      if (made && !made.outcome.reason) show(made.about)
    } else ahead = null
  }
  return city.tick - from
}
// While a town catches up its tools wait. When it's done, the link is for how it is now.
function busy() {
  $("tools").inert = ahead !== null
  if (ahead) return note(`Catching up to ${weekday(ahead.until)} ${clock(ahead.until)}`)
  wanted()
  link()
  planned()
  if (skipped) note(`This link is from later on, but living all those days again would take too long. It is ${weekday(city.tick)} ${clock(city.tick)} here`)
  if (news.papers.length && city.tick % TICKS_PER_DAY < NOON) paper.deliver(speed)
  else paper.open(city, words)
}
// Reads the link: at the start, and when somebody pastes another one over it.
function open() {
  const params = new URLSearchParams(location.hash.slice(1)), count = Math.floor(Number(params.get("people")))
  const people = count >= 1 && count <= MOST ? count : 1000, skip = params.get("skip")
  $("code").value = params.get("code") || "tiny-city"
  if (![...$("people").options].some(o => Number(o.value) === people)) $("people").add(new Option(people.toLocaleString("en"), people))
  $("people").value = people
  build(skip === null ? undefined : Math.min(LATEST, Math.max(0, Math.floor(Number(skip)) || 0)), unpack(params.get("changes") ?? ""))
  setSpeed([0, 1, 4, 16].includes(Number(params.get("speed") ?? 1)) ? Number(params.get("speed") ?? 1) : 1)
  layout(true)
  painter.measure = params.has("stats")
  $("stats").hidden = !painter.measure
  wanted = () => { for (const sort of ["person", "building"]) if (params.has(sort) && !picked) pick(sort, Number(params.get(sort))) }
  wanted()
  layout(true)
}

const middleOf = n => { const b = city.buildings, i = n * B.size; return [b[i + B.x] + b[i + B.w] / 2, b[i + B.y] + b[i + B.h] / 2] }
// Where the map shows a person: on the street, strolling in a park, or as the building they are in.
function whereIs(i) {
  const p = city.people, k = i * P.size
  return p[k + P.walking] || painter.isPark[p[k + P.place]] ? painter.spot(i, owed) : middleOf(p[k + P.place])
}

const isGone = n => n >= city.buildingCount || city.buildings[n * B.size + B.kind] === KIND.gone

// Opens a person or a building in the panel, or closes it. A building pressed on the map is in
// view already; one opened from a name or a link is worth going to. `tab` is what to show of a person.
function pick(sort, number, go = true, tab = "now") {
  const whole = Number.isInteger(number) && number >= 0, known = whole && (sort === "person" ? number < city.count : sort === "building" && number < city.buildingCount && !isGone(number))
  picked = known ? { sort, number } : null
  if (!picked) {
    const had = $("panel").contains(document.activeElement)
    panel.close()
    camera.stay()
    if (city) painter.mark([], 0, [])
    if (had) map.focus({ preventScroll: true })
  } else {
    // A phone has room for one of them.
    if (folded()) kit(false)
    const moved = $("panel").contains(document.activeElement)
    panel.open(city, words, sort, number, tab)
    // The paper stays open beside the panel where there is room for both.
    if (paper.isOpen && (folded() || innerWidth < BOTH)) paper.shut()
    if (moved) $("shut").focus({ preventScroll: true })
    if (sort === "person") camera.follow(...whereIs(number), 46)
    else if (go || !inSight(...middleOf(number))) { camera.follow(...middleOf(number), 30); camera.stay() }
  }
  for (const id of ["mark-home", "mark-goal", "mark-person"]) $(id).hidden = true
  slow = 0
  if (city) layout()
  if (city && !ahead) link()
}
function inSight(x, y) {
  const [sx, sy] = camera.toScreen(x, y), { left, right, top, bottom } = camera.free
  return sx > left && sx < right && sy > top && sy < bottom
}
function toggleFollow() {
  if (camera.following) camera.stay()
  else camera.follow(...whereIs(picked.number), 46)
  slow = 0
}
// Somebody who is out if anybody is, picked by chance.
function meet() {
  const p = city.people, start = Math.floor(Math.random() * city.count)
  let found = start
  for (let n = 0; n < city.count; n++) if (p[(start + n) % city.count * P.size + P.walking]) { found = (start + n) % city.count; break }
  pick("person", found)
}

// These two are as in style.css: a narrow page has the panel at the bottom, and a folded one has its tools behind a button.
const BOTH = 1040, narrow = () => innerWidth <= 700, folded = () => narrow() || innerHeight <= 480
// Takes the tools out or puts them away, on a phone. Elsewhere they are always there.
function kit(out) {
  if ($("tools").classList.contains("open") === out) return
  $("tools").classList.toggle("open", out)
  $("change").setAttribute("aria-expanded", out)
  if (out) {
    paper.shut()
    pick(null)
    town(false)
  } else tools.take("look")
  layout()
}
function town(out) {
  $("town").classList.toggle("open", out)
  $("more").setAttribute("aria-expanded", out)
}

// Where the clock is on the screen.
let plate
// Finds out which part of the screen the panels leave free.
function layout(jump) {
  const width = innerWidth, height = innerHeight, topOf = id => $(id).getBoundingClientRect().top, style = document.documentElement.style
  let dock = topOf("controls")
  style.setProperty("--below", `${Math.round(height - dock + 8)}px`)
  if (folded() && $("tools").classList.contains("open")) dock = topOf("tools")
  style.setProperty("--dock", `${Math.round(height - dock + 8)}px`)
  plate = document.querySelector("header").getBoundingClientRect()
  // On its side a phone may have a notch on the left, and the clock keeps clear of that already.
  const free = { left: folded() ? Math.max(0, plate.left - 8) : 0, top: narrow() ? plate.bottom : 0, right: width, bottom: dock }
  if (!$("panel").hidden) {
    if (narrow()) free.bottom = topOf("panel")
    else free.right = $("panel").getBoundingClientRect().left
  }
  style.setProperty("--free", `${Math.round(height - free.bottom)}px`)
  // The newspaper lies between the clock and the panel, and a new one lands beside the clock, or below it on a phone.
  style.setProperty("--beside", `${Math.round(narrow() ? plate.left : plate.right + 14)}px`)
  style.setProperty("--under", `${Math.round(narrow() ? plate.bottom + 8 : plate.top)}px`)
  // Where there is no room for both it lies over the panel.
  style.setProperty("--right", `${Math.round(width < BOTH ? 14 : width - free.right + 14)}px`)
  camera.resize(width, height, free, jump)
}

// What lies under a point of the screen: a person first, then the tallest building there.
function under(sx, sy, reach) {
  const i = painter.personAt(...camera.toTown(sx, sy), Math.max(reach * camera.span, 0.16)), n = i < 0 ? buildingAt(sx, sy) : -1
  return i >= 0 ? { sort: "person", number: i } : n >= 0 ? { sort: "building", number: n } : null
}
function buildingAt(sx, sy) {
  const [x, y] = camera.toTown(sx, sy), b = city.buildings
  let found = -1, high = -1
  for (let n = 0, k = 0; n < city.buildingCount; n++, k += B.size) for (const z of [0, b[k + B.height] * FLOOR]) {
    // A roof leans away from the middle of the view, so look where it would stand upright.
    const bx = camera.x + (x - camera.x) * (1 - z * camera.lean), by = camera.y + (y - camera.y) * (1 - z * camera.lean)
    if (z > high && bx >= b[k + B.x] && bx < b[k + B.x] + b[k + B.w] && by >= b[k + B.y] && by < b[k + B.y] + b[k + B.h]) { found = n; high = z }
  }
  return found
}

// Puts a mark at a spot of the map, or at the edge of the free part when that's out of sight.
function place(id, [x, y], dx, dy) {
  const mark = $(id), { left, right, top, bottom } = camera.free, [sx, sy] = camera.toScreen(x, y), w = mark.offsetWidth, h = mark.offsetHeight
  // On its side a phone has the clock in a corner of the free part.
  const px = Math.min(right - w - 8, Math.max(left + 8, sx + dx * w)), high = folded() && px < plate.right ? plate.bottom : top, py = Math.min(bottom - h - 8, Math.max(high + 8, sy + dy * h))
  mark.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px)`
}
function marks() {
  if (picked?.sort !== "person") return
  const p = city.people, k = picked.number * P.size, goal = p[k + P.place], home = p[k + P.home], out = p[k + P.walking] === 1
  $("mark-person").hidden = false
  $("mark-home").hidden = goal === home && !out
  $("mark-goal").hidden = goal === home || !out
  const [sx, sy] = camera.toScreen(...whereIs(picked.number)), lift = Math.max(4, 0.2 * camera.scale)
  $("mark-person").style.transform = `translate(${(sx - 27).toFixed(1)}px, ${(sy - 66 - lift).toFixed(1)}px) rotate(-45deg)`
  if (goal !== home || out) place("mark-home", middleOf(home), -0.5, -0.5)
  if (goal !== home && out) place("mark-goal", middleOf(goal), -0.5, -0.5)
}
// The parts of the page that needn't change every frame.
function refresh() {
  const tick = city.tick, light = lightAt(tick), outside = painter.walkers.reduce((a, n) => a + n)
  say("day", weekday(tick))
  say("time", clock(tick))
  $("sky").firstElementChild.style.left = `${(tick % TICKS_PER_DAY / TICKS_PER_DAY * 100).toFixed(1)}%`
  document.documentElement.toggleAttribute("data-night", light.lamps > 0.6)
  say("count", `${outside.toLocaleString("en")} of ${city.count.toLocaleString("en")} out`)
  ;[...$("legend").children].forEach((row, i) => { const n = row.lastElementChild, text = painter.walkers[i].toLocaleString("en"); if (n.textContent !== text) n.textContent = text })
  if (!picked) return
  if (picked.sort === "building") painter.mark([], 0, [picked.number])
  else {
    const p = city.people, k = picked.number * P.size, look = DOING[p[k + P.doing]], goal = p[k + P.place], way = wayAhead(city, picked.number), face = portrait(words.seed, picked.number, p[k + P.age], look.color)
    painter.mark(way?.points ?? [], light.lamps > 0.5 ? look.night : look.color, [...new Set([goal, p[k + P.home]])])
    if ($("mark-person").dataset.face !== face) { $("mark-person").dataset.face = face; $("mark-person").innerHTML = `<div class="face">${face}</div>` }
    $("mark-goal").style.setProperty("--c", hex(look.color))
    $("mark-goal").lastElementChild.textContent = words.building(goal)
    $("mark-home").lastElementChild.textContent = "Home"
  }
  panel.update(camera.following)
}

function frame(now) {
  // A tab that was hidden comes back to where it left off rather than racing to catch up.
  const passed = Math.min(now - last, 100)
  if (!ahead) sharpness.note(now - last, worked, devicePixelRatio)
  last = now
  owed += passed / 1000 * 60 * speed
  // A device too slow for that many ticks lives fewer: a frame that took longer would only have still more to catch up with.
  let ticks = Math.min(Math.floor(owed), Math.max(1, Math.floor(TICKING / tickMs)))
  owed %= 1
  const t0 = performance.now()
  if (ahead) {
    // The days fly by until the town is where its link left it.
    ticks = catchUp(40, about => painter.changed(about, true))
    owed = 0
    if (!ahead) busy()
  } else if (ticks && news.run(ticks)) paper.deliver(speed)
  if (ticks) painter.moved(ticks)
  const t1 = performance.now()
  // The one tick that a paper is written at says nothing about the others.
  if (ticks && !ahead) tickMs += Math.min((t1 - t0) / ticks - tickMs, tickMs * 0.5) * 0.1
  // Nobody can aim a tool at a town that moves along with somebody.
  camera.step(passed / 1000, picked?.sort === "person" && !tools.inHand ? whereIs(picked.number) : null, still.matches)
  painter.draw(camera, owed, still.matches ? 0 : now / 1000, sharpness.at(devicePixelRatio))
  const t2 = performance.now()
  marks()
  // The map can move under a mouse at rest, so what it names is looked up again too.
  if (now > slow) { slow = now + 200; refresh(); if (pointer) pointer.hover = true }
  if (now > felt) { felt = now + 1500; pulse.show(city.pulse(), tools.effect) }
  if (pointer?.hover) hover()
  else if (tools.at?.by === "keys") tools.point(camera.middle.x, camera.middle.y, "keys")
  spent.city += t1 - t0
  spent.draw += t2 - t1
  spent.frames++
  if (now - spent.since > 1000) {
    if (painter.measure) say("stats", `${Math.round(spent.frames * 1000 / (now - spent.since))} frames a second, city ${(spent.city / spent.frames).toFixed(2)} ms, drawing ${(spent.draw / spent.frames).toFixed(2)} ms, graphics chip ${painter.gpuMs.toFixed(2)} ms, ${painter.shown} people shown on ${map.width} by ${map.height} pixels`)
    Object.assign(spent, { frames: 0, city: 0, draw: 0, since: now })
  }
  worked = performance.now() - t0
  requestAnimationFrame(frame)
}

// Names what the mouse rests on, or says what the tool in hand would do there.
function hover() {
  pointer.hover = false
  if (tools.inHand) {
    tools.point(pointer.x, pointer.y, "mouse")
    return hint(tools.plan?.text, tools.plan && !tools.plan.change && !tools.plan.start)
  }
  const found = under(pointer.x, pointer.y, 9)
  map.classList.toggle("pointing", found !== null)
  hint(found ? found.sort === "person" ? `${words.person(found.number)}: ${words.doing(found.number).now}` : words.building(found.number) : streetAt(...camera.toTown(pointer.x, pointer.y)))
}
function hint(text, no = false) {
  $("hint").hidden = !text
  if (!text) return
  say("hint", text)
  $("hint").classList.toggle("no", no)
  // Below the mouse, and below the lot that a tool shows there, or above it near the end of the page.
  const w = $("hint").offsetWidth, lot = tools.plan?.lot, corners = lot ? [camera.toScreen(lot[0], lot[1]), camera.toScreen(lot[2], lot[3])].map(([, y]) => y) : []
  const low = Math.max(pointer.y + 8, ...corners) + 10, high = Math.min(pointer.y, ...corners) - 40
  $("hint").style.transform = `translate(${Math.max(8, Math.min(innerWidth - w - 8, pointer.x + 14))}px, ${low > camera.free.bottom - 40 ? high : low}px)`
}
// Streets have their name on the road. A bridge tells its own when asked, and so does a street that nobody can use now.
function streetAt(x, y) {
  for (let s = 0; s < city.streetCount; s++) {
    const [x0, y0, x1, y1] = words.ways.span(s), wrong = words.trouble(s)
    if ((words.bridges[s] || wrong) && x >= x0 && x < x1 + 1 && y >= y0 && y < y1 + 1) return `${words.street(s)}${wrong && `, ${wrong}`}`
  }
}
const unhover = () => { pointer = null; $("hint").hidden = true; map.classList.remove("pointing") }

// Shows which tool is in hand and what it is about to do. The mouse has that beside it already.
function planned() {
  const { tool, plan, at, inHand } = tools, close = at && at.by !== "mouse" ? plan : null
  for (const b of document.querySelectorAll("[data-tool]")) b.setAttribute("aria-pressed", b.dataset.tool === tool.id)
  map.classList.toggle("aiming", inHand && Boolean(plan?.change || plan?.start))
  map.classList.toggle("barred", inHand && Boolean(plan) && !plan.change && !plan.start)
  const undo = tools.history.at(-1)
  $("undo").setAttribute("aria-disabled", !undo)
  document.body.classList.toggle("holding", inHand)
  $("plan").hidden = !inHand
  if (!inHand) return $("hint").hidden = true
  if (at?.by !== "mouse") $("hint").hidden = true
  say("plan-text", close?.text || tool.how)
  $("plan").classList.toggle("no", Boolean(close) && !close.change && !close.start)
  $("plan-do").hidden = !(close?.change || at?.by === "keys" && close?.start)
  if (close?.verb) say("plan-do", close.verb)
}
// The town is another one now: so is the link, and whoever is open may have moved or be gone. After an undo it's `all` another one.
function changed(all) {
  if (picked?.sort === "building" && isGone(picked.number)) pick(null)
  else if (picked && all) panel.open(city, words, picked.sort, picked.number, panel.tab)
  // The papers of days that haven't been yet are gone after an undo.
  if (all) paper.open(city, words)
  owed = 0
  slow = 0
  link()
  pulse.show(city.pulse(), tools.effect)
  felt = performance.now() + 1500
}

function listen() {
  // One finger or the mouse drags the map, two fingers pinch it, and a press that stays put picks.
  const fingers = new Map()
  // With a tool in hand that is the same, but for a road: a drag that starts on a street draws one.
  let far = 0, first = null, draws = false, drawn = false
  const spread = () => { const [a, b] = [...fingers.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, wide: Math.hypot(a.x - b.x, a.y - b.y) } }
  map.addEventListener("pointerdown", e => {
    // The right and the middle button move the map whatever is in hand.
    if (e.button > 2) return
    map.setPointerCapture(e.pointerId)
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, button: e.button })
    draws = fingers.size === 1 && !e.button && tools.draws(e.clientX, e.clientY, e.pointerType)
    if (fingers.size === 1) far = 0
    else {
      far = Infinity
      tools.drop()
    }
  })
  map.addEventListener("pointermove", e => {
    const finger = fingers.get(e.pointerId)
    if (!finger) {
      if (e.pointerType === "mouse") pointer = { x: e.clientX, y: e.clientY, hover: true }
      return
    }
    const old = fingers.size === 2 ? spread() : null, dx = e.clientX - finger.x, dy = e.clientY - finger.y
    far += Math.hypot(dx, dy)
    // A hand that shakes a little still means to click.
    if (far < (e.pointerType === "mouse" ? 4 : 9)) return
    if (draws) {
      if (!drawn) { drawn = true; tools.draw(e.clientX, e.clientY, e.pointerType) }
      else tools.point(e.clientX, e.clientY, e.pointerType)
      if (e.pointerType === "mouse") { pointer = { x: e.clientX, y: e.clientY, hover: false }; hint(tools.plan?.text, !tools.plan?.change && !tools.plan?.start) }
      return
    }
    finger.x = e.clientX
    finger.y = e.clientY
    unhover()
    map.classList.add("dragging")
    if (fingers.size === 1) camera.pan(dx, dy)
    else if (old) {
      const now = spread()
      camera.pan(now.x - old.x, now.y - old.y)
      camera.zoom(now.wide / Math.max(1, old.wide), now.x, now.y, false)
    }
  })
  const lift = e => {
    const finger = fingers.get(e.pointerId)
    if (!fingers.delete(e.pointerId)) return
    if (fingers.size) return
    map.classList.remove("dragging")
    if (drawn) {
      drawn = false
      if (e.type === "pointerup") tools.release(e.pointerType)
      else tools.drop()
      return
    }
    if (finger.button) return
    if (tools.inHand) {
      if (e.type === "pointerup" && far < (e.pointerType === "mouse" ? 4 : 9)) tools.press(e.clientX, e.clientY, e.pointerType)
      return
    }
    if (e.type === "pointerup" && far < (e.pointerType === "mouse" ? 4 : 9)) {
      const again = first && e.timeStamp - first.time < 400 && Math.hypot(e.clientX - first.x, e.clientY - first.y) < 24
      if (again) {
        // A double click shows the whole town, and undoes what its first click opened.
        pick(first.was?.sort ?? null, first.was?.number, false)
        camera.fit()
        first = null
        return
      }
      first = { time: e.timeStamp, x: e.clientX, y: e.clientY, was: picked }
      const found = under(e.clientX, e.clientY, e.pointerType === "mouse" ? 10 : 22)
      pick(found?.sort ?? null, found?.number, false)
    }
  }
  map.addEventListener("pointerup", lift)
  map.addEventListener("pointercancel", lift)
  map.addEventListener("pointerleave", () => { unhover(); if (tools.at?.by === "mouse" && !tools.start) tools.rest() })
  map.addEventListener("contextmenu", e => e.preventDefault())
  // A finger that lets go while it moves would start a fling, and the next tap, on a button too, would only stop that.
  map.addEventListener("touchmove", e => { if (e.cancelable) e.preventDefault() }, { passive: false })
  map.addEventListener("wheel", e => {
    e.preventDefault()
    // A pinch on a touchpad arrives as a wheel with Control held, in much smaller steps.
    const lines = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 400 : 1
    camera.zoom(Math.exp(-Math.max(-300, Math.min(300, e.deltaY * lines)) * (e.ctrlKey ? 0.01 : 0.0022)), e.clientX, e.clientY)
    if (pointer) pointer.hover = true
  }, { passive: false })

  $("controls").addEventListener("submit", e => { e.preventDefault(); build(); layout() })
  // More or fewer people live in the same town up to the same moment, changes and all. With another code it's just another town.
  let clicked = false
  $("people").addEventListener("pointerdown", () => { clicked = true })
  $("people").addEventListener("keydown", () => { clicked = false })
  $("people").addEventListener("change", e => {
    if (codeNow() === city.code) build(ahead?.until ?? city.tick, [...city.changes.map((change, i) => ({ change, time: city.times[i] })), ...ahead?.plan ?? []])
    else build()
    layout()
    // The keys are for the map again, unless they are what chose here.
    if (clicked) e.target.blur()
  })
  $("random").addEventListener("click", () => {
    const any = from => from[Math.floor(Math.random() * from.length)].split(" ")[0].toLowerCase()
    $("code").value = `${any(words.streets)}-${any(words.streets)}-${Math.floor(Math.random() * 90 + 10)}`
    build()
  })
  $("copy").addEventListener("click", async () => {
    if (ahead) return note("One moment, the town is still catching up")
    link(true)
    try { await navigator.clipboard.writeText(location.href); note("Link copied") } catch { note("Couldn’t copy. The link is in the address bar.") }
  })
  $("meet").addEventListener("click", meet)
  $("closer").addEventListener("click", () => camera.zoom(1.6))
  $("farther").addEventListener("click", () => camera.zoom(1 / 1.6))
  $("whole").addEventListener("click", () => camera.fit())
  $("more").addEventListener("click", () => {
    kit(false)
    town(!$("town").classList.contains("open"))
    layout()
  })
  $("change").addEventListener("click", () => kit(!$("tools").classList.contains("open")))
  // A click has a count of presses, and Enter on a button none.
  $("kit").addEventListener("click", e => { const id = e.target.closest("[data-tool]")?.dataset.tool; if (id) take(id, !e.detail) })
  $("undo").addEventListener("click", () => tools.undo())
  $("plan-do").addEventListener("click", () => tools.act())
  $("plan-shut").addEventListener("click", () => { tools.take("look"); map.focus({ preventScroll: true }) })
  $("mark-home").addEventListener("click", () => pick("building", city.people[picked.number * P.size + P.home]))
  $("mark-goal").addEventListener("click", () => pick("building", city.people[picked.number * P.size + P.place]))
  for (const b of document.querySelectorAll("[data-speed]")) b.addEventListener("click", () => setSpeed(Number(b.dataset.speed)))
  // After a click with the mouse the keyboard goes back to the map, so that Space pauses instead of pressing the button again.
  for (const id of ["controls", "tools", "plan", "folded", "landed", "news"]) $(id).addEventListener("click", e => { if (e.detail && e.target.closest("button")) document.activeElement.blur() })

  // Takes a tool. One that a key took points under the mouse, or at the middle of the map when no mouse is there.
  const take = (id, byKey) => {
    if (ahead) return
    paper.shut()
    if (folded()) kit(true)
    tools.take(id)
    // From here on the keys are for the map, where Enter uses the tool.
    if (byKey) { map.focus({ preventScroll: true }); again() }
  }
  const again = () => { if (pointer) pointer.hover = true; else if (tools.inHand && !matchMedia("(pointer: coarse)").matches) tools.point(camera.middle.x, camera.middle.y, "keys") }

  const step = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }
  addEventListener("keydown", e => {
    // Escape gives up the road that was begun, then puts the tool away, then the paper, unless the keyboard is in the panel, and then closes the panel.
    if (e.key === "Escape") return tools.drop() ? again() : tools.inHand ? tools.take("look") : !$("panel").contains(e.target) && paper.shut() || pick(null)
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "z" && !e.target.matches("input, select")) {
      e.preventDefault()
      if (!ahead) tools.undo()
      return
    }
    if (e.ctrlKey || e.metaKey || e.altKey || e.target.matches("input, select")) return
    if (e.key === " ") {
      if (e.target.matches("button, summary")) return
      e.preventDefault()
      setSpeed(speed ? 0 : before)
    } else if ("123".includes(e.key)) setSpeed([1, 4, 16][Number(e.key) - 1])
    else if (e.key === "+" || e.key === "=") camera.zoom(1.5)
    else if (e.key === "-") camera.zoom(1 / 1.5)
    else if (e.key === "0") camera.fit()
    else if (e.key === "m" || e.key === "M") meet()
    else if (e.key === "n" || e.key === "N") { if (ahead) return; if (!paper.shut() && !paper.read(true)) note(`The first paper comes out on ${weekday(TICKS_PER_DAY)} at 06:00`) }
    // A name in a text is no button, but it's pressed like one.
    else if (e.key === "Enter" && e.target.matches(".name")) e.target.click()
    else if (e.key === "Enter" && tools.inHand && !e.target.matches("button, summary")) {
      if (!pointer) tools.point(camera.middle.x, camera.middle.y, "keys")
      tools.act()
    } else if (TOOLS.some(tool => tool.key === e.key.toLowerCase())) take(TOOLS.find(tool => tool.key === e.key.toLowerCase()).id, true)
    else if (step[e.key] && !e.target.closest("#panel, #news")) { e.preventDefault(); camera.pan(step[e.key][0] * 130, step[e.key][1] * 130, true) }
  })
  addEventListener("resize", () => { sharpness.restart(); layout(true) })
  addEventListener("hashchange", open)
}

try {
  painter = new Painter(map)
  panel = new Panel($("panel"), { pick: (sort, number, tab) => pick(sort, number, true, tab), shut: () => pick(null), follow: toggleFollow })
  // Whoever the paper writes about is worth opening at their diary.
  paper = new Paper({ root: $("news"), folded: $("folded"), landed: $("landed"), said: $("landed-said"), pick: (sort, number) => pick(sort, number, true, "diary"), moved: lost => {
    // An open paper takes the place of the tool in hand, and on a phone of all that is out.
    if (paper.isOpen) { kit(false); town(false); if (tools.inHand) tools.take("look") }
    if (lost) map.focus({ preventScroll: true })
  } })
  pulse = new Pulse($("pulse"))
  tools = new Tools({ camera, painter, calm: still, say: note, update: planned, changed, building: buildingAt })
  const key = tool => tool.key === "Escape" ? "Esc" : tool.key.toUpperCase()
  const button = ({ name, icon, about }, sign) => Object.assign(document.createElement("button"), { type: "button", title: `${about} (${sign})`, innerHTML: `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill-rule="evenodd" d="${icon}"/></svg><span>${name}</span><kbd aria-hidden="true">${sign}</kbd>` })
  $("kit").append(...TOOLS.map(tool => { const made = button(tool, key(tool)); made.dataset.tool = tool.id; return made }))
  const undo = button({ name: "Undo", about: "Undo the last change", icon: "M9.500 4v4.500H14a6 6 0 0 1 0 12H7V18h7a3.500 3.500 0 0 0 0-7H9.500v4.500L3 9.750z" }, "Ctrl+Z")
  undo.id = "undo"
  $("kit").children[3].after(undo)
  $("sky").style.background = daySky()
  $("out").open = innerWidth > 1000 && innerHeight > 700
  $("legend").append(...DOING.map(({ color, night, name }) => {
    const row = document.createElement("li"), dot = document.createElement("i")
    dot.className = "dot"
    dot.style.setProperty("--c", hex(color))
    dot.style.setProperty("--n", hex(night))
    row.append(dot, name, document.createElement("span"))
    return row
  }))
  const reply = await fetch("city.wasm")
  if (!reply.ok) throw new Error("city.wasm is missing. Run bin/build first.")
  wasm = await load(await reply.arrayBuffer())
  open()
  listen()
  requestAnimationFrame(now => { last = spent.since = now; frame(now) })
} catch (error) {
  say("count", error.message)
  throw error
}
