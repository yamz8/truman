// Compare both futures with the real town, once with the change and once after undo.
import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { City, EVENT, KIND, MAP, P, S, TICKS_PER_DAY, load } from "../web/city.js"
import { Futures } from "../web/futures.js"
import { News } from "../web/news.js"
import { writeLink } from "../web/replay.js"
import { Tools } from "../web/tools.js"
import { Words } from "../web/words.js"

const wasm = await load(await readFile(new URL("../web/city.wasm", import.meta.url)))
function town(count) {
  const city = new City(wasm, "truman", count), words = new Words(city), news = new News(city, words)
  const tools = new Tools({ painter: { plan() {}, show() {} }, update() {}, say() {}, changed() {} })
  tools.open(city, words)
  return { city, words, news, tools }
}
const snapshot = ({ city, words }) => ({ link: writeLink(city), city: city.save(), words: words.save() })

// The preview borrows a busy bridge. Its walker takes a real detour and later remembers the delay.
{
  const source = town(1000)
  source.news.run(18900)
  const frozen = snapshot(source), pair = new Futures(wasm, source.tools)
  assert(pair.preview)
  assert.equal(pair.change[0], "close")
  assert(source.city.streets[pair.change[1] * S.size + S.bridge])
  assert.deepEqual(snapshot(pair.right), frozen)
  const { left, right } = pair.report()
  assert.notEqual(left.caption, right.caption)
  assert(left.commute > right.commute)
  assert.equal(left.memory, "")
  pair.run(2600)
  assert.match(pair.report().left.memory, /late/)
  assert.equal(pair.report().right.memory, "")
  const first = pair.person
  assert.notEqual(pair.next(), first)
  assert.equal(pair.run(TICKS_PER_DAY), TICKS_PER_DAY - 2600)
  assert.equal(pair.tick, pair.end)
  assert.equal(pair.run(1), 0)
  assert.equal(pair.right.city.tick, pair.end)
  pair.free()
  assert.deepEqual(snapshot(source), frozen)
  assert.equal(source.tools.history.length, 0)
  source.city.free()
}

// Three changes at one tick. The paper has already come out when the player asks the question.
{
  const source = town(2000)
  source.news.run(10500)
  for (const street of [106, 112, 113]) source.tools.repeat(["close", street], true)
  source.news.run(7500)
  const frozen = snapshot(source), history = structuredClone(source.tools.history)
  const pair = new Futures(wasm, source.tools)
  assert(!pair.preview)
  assert.equal(pair.start, 10500)
  assert.equal(pair.name, source.words.person(7))
  const { left, right } = pair.report()
  assert(left.cutOff > 0)
  assert.equal(right.cutOff, 0)
  assert.match(left.caption, /Cut off/)
  for (let i = 0; i < 100; i++) pair.run(75)
  assert.deepEqual(snapshot(pair.left), frozen)
  assert.deepEqual(snapshot(source), frozen)
  assert.deepEqual(source.tools.history, history)
  source.tools.undo()
  source.news.run(7500)
  assert.deepEqual(snapshot(pair.right), snapshot(source))
  pair.free()
  source.city.free()
}

// The festival changes nobody's plans immediately. Its first witness must not depend on frame rate.
{
  const source = town(1000)
  source.news.run(4900)
  source.tools.repeat(["event", EVENT.festival, 0], true)
  const normal = new Futures(wasm, source.tools), fast = new Futures(wasm, source.tools)
  for (let i = 0; i < 2600; i++) normal.run(1)
  fast.run(2600)
  assert.equal(normal.person, fast.person)
  assert.deepEqual(normal.report(), fast.report())
  assert.match(fast.report().left.caption, /festival/)
  normal.free()
  fast.free()
  source.city.free()
}

// A park can be booked, then cleared. A new road can split another one. Each edit has its own instant.
{
  const { city, words, news, tools } = town(100)
  news.run(3900)
  function compare(change) {
    const before = snapshot({ city, words })
    assert.equal(tools.repeat(change, true).outcome.reason, 0)
    const pair = new Futures(wasm, tools, 0)
    assert.equal(pair.person, 0)
    assert.deepEqual(pair.change, change)
    assert.deepEqual(snapshot(pair.right), before)
    assert.deepEqual(snapshot(pair.left), snapshot({ city, words }))
    assert(pair.focus.every(Number.isFinite))
    assert.notEqual(pair.left.title, pair.right.title)
    pair.run(100)
    news.run(100)
    pair.report()
    assert.equal(pair.person, 0)
    assert.deepEqual(snapshot(pair.left), snapshot({ city, words }))
    pair.free()
  }
  compare(["road", 39, 40, 34, 40])
  compare(["event", EVENT.festival, 0])
  compare(["clear", 0])
  compare(["clear", city.people[P.home]])
  const at = city.tiles.findIndex((_, i) => !city.findLot(i % MAP.w, Math.floor(i / MAP.w), KIND.home).reason)
  assert(at >= 0)
  compare(["build", at % MAP.w, Math.floor(at / MAP.w), KIND.home])
  compare(["event", EVENT.flood, -1])
  compare(["close", 106])
  compare(["open", 106])
  city.free()
}
console.log("Both futures match independent play and undo, including the next newspaper.")
