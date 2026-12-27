// A player can build a second bridge from the bank where the first one ends.
import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { make } from "../web/changes.js"
import { City, load } from "../web/city.js"
import { layOut, SIZES } from "../web/town.js"
import { Words } from "../web/words.js"

const e = await load(await readFile(new URL("../web/city.wasm", import.meta.url)))
const city = new City(e, "truman", 1000), words = new Words(city), town = layOut(city, city.seed, words, [])
// A narrow bridge and a main street, including a turn at each end of the latter.
const roads = [[39, 40, 34, 40], [73, 44, 84, 44], [73, 53, 52, 53]]
for (const road of roads) assert.equal(make(city, words, ["road", ...road]).outcome.reason, 0)
town.pave()
const blocks = town.all("blocks", { lots: new Set(town.lots.keys()) })
const overlaps = ([x, y, u, v], [a, b, c, d]) => x < c && y < d && u > a && v > b
for (const [x, y] of roads) {
  const decks = [], rails = [], posts = []
  for (let i = 0; i < blocks.length; i += SIZES.blocks) {
    const rect = blocks.subarray(i, i + 4)
    if (!overlaps(rect, [x - 0.25, y - 0.25, x + 1.25, y + 1.25])) continue
    const w = rect[2] - rect[0], h = rect[3] - rect[1]
    if (Math.max(w, h) < 0.5) posts.push(rect)
    else if (Math.min(w, h) < 0.5) rails.push(rect)
    else decks.push(rect)
  }
  assert.equal(rails.length, 4)
  assert.equal(decks.length, 2)
  for (const group of [rails, decks, posts]) {
    for (const [i, rect] of group.entries()) for (const other of group.slice(i + 1))
      assert.ok(!overlaps(rect, other), `Bridge pieces overlap at (${x}, ${y}).`)
  }
  assert.equal(posts.length, 3, "The two inner rails share one corner post.")
  const touches = ([x, y, u, v], [a, b, c, d]) => x <= c && y <= d && u >= a && v >= b
  for (const rail of rails) assert.equal(posts.filter(post => touches(rail, post)).length, 1)
}
city.free()
console.log("The decks and railings of adjoining bridges meet without crossing.")
