// The camera follows the live town without advancing or editing it.
import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { Camera } from "../web/camera.js"
import { Cinema } from "../web/cinema.js"
import { City, load, MAP, P } from "../web/city.js"
import { News } from "../web/news.js"
import { Words } from "../web/words.js"

// When the phone's panels meet, the next frame must still be able to zoom back out.
const map = new Camera()
map.resize(568, 320, { left: 0, top: 160, right: 568, bottom: 160 }, true)
map.resize(568, 320, { left: 0, top: 80, right: 568, bottom: 240 })
map.step(1 / 60)
assert.ok(map.scale > 0 && Number.isFinite(map.scale))

const wasm = await load(await readFile(new URL("../web/city.wasm", import.meta.url)))
const city = new City(wasm, "truman", 1000), words = new Words(city), news = new News(city, words)
const whereIs = i => [P.x, P.y].map(field => city.people[i * P.size + field] / MAP.unit)
const view = ({ camera, number }) => [camera.x, camera.y, camera.span, number]
news.run(4900)
let walker
const morning = city.save(), film = new Cinema(city, words, i => { walker = i; return whereIs(i) })
film.step(0, false, 1400, 900)
assert.equal(film.title, "Echo Bridge")
const start = view(film)
film.step(6, false, 1400, 900)
assert.notDeepEqual(view(film), start)
assert.equal(film.number, 1)
film.step(6, false, 1400, 900)
assert.equal(film.number, 2)
assert(city.people[walker * P.size + P.walking])
assert.equal(film.title, words.person(walker))
assert.deepEqual(city.save(), morning)
const here = view(film)
for (let i = 0; i < 30; i++) {
  news.run(1)
  film.step(1 / 60, false, 1400, 900)
}
assert.notDeepEqual(view(film).slice(0, 2), here.slice(0, 2))
const [x, y] = film.camera.toScreen(...whereIs(walker))
assert(x > 0 && x < 1400 && y > 0 && y < 900)

// The same walker at high speed should go past the camera, not pull it across the map.
const fast = new Cinema(city, words, whereIs, { sort: "person", number: walker })
fast.step(0, false, 1400, 900, 16)
const stop = view(fast)
news.run(180)
fast.step(.2, false, 1400, 900, 16)
assert.deepEqual(view(fast).slice(0, 2), stop.slice(0, 2))
assert.notEqual(fast.title, words.person(walker))

// The park is still there when the festival is over. Under reduced motion, only the title changes.
news.run(26800 - city.tick)
const night = new Cinema(city, words, whereIs)
assert.equal(night.title, "Festival at Orchard Park")
night.step(0, true, 390, 844)
assert(night.camera.turned)
const fixed = view(night)
news.run(1500)
night.step(30, true, 390, 844)
assert.deepEqual(view(night), fixed)
assert.equal(night.title, "Orchard Park")
night.next()
night.step(0, true, 844, 390)
assert.equal(night.number, 2)
assert(!night.camera.turned)
const selected = new Cinema(city, words, whereIs, { sort: "building", number: 0 })
assert.equal(selected.title, words.building(0))
city.free()
console.log("Cinema pans, tracking, event titles and reduced motion passed.")
