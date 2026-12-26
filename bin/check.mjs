// Runs the built city without a page: speed must not change what happens, and it reports the cost.
import { readFile } from "node:fs/promises"
import { pack, unpack } from "../web/changes.js"
import { B, City, KIND, load, MAP, S, TICKS_PER_DAY } from "../web/city.js"
import { Tools } from "../web/tools.js"
import { Words } from "../web/words.js"

const e = await load(await readFile(new URL("../web/city.wasm", import.meta.url)))
const day = (code, chunk) => {
  const c = new City(e, code, 1000)
  let peak = 0
  for (let t = 0; t < TICKS_PER_DAY; t += chunk) { c.run(chunk); peak = Math.max(peak, c.walking) }
  const sum = c.checksum
  c.free()
  return { sum, peak }
}
const a = day("tiny-city", 1), b = day("tiny-city", 16), other = day("another", 16)
if (a.sum !== b.sum) throw new Error("Running 16 ticks at once ended differently from one at a time.")
if (a.sum === other.sum) throw new Error("Two codes gave the same city.")
console.log(`same code, same city: ${a.sum.toString(16)} (at most ${a.peak} of 1000 out at once)`)

// A link with changes gives the town it was copied from, and undo the town as it was, names and all.
const settle = () => {
  const city = new City(e, "tiny-city", 1000), words = new Words(city), nothing = () => {}
  const tools = new Tools({ painter: { plan: nothing, show: nothing }, say: nothing, update: nothing, changed: nothing })
  tools.open(city, words)
  return { city, words, tools }
}
const print = ({ city, words }) => JSON.stringify([city.tick, city.checksum, [city.tiles, city.nodes, city.streets, city.buildings, city.memories, city.events].map(all => all.join()), words.streets, words.bridges, words.buildings, words.ways.of])
const live = settle(), { city } = live, bridge = [...Array(city.streetCount).keys()].find(s => city.streets[s * S.size + S.bridge])
const first = kind => [...Array(city.buildingCount).keys()].find(n => city.buildings[n * B.size + B.kind] === kind)
const room = () => { for (let at = 0; ; at++) { const spot = [at % MAP.w, Math.floor(at / MAP.w)]; if (!city.findLot(...spot, KIND.home).reason) return spot } }
for (const [wait, choose] of [[5000, () => ["clear", first(KIND.work)]], [400, () => ["close", bridge]], [900, () => ["clear", first(KIND.shop)]], [10, () => ["build", ...room(), KIND.home]], [3000, () => ["clear", first(KIND.school)]]]) {
  city.run(wait)
  const change = choose(), was = print(live), done = live.tools.repeat(change, true)
  if (!done || done.outcome.reason) throw new Error(`The check could not ${change[0]} what it wanted.`)
  city.run(300)
  live.tools.undo()
  if (print(live) !== was) throw new Error(`Undo did not bring back the town from before it was told to ${change[0]}.`)
  live.tools.repeat(change, true)
}
city.run(2000)
const copy = settle()
for (const { time, change } of unpack(pack(city))) { copy.city.run(time - copy.city.tick); copy.tools.repeat(change) }
copy.city.run(city.tick - copy.city.tick)
if (print(copy) !== print(live)) throw new Error("A link gave another town than the one it was copied from.")
console.log("undo and links give the same town")

let slow = false
for (const count of [1000, 10000, 50000]) {
  let t = performance.now()
  const c = new City(e, "tiny-city", count)
  const built = performance.now() - t
  c.run(480 * 10)
  t = performance.now()
  c.run(600)
  const tick = (performance.now() - t) / 600
  console.log(`${count} people: built in ${built.toFixed(0)} ms, ${tick.toFixed(3)} ms a tick at rush hour, ${c.walking} walking`)
  if (count === 10000 && tick > 2) slow = true
  c.free()
}
if (slow) throw new Error("10,000 people take more than 2 ms a tick.")
