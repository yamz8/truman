import { City, load, TICKS_PER_DAY } from "./city.js"
import { Painter } from "./draw.js"

const $ = id => document.getElementById(id)
const params = new URLSearchParams(location.hash.slice(1))
const painter = new Painter($("map"))
let city, speed = 1, before = 1, last = 0, owed = 0, simMs = 0, drawMs = 0, frames = 0, since = 0

function setSpeed(next) {
  if (speed) before = speed
  speed = next
  for (const b of document.querySelectorAll("[data-speed]")) b.setAttribute("aria-pressed", Number(b.dataset.speed) === speed)
}

function build(exports) {
  const code = $("code").value.trim() || "tiny-city", count = Number($("people").value)
  city?.free()
  city = new City(exports, code, count)
  city.run(Number(params.get("skip") ?? 390 * 10))
  params.delete("skip")
  painter.show(city)
  history.replaceState(null, "", "#" + new URLSearchParams({ code, people: count }))
}

function frame(now) {
  // A tab that was hidden comes back to where it left off rather than racing to catch up.
  const passed = Math.min(now - last, 100)
  last = now
  owed += passed / 1000 * 60 * speed
  const ticks = Math.floor(owed)
  owed -= ticks
  const t0 = performance.now()
  city.run(ticks)
  const t1 = performance.now()
  painter.draw()
  simMs += t1 - t0
  drawMs += performance.now() - t1
  frames++
  const minute = Math.floor((city.tick % TICKS_PER_DAY) / 10), two = n => String(n).padStart(2, "0")
  $("clock").textContent = `${two(Math.floor(minute / 60))}:${two(minute % 60)}`
  $("count").textContent = `${city.walking.toLocaleString()} of ${city.count.toLocaleString()} people out walking`
  if (now - since > 1000) {
    $("speed").textContent = `${Math.round(frames * 1000 / (now - since))} frames a second · city ${(simMs / frames).toFixed(2)} ms · drawing ${(drawMs / frames).toFixed(2)} ms`
    since = now
    simMs = drawMs = frames = 0
  }
  requestAnimationFrame(frame)
}

try {
  $("code").value = params.get("code") || "tiny-city"
  $("people").value = params.get("people") || "1000"
  if (!$("people").value) $("people").value = "1000"
  const reply = await fetch("city.wasm")
  if (!reply.ok) throw new Error("city.wasm is missing. Run bin/build first.")
  const exports = await load(await reply.arrayBuffer())
  build(exports)
  setSpeed(Number(params.get("speed") ?? 1))
  $("controls").addEventListener("submit", e => { e.preventDefault(); build(exports) })
  $("people").addEventListener("change", () => build(exports))
  document.querySelector(".speeds").addEventListener("click", e => { if (e.target.dataset.speed) setSpeed(Number(e.target.dataset.speed)) })
  addEventListener("keydown", e => {
    if (e.target.matches("input, select, button")) return
    if (e.key === " ") { e.preventDefault(); setSpeed(speed ? 0 : before) }
    if ("123".includes(e.key)) setSpeed([1, 4, 16][Number(e.key) - 1])
  })
  requestAnimationFrame(now => { last = since = now; frame(now) })
} catch (error) {
  $("count").textContent = error.message
}
