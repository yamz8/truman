// Exercise the page's link reader and time-sliced replay against the compiled simulation.
import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { expand, shorten } from "../web/book.js"
import { MAX_CHANGES, pack, unpack } from "../web/changes.js"
import { B, City, EVENT, P, REASON, S, TICKS_PER_DAY, load } from "../web/city.js"
import { diary, homeThen } from "../web/diary.js"
import { affectedBy, beforeChange, schedule, weather } from "../web/living.js"
import { News } from "../web/news.js"
import { RecentSave, Replay, readLink, writeLink } from "../web/replay.js"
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
  const full = "#tab=diary&person=0&code=East/West"
  assert.deepEqual(readLink(expand(full)), readLink(full))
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

// Reopening a named save must still work after undoing an edit and changing the town another way.
{
  const snapshot = ({ city, words, tools }) => ({ link: writeLink(city), city: city.save(), words: words.save(), history: tools.history })
  const source = town(), recent = new RecentSave()
  source.news.run(10500)
  source.tools.repeat(["close", 106], true)
  source.news.run(100)
  source.tools.repeat(["close", 112], true)
  source.news.run(8200)
  const link = writeLink(source.city, { sort: "person", number: 0, tab: "diary" }, 0, false, 1)
  const expected = structuredClone(snapshot(source))
  recent.keep(link, source.tools)
  source.tools.undo()
  const previous = structuredClone(snapshot(source))
  source.tools.repeat(["clear", source.city.people[P.home]])
  source.city.free()

  const other = town(101)
  assert(!recent.resume(link, other.tools))
  other.city.free()
  for (let visit = 0; visit < 2; visit++) {
    const copy = town()
    assert(!recent.resume(link + "&stats=1", copy.tools))
    assert(recent.resume(link, copy.tools))
    assert.deepEqual(snapshot(copy), expected)
    copy.tools.undo()
    assert.deepEqual(snapshot(copy), previous)
    copy.city.free()
  }
  const fresh = town()
  recent.forget(link)
  assert(!recent.resume(link, fresh.tools))
  // The oldest undo can fall out of memory before we undo a newer edit and save.
  fresh.tools.most = 1
  fresh.tools.repeat(["close", 106], true)
  fresh.tools.repeat(["close", 112], true)
  fresh.tools.undo()
  const short = writeLink(fresh.city)
  recent.keep(short, fresh.tools)
  assert(!recent.resume(short, fresh.tools), "Replay should recover the first undo")
  fresh.tools.repeat(["close", 112], true)
  Object.defineProperty(fresh.city, "snapshotBytes", { value: 40 * 1024 * 1024 })
  recent.keep(writeLink(fresh.city), fresh.tools)
  assert(!recent.resume(writeLink(fresh.city), fresh.tools), "Count the undo against the limit")
  fresh.city.free()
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

// A resident can lose a job and a home while paused. Only one of those buildings held them.
{
  const { city, news, tools, words } = town(1)
  news.run(2500)
  const work = city.people[P.work], home = city.people[P.home]
  assert.equal(city.people[P.place], home)
  tools.repeat(["clear", work], true)
  tools.repeat(["clear", home], true)
  const buildings = parts => parts.filter(part => part.sort === "building").map(part => part.number)
  assert.deepEqual(diary(city, words, 0).map(entry => buildings(entry.text)), [[work, city.people[P.work]], [home, city.people[P.home]]])
  news.run(18000 - city.tick)
  const { lead } = news.papers[0]
  assert(lead.head.includes(words.building(work)))
  assert.deepEqual(buildings(lead.more.flat()), [city.people[P.work]])
  assert.match(lead.more.flat().join(""), /worked there/)
  city.free()
}

// Clearing the replacement home too must not rewrite the address before either move.
{
  const { city, news, tools, words } = town(1)
  news.run(2500)
  const first = city.people[P.home]
  tools.repeat(["clear", first], true)
  const second = city.people[P.home]
  tools.repeat(["clear", second], true)
  assert.equal(homeThen(city, 0, city.tick - 1), first)
  news.run(18000 - city.tick)
  const { lead } = news.papers[0]
  assert.match(lead.more.flat().map(part => part.name ?? part).join(""), /They moved to /)
  assert(lead.more.flat().some(part => part.name === words.building(second)))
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
