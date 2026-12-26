// The town's newspaper: one each morning at six, about the day and the night before it, written from the town as it is
// at that very tick. It tells only what people remember, what was changed and what can be counted. Which words it uses
// follows from the town and from the number of the paper.
import { B, DO, E, EVENT, KIND, M, MAP, MEMORIES, MEMORY, P, S, STATE, TICKS_PER_DAY } from "./city.js"
import { hoursLong, minutesLong, recall, trouble } from "./diary.js"
import { clock, dayOf, hash, listed, tell, weekday } from "./words.js"
import { isWay } from "./ways.js"

const HOUR = 600, SIX = 6 * HOUR
// How many papers are kept, a week of them, and how many small stories there are in one, at least and at most.
const KEPT = 7, LEAST = 2, MOST = 4

export class News {
  // Neither a paper nor a list of them ever changes once it's made, so that both can be shared freely.
  papers = []
  constructor(city, words) {
    Object.assign(this, { city, words })
    words.news = this
  }
  save() { return this.papers }
  restore(papers) { this.papers = papers }
  // Lets the town live for `ticks`, and stops at each six o'clock on the way to write the paper. Gives back how many that were.
  run(ticks) {
    const { city, words } = this
    let written = 0
    while (ticks > 0) {
      const step = Math.min(ticks, TICKS_PER_DAY - (city.tick - SIX + TICKS_PER_DAY) % TICKS_PER_DAY)
      city.run(step)
      ticks -= step
      if (city.tick < TICKS_PER_DAY || city.tick % TICKS_PER_DAY !== SIX) continue
      this.papers = [...this.papers, new Edition(city, words, this.papers).print()].slice(-KEPT)
      written++
    }
    return written
  }
}

const NAMES = ["Courier", "Gazette", "Lantern", "Post", "Bugle", "Observer", "Bell", "Chronicle", "Messenger", "Kettle", "Echo", "Whistle"]
const NUMBERS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"]
const number = n => NUMBERS[n] ?? n.toLocaleString("en")
const many = (n, one, more) => `${number(n)} ${n === 1 ? one : more}`
const people = n => many(n, "person", "people")
const cap = text => text[0].toUpperCase() + text.slice(1)
const moment = tick => `${weekday(tick)} at ${clock(tick)}`, on = tick => `on ${moment(tick)}`
const names = (all, most) => listed(all, most).join("")

// The work on one paper: what is known of the day, and what can be told of it.
class Edition {
  // What could be told. A story has its `weight`, and `tell` gets the people who are in the paper already and gives back a
  // `head`, the `first` sentences, what `more` there is when it's the big one, whose `faces` are on its picture and which
  // `scene` is behind them. It gives nothing when there is nobody left to tell it of.
  stories = []
  // The buildings that are new today.
  opened = new Set()
  #said = new Map()

  constructor(city, words, before) {
    const { tick, people: p, memories: m } = city, no = Math.floor(tick / TICKS_PER_DAY)
    Object.assign(this, { city, words, tick, no, p, b: city.buildings, seed: words.seed, pulse: city.pulse() })
    // The first paper is about everything there was until now.
    this.from = no === 1 ? -1 : tick - TICKS_PER_DAY
    this.yesterday = weekday(tick - TICKS_PER_DAY)
    // Whoever was in one of the last papers has had their turn, unless there is nobody else.
    this.seen = new Set(before.flatMap(paper => paper.who))
    this.lately = before.slice(-3).flatMap(({ lead, small }) => [lead, ...small].map(({ what }) => what))
    // Every memory of the day by what it is. There can be very many, so they are only places in the array until somebody reads them.
    this.found = Array.from({ length: Math.max(...Object.values(MEMORY)) + 1 }, () => [])
    for (let k = 0; k < m.length; k += M.size) if (m[k + M.what] !== MEMORY.none && m[k + M.tick] > this.from) this.found[m[k + M.what]].push(k)
    this.m = m
    this.#night()
  }

  // Another way to say it each day, and another one again for the second of a kind in one paper.
  pick = (salt, ...ways) => {
    const again = this.#said.get(salt) ?? 0
    this.#said.set(salt, again + 1)
    return ways[(hash(this.seed, 1000 + salt, 0) % 1000 + this.no + again) % ways.length]
  }
  who = i => this.words.who(i)
  where = n => this.words.where(n)
  given = i => this.words.given(i)
  near = n => tell`${this.isPark(n) ? "in" : "at"} ${this.where(n)}`
  isPark = n => this.words.plots[n].kind === KIND.park
  age = i => this.p[i * P.size + P.age]
  // Who somebody is, to stand between commas after the name.
  about = i => {
    const job = this.words.job(i), age = this.age(i)
    return age < 18 ? `aged ${age}` : job === "retired" ? `${age} and retired` : job === "between jobs" ? `${age}` : `${/^[aeiou]/.test(job) ? "an" : "a"} ${job} of ${age}`
  }
  known = i => tell`${this.who(i)}, ${this.about(i)},`
  read = k => ({ i: Math.floor(k / (MEMORIES * M.size)), tick: this.m[k + M.tick], place: this.m[k + M.place], other: this.m[k + M.other] })
  all = (what, fits = () => true) => this.found[what].map(this.read).filter(fits)
  // The one of `list` that `score` likes best and that isn't `used` in this paper. Of equals it's any.
  best = (list, used, score = () => 0) => {
    let best = null, most = -Infinity
    for (const one of list) {
      if (used.has(one.i)) continue
      const n = score(one) * 4 - (this.seen.has(one.i) ? 2 : 0) + hash(this.seed, 2000 + this.no, one.i) / 2 ** 32
      if (n > most) { most = n; best = one }
    }
    return best
  }
  // How much it matters that `n` people were touched, from 0 to 99. The first few count most.
  size = n => Math.min(99, Math.round(99 * Math.log2(1 + n) / Math.log2(2 + this.city.count)))
  // What was in the paper these last days weighs less, unless it's big.
  story = (what, weight, tell, short) => this.stories.push({ what, weight: weight - (weight < 200 ? 25 * this.lately.filter(told => told === what).length : 0), tell, short })

  // Who spent the night away from home, as there was no way there, and with whom. Many are still in bed at six, and
  // will only remember it when they get up. Who works at night sleeps by day, and never remembers it.
  #night() {
    const { city, p } = this, isOut = new Map(), { nights } = Object.assign(this, { nights: new Map(), asleep: 0, out: [] })
    for (const { i, tick, place, other } of this.all(MEMORY.stayed)) if (tick >= this.tick - SIX) nights.set(i, { i, place, other })
    for (let i = 0, k = 0; i < city.count; i++, k += P.size) {
      if (p[k + P.walking]) { this.out.push(i); continue }
      if (p[k + P.doing] !== DO.rest) continue
      const place = p[k + P.place], home = p[k + P.home], friend = p[k + P.friend]
      if (this.words.asleep(i)) this.asleep++
      if (place === home || nights.has(i) || p[k + P.ends] < p[k + P.starts]) continue
      const way = `${place} ${home}`
      if (!isOut.has(way)) isOut.set(way, !isWay(city, i, home))
      if (isOut.get(way)) nights.set(i, { i, place, other: friend >= 0 && p[friend * P.size + P.home] === place ? friend : -1 })
    }
  }
  // How person `i` was cut off, where they spent the night and when they came home again, as far as there is any of it.
  away = i => {
    const past = recall(this.city, i), cut = past.findLast(one => one.what === MEMORY.cutOff)
    return { cut, stay: this.nights.get(i), back: past.findLast(one => one.what === MEMORY.homeAgain && one.tick > this.from && (!cut || one.tick >= cut.tick)) }
  }
  // Whoever has most to tell of being cut off.
  tale = ({ i }) => { const { stay, back } = this.away(i); return (stay ? stay.other >= 0 ? 4 : 2 : 0) + (back ? 1 : 0) }
  atWork = ({ i, place }) => this.p[i * P.size + P.work] === place
  awayTold = i => {
    const { cut, stay, back } = this.away(i), k = i * P.size, still = stay && !this.p[k + P.walking] && this.p[k + P.place] === stay.place
    return tell`${this.known(i)} ${cut.place >= 0 ? tell`was ${this.near(cut.place)} and` : "was out in the street and"} had no way home.${!stay ? "" : stay.other >= 0 ? tell` ${this.who(stay.other)} let them in, and they spent the night at ${this.where(stay.place)}.`
      : this.atWork(stay) ? tell` They spent the night at ${this.age(i) < 18 ? "school" : "work"}, at ${this.where(stay.place)}.` : tell` They spent the night ${this.near(stay.place)}.`}${back ? ` They were home again after ${hoursLong(back.other)}.` : still ? " This morning they are still there." : ""}`
  }
  awayHead = (i, name, does) => {
    const { stay } = this.away(i), { given, pick } = this
    return stay.other >= 0 ? pick(1, `${name} ${does}, and ${given(i)} stays with ${given(stay.other)}`, `No way home, so ${given(stay.other)} lets ${given(i)} in`, `${name} ${does}. ${given(stay.other)} has room for ${given(i)}`)
      : this.atWork(stay) ? pick(2, `${name} ${does}, and ${given(i)} sleeps at ${this.age(i) < 18 ? "school" : "work"}`, `A very long day for ${given(i)}: ${name} ${does}`)
      : pick(3, `${name} ${does}, and ${given(i)} sleeps at ${this.words.building(stay.place)}`, `A strange bed for ${given(i)}: ${name} ${does}`)
  }
  // How the night and the morning were for everybody who was cut off.
  aftermath = hit => {
    const slept = hit.filter(({ i }) => this.nights.has(i)).length, { cutOff } = this.pulse
    return [slept > 1 && [`${cap(people(slept))} spent the night away from home.`],
      cutOff > 0 ? [`As this paper goes to print, ${many(cutOff, "person has", "people have")} no way home.`] : hit.length > 0 && ["This morning everybody can get home again."]]
  }

  // What the player did, each with the people it touched. The numbers of new buildings follow each other, so they tell which is whose.
  changes() {
    const { city } = this, count = city.buildingCount - city.changes.filter(([sort]) => sort === "build").length
    let built = 0
    const made = city.changes.map(([sort, ...at], n) => ({ sort, at, n: sort === "build" ? count + built++ : at[0], time: city.times[n] })).filter(({ time }) => time > this.from)
    const turns = made.filter(({ sort }) => sort === "close" || sort === "open"), streets = [...new Set(turns.map(({ n }) => n))].map(n => { const same = turns.filter(one => one.n === n); return { ...same[0], again: same.length > 1 && same.at(-1).sort !== same[0].sort } })
    // However many streets were closed that day, and however often, it's one story.
    this.#closed(streets.filter(({ sort }) => sort === "close"))
    this.#opened(streets.filter(({ sort }) => sort === "open"))
    for (const one of made) if (one.sort === "clear") this.#cleared(one); else if (one.sort === "build") this.#built(one); else if (one.sort === "road") this.#road(one)
  }
  // Several streets as one: what to call them, when the first and the last had their turn, and what that looks like.
  #together(turned) {
    const { words } = this, all = turned.map(({ n }) => words.street(n)), first = turned[0].time, last = turned.at(-1).time, are = all.length === 1 ? "was" : "were"
    return { name: all.length === 1 ? all[0] : turned.every(({ n }) => words.bridges[n]) ? `${cap(number(all.length))} bridges` : `${cap(number(all.length))} streets`, all: names(all, 3), are, s: all.length === 1 ? "s" : "",
      when: clock(first) === clock(last) ? on(first) : `between ${moment(first)} and ${moment(last)}`, scene: turned.some(({ n }) => words.bridges[n]) ? "bridge" : "barrier", first }
  }
  #closed(turned) {
    if (!turned.length) return
    const { all, best, pick } = this, { name, all: which, are, s, when, scene, first } = this.#together(turned), shut = new Set(turned.map(({ n }) => n)), again = turned.filter(({ again }) => again).length
    // With more than one closed it can take more than one to get home, and then nobody can say which.
    const hit = all(MEMORY.cutOff, one => one.tick >= first && (shut.has(one.other) || one.other < 0 && shut.size > 1))
    this.story("change", hit.length ? 600 + this.size(hit.length) : 160, used => {
      const one = best(hit, used, this.tale), stay = one && this.away(one.i).stay
      return {
        head: stay ? this.awayHead(one.i, name, `close${s}`) : hit.length ? pick(4, `${name} close${s}, and ${people(hit.length)} can’t get home`, `${name} close${s}: no way home for ${number(hit.length)}`) : pick(5, `${name} take${s} a rest`, `${name} close${s}, and nobody is cut off`),
        first: [`${which} ${are} closed ${when}${again ? again === turned.length ? ", but not for long" : `, ${number(again)} of them not for long` : ""}. ${hit.length ? `${cap(people(hit.length))} could not get home.` : "Nobody was cut off from home by it."}`],
        more: [one && this.awayTold(one.i), ...this.aftermath(hit)], faces: one ? [one.i, stay?.other] : [], scene,
      }
    }, `${which} closed`)
  }
  #opened(turned) {
    if (!turned.length) return
    const { all, best, pick, given } = this, { name, all: which, are, s, when, scene, first } = this.#together(turned), back = all(MEMORY.homeAgain, one => one.tick >= first)
    this.story("change", back.length ? 560 + this.size(back.length) : 150, used => {
      const one = best(back, used, ({ other }) => other)
      return {
        head: one ? pick(6, `${name} open${s}, and ${given(one.i)} is home at last`, `Home again: ${name} open${s}`) : pick(7, `${name} open${s} again`, `Mind the step: ${name} ${s ? "is" : "are"} back in use`),
        first: [`${which} ${are} opened again ${when}.${back.length ? ` Since then ${people(back.length)} came home after being cut off.` : ""}`],
        more: [one && tell`${this.known(one.i)} is back at ${this.where(one.place)} after ${hoursLong(one.other)}.`, ...this.aftermath([])], faces: one ? [one.i] : [], scene,
      }
    }, `${which} open again`)
  }
  #cleared({ n, time }) {
    const { story, all, best, size, pick } = this, name = this.words.building(n), { kind } = this.words.plots[n], home = kind === KIND.home, school = kind === KIND.school
    const now = one => one.tick === time, inside = all(MEMORY.turnedOut, one => now(one) && one.place === n), moved = all(MEMORY.moved, one => now(one) && one.other === n)
    const duty = all(MEMORY.duty, one => now(one) && one.other === n), idle = all(MEMORY.idle, one => now(one) && one.place === n), hit = [...new Set([...inside, ...moved, ...duty, ...idle].map(({ i }) => i))].map(i => ({ i }))
    story("change", hit.length ? 600 + size(hit.length) : 170, used => {
      const then = ({ i }) => recall(this.city, i, time).filter(now), one = best(hit, used, one => then(one).length), child = one && this.age(one.i) < 18
      const [was, to, next, none] = [MEMORY.turnedOut, MEMORY.moved, MEMORY.duty, MEMORY.idle].map(what => one && then(one).find(one => one.what === what))
      return {
        head: moved.length ? pick(8, `Goodbye, ${name}`, `Boxes on ${this.words.street(this.b[n * B.size + B.street])}: ${people(moved.length)} move house`, `${name} is gone, and its people have a new home`) : pick(9, `Goodbye, ${name}`, `An empty lot where ${name} stood`, `${name} is no more`),
        first: [`${name} was cleared away ${on(time)}.${moved.length ? ` ${cap(people(moved.length))} had to move.` : inside.length ? ` ${cap(people(inside.length))} ${inside.length === 1 ? "was" : "were"} inside and had to leave.` : ""}`],
        more: [one && tell`${this.who(one.i)}, ${this.age(one.i)}, ${was ? "was there at that moment" : home ? "lived there" : school && child ? "learned there" : "worked there"}.${to ? tell` Their new home is ${this.where(to.place)}.` : ""}${next ? tell` They ${child ? "go to" : "work at"} ${this.where(next.place)} now.` : ""}${none ? child ? " There is no other school for them." : " There is no other work for them yet." : ""}`,
          duty.length > 1 && [`${cap(people(duty.length))} ${school ? "went on to another school" : "found work somewhere else"}.`], idle.length > 1 && [`${cap(many(idle.length, "person has", "people have"))} no ${school ? "school" : "work"} now.`]],
        faces: one ? [one.i] : [], scene: "gap",
      }
    }, `${name} cleared away`)
  }
  #built({ n, time }) {
    const { story, all, best, size, pick, given } = this, name = this.words.building(n), { kind } = this.words.plots[n], home = kind === KIND.home, k = n * B.size, street = this.words.street(this.b[k + B.street])
    if (this.b[k + B.kind] === KIND.gone) return
    this.opened.add(n)
    const come = all(home ? MEMORY.moved : kind === KIND.work || kind === KIND.school ? MEMORY.duty : MEMORY.tried, one => one.place === n)
    const field = { [KIND.home]: P.home, [KIND.shop]: P.shop, [KIND.cafe]: P.cafe, [KIND.park]: P.park }[kind] ?? P.work, a = { [KIND.shop]: "shop", [KIND.cafe]: "café", [KIND.park]: "park" }[kind]
    story("change", come.length ? 600 + size(come.length) : 170, used => {
      // Of those who only came for a look the first has the news.
      const one = a ? come.reduce((one, other) => used.has(other.i) || one && one.tick <= other.tick ? one : other, null) : best(come, used), child = one && this.age(one.i) < 18
      let regulars = 0
      for (let at = field; at < this.p.length; at += P.size) if (this.p[at] === n) regulars++
      return {
        head: home ? one ? pick(10, `First lights at ${name}`, `${given(one.i)} has a new front door`) : `A new home on ${street}`
          : a && one ? pick(11, `${name} opens, and ${given(one.i)} has a look`, `${given(one.i)} tries the new ${a}`) : pick(12, `${name} opens its doors`, `New on ${street}: ${name}`),
        first: tell`${this.where(n)} was built ${on(time)}.${home ? come.length ? ` ${cap(people(come.length))} moved in.` : " Nobody lives there yet." : come.length ? ` ${cap(people(come.length))} ${a ? "came to try it" : kind === KIND.school ? "learn or work there now" : "work there now"}.` : ""}`,
        more: [one && (home ? tell`${this.known(one.i)} came from ${this.where(one.other)}.` : a ? tell`${this.known(one.i)} was there ${on(one.tick)}.` : tell`${this.who(one.i)}, ${this.age(one.i)}, ${child ? "goes" : "works"} there now.${one.other >= 0 ? tell` Before, it was ${this.where(one.other)}.` : ""}`),
          a && [regulars ? `It is the ${a} that ${many(regulars, "person goes", "people go")} to first now.` : "It is still waiting for its first regulars."]],
        faces: one ? [one.i] : [], scene: kind === KIND.park ? "park" : home ? "home" : "building",
      }
    }, `${name} built`)
  }
  #road({ at: [x0, y0, x1, y1], time }) {
    const { ways, bridges } = this.words, { pick } = this, long = Math.abs(x1 - x0) + Math.abs(y1 - y0), dx = Math.sign(x1 - x0), dy = Math.sign(y1 - y0)
    const pieces = [...new Set(Array.from({ length: long }, (_, i) => ways.at(x0 + dx * (i + 1), y0 + dy * (i + 1))))].filter(n => n >= 0)
    const over = pieces.filter(n => bridges[n]).map(this.words.street, this.words), land = pieces.find(n => !bridges[n] && (long === 1 || ways.level(n) === (dy === 0))), name = land === undefined ? over[0] : this.words.street(land)
    if (!name) return
    // It's a new street when all of that street is this road.
    const fresh = land !== undefined && ways.long[ways.of[land]] <= long
    this.story("change", 300, () => ({
      head: over.length ? pick(14, `${over[0]} joins the two banks`, `A new way over the river: ${over[0]}`) : fresh ? pick(15, `The town has a new street: ${name}`, `Room to walk on ${name}`) : `${name} grows`,
      first: [`${land === undefined ? over[0] : fresh ? name : `A new stretch of ${name}`} was built ${on(time)}${land !== undefined && over.length ? `, with ${names(over)} over the river` : ""}.`],
      more: this.aftermath([]), faces: [], scene: over.length ? "bridge" : "street",
    }), `${name} ${fresh || land === undefined ? "built" : "made longer"}`)
  }

  // What came over the town: a flood, a festival, a market.
  events() {
    const { city, story, all, best, size, pick, given } = this, s = city.streets, e = city.events
    for (let k = 0; k < e.length; k += E.size) {
      const kind = e[k + E.kind], place = e[k + E.place], starts = e[k + E.starts], ends = e[k + E.ends], state = e[k + E.state], guests = e[k + E.guests], during = one => one.tick >= starts && one.tick <= ends
      // One that was called off, as its park was cleared away, ended before it began.
      if (kind === EVENT.none || state === STATE.toCome || ends <= this.from || ends <= starts) continue
      // One that the player called for is told of from that very tick on.
      const now = state === STATE.now, called = city.changes.some(([sort, what, where], n) => sort === "event" && what === kind && where === place && city.times[n] === e[k + E.told]), call = called ? 150 : 0
      if (kind === EVENT.flood) {
        const wet = [...Array(city.streetCount).keys()].filter(n => s[n * S.size + S.wet]), hit = all(MEMORY.cutOff, one => during(one) && one.other >= 0 && trouble(city, one.other, one.tick) === "under water")
        const under = [...new Set([...wet, ...hit.map(({ other }) => other)])].map(n => this.words.street(n))
        story("flood", 500 + call + size(hit.length), used => {
          const one = best(hit, used, this.tale), stay = one && this.away(one.i).stay
          return {
            head: stay ? this.awayHead(one.i, "The river", "rises") : now ? pick(17, "The river comes to town", "The river gets out of bed") : pick(18, "The river goes back to bed", "High water, and down again"),
            first: [`The river began to rise ${on(starts)}${now ? "" : `, and was back in its bed ${on(ends)}`}.${under.length ? ` ${cap(names(under, 3))} ${wet.length ? under.length === 1 ? "is" : "are" : under.length === 1 ? "was" : "were"} under water.` : ""}${hit.length ? ` ${cap(people(hit.length))} could not get home.` : " Nobody was cut off from home by it."}`],
            more: [one && this.awayTold(one.i), ...this.aftermath(hit)], faces: one ? [one.i, stay?.other] : [], scene: "flood",
          }
        })
        continue
      }
      const festival = kind === EVENT.festival, name = festival ? "festival" : "market", park = this.words.building(place), here = one => one.place === place && during(one), came = all(festival ? MEMORY.festival : MEMORY.market, here), pairs = festival ? all(MEMORY.friend, here) : []
      story(name, (festival ? 400 : 250) + call + size(guests), used => {
        const met = best(pairs, used), one = met ?? best(came, used, ({ other }) => other >= 0 ? 1 : 0), other = one?.other ?? -1
        return {
          head: !guests ? `${park} has the ${festival ? "music" : "stalls"} all to itself` : met ? pick(19, `Music in ${park}, and ${given(one.i)} finds a friend`, `${given(one.i)} and ${given(other)} meet under the lights`)
            : festival ? pick(20, `${cap(number(guests))} under the lights in ${park}`, `Music and lights in ${park}`) : pick(21, `Full bags in ${park}`, `Market day in ${park}`),
          first: tell`${called ? tell`Somebody called for a ${name}, and ${on(starts)} ${festival ? "the music began" : "the stalls were up"} in ${this.where(place)}.` : tell`There was a ${name} in ${this.where(place)} ${on(starts)}.`} ${guests ? cap(many(guests, "guest", "guests")) : "Nobody"} came.${
            met ? tell` ${this.known(one.i)} met ${this.who(other)}, ${this.about(other)}. They are friends now.` : one ? tell` ${this.known(one.i)} ${guests === 1 ? `had the ${festival ? "music" : "stalls"} to themselves` : festival ? "was one of them" : "did the shopping there"}${other >= 0 ? tell`, and so was a friend, ${this.who(other)}` : ""}.` : ""}`,
          more: [pairs.length > 1 && [`${cap(people(new Set(pairs.map(({ i }) => i)).size))} made a friend there.`], [now ? `It is still on, until ${clock(ends)}.` : `It was over at ${clock(ends)}.`]],
          faces: one ? [one.i, other] : [], scene: name,
        }
      })
    }
  }

  // What happened to people by themselves.
  lives() {
    const { story, all, best, size, pick, given, who, where, near, known, about } = this, { found } = this
    if (this.nights.size) story("night", 350 + size(this.nights.size), used => {
      const list = [...this.nights.values()], hosts = new Map()
      for (const { i, place, other } of list) if (other >= 0) hosts.set(other, { i: other, place, guests: [...hosts.get(other)?.guests ?? [], i] })
      const full = best([...hosts.values()].filter(({ guests }) => guests.length > 1), used, ({ guests }) => guests.length)
      if (full) return {
        head: pick(22, `Full house at ${this.words.building(full.place)}`, `${given(full.i)} has room for ${number(full.guests.length)}`),
        first: tell`${listed(full.guests.map(who), 4)} had no way home, and spent the night with ${who(full.i)}, ${about(full.i)}, at ${where(full.place)}.`,
        more: this.aftermath(list), faces: [full.i, full.guests[0]], scene: "night",
      }
      const one = best(list, used, this.tale), cut = one && this.away(one.i).cut
      return one && {
        head: one.other >= 0 ? pick(23, `A night at ${given(one.other)}’s`, `${given(one.other)} has a guest for the night`) : pick(24, `${given(one.i)}’s night away`, `A strange bed for ${given(one.i)}`),
        first: tell`${known(one.i)} ${cut ? `has had no way home since ${moment(cut.tick)}` : "had no way home"}, and spent the night ${one.other >= 0 ? tell`with ${who(one.other)}, ` : ""}${near(one.place)}.`,
        more: this.aftermath(list), faces: [one.i, one.other], scene: "night",
      }
    })
    if (found[MEMORY.friend].length) story("friend", 200 + size(found[MEMORY.friend].length), used => {
      const one = best(all(MEMORY.friend, ({ other }) => !used.has(other)), used)
      return one && {
        head: pick(25, `${given(one.i)} and ${given(one.other)} are friends now`, `A new friend for ${given(one.i)}`, `It began ${this.isPark(one.place) ? "in" : "at"} ${this.words.building(one.place)}`),
        first: tell`${known(one.i)} and ${who(one.other)}, ${about(one.other)}, became friends ${near(one.place)} ${on(one.tick)}.`, faces: [one.i, one.other], scene: this.isPark(one.place) ? "park" : "door",
      }
    })
    if (found[MEMORY.late].length) story("late", 2 * size(found[MEMORY.late].length), used => {
      const list = all(MEMORY.late), by = new Map()
      for (const { place } of list) by.set(place, (by.get(place) ?? 0) + 1)
      const [place, most] = [...by].reduce((one, other) => other[1] > one[1] || other[1] === one[1] && other[0] < one[0] ? other : one), one = best(list, used, ({ other }) => other / 10), name = this.words.building(place)
      return one && {
        head: most < 3 ? pick(28, "Better late than never", `${given(one.i)} takes the scenic route`) : this.words.plots[place].kind === KIND.school ? pick(26, `The bell at ${name} didn’t wait`, `${cap(number(most))} late at ${name}`) : pick(27, `A slow start at ${name}`, `${cap(number(most))} late at ${name}`),
        first: tell`${cap(people(list.length))} came late to work or to school${most < 3 ? "" : tell`, ${most === list.length ? "all" : number(most)} of them to ${where(place)}`}. ${known(one.i)} got to ${where(one.place)} ${minutesLong(one.other)} late.`, faces: [one.i], scene: "street",
      }
    })
    const tried = all(MEMORY.tried, ({ place }) => !this.opened.has(place))
    if (tried.length) story("tried", 120 + size(tried.length), used => {
      const one = best(tried, used), many = one && tried.filter(({ place }) => place === one.place).length
      return one && { head: pick(29, `New faces at ${this.words.building(one.place)}`, `${given(one.i)} tries ${this.words.building(one.place)}`),
        first: tell`${where(one.place)} hasn’t been there long. ${cap(people(many))} went for the first time${many === 1 ? tell`: ${who(one.i)}, ${about(one.i)}.` : tell`, and ${who(one.i)}, ${about(one.i)}, was one of them.`}`, faces: [one.i], scene: "building" }
    })
    if (found[MEMORY.hungry].length) story("hungry", 80 + size(found[MEMORY.hungry].length), used => {
      const one = best(all(MEMORY.hungry), used)
      return one && { head: pick(30, "Empty cupboards", "Has anybody got a sandwich?"), first: tell`${known(one.i)} went to bed hungry${found[MEMORY.hungry].length > 1 ? `, and so did ${many(found[MEMORY.hungry].length - 1, "other", "others")}` : ""}.`, faces: [one.i], scene: "door" }
    })
    this.#visits()
  }
  // The small sweet things there are on any day. On a dull one they are the news, and not the same ones each time.
  #visits() {
    const { story, all, best, pick, given, who, where, known, about, age, p, m, tick } = this, chance = salt => hash(this.seed, 3000 + salt, this.no) % 30, home = i => p[i * P.size + P.home]
    const guests = [], had = new Map()
    // Both remember a visit. The one who isn't at home is the guest.
    for (const k of this.found[MEMORY.visit]) { const one = this.read(k); if (one.place === home(one.i)) had.set(one.i, (had.get(one.i) ?? 0) + 1); else if (one.place === home(one.other)) guests.push(one) }
    const visit = (what, weight, list, score, tell) => list.length && story(what, weight + chance(what.length), used => { const one = best(list.filter(({ other }) => !used.has(other)), used, score); return one && { more: this.#between(one), faces: [one.i, one.other], scene: "door", ...tell(one) } })
    const old = guests.filter(({ other }) => age(other) >= 72), young = guests.filter(({ i, other }) => age(i) < 13 && age(other) < 13), evening = guests.filter(one => one.tick % TICKS_PER_DAY >= 20.5 * HOUR), busy = [...had].filter(([, n]) => n > 2)
    visit("old", 60, old, () => 0, one => ({ head: pick(31, `A visitor for ${given(one.other)}`, `Company for ${given(one.other)}`), first: tell`${known(one.i)} went to see ${who(one.other)}, ${about(one.other)}, ${on(one.tick)}.` }))
    visit("young", 60, young, () => 0, one => ({ head: pick(32, `${given(one.i)} and ${given(one.other)} under one roof`, `Room for one more at ${this.words.building(one.place)}`), first: tell`${known(one.i)} went to see ${who(one.other)}, ${about(one.other)}, ${on(one.tick)}.` }))
    visit("evening", 55, evening, one => one.tick % TICKS_PER_DAY / HOUR, one => ({ head: pick(33, "The last doorbell of the day", `Lights on late at ${this.words.building(one.place)}`), first: tell`It was ${clock(one.tick)} already when ${who(one.i)}, ${about(one.i)}, came to see ${who(one.other)}, ${about(one.other)}.` }))
    visit("any", 40, guests, () => 0, one => ({ head: pick(34, `${given(one.i)} drops in on ${given(one.other)}`, `Good company at ${this.words.building(one.place)}`), first: tell`${known(one.i)} went to see ${who(one.other)}, ${about(one.other)}, ${on(one.tick)}.` }))
    if (busy.length) story("busy", 60 + chance(4), used => {
      const one = best(busy.map(([i, n]) => ({ i, n })), used, ({ n }) => n)
      return one && { head: pick(35, `The busiest doorbell in town is ${given(one.i)}’s`, `A full doorstep at ${given(one.i)}’s`), first: tell`${known(one.i)} had ${number(one.n)} visits at ${where(home(one.i))} on ${this.yesterday}.`, faces: [one.i], scene: "door" }
    })
    const missed = all(MEMORY.missed), by = new Map(missed.map(one => [one.i, one]))
    visit("missed", 75, missed.filter(({ i, other }) => i < other && by.get(other)?.other === i), () => 0, one => ({ head: pick(36, "Two friends, two closed doors", `${given(one.i)} and ${given(one.other)} just missed each other`), first: tell`${who(one.i)} went to see ${who(one.other)} ${on(one.tick)}, and ${who(one.other)} went to see ${who(one.i)} ${on(by.get(one.other).tick)}. Nobody opened at either door.` }))
    visit("closed", 35, missed, () => 0, one => ({ head: pick(37, `Nobody in at ${given(one.other)}’s`, `${given(one.i)} finds a closed door`), first: tell`${known(one.i)} went to see ${who(one.other)} ${on(one.tick)}, but nobody opened.` }))
    const GOING = { [DO.rest]: "on the way home", [DO.work]: "on the way to work", [DO.learn]: "on the way to school", [DO.shop]: "off to do the shopping", [DO.eat]: "on the way to breakfast", [DO.play]: "out for some fun", [DO.visit]: "on the way to a friend" }
    if (this.out.length) story("early", 20 + chance(5), used => {
      const one = best(this.out.map(i => ({ i })), used)
      return one && { head: pick(38, `${given(one.i)} is up before the paper`, "Who’s that at this hour?"), first: tell`${this.out.length === 1 ? "One person was" : `${cap(people(this.out.length))} were`} out in the streets when this paper went to print. ${this.out.length === 1 ? "It" : "One"} was ${who(one.i)}, ${about(one.i)}, ${GOING[p[one.i * P.size + P.doing]]}.`, faces: [one.i], scene: "street" }
    })
    story("asleep", 10, () => ({ head: this.asleep ? pick(39, "Shh", "Don’t slam the door") : "Everybody is up", first: [`${this.asleep === this.city.count ? "The whole town was" : `${cap(people(this.asleep))} of ${this.city.count.toLocaleString("en")} ${this.asleep === 1 ? "was" : "were"}`} still fast asleep at ${clock(tick)}.`], scene: "night" }))
    if (!m.some((what, k) => k % M.size === M.what && what && m[k - M.what + M.tick] > this.from)) story("nothing", 45, () => ({ head: `Nothing happened on ${this.yesterday}`, first: [`Nobody in town has anything to tell about ${this.yesterday}. The sun came up this morning all the same, and so did this paper.`], scene: "home" }))
  }

  // How far friends live from each other, and whether they have been there before.
  #between({ i, tick, place, other }) {
    const { city, p } = this, { dist, nodeCount, streets: s } = city, [from, to] = [p[i * P.size + P.home], place].map(n => ({ street: this.b[n * B.size + B.street], along: this.b[n * B.size + B.along] }))
    const ends = ({ street: n, along }) => [[s[n * S.size + S.a], along], [s[n * S.size + S.b], s[n * S.size + S.length] - along]]
    const long = from.street === to.street ? Math.abs(from.along - to.along) : Math.min(...ends(from).flatMap(([a, before]) => ends(to).map(([b, after]) => before + after + dist[a * nodeCount + b] * MAP.unit)))
    const minutes = Math.round(long / p[i * P.size + P.speed] / 10), before = recall(city, i).some(one => one.what === MEMORY.visit && one.other === other && one.place === place && one.tick < tick - tick % TICKS_PER_DAY)
    // When a closed street lies between them now, the way there can't be told.
    return [minutes > 0 && minutes < 600 && [`It is a walk of ${minutesLong(minutes)} from door to door${before ? ", and not the first one" : ""}.`], ...this.#around()]
  }
  // Puts the paper together: the story that weighs most is the big one, and then come the next few, each about other people.
  print() {
    const { city, words, tick, no } = this
    this.changes()
    this.events()
    this.lives()
    const used = new Set(), told = [], times = {}, left = []
    for (const { what, tell, short } of this.stories.sort((a, b) => b.weight - a.weight)) {
      // Two things that were changed are told in full, and one of everything else.
      const story = told.length <= MOST && (times[what] ?? 0) < (what === "change" ? 2 : 1) && (what !== "asleep" || told.length <= LEAST) && tell(used)
      if (!story) { if (short) left.push(short); continue }
      times[what] = (times[what] ?? 0) + 1
      const { head, first, more = [], faces = [], scene } = story, rest = more.filter(Boolean), shown = faces.filter(i => i >= 0)
      for (const i of [...shown, ...[first, ...told.length ? [] : rest].flat().filter(({ sort }) => sort === "person").map(({ number }) => number)]) used.add(i)
      told.push({ what, head, first, more: told.length ? [] : rest.length ? rest : this.#around(), faces: shown, scene })
    }
    if (left.length) {
      const also = { what: "changes", head: this.pick(16, `And that wasn’t all on ${this.yesterday}`, `Also on ${this.yesterday}`), first: [`${cap(names(left, 5))}.`], more: [], faces: [], scene: "building" }
      told.splice(Math.min(told.length, MOST), told.length, also)
    }
    const [lead, ...small] = told
    return { tick, no, name: paperName(words), by: this.#reporter(used), lead, small, numbers: this.#numbers(), coming: this.#coming(), quiz: this.#quiz(), who: [...used] }
  }
  // How the day was for everybody, under a big story that has no more to it.
  #around() {
    const friends = new Set(this.found[MEMORY.visit].map(k => this.read(k).i)).size, missed = this.found[MEMORY.missed].length
    return [friends > 1 && [`${cap(people(friends))} saw a friend on ${this.yesterday}${missed ? `, and ${number(missed)} rang at a door that stayed closed` : ""}.`], this.asleep > 0 && [`At six this morning ${people(this.asleep)} ${this.asleep === 1 ? "was" : "were"} still asleep.`]].filter(Boolean)
  }
  // One of the reporters of the newspaper in town, if there is one. They take turns.
  #reporter(used) {
    const { words, p, city } = this, work = i => p[i * P.size + P.work], offices = new Set(words.buildings.keys().filter(n => words.building(n).endsWith(" Newspaper"))), staff = []
    for (let i = 0; i < city.count; i++) if (offices.has(work(i)) && words.job(i) === "reporter" && !used.has(i)) staff.push(i)
    // A large town has more than one, and this is the paper of the first.
    const office = Math.min(...staff.map(work)), ours = staff.filter(i => work(i) === office)
    return ours.length ? tell`${this.who(ours[this.no % ours.length])}, ${this.where(office)}` : null
  }
  #numbers() {
    const { found, pulse } = this, count = what => found[what].length
    return [["Nights away from home", this.nights.size], ["Moved house", count(MEMORY.moved)], ["Late for work or school", count(MEMORY.late)], ["Visits to closed doors", count(MEMORY.missed)], ["New friends", count(MEMORY.friend)], ["Still asleep at six", this.asleep]]
      .filter(([, n]) => n > 0).slice(0, 4).map(([name, n]) => [name, n.toLocaleString("en")]).concat([["The way to work, on average", `${pulse.commute} min`], ["Joy in town", `${Math.round(pulse.joy / 10)}%`]])
  }
  // What is known to come, and how the river is: the weather of this town.
  #coming() {
    const { city: { events: e }, tick } = this, lines = []
    let calm = true
    for (let k = 0; k < e.length; k += E.size) {
      const [kind, place, told, starts, ends, state] = [E.kind, E.place, E.told, E.starts, E.ends, E.state].map(field => e[k + field])
      if (kind === EVENT.none || state === STATE.over || told > tick) continue
      const when = state === STATE.now ? `until ${clock(ends)}` : `${dayOf(starts, tick)} from ${clock(starts)} to ${clock(ends)}`
      if (kind === EVENT.flood) calm = false
      lines.push({ starts, text: kind === EVENT.flood ? [`High water: the river is ${state === STATE.now ? "over its banks" : "expected over its banks"} ${when}. Who lives on the other side had better cross early.`] : tell`${kind === EVENT.festival ? "Festival" : "Market"} in ${this.where(place)}, ${when}.` })
    }
    return [...lines.sort((a, b) => a.starts - b.starts).map(({ text }) => text), ...calm ? [["The river keeps to its bed."]] : []]
  }
  // A question about the town, with an answer that can be looked up on the map. When two are the same nobody could tell which, so it asks another.
  #quiz() {
    const { city, words, b, p } = this, s = city.streets, { ways } = words
    const most = (count, value) => { let best = -1, high = 0, twice = false; for (let n = 0; n < count; n++) { const v = value(n); if (v > high) { high = v; best = n; twice = false } else if (v === high) twice = true } return twice ? -1 : best }
    const size = (kind, value) => most(city.buildingCount, n => b[n * B.size + B.kind] === kind ? value(n * B.size) : 0), fans = new Int32Array(city.buildingCount)
    for (let k = P.cafe; k < p.length; k += P.size) if (p[k] >= 0) fans[p[k]]++
    const street = n => n < 0 ? "" : words.streets[n], building = n => n < 0 ? "" : words.building(n), bridges = [...Array(city.streetCount).keys()].filter(n => s[n * S.size + S.bridge])
    const asks = [
      ["Which is the longest street in town?", () => street(most(ways.long.length, n => ways.long[n]))],
      ["Which park is the largest?", () => building(size(KIND.park, k => b[k + B.w] * b[k + B.h]))],
      ["Which bridge is the longest?", () => words.bridges[bridges[most(bridges.length, n => s[bridges[n] * S.size + S.length])]]],
      ["In which café do most people have their coffee?", () => building(size(KIND.cafe, k => fans[k / B.size]))],
      ["How many bridges cross the river?", () => bridges.length > 0 && cap(number(bridges.length))],
      ["Who is the oldest person in town?", () => { const i = most(city.count, i => this.age(i)); return i >= 0 && words.person(i) }],
      ["At which workplace is the house the tallest?", () => building(size(KIND.work, k => b[k + B.height]))],
    ]
    for (let n = 0; n < asks.length; n++) { const [ask, answer] = asks[(this.no + n) % asks.length], right = answer(); if (right) return { ask, answer: right } }
    return null
  }
}

// The paper is called after the town, and the town after the words of its code. When there are none in it, after its longest street.
export function paperName({ seed, city, ways, streets }) {
  let town = ""
  for (const [word] of city.code.matchAll(/\p{L}[\p{L}\p{M}’']*/gu)) if (town.length + word.length < 22) town += ` ${word[0].toUpperCase()}${word.slice(1)}`
  return `The${town || ` ${streets[ways.long.indexOf(Math.max(...ways.long))]}`} ${NAMES[hash(seed, 1000, 0) % NAMES.length]}`
}
