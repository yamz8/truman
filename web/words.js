// What everybody and everything is called, and how to say what they're up to. The same city code
// always gives the same names: they come from the seed and a number, never from chance.
import { B, DO, E, EVENT, KIND, M, MAP, MEMORIES, MEMORY, P, S, STATE, TICKS_PER_DAY, seedOf } from "./city.js"
import { Ways, isStopped, isWay } from "./ways.js"

const list = text => text.trim().split(/\s*,\s*/)

const GIVEN = list(`Aaliyah, Abebe, Adaeze, Aino, Aisha, Akira, Alejandra, Amara, Amir, Ana, Anahí, Anders, Aneta, Anjali, Antoine, Aroha, Arjun, Astrid,
  Ayşe, Beatriz, Bilal, Birgit, Bjørn, Bogdan, Camila, Carlos, Cátia, Chiara, Chidi, Chloé, Ciarán, Clara, Dafydd, Daniela, Darius, Dilnoza, Divya, Dmitri,
  Ebony, Eero, Elif, Emeka, Emilia, Enzo, Esi, Esperanza, Farah, Fatima, Felix, Femi, Fiona, Freya, Gabriel, Giulia, Goran, Grace, Gustavo, Hana, Harpreet,
  Hassan, Heidi, Hiroshi, Huda, Ibrahim, Ida, Imani, Ines, Ingrid, Isaac, Isla, Iván, Jamal, Jana, Jasper, Ji-woo, Joaquín, Johanna, Jorge, Josephine, Kalani,
  Kamala, Karim, Katarzyna, Keisha, Kenji, Khadija, Kiri, Kofi, Lars, Layla, Leila, Leon, Liam, Lin, Linh, Lucía, Luka, Magnus, Mahmoud, Maja, Malik, Manuela,
  Marek, Mariam, Mateo, Matilda, Mei, Mehmet, Mila, Minh, Mira, Mohamed, Moana, Nadia, Naoko, Nasrin, Ngozi, Niamh, Nikolai, Nilufar, Noah, Noor, Olga, Oluwaseun,
  Omar, Orla, Oscar, Paola, Parisa, Pavel, Pedro, Penelope, Petra, Priya, Quang, Rachel, Rafael, Rania, Ravi, Renata, Rosa, Ruth, Sadia, Samir, Sana, Santiago,
  Sakura, Selam, Seo-yeon, Simone, Sindiwe, Siobhán, Sofia, Sunita, Svetlana, Tadeo, Tamar, Tane, Tariq, Tendai, Teresa, Thabo, Theo, Tomasz, Tuan, Uma, Valentina,
  Vera, Viktor, Wambui, Wei, Wen, Xiomara, Yara, Yasmin, Yonas, Yuki, Yusuf, Zainab, Zanele, Zofia, Zoltán`)
const FAMILY = list(`Abdullah, Abe, Acheampong, Adeyemi, Aguilar, Ahmed, Akhtar, Al-Masri, Almeida, Andersen, Asante, Aydın, Bakker, Banerjee, Barbosa, Bauer, Begum,
  Bellamy, Ben Said, Berg, Bianchi, Boateng, Bondarenko, Botha, Brennan, Campbell, Castillo, Chaudhry, Chen, Chikwanha, Choi, Cohen, Costa, Cruz, Da Silva, Das,
  Davies, De Vries, Delgado, Demir, Diallo, Dlamini, Dubois, Edwards, El Amrani, Eriksen, Fernando, Ferrari, Fischer, Flores, Fofana, Fontaine, García, Gebre, Georgiou,
  Ghorbani, Gonzales, Grant, Gupta, Haddad, Halvorsen, Hassan, Hernández, Hoang, Horvat, Huang, Hughes, Ibrahimov, Iyer, Jansen, Jensen, Jovanović, Kamau, Kaplan,
  Karlsson, Kaya, Keita, Khalil, Khan, Kim, Kipkemboi, Kovács, Kowalski, Kruger, Kumar, Lam, Laurent, Lee, Lindqvist, López, MacLeod, Mahlangu, Makoni, Mancini, Marino,
  Martin, Mbeki, Medina, Mendes, Mensah, Mishra, Mitchell, Morales, Moreau, Müller, Murphy, Mwangi, Nair, Nakamura, Ndiaye, Ng, Nguyen, Nowak, O’Connor, Odhiambo,
  Okafor, Olsen, Ortega, Osei, Papadakis, Park, Patel, Pereira, Petrov, Pham, Popescu, Qureshi, Rahman, Ramírez, Rangi, Reyes, Rossi, Ruiz, Saito, Salazar, Santos,
  Sato, Schneider, Sharma, Shevchenko, Silva, Singh, Sithole, Soto, Suzuki, Svensson, Tadesse, Takahashi, Tan, Tesfaye, Torres, Tran, Traoré, Usman, Van Dijk, Vargas,
  Vasquez, Virtanen, Wagner, Walker, Wang, Weber, Williams, Wong, Yamamoto, Yılmaz, Yoon, Zhang, Zhou, Zulu`)
const STREET = list(`Acorn, Almond, Anchor, Barley, Basket, Beacon, Bellows, Bramble, Candle, Canal, Cedar, Chapel, Cherry, Clover, Cobbler, Compass, Copper, Cotton, Cooper,
  Curlew, Damson, Dove, Elder, Fennel, Ferry, Fiddle, Finch, Fisher, Garland, Ginger, Glover, Hazel, Heron, Honey, Ivy, Juniper, Kestrel, Kite, Lantern, Larch, Lavender,
  Linden, Lock, Maple, Market, Mercer, Mill, Mint, Mulberry, Myrtle, Nutmeg, Oat, Orchard, Otter, Pear, Pepper, Pigeon, Plum, Poplar, Quarry, Quince, Rope, Rosemary, Rowan,
  Saddler, Saffron, Sorrel, Sparrow, Spinner, Station, Swallow, Tanner, Thimble, Thistle, Timber, Vine, Walnut, Weaver, Wheel, Willow`)
const BRIDGE = list(`Heron, Ferryman’s, Lantern, Otter, Old Rope, Miller’s, Swan, Kingfisher, Three Geese, Fiddler’s, Willow, Stone Cat, Long Stride, Eel, Baker’s, Echo,
  Moon, Barge, Washing Day, Skipping, Copper, Two Aunts, Reed, Lamplighter’s, Goose Foot, Whistling, Penny, Salmon`)
const PARK = list(`Heron, Lime, Meadow, Orchard, Fountain, Magpie, Kite, Long, Poet’s, Bandstand, Hedgehog, Sundial, Bluebell, Fox, Picnic, Old Well, Lark, Moss`)
const CAFE = [list("Blue, Copper, Second, Little, Crooked, Sleepy, Golden, Lucky, Paper, Red, Quiet, Round, Salted, Tin, Velvet, Warm"),
  list("Kettle, Spoon, Teapot, Fig, Lantern, Sparrow, Crumb, Ladle, Radish, Onion, Table, Goose, Pickle, Bean, Dumpling, Apron")]
const SCHOOL = list("Juniper, Riverside, Hilltop, Starling, Oak Tree, Lighthouse, Meadow, Swift, Acorn, Rainbow, Compass, Beehive")
const SHOP = list("Bakery, Books, Hardware, Greengrocer, Shoes, Flowers, Pharmacy, Bicycles, Toys, Records, Fishmonger, Fabrics, Lamps, Corner Shop, Stationery, Spices")
// Workplaces, with who works there.
const WORK = [
  ["Printworks", "typesetter, printer, bookbinder, proofreader"], ["Architects", "architect, model maker, surveyor, draughtsperson"],
  ["Clinic", "nurse, doctor, midwife, receptionist"], ["Instrument Makers", "violin maker, piano tuner, varnisher, bookkeeper"],
  ["Post Office", "postal worker, sorter, counter clerk, courier"], ["Bank", "teller, mortgage adviser, cashier, guard"],
  ["Studio", "illustrator, animator, sound engineer, producer"], ["Repair Yard", "mechanic, welder, painter, parts clerk"],
  ["Laboratory", "chemist, lab technician, statistician, glassblower"], ["Weather Office", "forecaster, cloud spotter, data analyst, instrument keeper"],
  ["Law Office", "solicitor, notary, paralegal, translator"], ["Water Works", "plumber, valve keeper, engineer, inspector"],
  ["Newspaper", "reporter, sub-editor, photographer, crossword setter"], ["Garment Works", "tailor, pattern cutter, dyer, button buyer"],
  ["Software House", "programmer, tester, designer, night operator"], ["Town Council", "town planner, tree officer, archivist, bridge keeper"],
]
const WORKS = WORK.map(([, jobs]) => list(jobs))
const JOBS = { [KIND.shop]: list("shopkeeper, shop assistant, window dresser, delivery rider"), [KIND.cafe]: list("cook, barista, waiter, pastry chef, dishwasher"),
  [KIND.school]: list("teacher, music teacher, school cook, caretaker, librarian"), [KIND.park]: list("gardener, park ranger") }

// Where a need starts to weigh, as in people_choices.blood, and how long before getting up people are awake.
const HUNGRY = 450, FULL = 760, TIRED = 300, WAKING = 300
// Who sets out for a park this long before something starts there goes for that, in ticks.
const SOON = 900

// A whole number that looks random and is always the same for the same three.
export function hash(seed, salt, i) {
  let h = Math.imul(seed ^ Math.imul(i + 1, 0x9e3779b1), 0x85ebca6b) ^ Math.imul(salt + 1, 0x27d4eb2f)
  h = Math.imul(h ^ h >>> 15, 0x2c1b3c6d)
  h = Math.imul(h ^ h >>> 12, 0x297a2d39)
  return (h ^ h >>> 15) >>> 0
}

const two = n => String(n).padStart(2, "0")
export const clock = tick => { const m = Math.floor(tick % TICKS_PER_DAY / 10); return `${two(Math.floor(m / 60))}:${two(m % 60)}` }
const DAYS = list("Monday, Tuesday, Wednesday, Thursday, Friday, Saturday, Sunday")
// The first day of a town is a Monday.
export const weekday = tick => DAYS[Math.floor(tick / TICKS_PER_DAY) % 7]
// The day of `tick` as somebody says it at tick `now`.
export function dayOf(tick, now) {
  const days = Math.floor(tick / TICKS_PER_DAY) - Math.floor(now / TICKS_PER_DAY)
  return days === 0 ? "today" : days === 1 ? "tomorrow" : days === -1 ? "yesterday" : `on ${weekday(tick)}`
}
export const KIND_NAME = { [KIND.home]: "Home", [KIND.work]: "Workplace", [KIND.park]: "Park", [KIND.shop]: "Shop", [KIND.cafe]: "Café", [KIND.school]: "School" }

// A sentence with people and places in it, as a list of texts and of links: tell`Slept at ${words.where(n)}.`
export const tell = (texts, ...values) => texts.flatMap((text, i) => i < values.length ? [text, values[i]].flat() : [text]).filter(part => part !== "")
// The links in a row, as in "Mei Tan, Femi Osei and Ida Berg". There are never so many that the end can't be read.
export const listed = (all, most = all.length) => {
  const some = all.slice(0, most), rest = all.length - some.length
  return some.flatMap((one, i) => [i === 0 ? "" : i === some.length - 1 && !rest ? " and " : ", ", one]).concat(rest ? ` and ${rest} more` : "").flat().filter(part => part !== "")
}

export class Words {
  #surnames
  // Where everybody lives, and the home they left last, or -1.
  #homes
  #left
  // Made while the town is still as it was drawn up, before any change to it.
  constructor(city) {
    this.city = city
    this.seed = seedOf(city.code)
    this.ways = new Ways(city)
    // Everything that ever had a name keeps it, gone or not, so `streets`, `bridges` and `buildings` only grow.
    this.streets = []
    this.bridges = []
    this.buildings = []
    // What a building takes its looks after: itself, or the one of its kind that stood there before.
    this.like = []
    this.addresses = []
    this.plots = []
    this.taken = { streets: new Set(), bridges: new Set(), buildings: new Set() }
    this.#families()
    this.#homes = Int32Array.from({ length: city.count }, (_, i) => city.people[i * P.size + P.home])
    this.#left = new Int32Array(city.count).fill(-1)
    // Who was in a building or on the way there when it was cleared, which one it was, and what `until` they had then.
    this.turned = new Map()
    // The newspaper, once there is one. It goes back in time with the names, so it's kept and brought back with them.
    this.news = null
    this.grow()
  }
  // All the names as they are now, to come back to together with the town.
  save() {
    const { streets, bridges, buildings, like, addresses, plots, taken, turned } = this
    return { ways: this.ways.save(), homes: this.#homes.slice(), left: this.#left.slice(), news: this.news?.save(), names: structuredClone({ streets, bridges, buildings, like, addresses, plots, taken, turned }) }
  }
  restore({ news, ...state }) {
    // A named save and its undo history can be reopened more than once. Only the papers are immutable.
    const { ways, homes, left, names } = structuredClone(state)
    this.ways.restore(ways)
    this.news?.restore(news)
    this.#homes = homes
    this.#left = left
    Object.assign(this, names)
  }
  // The people in `ids` had to leave building `n`, or turn round on the way there, as it was cleared away.
  turnOut(ids, n) { for (const i of ids) this.turned.set(i, { n, until: this.city.people[i * P.size + P.until] }) }
  // Households can also move of their own accord in the morning.
  moved() {
    const { city } = this, p = city.people
    for (let i = 0, k = 0; i < city.count; i++, k += P.size) if (p[k + P.home] !== this.#homes[i]) {
      // Who moves twice before going to see the new home still sits in the first.
      if (p[k + P.walking] || p[k + P.place] !== this.#left[i]) this.#left[i] = this.#homes[i]
      this.#homes[i] = p[k + P.home]
    }
  }
  // Names whatever is new since the last change, and notes who has moved.
  grow() {
    const { city, streets, bridges, buildings, ways } = this, b = city.buildings, s = city.streets
    this.moved()
    ways.grow()
    while (streets.length < ways.long.length) streets.push(this.#name("streets", 1, streets.length, n => STREET[n % STREET.length] + (n % 7 < 4 ? " Street" : [" Road", " Lane", " Row"][n % 7 - 4])))
    for (let i = 0; i < city.streetCount; i++) if (s[i * S.size + S.bridge]) bridges[i] ??= this.#name("bridges", 7, i, n => `${BRIDGE[n % BRIDGE.length]} Bridge`)
    const name = { [KIND.park]: n => `${PARK[n % PARK.length]} ${["Park", "Green", "Gardens"][n % 3]}`, [KIND.cafe]: n => `The ${CAFE[0][n % 16]} ${CAFE[1][(n >>> 8) % 16]}`,
      [KIND.school]: n => `${SCHOOL[n % SCHOOL.length]} School`, [KIND.shop]: n => `${FAMILY[n % FAMILY.length]} ${SHOP[(n >>> 8) % SHOP.length]}`,
      [KIND.work]: n => `${n % 5 ? FAMILY[n % FAMILY.length] : STREET[n % STREET.length]} ${WORK[(n >>> 8) % WORK.length][0]}` }
    for (let i = buildings.length, k = i * B.size; i < city.buildingCount; i++, k += B.size) {
      const kind = b[k + B.kind], [x, y, w, h] = [B.x, B.y, B.w, B.h].map(f => b[k + f])
      // Whatever goes up where one of its kind was cleared away brings back its name and its looks.
      const before = this.plots.findLastIndex((p, j) => p.kind === kind && b[j * B.size + B.kind] === KIND.gone && p.x + p.w / 2 >= x && p.x + p.w / 2 <= x + w && p.y + p.h / 2 >= y && p.y + p.h / 2 <= y + h)
      this.like.push(before < 0 ? i : this.like[before])
      this.plots.push({ x, y, w, h, kind, street: b[k + B.street] })
      this.addresses.push(this.#address(i))
      buildings.push(!name[kind] ? this.addresses[i] : before < 0 ? this.#name("buildings", 2, i, name[kind]) : buildings[before])
    }
  }
  // A name for number `i`, trying again for one that is taken. A town that has them all gets a New one.
  #name(among, salt, i, name) {
    const taken = this.taken[among]
    let one = name(hash(this.seed, salt, i))
    for (let again = 1; taken.has(one) && again < 40; again++) one = name(hash(this.seed, salt + again * 16, i))
    while (taken.has(one)) one = `New ${one}`
    taken.add(one)
    return one
  }
  // Children often share a name with their family. Growing up mustn't change that name.
  #families() {
    const { people: p, count } = this.city
    this.#surnames = new Uint16Array(count)
    for (let first = 0; first < count;) {
      let end = first, children = false
      do {
        children ||= p[end * P.size + P.age] < 18
        end++
      } while (end < count && p[end * P.size + P.family] === first)
      for (let i = first; i < end; i++) {
        const shares = (end - first === 2 || children) && (p[i * P.size + P.age] < 18 || hash(this.seed, 6, i) % 4 > 0)
        this.#surnames[i] = hash(this.seed, 4, shares ? first : i) % FAMILY.length
      }
      first = end
    }
  }
  // Everybody in the household of person `i`, wherever they live now.
  #family(i) {
    const { people: p, count } = this.city, first = p[i * P.size + P.family], ours = []
    for (let j = first; j < count && p[j * P.size + P.family] === first; j++) ours.push(j)
    return ours
  }
  person(i) { return `${this.given(i)} ${FAMILY[this.#surnames[i]]}` }
  age(i) { return this.city.people[i * P.size + P.age] }
  // What friends call them.
  given(i) { return GIVEN[hash(this.seed, 3, i) % GIVEN.length] }
  building(n) { return this.buildings[n] }
  // A person or a building as a link, for `tell`.
  who(i) { return { sort: "person", number: i, name: this.person(i) } }
  where(n) { return { sort: "building", number: n, name: this.buildings[n] } }
  address(n) { return this.addresses[n] }
  // What the piece of street `s` is called.
  street(s) { return this.bridges[s] ?? this.streets[this.ways.of[s]] }
  // Numbers climb along the whole street, odd on one side and even on the other.
  #address(n) {
    const b = this.city.buildings, i = n * B.size, s = b[i + B.street], up = this.ways.from[s] + Math.floor(b[i + B.along] / MAP.unit)
    const after = this.ways.level(s) ? b[i + B.y] * MAP.unit > b[i + B.doorY] : b[i + B.x] * MAP.unit > b[i + B.doorX]
    return `${up * 2 + (after ? 2 : 1)} ${this.streets[this.ways.of[s]]}`
  }
  job(i) {
    const p = this.city.people, k = i * P.size, at = p[k + P.work], age = p[k + P.age]
    if (age < 18) return at < 0 ? "child" : "pupil"
    if (at < 0) return age > 65 ? "retired" : "between jobs"
    const kind = this.city.buildings[at * B.size + B.kind], own = this.buildings[at]
    const jobs = JOBS[kind] ?? WORKS[WORK.findIndex(([trade]) => own.endsWith(trade))] ?? ["clerk"]
    return jobs[hash(this.seed, 5, i) % jobs.length]
  }
  // When person `i` works or is at school, or nothing for who does neither. The days off are those of `works_on` in people_choices.blood.
  hours(i) {
    const p = this.city.people, k = i * P.size, starts = p[k + P.starts], ends = p[k + P.ends], off = Math.floor(starts / 10) % 7
    if (p[k + P.work] < 0) return ""
    const days = starts >= 4200 && starts <= 6000 ? "Monday to Friday" : `not on ${DAYS[off]} and ${DAYS[(off + 1) % 7]}`
    return `${clock(starts)} to ${clock(ends)}${ends < starts ? " at night" : ""}, ${days}`
  }
  // Who else of the household of person `i` lives with them.
  household(i) {
    const p = this.city.people
    return this.#family(i).filter(j => j !== i && p[j * P.size + P.home] === p[i * P.size + P.home])
  }
  asleep(i) {
    const p = this.city.people, k = i * P.size
    return !p[k + P.walking] && p[k + P.doing] === DO.rest && p[k + P.until] - this.city.tick > WAKING
  }
  // Whether person `i` has no way home from where they are.
  cutOff(i) { return !isWay(this.city, i, this.city.people[i * P.size + P.home]) }
  // The event in building `n` that is on, or that starts before `soon` more ticks have passed.
  eventAt(n, soon = 0, kind = null) {
    const { events: e, tick } = this.city
    let found = null
    for (let k = 0; k < e.length; k += E.size) {
      if (e[k + E.kind] === EVENT.none || kind !== null && e[k + E.kind] !== kind || e[k + E.place] !== n || e[k + E.told] > tick) continue
      const on = e[k + E.state] === STATE.now, starts = e[k + E.starts]
      if (on || e[k + E.state] === STATE.toCome && starts - tick < soon && (!found || starts < found.starts))
        found = { kind: e[k + E.kind], starts, ends: e[k + E.ends], on, guests: e[k + E.guests] }
      if (on) break
    }
    return found
  }
  // What is wrong with street `s` now, or nothing. The river and the player can both be the reason, and the river goes first: it's the one that will pass.
  trouble(s) {
    const { streets } = this.city, k = s * S.size
    return streets[k + S.wet] ? "under water" : streets[k + S.open] ? "" : "closed"
  }
  // Why there can be no way: the river when nobody has closed anything, and else just that.
  #blocked() {
    const { streets: s } = this.city
    let wet = false
    for (let k = 0; k < s.length; k += S.size) {
      if (!s[k + S.open]) return "cut"
      wet ||= s[k + S.wet] === 1
    }
    return wet ? "under water" : "cut"
  }
  // What a visitor to building `n` should know: what is on there or will be, and whether the street at its door can be used.
  notice(n) {
    const event = this.eventAt(n, Infinity), street = this.city.buildings[n * B.size + B.street], wrong = this.trouble(street), { tick } = this.city
    const name = event && { [EVENT.festival]: "Festival", [EVENT.market]: "Market" }[event.kind]
    const guests = event?.guests ? `, with ${event.guests.toLocaleString("en")} ${event.guests === 1 ? "guest" : "guests"} so far` : ""
    return [name && (event.on ? `${name} until ${clock(event.ends)}${guests}.` : `${name} ${dayOf(event.starts, tick)} from ${clock(event.starts)} to ${clock(event.ends)}.`),
      wrong && `${this.street(street)} is ${wrong} here.`].filter(Boolean).join(" ")
  }
  // Whether person `i` is supposed to be at work or at school now. The days are those of `works_on` in people_choices.blood.
  #onShift(i) {
    const { people: p, tick } = this.city, k = i * P.size, starts = p[k + P.starts], ends = p[k + P.ends], off = Math.floor(starts / 10) % 7, today = Math.floor(tick / TICKS_PER_DAY)
    return [today - 1, today].some(day => {
      const weekday = (day + 7) % 7, from = day * TICKS_PER_DAY
      return (starts >= 4200 && starts <= 6000 ? weekday < 5 : weekday !== off && weekday !== (off + 1) % 7) && tick >= from + starts && tick < from + ends + (ends < starts ? TICKS_PER_DAY : 0)
    })
  }
  // The friend who is visiting person `i` at home now, or -1.
  #visitor(i) {
    const { people: p, count } = this.city, home = p[i * P.size + P.home]
    for (let j = 0, k = 0; j < count; j++, k += P.size) if (p[k + P.place] === home && p[k + P.doing] === DO.visit && !p[k + P.walking] && p[k + P.friend] === i && p[k + P.home] !== home) return j
    return -1
  }
  // A missed visit leaves the visitor at the door for five minutes.
  #missed(i, place, until) {
    const m = this.city.memories
    for (let k = i * MEMORIES * M.size; k < (i + 1) * MEMORIES * M.size; k += M.size)
      if (m[k + M.what] === MEMORY.missed && m[k + M.place] === place && m[k + M.tick] + 50 === until) return true
    return false
  }
  // What person `i` is doing, why, and which of their needs it is for.
  doing(i) {
    const { people: p, buildings: b, tick } = this.city, k = i * P.size, place = p[k + P.place], out = p[k + P.walking] === 1, food = p[k + P.food]
    const home = place === p[k + P.home], work = place === p[k + P.work], kind = b[place * B.size + B.kind], hour = tick % TICKS_PER_DAY / 600
    const friend = p[k + P.friend], name = friend >= 0 ? this.person(friend) : "a friend", theirs = !home && friend >= 0 && place === p[friend * P.size + P.home]
    // Nobody shops in a park but at the market there.
    const shopping = p[k + P.doing] === DO.shop, event = kind === KIND.park ? this.eventAt(place, out ? SOON : 0, shopping ? EVENT.market : EVENT.festival) : null
    const fair = kind === KIND.park && shopping ? "the market in " : event && p[k + P.doing] === DO.play ? "the festival in " : ""
    const there = theirs ? `${name}’s` : fair + this.buildings[place], moved = !home && place === this.#left[i], cut = !home && this.cutOff(i)
    const meal = hour >= 6 && hour < 10 ? "breakfast" : hour >= 11.5 && hour < 15 ? "lunch" : hour >= 17 && hour < 21 ? "dinner" : "", dish = meal || "a bite"
    const stopped = isStopped(this.city, i), way = cut || stopped ? this.#blocked() : "", CUT = `The way home is ${way}.`, MOVED = "They have just moved, and will leave soon."
    const lost = this.turned.get(i), GONE = lost?.until === p[k + P.until] ? `${this.buildings[lost.n]} was cleared away.` : ""
    if (stopped) return { now: "Stuck at a crossing", why: home ? CUT : `The way to ${there} is ${way}.`, needs: [] }
    if (out && p[k + P.riding] === p[k + P.street] + 1)
      return { now: home ? "On the shuttle home" : `On the shuttle to ${there}`, why: `Riding along ${this.street(p[k + P.street])}.`, needs: [] }
    switch (p[k + P.doing]) {
      case DO.work: return { now: out ? "Walking to work" : "At work", why: p[k + P.ends] < p[k + P.starts] ? "It’s the night shift." : "It’s a working day.", needs: [] }
      case DO.learn: return { now: out ? "Walking to school" : "In class", why: "It’s a school day.", needs: [] }
      case DO.shop: return { now: out ? `Off to ${there}` : `Shopping at ${there}`, why: "Supplies at home are low.", needs: ["supplies"] }
      case DO.eat: {
        const why = food < HUNGRY ? "Hungry." : meal ? `Time for ${meal}.` : "Getting hungry."
        if (home) return { now: out ? "Walking home to eat" : `Having ${dish} at home`, why, needs: ["food"] }
        if (moved && !out && !cut) return { now: `Having ${dish} at ${there}`, why: MOVED, needs: ["food"] }
        if (work && this.#onShift(i)) return { now: out ? "Walking back for lunch" : `Having ${dish} at ${p[k + P.age] < 18 ? "school" : "work"}`, why: "It’s the break.", needs: ["food"] }
        if (kind !== KIND.cafe) {
          const host = theirs && !p[friend * P.size + P.walking] && p[friend * P.size + P.place] === place
          return { now: out ? `Off to eat at ${there}` : `Having ${dish} ${host ? `with ${name}` : `at ${there}`}`, why: cut ? CUT : why, needs: work ? ["food"] : ["food", "joy"] }
        }
        // At a café already, food is on the way up, so it no longer tells what they came for.
        if (!out) return { now: `Eating at ${there}`, why: cut ? CUT : "A meal out fills you up and cheers you up.", needs: ["food", "joy"] }
        return food >= FULL ? { now: `Off to ${there}`, why: "Not hungry, just in the mood for a treat.", needs: ["joy"] } : { now: `Off to eat at ${there}`, why, needs: ["food"] }
      }
      case DO.play: {
        if (moved && !out) return { now: `Having fun at ${there}`, why: cut ? CUT : MOVED, needs: ["joy"] }
        if (fair) return { now: `${out ? "Off to" : "At"} ${there}`, why: event.on ? `It’s on until ${clock(event.ends)}.` : `It starts at ${clock(event.starts)}.`, needs: ["joy"] }
        return { now: home ? out ? "Walking home to relax" : "Having fun at home" : out ? `Off to ${there}` : `Out in ${there}`, why: "In need of some fun.", needs: ["joy"] }
      }
      case DO.visit: {
        if (home && !out) {
          const guest = this.#visitor(i)
          return { now: guest < 0 ? "Has a friend over" : `${this.person(guest)} has come to visit`, why: "Good company.", needs: ["joy"] }
        }
        // Whoever lived here has moved in the middle of the visit.
        if (!theirs && !out) return { now: `Still at ${there}`, why: moved ? MOVED : `${name} has just moved.`, needs: ["joy"] }
        return { now: out ? `Off to see ${name}` : `Visiting ${name}`, why: "In need of some company.", needs: ["joy"] }
      }
    }
    // Resting. Who can't go home stays with a friend, at work or wherever is open: see people_cut_off.blood.
    if (!home) {
      if (out) return { now: `Going to stay at ${there}`, why: GONE || (cut ? CUT : "The way home was cut."), needs: [] }
      if (this.#missed(i, place, p[k + P.until])) return { now: `Waiting at ${there}`, why: "Nobody answered the door.", needs: [] }
      const asleep = this.asleep(i)
      return { now: `${asleep ? "Asleep" : cut ? "Waiting" : "Still"} at ${there}`, why: cut ? CUT : !moved ? "The way home is open again." : asleep ? "They have just moved." : MOVED, needs: ["energy"] }
    }
    const tired = p[k + P.energy] < TIRED
    if (out) return { now: "Walking home", why: GONE ? GONE : tired ? "Tired out." : hour >= 21 || hour < 5 ? "It’s getting late." : "Done for now.", needs: [] }
    if (this.asleep(i)) return { now: "Asleep at home", why: "", needs: ["energy"] }
    return { now: "Resting at home", why: tired ? "Tired out." : "Nowhere to be right now.", needs: ["energy"] }
  }
}
