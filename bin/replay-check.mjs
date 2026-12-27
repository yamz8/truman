// Exercise the page's link reader and time-sliced replay against the compiled simulation.
import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { expand, shorten } from "../web/book.js"
import { MAX_CHANGES, pack, unpack } from "../web/changes.js"
import { B, City, EVENT, P, REASON, S, TICKS_PER_DAY, load } from "../web/city.js"
import { affectedBy, beforeChange, schedule, weather } from "../web/living.js"
import { News } from "../web/news.js"
import { Replay, readLink, writeLink } from "../web/replay.js"
import { Tools } from "../web/tools.js"
import { wayAhead } from "../web/ways.js"
import { Words } from "../web/words.js"

const wasm = await load(await readFile(new URL("../web/city.wasm", import.meta.url)))
const nothing = () => {}
function town(count = 100) {
  const city = new City(wasm, "truman", count), words = new Words(city), news = new News(city, words)
  const camera = { span: 0.1, toTown: (x, y) => [x, y] }
  const tools = new Tools({ camera, painter: { plan: nothing, show: nothing, changed: nothing }, calm: { matches: true }, say: nothing, update: nothing, changed: nothing })
  tools.open(city, words)
  return { city, news, tools, words }
}

// The scene and the timetable must be available from the town alone, including after undo.
{
  const { city, words, news, tools } = town(2000)
  const calendar = [0, 14, 28, 42, 56].map(day => weather({ seed: city.seed, tick: day * TICKS_PER_DAY }).name)
  assert.deepEqual(calendar, ["Spring", "Summer", "Autumn", "Winter", "Spring"])
  news.run(10500)
  const sky = weather(city), plans = schedule(city, words)
  assert.equal(plans[0].when, "Tuesday 17:30")
  assert.equal(plans[0].title, words.building(plans[0].place))
  assert.equal(city.pulse().cutOff, 0)
  const change = ["close", 113]
  for (const street of [106, 112]) tools.repeat(["close", street])
  const before = beforeChange(city, words, change)
  tools.repeat(change, true)
  const resident = affectedBy(city, words, before)
  assert(resident && !before.cut[resident.i] && words.cutOff(resident.i))
  news.run(7500)
  assert.equal(news.papers.length, 1)
  tools.undo()
  assert.equal(news.papers.length, 0)
  assert(!words.cutOff(resident.i))
  assert.deepEqual(weather(city), sky)
  assert.deepEqual(schedule(city, words), plans)
  city.free()
}

// A forecast arriving during a flood used to dry the bridges and force a route rebuild every tick.
{
  const city = new City(wasm, "bridge", 1000), news = new News(city, new Words(city))
  const wet = () => city.streets.filter((_, i) => i % S.size === S.wet).reduce((a, b) => a + b, 0)
  news.run(54600)
  assert.equal(city.callEvent(EVENT.flood), REASON.possible)
  news.run(6000)
  assert.equal(wet(), 2)
  const start = performance.now()
  news.run(60)
  console.log(`Flood with an incoming forecast: ${((performance.now() - start) / 60).toFixed(3)} ms a tick`)
  assert.equal(wet(), 2)
  city.free()
}

// Empty histories must keep the moment, too. Editors can pause and place several changes at one tick.
{
  const changes = Array.from({ length: 1001 }, (_, i) => [i % 2 ? "open" : "close", 0]), times = changes.map(() => 36 ** 5)
  const long = unpack(pack({ changes, times }))
  assert.deepEqual(long, changes.map((change, i) => ({ change, time: times[i] })))
  const city = { code: "Brühl / 安", count: 50000, tick: 45 * TICKS_PER_DAY, changes: [], times: [] }
  const link = writeLink(city, { sort: "person", number: 0, tab: "diary" }, 0, false, 12)
  assert.deepEqual(readLink(link), { code: city.code, people: city.count, skip: city.tick, speed: 0, plan: [], person: 0, tab: "diary", building: null, edition: 12, stats: false })
  assert.deepEqual(readLink(expand(shorten(link))), readLink(link))
  const market = readLink("#code=truman&people=50000&changes=e2-1_30c.e2-2_2xk&skip=12600")
  const replay = new Replay(market.skip, market.plan)
  assert.equal(replay.until, 12600)
  assert.deepEqual(replay.plan.map(({ time }) => time), [3900, 7700])
  const { city: copy, tools, news } = town()
  while (!replay.done) replay.advance(copy, news, tools, 0)
  assert.equal(copy.tick, market.skip)
  assert.deepEqual(copy.times, [3900, 7700])
  const hash = writeLink(copy, { sort: "building", number: 1 }, 16)
  assert.deepEqual(readLink(expand(shorten(hash))), readLink(hash))
  copy.free()
}

// Never pretend the readable part of a damaged history is the whole town.
{
  for (const hash of ["#v=2", "#garbage", "#code=%1", "#speed=3", "#people=0", "#people=2&person=2", "#skip=-1", "#skip=0&skip=1",
    "#changes=o0..c0", "#changes=r1", "#changes=hzzz", "#changes=e3-5", "#changes=c1_5&skip=4", "#changes=c1_zzzzzz", "#edition=1&skip=0"])
    assert.throws(() => readLink(hash), undefined, hash)
  assert.throws(() => unpack("c0.".repeat(MAX_CHANGES) + "c0"), /10,000/)
  for (const changes of ["c0.c0.o0", "e1-1.e1-1.c0"]) {
    const { city, news, tools } = town(), replay = new Replay(0, unpack(changes))
    assert.throws(() => replay.advance(city, news, tools, Infinity), /change 2/)
    assert.equal(city.changes.length, 1)
    assert.equal(replay.plan.length, 2)
    city.free()
  }
}

// Tomorrow's festival leaves room for one this morning. The preview, confirmation and notice must agree.
{
  const { city, news, tools, words } = town()
  news.run(3900)
  assert.equal(words.eventAt(0, Infinity).starts, 24900)
  tools.take("festival")
  tools.point(city.buildings[B.x] + 1, city.buildings[B.y] + 1, "mouse")
  assert.deepEqual(tools.plan.change, ["event", EVENT.festival, 0])
  assert.match(tools.plan.text, /07:00/)
  let message
  tools.say = text => { message = text }
  tools.make(tools.plan.change)
  assert.match(message, /07:00/)
  assert.match(words.notice(0), /07:00/)
  assert.equal(city.canCallEvent(EVENT.market, 0), REASON.notNow)
  assert.equal(city.canCallEvent(EVENT.market, 1), REASON.possible)
  tools.make(["clear", 0])
  assert.equal(words.eventAt(0, Infinity), null)
  tools.undo()
  assert.equal(words.eventAt(0, Infinity).starts, 4200)
  city.free()
}

// The story about a cleared home must use its street, even after its lot has been erased.
{
  const { city, news, tools, words } = town(1000)
  news.run(4900)
  const home = city.people[P.home], street = words.street(city.buildings[home * B.size + B.street])
  assert.notEqual(street, words.street(0))
  const people = city.people
  let rider = -1, crowd = false
  for (let i = 0, k = 0; i < city.count; i++, k += P.size) {
    if (!people[k + P.walking]) continue
    const way = wayAhead(city, i)
    if (people[k + P.riding]) {
      rider = i
      assert.match(words.doing(i).now, /shuttle/)
    } else if (way && way.ticks > Math.ceil(way.length / people[k + P.speed]) + 1) crowd = true
  }
  assert(rider >= 0 && crowd, "The rush hour should have shuttle passengers and delayed walkers")
  const road = city.people[rider * P.size + P.street]
  tools.repeat(["close", road], true)
  assert.equal(city.people[rider * P.size + P.riding], 0, "Closing the street stops its shuttle even while paused")
  tools.undo()
  assert.equal(city.people[rider * P.size + P.riding], road + 1)
  tools.repeat(["clear", home], true)
  news.run(18000 - city.tick)
  assert(news.papers[0].lead.head.startsWith("Boxes on " + street))
  assert.equal(news.search(street.toUpperCase())[0].paper.no, 1)
  city.free()
}

// The simulation has processed ticks strictly before press time. Each change belongs in one issue.
for (const at of [17999, 18000, 18001]) {
  const { city, news, tools, words } = town()
  news.run(at)
  const home = city.people[P.home], name = words.building(home)
  tools.repeat(["clear", home], true)
  news.run(32400 - at)
  assert.deepEqual(news.search(name).map(({ paper }) => paper.no), [at < 18000 ? 1 : 2])
  assert.deepEqual(news.papers.map(paper => paper.numbers.some(([label]) => label === "Moved house")), [at < 18000, at >= 18000])
  if (at === 18000) {
    const first = JSON.stringify(news.papers[0])
    news.run(7 * TICKS_PER_DAY)
    assert.equal(news.search("").length, 9)
    assert.equal(JSON.stringify(news.papers[0]), first)
    assert.equal(news.search("No. 1")[0].paper.no, 1)
    tools.undo()
    assert.equal(news.search("").length, 1)
    assert.equal(JSON.stringify(news.papers[0]), first)
  }
  city.free()
}
console.log("Replay, event previews, arrival times and newspaper archive passed.")
