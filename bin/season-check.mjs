// The view must find its bearings even when a replay opens paused.
import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { B, City, KIND, MAP, N, P, S, TICKS_PER_DAY, load } from "../web/city.js"
import { make } from "../web/changes.js"
import { weather } from "../web/living.js"
import { News } from "../web/news.js"
import { layOut, placeWalkers, SIZES } from "../web/town.js"
import { Words } from "../web/words.js"

const wasm = await load(await readFile(new URL("../web/city.wasm", import.meta.url)))
const city = new City(wasm, "truman", 1000), words = new Words(city)

// In this town a single snowy night is followed by three dry spells.
const snow = hours => weather({ seed: city.seed, tick: 49 * TICKS_PER_DAY + hours * 600 })
assert.equal(snow(3).sky, "Snow")
assert.equal(snow(6).sky, "Clear")
assert.deepEqual([0, 3, 6, 12, 24].map(hours => snow(hours).snow), [0, .5, 1, 2 / 3, 0])

new News(city, words).run(4900)
const p = city.people, nodes = city.nodes, b = city.buildings, s = city.streets
const lane = new Float32Array(city.count).fill(MAP.unit / 4), aside = new Float32Array(city.count * 2)
placeWalkers(city, lane, aside)
const directions = new Set()
let bridge = 0, last = 0
for (let i = 0, k = 0; i < city.count; i++, k += P.size) {
  if (!p[k + P.walking]) continue
  const node = p[k + P.ahead], place = p[k + P.place] * B.size
  const dx = Math.sign((node < 0 ? b[place + B.doorX] : nodes[node * N.size + N.x]) - p[k + P.x])
  const dy = Math.sign((node < 0 ? b[place + B.doorY] : nodes[node * N.size + N.y]) - p[k + P.y])
  if (!dx && !dy) continue
  directions.add([dx, dy].join())
  if (node < 0) last++
  if (s[p[k + P.street] * S.size + S.bridge]) bridge++
  assert.equal(dx * aside[i * 2 + 1] - dy * aside[i * 2], lane[i])
  assert.equal(Math.hypot(aside[i * 2], aside[i * 2 + 1]), lane[i])
}
assert(directions.size === 4 && bridge && last)

// A cleared house cannot keep smoking. Undo and replay lay out the chimney at the same spot.
const town = layOut(city, city.seed, words, []), all = () => town.all("chimneys", { lots: new Set() })
const before = all(), [x, y, z, home] = before
assert.equal(b[home * B.size + B.kind], KIND.home)
const chimney = town.lots[home].blocks.slice(-SIZES.blocks)
assert.equal(x, Math.fround((chimney[0] + chimney[2]) / 2))
assert.equal(y, Math.fround((chimney[1] + chimney[3]) / 2))
assert.equal(z, Math.fround(chimney[5]))
const original = city.save(), names = words.save()
assert.equal(make(city, words, ["clear", home]).outcome.reason, 0)
town.raise(home)
assert.deepEqual(all(), before.slice(4))
city.restore(original)
words.restore(names)
assert.deepEqual(layOut(city, city.seed, words, []).all("chimneys", { lots: new Set() }), before)
city.free()
console.log("Snowfall, chimney placement and paused walkers passed.")
