// Changes to the town: making one, what it did, and all of them written small in a link.
// A change is a list, as `city.changes` holds them: what to do, then the numbers for it.
import { B, E, EVENT, KIND, MAP, MAX, P, S, STATE } from "./city.js"
import { clock } from "./words.js"

export const EVENT_NAME = { [EVENT.festival]: "festival", [EVENT.market]: "market", [EVENT.flood]: "flood" }

// In a link each change is a letter and numbers in base 36, with dots between them. A tile is one number.
// An event is its kind and one more than its building, so that a flood, which has none, has 0.
// After a _ comes how many ticks later than the one before it was made, or than the first midnight.
const BUILD = { h: KIND.home, w: KIND.work, s: KIND.shop, f: KIND.cafe, l: KIND.school, p: KIND.park }
const OTHER = { c: "close", o: "open", x: "clear", r: "road", e: "event" }
const letterOf = (letters, what) => Object.keys(letters).find(letter => letters[letter] === what)
const tile = (x, y) => (y * MAP.w + x).toString(36)
// Never let a town outgrow its link. On reading, reject the whole list instead of losing its tail.
export const MAX_CHANGES = 10000
export const FULL = "This town has reached the limit of 10,000 changes."
const untile = n => [n % MAP.w, Math.floor(n / MAP.w)]

export function pack({ changes, times }) {
  if (changes.length > MAX_CHANGES) throw new Error(FULL)
  return changes.map(([sort, ...at], i) => (sort === "build" ? letterOf(BUILD, at[2]) + tile(at[0], at[1])
    : letterOf(OTHER, sort) + (sort === "road" ? `${tile(at[0], at[1])}-${tile(at[2], at[3])}` : sort === "event" ? `${at[0].toString(36)}-${(at[1] + 1).toString(36)}` : at[0].toString(36))) + (times[i] > (times[i - 1] ?? 0) ? `_${(times[i] - (times[i - 1] ?? 0)).toString(36)}` : "")).join(".")
}
// A missing change would invalidate every time and possibly every building number that follows it.
export function unpack(text) {
  if (!text) return []
  const list = text.split(".", MAX_CHANGES + 1)
  if (list.length > MAX_CHANGES) throw new Error(FULL)
  let time = 0
  return list.map((one, i) => {
    const [, letter, first, second, later = "0"] = /^([a-z])([0-9a-z]{1,4})(?:-([0-9a-z]{1,4}))?(?:_([0-9a-z]{1,6}))?$/.exec(one) ?? []
    const n = parseInt(first, 36), end = parseInt(second, 36), road = OTHER[letter] === "road", event = OTHER[letter] === "event"
    const invalid = () => { throw new Error(`Change ${i + 1} in this link is invalid.`) }
    if (!letter || (road || event) !== (second !== undefined) || !(letter in BUILD || letter in OTHER)) invalid()
    time += parseInt(later, 36)
    if (road || letter in BUILD) {
      if (n >= MAP.w * MAP.h || road && end >= MAP.w * MAP.h) invalid()
      return { time, change: road ? ["road", ...untile(n), ...untile(end)] : ["build", ...untile(n), BUILD[letter]] }
    }
    if (event) {
      if (!EVENT_NAME[n] || (n === EVENT.flood) !== (end === 0) || end > MAX.buildings) invalid()
      return { time, change: ["event", n, end - 1] }
    }
    if (n >= (letter === "x" ? MAX.buildings : MAX.streets)) invalid()
    return { time, change: [OTHER[letter], n] }
  })
}

// Makes a change and names what is new. Gives back what it did, the building it was about or -1, and whether
// a street got a name. Nothing comes back when the change makes no sense in this town.
export function make(city, words, [sort, ...at]) {
  const inside = (x, y) => x >= 0 && y >= 0 && x < MAP.w && y < MAP.h
  const streets = words.streets.length
  let outcome, about = -1, there = []
  if (sort === "close" || sort === "open") {
    const [s] = at, open = sort === "open"
    if (!(s < city.streetCount) || city.streets[s * S.size + S.open] === Number(open)) return null
    city.setOpen(s, open)
    outcome = { reason: 0, number: s, moved: 0, duties: 0, regulars: 0 }
  } else if (sort === "clear") {
    const [n] = at, p = city.people
    if (!(n < city.buildingCount) || city.buildings[n * B.size + B.kind] === KIND.gone) return null
    for (let i = 0; i < city.count; i++) if (p[i * P.size + P.place] === n) there.push(i)
    outcome = city.clear(n)
    about = n
  } else if (sort === "build") {
    if (!inside(at[0], at[1])) return null
    outcome = city.build(...at)
    about = outcome.number
  } else if (sort === "event") {
    const [kind, place] = at, flood = kind === EVENT.flood
    if (!EVENT_NAME[kind] || flood !== (place === -1) || place >= city.buildingCount) return null
    outcome = { reason: city.callEvent(kind, place), number: place, moved: 0, duties: 0, regulars: 0 }
  } else {
    if (!inside(at[0], at[1]) || !inside(at[2], at[3])) return null
    outcome = city.buildRoad(...at)
  }
  if (!outcome.reason) {
    words.grow()
    words.turnOut(there, about)
  }
  return { outcome, about, named: words.streets.length > streets }
}

const many = (n, one, more) => `${n.toLocaleString("en")} ${n === 1 ? one : more}`
export const people = n => many(n, "person", "people")

// What was done, as in "you closed Heron Bridge".
function did([sort, ...at], { outcome: { number }, about, named }, city, words) {
  if (sort === "close" || sort === "open") return `${sort === "close" ? "closed" : "opened"} ${words.street(number)}`
  if (sort === "clear") return `cleared ${words.building(about)} away`
  if (sort === "event") return number < 0 ? "let the river rise" : `called for a ${EVENT_NAME[at[0]]} in ${words.building(number)}`
  if (sort === "build") return at[2] === KIND.home ? `built a home, ${words.building(about)}` : `built ${words.building(about)}`
  // A road's own pieces are the last ones. One that runs on from the end of a street is more of that street.
  let street = ""
  const bridges = []
  for (let s = number; s < city.streetCount; s++) if (words.bridges[s]) bridges.push(words.bridges[s]); else street ||= words.street(s)
  const over = bridges.join(" and ")
  return !street ? `built ${over}` : `${named ? "built" : "laid more of"} ${street}${over && `, with ${over}`}`
}
// What a change did, in a sentence or two, and in short. `before` and `after` say how the town was doing.
export function told(change, made, city, words, before, after) {
  const [sort] = change, short = did(change, made, city, words), { moved, duties, regulars } = made.outcome, cut = after.cutOff - before.cutOff, longer = after.commute - before.commute
  if (sort === "event") {
    // A park can have a second event scheduled for a later day.
    const all = city.events, k = Array.from({ length: all.length / E.size }, (_, i) => i * E.size).find(k => all[k + E.kind] === change[1] && all[k + E.place] === change[2] && all[k + E.told] === city.tick && all[k + E.state] !== STATE.over)
    return { short, text: change[1] === EVENT.flood ? "The river is rising." : `${short[0].toUpperCase()}${short.slice(1)}.${k === undefined ? "" : ` It starts at ${clock(all[k + E.starts])}.`}` }
  }
  const kind = made.about < 0 ? -1 : words.plots[made.about].kind, have = (place, n = regulars) => n && `${many(n, "person has", "people have")} ${place}.`
  let more
  if (made.about < 0) more = cut > 0 ? `${people(cut)} can’t get home.` : cut < 0 ? `${people(-cut)} can get home again.` : longer && `The way to work is ${many(Math.abs(longer), "minute", "minutes")} ${longer > 0 ? "longer" : "shorter"}.`
  else if (sort === "clear") {
    const idle = after.jobless - before.jobless, b = city.buildings
    let last = true
    for (let k = B.kind; k < b.length; k += B.size) if (b[k] === kind) last = false
    if (kind === KIND.home) more = moved && `${people(moved)} had to move.`
    else if (kind === KIND.work) more = idle > 0 ? `${people(idle)} lost their work.` : duties && `${people(duties)} had to find other work.`
    else if (kind === KIND.school) more = last ? have("no school now", duties) : duties && `${people(duties)} had to find another school.`
    else more = last ? have(`no ${{ [KIND.shop]: "shop", [KIND.cafe]: "café", [KIND.park]: "park" }[kind]} to go to now`) : regulars && `${people(regulars)} will go somewhere else.`
  } else more = { [KIND.home]: moved ? `${people(moved)} moved in.` : "Nobody lives there yet.", [KIND.work]: duties && `${many(duties, "person works", "people work")} there now.`, [KIND.school]: duties && `${many(duties, "person learns", "people learn or work")} there now.`,
    [KIND.shop]: have("a new shop"), [KIND.cafe]: have("a new café"), [KIND.park]: have("a new park") }[kind]
  return { short, text: `${short[0].toUpperCase()}${short.slice(1)}.${more ? ` ${more}` : ""}` }
}
