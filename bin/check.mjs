// Runs the built city without a page: speed must not change what happens, and it reports the cost.
import { readFile } from "node:fs/promises"
import { City, load, TICKS_PER_DAY } from "../web/city.js"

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
