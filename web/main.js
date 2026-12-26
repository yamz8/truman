// Runs the city and joins the map, the panel and the controls.
import { B, City, load, MAP, P, TICKS_PER_DAY } from "./city.js"
import { Camera } from "./camera.js"
import { Painter } from "./draw.js"
import { daySky, lightAt } from "./light.js"
import { DOING, hex, portrait } from "./look.js"
import { Panel } from "./panel.js"
import { wayAhead } from "./ways.js"
import { clock, weekday, Words } from "./words.js"

const $ = id => document.getElementById(id)
const map = $("map"), camera = new Camera(), still = matchMedia("(prefers-reduced-motion: reduce)")
const MOST = 200000, FLOOR = 0.34
let city, words, painter, panel, wasm
let speed = 1, before = 1, last = 0, owed = 0, picked = null, pointer = null, slow = 0
const spent = { frames: 0, city: 0, draw: 0, since: 0 }

const say = (id, text) => { if ($(id).textContent !== text) $(id).textContent = text }
let hush
function note(text) {
  say("note", text)
  $("note").classList.add("on")
  clearTimeout(hush)
  hush = setTimeout(() => $("note").classList.remove("on"), 2600)
}

function setSpeed(next) {
  if (speed) before = speed
  speed = next
  for (const b of document.querySelectorAll("[data-speed]")) b.setAttribute("aria-pressed", Number(b.dataset.speed) === speed)
}

// The link names the town, and whoever or whatever is open in the panel.
function link() {
  const params = new URLSearchParams({ code: city.code, people: city.count })
  if (picked) params.set(picked.sort, picked.number)
  history.replaceState(null, "", `#${params}`)
}
function build(skip = 390 * 10) {
  const code = $("code").value.trim() || "tiny-city", count = Number($("people").value)
  pick(null)
  city?.free()
  city = new City(wasm, code, count)
  city.run(skip)
  words = new Words(city)
  painter.show(city, words)
  owed = 0
  camera.fit()
  link()
}
// Reads the link: at the start, and when somebody pastes another one over it.
function open() {
  const params = new URLSearchParams(location.hash.slice(1)), count = Math.floor(Number(params.get("people")))
  const people = count >= 1 && count <= MOST ? count : 1000, skip = params.get("skip")
  $("code").value = params.get("code") || "tiny-city"
  if (![...$("people").options].some(o => Number(o.value) === people)) $("people").add(new Option(people.toLocaleString("en"), people))
  $("people").value = people
  build(skip === null ? undefined : Math.max(0, Math.floor(Number(skip)) || 0))
  setSpeed([0, 1, 4, 16].includes(Number(params.get("speed") ?? 1)) ? Number(params.get("speed") ?? 1) : 1)
  layout(true)
  painter.measure = params.has("stats")
  $("stats").hidden = !painter.measure
  for (const sort of ["person", "building"]) if (params.has(sort)) pick(sort, Number(params.get(sort)))
  layout(true)
}

const middleOf = n => { const b = city.buildings, i = n * B.size; return [b[i + B.x] + b[i + B.w] / 2, b[i + B.y] + b[i + B.h] / 2] }
// Where the map shows a person: on the street, strolling in a park, or as the building they are in.
function whereIs(i) {
  const p = city.people, k = i * P.size
  return p[k + P.walking] || painter.isPark[p[k + P.place]] ? painter.spot(i, owed) : middleOf(p[k + P.place])
}

// Opens a person or a building in the panel, or closes it. A building pressed on the map is in
// view already; one opened from a name or a link is worth going to.
function pick(sort, number, go = true) {
  const known = sort === "person" ? number >= 0 && number < city.count : sort === "building" && number >= 0 && number < city.buildingCount
  picked = known && Number.isInteger(number) ? { sort, number } : null
  if (!picked) {
    const had = $("panel").contains(document.activeElement)
    panel.close()
    camera.stay()
    if (city) painter.mark([], 0, [])
    if (had) map.focus({ preventScroll: true })
  } else {
    const moved = $("panel").contains(document.activeElement)
    panel.open(city, words, sort, number)
    if (moved) $("shut").focus({ preventScroll: true })
    if (sort === "person") camera.follow(...whereIs(number), 46)
    else if (go || !inSight(...middleOf(number))) { camera.follow(...middleOf(number), 30); camera.stay() }
  }
  for (const id of ["mark-home", "mark-goal", "mark-person"]) $(id).hidden = true
  slow = 0
  if (city) { layout(); link() }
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

// Finds out which part of the screen the panels leave free.
function layout(jump) {
  const width = innerWidth, height = innerHeight, narrow = width <= 700, dock = $("controls").getBoundingClientRect(), side = $("panel").getBoundingClientRect()
  document.documentElement.style.setProperty("--dock", `${Math.round(height - dock.top + 8)}px`)
  const free = { left: 0, top: narrow ? document.querySelector("header").getBoundingClientRect().bottom : 0, right: width, bottom: dock.top }
  if (!$("panel").hidden) {
    if (narrow) free.bottom = $("panel").getBoundingClientRect().top
    else free.right = side.left
  }
  camera.resize(width, height, free, jump)
}

// What lies under a point of the screen: a person first, then the tallest building there.
function under(sx, sy, reach) {
  const [x, y] = camera.toTown(sx, sy), i = painter.personAt(x, y, Math.max(reach * camera.span, 0.16))
  if (i >= 0) return { sort: "person", number: i }
  const b = city.buildings
  let found = null, high = -1
  for (let n = 0, k = 0; n < city.buildingCount; n++, k += B.size) for (const z of [0, b[k + B.height] * FLOOR]) {
    // A roof leans away from the middle of the view, so look where it would stand upright.
    const bx = camera.x + (x - camera.x) * (1 - z * camera.lean), by = camera.y + (y - camera.y) * (1 - z * camera.lean)
    if (z > high && bx >= b[k + B.x] && bx < b[k + B.x] + b[k + B.w] && by >= b[k + B.y] && by < b[k + B.y] + b[k + B.h]) { found = { sort: "building", number: n }; high = z }
  }
  return found
}

// Puts a mark at a spot of the map, or at the edge of the free part when that's out of sight.
function place(id, [x, y], dx, dy) {
  const mark = $(id), { left, right, top, bottom } = camera.free, [sx, sy] = camera.toScreen(x, y), w = mark.offsetWidth, h = mark.offsetHeight
  const px = Math.min(right - w - 8, Math.max(left + 8, sx + dx * w)), py = Math.min(bottom - h - 8, Math.max(top + 8, sy + dy * h))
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
  last = now
  owed += passed / 1000 * 60 * speed
  const ticks = Math.floor(owed)
  owed -= ticks
  const t0 = performance.now()
  if (ticks) { city.run(ticks); painter.moved(ticks) }
  const t1 = performance.now()
  camera.step(passed / 1000, picked?.sort === "person" ? whereIs(picked.number) : null, still.matches)
  painter.draw(camera, owed, still.matches ? 0 : now / 1000, Math.min(devicePixelRatio, 2))
  const t2 = performance.now()
  marks()
  // The map can move under a mouse at rest, so what it names is looked up again too.
  if (now > slow) { slow = now + 200; refresh(); if (pointer) pointer.hover = true }
  if (pointer?.hover) hover()
  spent.city += t1 - t0
  spent.draw += t2 - t1
  spent.frames++
  if (now - spent.since > 1000) {
    if (painter.measure) say("stats", `${Math.round(spent.frames * 1000 / (now - spent.since))} frames a second, city ${(spent.city / spent.frames).toFixed(2)} ms, drawing ${(spent.draw / spent.frames).toFixed(2)} ms, graphics chip ${painter.gpuMs.toFixed(2)} ms, ${painter.shown} people shown`)
    Object.assign(spent, { frames: 0, city: 0, draw: 0, since: now })
  }
  requestAnimationFrame(frame)
}

// Names what the mouse rests on.
function hover() {
  pointer.hover = false
  const found = under(pointer.x, pointer.y, 9)
  map.classList.toggle("pointing", found !== null)
  $("hint").hidden = !found
  if (!found) return
  say("hint", found.sort === "person" ? `${words.person(found.number)}: ${words.doing(found.number).now.toLowerCase()}` : words.building(found.number))
  const w = $("hint").offsetWidth
  $("hint").style.transform = `translate(${Math.min(innerWidth - w - 8, pointer.x + 14)}px, ${pointer.y > innerHeight - 60 ? pointer.y - 40 : pointer.y + 18}px)`
}
const unhover = () => { pointer = null; $("hint").hidden = true; map.classList.remove("pointing") }

function listen() {
  // One finger or the mouse drags the map, two fingers pinch it, and a press that stays put picks.
  const fingers = new Map()
  let far = 0, first = null
  const spread = () => { const [a, b] = [...fingers.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, wide: Math.hypot(a.x - b.x, a.y - b.y) } }
  map.addEventListener("pointerdown", e => {
    if (e.button) return
    map.setPointerCapture(e.pointerId)
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (fingers.size === 1) far = 0
    else far = Infinity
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
    if (!fingers.delete(e.pointerId)) return
    if (fingers.size) return
    map.classList.remove("dragging")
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
  map.addEventListener("pointerleave", unhover)
  map.addEventListener("wheel", e => {
    e.preventDefault()
    // A pinch on a touchpad arrives as a wheel with Control held, in much smaller steps.
    const lines = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 400 : 1
    camera.zoom(Math.exp(-Math.max(-300, Math.min(300, e.deltaY * lines)) * (e.ctrlKey ? 0.01 : 0.0022)), e.clientX, e.clientY)
    if (pointer) pointer.hover = true
  }, { passive: false })

  $("controls").addEventListener("submit", e => { e.preventDefault(); build(); layout() })
  $("people").addEventListener("change", () => build())
  $("random").addEventListener("click", () => {
    const any = from => from[Math.floor(Math.random() * from.length)].split(" ")[0].toLowerCase()
    $("code").value = `${any(words.streets)}-${any(words.streets)}-${Math.floor(Math.random() * 90 + 10)}`
    build()
  })
  $("copy").addEventListener("click", async () => {
    link()
    try { await navigator.clipboard.writeText(location.href); note("Link copied") } catch { note("Couldn’t copy. The link is in the address bar.") }
  })
  $("meet").addEventListener("click", meet)
  $("closer").addEventListener("click", () => camera.zoom(1.6))
  $("farther").addEventListener("click", () => camera.zoom(1 / 1.6))
  $("whole").addEventListener("click", () => camera.fit())
  $("more").addEventListener("click", () => {
    const shown = $("town").classList.toggle("open")
    $("more").setAttribute("aria-expanded", shown)
    layout()
  })
  $("mark-home").addEventListener("click", () => pick("building", city.people[picked.number * P.size + P.home]))
  $("mark-goal").addEventListener("click", () => pick("building", city.people[picked.number * P.size + P.place]))
  for (const b of document.querySelectorAll("[data-speed]")) b.addEventListener("click", () => setSpeed(Number(b.dataset.speed)))
  // After a click with the mouse the keyboard goes back to the map, so that Space pauses instead of pressing the button again.
  $("controls").addEventListener("click", e => { if (e.detail && e.target.closest("button")) e.target.closest("button").blur() })

  const step = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }
  addEventListener("keydown", e => {
    if (e.key === "Escape" && picked) return pick(null)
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
    else if (step[e.key] && !e.target.closest("#panel")) { e.preventDefault(); camera.pan(step[e.key][0] * 130, step[e.key][1] * 130, true) }
  })
  addEventListener("resize", () => layout(true))
  addEventListener("hashchange", open)
}

try {
  painter = new Painter(map)
  panel = new Panel($("panel"), { pick, shut: () => pick(null), follow: toggleFollow })
  $("sky").style.background = daySky()
  $("out").open = innerWidth > 1000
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
