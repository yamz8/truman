// What somebody remembers, told as short sentences. Everything in them comes from the memories and from what
// was changed in the town. Which words are used follows from the person and the tick, so a diary never changes what it says.
import { E, EVENT, KIND, M, MEMORIES, MEMORY, P, S, TICKS_PER_DAY } from "./city.js"
import { clock, hash, listed, tell } from "./words.js"

const HOUR = 600
export const dayNumber = tick => Math.floor(tick / TICKS_PER_DAY)

// What person `i` remembers from tick `since` on, the oldest first. When a building is cleared a lot happens at the same
// tick, and having to leave it comes before what followed from that.
export function recall({ memories: m }, i, since = 0) {
  const all = []
  for (let k = i * MEMORIES * M.size, end = k + MEMORIES * M.size; k < end; k += M.size)
    if (m[k + M.what] !== MEMORY.none && m[k + M.tick] >= since) all.push({ i, tick: m[k + M.tick], what: m[k + M.what], place: m[k + M.place], other: m[k + M.other] })
  const rank = ({ what }) => what === MEMORY.turnedOut ? 0 : what
  return all.sort((a, b) => a.tick - b.tick || rank(a) - rank(b) || a.place - b.place || a.other - b.other)
}
// Where person `i` lived at `tick`, as far as they remember moving since.
export function homeThen(city, i, tick) {
  const moves = recall(city, i, tick + 1).filter(({ what }) => what === MEMORY.moved)
  if (!moves.length) return city.people[i * P.size + P.home]
  // Same-tick moves are sorted by building number. Only the original home wasn't a destination.
  const first = moves.filter(move => move.tick === moves[0].tick)
  const starts = first.filter(move => !first.some(other => other.place === move.other))
  return starts.length === 1 ? starts[0].other : null
}

// Why nobody could use street `s` at `tick`: "closed" or "under water", or nothing when that can't be told any more.
export function trouble(city, s, tick) {
  let closed = false, others = false
  city.changes.forEach(([sort, on], n) => {
    if (city.times[n] > tick || sort !== "close" && sort !== "open") return
    if (on === s) closed = sort === "close"
    else others ||= sort === "close"
  })
  if (closed) return "closed"
  const { events: e } = city
  for (let k = 0; k < e.length; k += E.size) if (e[k + E.kind] === EVENT.flood && e[k + E.starts] <= tick && tick <= e[k + E.ends]) return "under water"
  // A road can have cut a closed street in two, and then the new half was never closed by itself. The river is the only other reason.
  return !others ? "under water" : city.streets[s * S.size + S.open] ? "" : "closed"
}
// Whether building `n` was cleared away at `tick`.
export const clearedAt = (city, n, tick) => city.changes.some(([sort, at], i) => sort === "clear" && at === n && city.times[i] === tick)

const some = (n, one, more) => `${n} ${n === 1 ? one : more}`
// A number of minutes, or of hours, as people say it.
export const minutesLong = n => n < 60 ? some(n, "minute", "minutes") : n === 60 ? "an hour" : n < 120 ? `an hour and ${some(n - 60, "minute", "minutes")}` : n % 60 ? `more than ${Math.floor(n / 60)} hours` : `${n / 60} hours`
export const hoursLong = n => n < 1 ? "less than an hour" : n === 1 ? "an hour" : n < 24 ? `${n} hours` : n === 24 ? "a whole day" : n < 48 ? "more than a day" : n % 24 ? `more than ${Math.floor(n / 24)} days` : `${n / 24} days`
// Whether the lamps are on, so that nobody tells of lights in the sunshine.
export const isDark = tick => { const hour = tick % TICKS_PER_DAY / HOUR; return hour < 6.5 || hour >= 18.5 }
export function during(tick) {
  const hour = tick % TICKS_PER_DAY / HOUR
  return hour < 5 ? "in the night" : hour < 12 ? "in the morning" : hour < 18 ? "in the afternoon" : hour < 22 ? "in the evening" : "late in the evening"
}

// Everything person `i` remembers as entries of a diary, the newest first. An entry has its `tick` and its `text`, as `tell` makes it.
export function diary(city, words, i) {
  const all = recall(city, i), used = new Set(), W = MEMORY
  const X = n => words.who(n), at = n => words.where(n), kindOf = n => words.plots[n].kind
  // The words for this person at this hour. The day has five parts here, so that neither the next part nor the same one tomorrow has the same words
  // again, as long as there are not exactly five ways to say it.
  const choose = ({ what, tick }, ...ways) => ways[(hash(words.seed, 900 + what, i) % 1000 + Math.floor(tick / 2880)) % ways.length]
  const near = n => tell`${kindOf(n) === KIND.park ? "in" : "at"} ${at(n)}`
  // The first one of a kind from here on, within `long` ticks. It becomes part of this entry.
  const take = (from, what, long, fits = () => true) => {
    const found = all.find(m => m.what === what && !used.has(m) && m.tick >= from.tick && m.tick <= from.tick + long && fits(m))
    if (found) used.add(found)
    return found
  }
  const sameDay = m => TICKS_PER_DAY - 1 - m.tick % TICKS_PER_DAY
  const slept = m => m.other >= 0 ? choose(m, tell`Stayed the night with ${X(m.other)}, at ${at(m.place)}.`, tell`${X(m.other)} had room for the night, at ${at(m.place)}.`, tell`Slept at ${at(m.place)}, with ${X(m.other)}.`)
    : kindOf(m.place) === KIND.work ? choose(m, tell`Slept at work, at ${at(m.place)}.`, tell`Spent the night at ${at(m.place)}.`) : choose(m, tell`Slept ${near(m.place)}.`, tell`Spent the night ${near(m.place)}.`)
  // A school memory stays one even after the pupil grows up or the school closes.
  const school = m => kindOf(m.place) === KIND.school
  const duty = m => school(m) ? choose(m, tell`Goes to ${at(m.place)} now.`, tell`Has a new school: ${at(m.place)}.`) : choose(m, tell`Works at ${at(m.place)} now.`, tell`Found work at ${at(m.place)}.`)

  const TOLD = {
    [W.birthday]: m => tell`Turned ${m.other}.`,
    [W.retired]: m => tell`Retired from ${at(m.place)}.`,
    [W.moved]: m => clearedAt(city, m.other, m.tick) ? choose(m, tell`${at(m.other)} was cleared away. Lives at ${at(m.place)} now.`, tell`Moved to ${at(m.place)}, as ${at(m.other)} was cleared away.`)
      : choose(m, tell`Moved from ${at(m.other)} to ${at(m.place)}.`, tell`New home: ${at(m.place)}. Before, it was ${at(m.other)}.`, tell`Left ${at(m.other)} for a new home at ${at(m.place)}.`),
    [W.duty]: m => m.other < 0 ? duty(m) : clearedAt(city, m.other, m.tick) ? tell`${at(m.other)} was cleared away. ${duty(m)}`
      : choose(m, tell`Changed from ${at(m.other)} to ${at(m.place)}.`, tell`Left ${at(m.other)} for ${at(m.place)}.`),
    [W.idle]: m => school(m) ? tell`${at(m.place)} was cleared away, and there is no other school.` : choose(m, tell`Lost work when ${at(m.place)} was cleared away.`, tell`${at(m.place)} was cleared away, and the work there went with it.`),
    [W.turnedOut](m) {
      // Several buildings can be cleared at the same tick. Only join memories about this one.
      const fromHere = one => one.other === m.place
      const moved = take(m, W.moved, 0, fromHere), next = take(m, W.duty, 0, fromHere), idle = take(m, W.idle, 0, one => one.place === m.place)
      const was = choose(m, tell`Was ${near(m.place)} when it was cleared away.`, tell`Had to leave ${at(m.place)}, as it was cleared away.`, tell`Was still inside when ${at(m.place)} was cleared away.`)
      return tell`${was}${moved ? tell` Lives at ${at(moved.place)} now.` : ""}${next ? tell` ${duty(next)}` : ""}${idle ? school(idle) ? " There is no other school." : " There is no other work for now." : ""}`
    },
    [W.cutOff](m) {
      const way = m.other >= 0 ? words.street(m.other) : "", wrong = way && trouble(city, m.other, m.tick), from = m.place >= 0 ? tell` from ${at(m.place)}` : ""
      const stay = take(m, W.stayed, 16 * HOUR), back = take(m, W.homeAgain, stay ? 0 : sameDay(m))
      const no = !way ? choose(m, tell`Couldn’t get home${from}: every way was cut.`, tell`There was no way home${from}.`)
        : !wrong ? tell`Couldn’t get home${from}: there was no way along ${way}.`
        : choose(m, tell`Couldn’t get home${from}: ${way} was ${wrong}.`, tell`${way} was ${wrong}, and there was no way home${from}.`, tell`No way home${from}, with ${way} ${wrong}.`)
      return tell`${no}${stay ? tell` ${slept(stay)}` : ""}${back ? ` Home again after ${hoursLong(back.other)}.` : ""}`
    },
    [W.stayed]: slept,
    [W.hosted](m) {
      const guests = [X(m.other)]
      for (let next; next = take(m, W.hosted, 8 * HOUR, one => one.place === m.place);) guests.push(X(next.other))
      const all = listed(guests)
      return choose(m, tell`${all} couldn’t get home, and stayed the night.`, tell`Had room for ${all}, who had no way home that night.`, tell`Put up ${all} for the night. The way home was cut.`)
    },
    [W.homeAgain]: m => choose(m, tell`Home again at last, after ${hoursLong(m.other)}.`, tell`Came home to ${at(m.place)} after ${hoursLong(m.other)}.`, tell`The way home was open again. Back at ${at(m.place)} after ${hoursLong(m.other)}.`),
    [W.visit](m) {
      // They remember the first time of a day and the last. How many there were in between nobody knows.
      let last = m
      for (let next; next = take(m, W.visit, sameDay(m), one => one.other === m.other);) last = next
      const friend = X(m.other), host = homeThen(city, i, m.tick) === m.place, guest = !host && homeThen(city, m.other, m.tick) === m.place, then = during(m.tick)
      if (last !== m) {
        m.tick = last.tick
        return choose(m, tell`Saw ${friend} more than once that day.`, tell`Saw ${friend} again, and it wasn’t the first time that day.`)
      }
      if (host) return choose(m, tell`${friend} came to visit.`, tell`Had ${friend} over ${then}.`, tell`${friend} dropped by ${then}.`, tell`${friend} was at the door, and came in.`)
      if (!guest) return choose(m, tell`Spent some time with ${friend}, ${near(m.place)}.`, tell`Saw ${friend} ${near(m.place)}.`)
      if (all.some(one => one.what === W.missed && one.other === m.other && dayNumber(one.tick) === dayNumber(m.tick) && one.tick < m.tick)) return tell`Tried ${friend} again, and this time the door opened.`
      return choose(m, tell`Went to see ${friend}.`, tell`Dropped in on ${friend} ${then}.`, tell`Paid ${friend} a visit.`, tell`Was ${friend}’s guest ${then}.`)
    },
    [W.missed]: m => choose(m, tell`Rang at ${X(m.other)}’s door, but nobody opened.`, tell`Went to see ${X(m.other)}, and found nobody in.`, tell`Knocked at ${X(m.other)}’s. No answer.`),
    [W.late](m) {
      const late = minutesLong(m.other), to = school(m) ? "school" : "work"
      return choose(m, tell`Got to ${to} ${late} late, at ${at(m.place)}.`, tell`Was ${late} late at ${at(m.place)}.`, tell`Came in ${late} late. ${at(m.place)} had started without them.`)
    },
    [W.tried](m) {
      const kind = { [KIND.cafe]: "café", [KIND.shop]: "shop", [KIND.park]: "park", [KIND.school]: "school" }[kindOf(m.place)] ?? "place"
      return choose(m, tell`Had a first look at ${at(m.place)}, the new ${kind}.`, tell`Tried the new ${kind}, ${at(m.place)}.`, tell`Went to ${at(m.place)} for the first time. It hasn’t been there long.`)
    },
    [W.hungry](m) {
      const there = m.place < 0 ? "" : m.place === homeThen(city, i, m.tick) ? " at home" : tell` ${near(m.place)}`
      return choose(m, tell`Went to bed hungry${there}.`, tell`Went to sleep${there} on an empty stomach.`)
    },
    [W.festival](m) {
      const met = take(m, W.friend, 6 * HOUR, one => one.place === m.place), again = take(m, W.festival, sameDay(m), one => one.place === m.place)
      const was = met ? choose(m, tell`Went to the festival in ${at(m.place)}, and made a friend there: ${X(met.other)}.`, tell`Met ${X(met.other)} at the festival in ${at(m.place)}. They are friends now.`)
        : m.other >= 0 ? choose(m, tell`Went to the festival in ${at(m.place)}. ${X(m.other)} was there too.`, tell`Saw ${X(m.other)} among the ${isDark(m.tick) ? "lights" : "crowd"}, at the festival in ${at(m.place)}.`)
        : choose(m, tell`Went to the festival in ${at(m.place)}.`, tell`Was there for the music${isDark(m.tick) ? " and the lights" : ""} in ${at(m.place)}.`, tell`${{ "in the morning": "A morning", "in the afternoon": "An afternoon", "in the evening": "An evening" }[during(m.tick)] ?? "A late hour"} at the festival, in ${at(m.place)}.`)
      return again ? tell`${was} Went back at ${clock(again.tick)}.` : was
    },
    [W.market]: m => choose(m, tell`Shopped at the market in ${at(m.place)}.`, tell`Went round the stalls in ${at(m.place)}.`, tell`Did the shopping at the market, in ${at(m.place)}.`),
    [W.friend]: m => choose(m, tell`Made a friend ${near(m.place)}: ${X(m.other)}.`, tell`Met ${X(m.other)} ${near(m.place)}. They are friends now.`, tell`${X(m.other)} is a friend now. It began ${near(m.place)}.`),
  }
  const entries = []
  for (const m of all) if (!used.has(m)) {
    used.add(m)
    const text = TOLD[m.what](m)
    entries.push({ tick: m.tick, text })
  }
  return entries.sort((a, b) => a.tick - b.tick).reverse()
}
