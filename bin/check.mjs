// Runs the built city without a page: the same code twice must match, and it reports the speed.
import { readFile } from "node:fs/promises"
import { City, load, TICKS_PER_DAY } from "../web/city.js"

const e = await load(await readFile(new URL("../web/city.wasm", import.meta.url)))
const day = (code, count, chunk) => {
  const c = new City(e, code, count)
  let peak = 0
  for (let t = 0; t < TICKS_PER_DAY; t += chunk) { c.run(chunk); peak = Math.max(peak, c.walking) }
  const sum = c.checksum
  c.free()
  return { sum, peak }
}
const a = day("tiny-city", 1000, 1), b = day("tiny-city", 1000, 16), other = day("another", 1000, 16)
if (a.sum !== b.sum) throw new Error("The same code gave two different cities.")
if (a.sum === other.sum) throw new Error("Two codes gave the same city.")
console.log(`same code, same city: ${a.sum.toString(16)} (at most ${a.peak} of 1000 out at once)`)
for (const count of [1000, 10000, 50000]) {
  const c = new City(e, "tiny-city", count)
  // Skip to rush hour, the slowest part of the day.
  c.run(900)
  const t = performance.now()
  c.run(600)
  console.log(`${count} people: ${((performance.now() - t) / 600).toFixed(3)} ms a tick at rush hour, ${c.walking} walking`)
  c.free()
}
