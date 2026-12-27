// Runs the built city without a page: speed must not change what happens, and it reports the cost.
import { readFile } from "node:fs/promises"
import { pack, unpack } from "../web/changes.js"
import { B, City, KIND, load, MAP, S, TICKS_PER_DAY } from "../web/city.js"
import { News } from "../web/news.js"
import { Tools } from "../web/tools.js"
import { Words } from "../web/words.js"

const e = await load(await readFile(new URL("../web/city.wasm", import.meta.url)))
// Two days and a half, with two newspapers.
const live = (code, chunk) => {
  const c = new City(e, code, 1000), news = new News(c, new Words(c)), end = 2.5 * TICKS_PER_DAY
  let peak = 0
  while (c.tick < end) { news.run(Math.min(chunk, end - c.tick)); peak = Math.max(peak, c.walking) }
  const sum = c.checksum
  c.free()
  return { sum, peak, papers: news.papers }
}
const a = live("tiny-city", 1), b = live("tiny-city", 5000), other = live("another", 16)
if (a.sum !== b.sum) throw new Error("Running 5000 ticks at once ended differently from one at a time.")
if (a.sum === other.sum) throw new Error("Two codes gave the same city.")
console.log(`same code, same city: ${a.sum.toString(16)} (at most ${a.peak} of 1000 out at once)`)
if (a.papers.length !== 2 || JSON.stringify(a.papers) !== JSON.stringify(b.papers)) throw new Error("Running 5000 ticks at once gave other newspapers than one at a time.")
console.log(`and the same newspapers: ${a.papers.map(({ lead }) => lead.head).join(", ")}`)

// A link with changes gives the town it was copied from, and undo the town as it was, names and all.
const settle = () => {
  const city = new City(e, "tiny-city", 1000), words = new Words(city), news = new News(city, words), nothing = () => {}
  const tools = new Tools({ painter: { plan: nothing, show: nothing }, say: nothing, update: nothing, changed: nothing })
  tools.open(city, words)
  return { city, words, news, tools }
}
const print = ({ city, words, news }) => JSON.stringify([news.save(), city.tick, city.checksum, [city.tiles, city.nodes, city.streets, city.buildings, city.people, city.memories, city.events].map(all => all.join()), words.streets, words.bridges, words.buildings, words.addresses, words.ways.of])
const town = settle(), { city, news } = town, bridge = [...Array(city.streetCount).keys()].find(s => city.streets[s * S.size + S.bridge])
const first = kind => [...Array(city.buildingCount).keys()].find(n => city.buildings[n * B.size + B.kind] === kind)
const room = () => { for (let at = 0; ; at++) { const spot = [at % MAP.w, Math.floor(at / MAP.w)]; if (!city.findLot(...spot, KIND.home).reason) return spot } }
// The first newspaper comes out between the closing of the bridge and its undoing, and the second one tells of it all.
news.run(12500)
for (const [wait, choose] of [[5000, () => ["clear", first(KIND.work)]], [400, () => ["close", bridge]], [900, () => ["clear", first(KIND.shop)]], [10, () => ["build", ...room(), KIND.home]], [3000, () => ["clear", first(KIND.school)]]]) {
  news.run(wait)
  const change = choose(), was = print(town), done = town.tools.repeat(change, true)
  if (!done || done.outcome.reason) throw new Error(`The check could not ${change[0]} what it wanted.`)
  news.run(300)
  town.tools.undo()
  if (print(town) !== was) throw new Error(`Undo did not bring back the town from before it was told to ${change[0]}.`)
  town.tools.repeat(change, true)
}
news.run(11000)
const copy = settle()
for (const { time, change } of unpack(pack(city))) { copy.news.run(time - copy.city.tick); copy.tools.repeat(change) }
copy.news.run(city.tick - copy.city.tick)
if (news.papers.length !== 2) throw new Error("The check didn't see two newspapers.")
if (print(copy) !== print(town)) throw new Error("A link gave another town than the one it was copied from.")
console.log(`undo and links give the same town and newspapers: ${news.papers.map(({ lead }) => lead.head).join(", ")}`)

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
// Shared CI runners report the same measurements. Only local hardware enforces the timing budget.
if (slow && !process.argv.includes("--correctness-only")) throw new Error("10,000 people take more than 2 ms a tick.")
await import("./replay-check.mjs")
await import("./bridge-check.mjs")
await import("./season-check.mjs")
await import("./futures-check.mjs")
await import("./cinema-check.mjs")
