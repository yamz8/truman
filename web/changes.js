// Changes to the town: making one, what takes it back, what it did, and all of them written small in a link.
// A change is a list, as `city.changes` holds them: what to do, then the numbers for it.
import { B, KIND, MAP, S } from "./city.js"

// In a link each change is a letter and numbers in base 36, with dots between them. A tile is one number.
const BUILD = { h: KIND.home, w: KIND.work, s: KIND.shop, f: KIND.cafe, l: KIND.school, p: KIND.park }
const OTHER = { c: "close", o: "open", x: "clear", r: "road" }
const letterOf = (letters, what) => Object.keys(letters).find(letter => letters[letter] === what)
const tile = (x, y) => (y * MAP.w + x).toString(36)
const untile = n => [n % MAP.w, Math.floor(n / MAP.w)]

export function pack(changes) {
  return changes.map(([sort, ...at]) => sort === "build" ? letterOf(BUILD, at[2]) + tile(at[0], at[1])
    : letterOf(OTHER, sort) + (sort === "road" ? `${tile(at[0], at[1])}-${tile(at[2], at[3])}` : at[0].toString(36))).join(".")
}
// Leaves out whatever it can't read. `make` turns down what this town can't do.
export function unpack(text) {
  return text.split(".").flatMap(one => {
    const [, letter, first, second] = /^([a-z])([0-9a-z]{1,4})(?:-([0-9a-z]{1,4}))?$/.exec(one) ?? [], n = parseInt(first, 36), road = OTHER[letter] === "road"
    if (!letter || road !== (second !== undefined)) return []
    if (letter in BUILD) return [["build", ...untile(n), BUILD[letter]]]
    if (road) return [["road", ...untile(n), ...untile(parseInt(second, 36))]]
    return letter in OTHER ? [[OTHER[letter], n]] : []
  })
}

// Makes a change and names what is new. Gives back what it did, the building it was about or -1, and the
// change that takes it back, if one can, and whether a street got a name. Nothing comes back when the change makes no sense in this town.
export function make(city, words, [sort, ...at]) {
  const inside = (x, y) => x >= 0 && y >= 0 && x < MAP.w && y < MAP.h
  const streets = words.streets.length
  let outcome, about = -1, back = null
  if (sort === "close" || sort === "open") {
    const [s] = at, open = sort === "open"
    if (!(s < city.streetCount) || city.streets[s * S.size + S.open] === Number(open)) return null
    city.setOpen(s, open)
    outcome = { reason: 0, number: s, moved: 0, duties: 0, regulars: 0 }
    back = [open ? "close" : "open", s]
  } else if (sort === "clear") {
    const [n] = at, b = city.buildings.slice(n * B.size, (n + 1) * B.size)
    if (!(n < city.buildingCount) || b[B.kind] === KIND.gone) return null
    outcome = city.clear(n)
    about = n
    back = ["build", b[B.x] + (b[B.w] - 1 >> 1), b[B.y] + (b[B.h] - 1 >> 1), b[B.kind]]
  } else if (sort === "build") {
    if (!inside(at[0], at[1])) return null
    outcome = city.build(...at)
    about = outcome.number
    back = ["clear", outcome.number]
  } else {
    if (!inside(at[0], at[1]) || !inside(at[2], at[3])) return null
    outcome = city.buildRoad(...at)
  }
  if (!outcome.reason) words.grow()
  return { outcome, about, back, named: words.streets.length > streets }
}

const many = (n, one, more) => `${n.toLocaleString("en")} ${n === 1 ? one : more}`
export const people = n => many(n, "person", "people")

// What a change did, in a sentence or two. `before` and `after` say how the town was doing.
export function told([sort, ...at], { outcome, about, named }, city, words, before, after) {
  const { moved, duties, regulars, number } = outcome, cut = after.cutOff - before.cutOff, longer = after.commute - before.commute
  const ways = cut > 0 ? ` ${people(cut)} can’t get home.` : cut < 0 ? ` ${people(-cut)} can get home again.` : longer ? ` The way to work is ${many(Math.abs(longer), "minute", "minutes")} ${longer > 0 ? "longer" : "shorter"}.` : ""
  if (sort === "close") return `Closed ${words.street(number)}.${ways}`
  if (sort === "open") return `Opened ${words.street(number)}.${ways}`
  if (sort === "road") {
    // Its own pieces are the last ones. A road that runs on from the end of a street is more of that street.
    let street = "", bridges = []
    for (let s = number; s < city.streetCount; s++) if (words.bridges[s]) bridges.push(words.bridges[s]); else street ||= words.street(s)
    const over = bridges.join(" and ")
    return `${!street ? `Built ${over}` : named ? `Built ${street}${over && `, with ${over}`}` : `${street} goes on${over ? ` over ${over}` : " a little further"}`}.${ways}`
  }
  const name = words.building(about), kind = sort === "build" ? at[2] : words.plots[about].kind
  if (sort === "clear") {
    const lost = { [KIND.home]: moved && `${people(moved)} had to move.`, [KIND.work]: duties && `${people(duties)} had to find other work.`, [KIND.school]: duties && `${people(duties)} had to find another school.` }[kind]
    return `Cleared ${name} away. ${lost || regulars && `${people(regulars)} will go somewhere else.` || ""}`.trim()
  }
  if (kind === KIND.home) {
    const { households, people: all } = words.living(about)
    return `Built a home, ${name}. ${!all ? "Nobody lives there yet." : households > 1 && all > households ? `${many(households, "family", "families")} moved in.` : `${people(all)} moved in.`}`
  }
  const won = { [KIND.work]: duties && `${people(duties)} work there now.`, [KIND.school]: duties && `${people(duties)} learn or work there now.`, [KIND.shop]: regulars && `${people(regulars)} have a new shop.`,
    [KIND.cafe]: regulars && `${people(regulars)} have a new café.`, [KIND.park]: regulars && `${people(regulars)} have a new park.` }[kind]
  return `Built ${name}. ${won || ""}`.trim()
}
