// What everybody and everything is called, and how to say what they're up to. The same city code
// always gives the same names: they come from the seed and a number, never from chance.
import { B, DO, KIND, MAP, P, S, TICKS_PER_DAY, seedOf } from "./city.js"
import { Ways } from "./ways.js"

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
export const KIND_NAME = { [KIND.home]: "Home", [KIND.work]: "Workplace", [KIND.park]: "Park", [KIND.shop]: "Shop", [KIND.cafe]: "Café", [KIND.school]: "School" }

export class Words {
  #households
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
    this.grow()
  }
  // Names whatever is new since the last change.
  grow() {
    const { city, streets, bridges, buildings, ways } = this, b = city.buildings, s = city.streets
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
      this.plots.push({ x, y, w, h, kind })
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
  // A household stands together in the array of people. Who belongs to which is noted before anybody
  // moves, since two that move into one house could no longer be told apart.
  #families() {
    const { people: p, count } = this.city
    this.#households = new Int32Array(count)
    for (let i = 1; i < count; i++) this.#households[i] = p[i * P.size + P.home] === p[(i - 1) * P.size + P.home] ? this.#households[i - 1] : i
  }
  // Everybody in the household of person `i`, wherever they live now.
  #family(i) {
    const of = this.#households, ours = []
    for (let j = of[i]; j < of.length && of[j] === of[i]; j++) ours.push(j)
    return ours
  }
  // Children have the name of the first grown-up at home, and so do most couples. Flatmates each have their own.
  person(i) {
    const p = this.city.people, ours = this.#family(i), child = j => p[j * P.size + P.age] < 18
    const family = ours.length === 2 || ours.some(child), shares = family && (child(i) || hash(this.seed, 6, i) % 4 > 0)
    return `${GIVEN[hash(this.seed, 3, i) % GIVEN.length]} ${FAMILY[hash(this.seed, 4, shares ? ours[0] : i) % FAMILY.length]}`
  }
  building(n) { return this.buildings[n] }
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
  // How many households live in building `n`, and how many people.
  living(n) {
    const { people: p, count } = this.city, found = new Set()
    let people = 0
    for (let i = 0, k = P.home; i < count; i++, k += P.size) if (p[k] === n) { people++; found.add(this.#households[i]) }
    return { households: found.size, people }
  }
  asleep(i) {
    const p = this.city.people, k = i * P.size
    return !p[k + P.walking] && p[k + P.doing] === DO.rest && p[k + P.place] === p[k + P.home] && p[k + P.until] - this.city.tick > WAKING
  }
  // The friend who is visiting person `i` at home now, or -1.
  #visitor(i) {
    const { people: p, count } = this.city, home = p[i * P.size + P.home]
    for (let j = 0, k = 0; j < count; j++, k += P.size) if (p[k + P.place] === home && p[k + P.doing] === DO.visit && !p[k + P.walking] && p[k + P.friend] === i && p[k + P.home] !== home) return j
    return -1
  }
  // What person `i` is doing, why, and which of their needs it is for.
  doing(i) {
    const { people: p, buildings: b, tick } = this.city, k = i * P.size, place = p[k + P.place], out = p[k + P.walking] === 1, food = p[k + P.food]
    const home = place === p[k + P.home], work = place === p[k + P.work], there = this.buildings[place], hour = tick % TICKS_PER_DAY / 600
    const meal = hour >= 6 && hour < 10 ? "breakfast" : hour >= 11.5 && hour < 15 ? "lunch" : hour >= 17 && hour < 21 ? "dinner" : ""
    switch (p[k + P.doing]) {
      case DO.work: return { now: out ? "Walking to work" : "At work", why: p[k + P.ends] < p[k + P.starts] ? "It’s the night shift." : "It’s a working day.", needs: [] }
      case DO.learn: return { now: out ? "Walking to school" : "In class", why: "It’s a school day.", needs: [] }
      case DO.shop: return { now: out ? `Off to ${there}` : `Shopping at ${there}`, why: "Supplies at home are low.", needs: ["supplies"] }
      case DO.eat: {
        if (work) return { now: out ? "Walking back for lunch" : `Having ${meal || "a bite"} at ${p[k + P.age] < 18 ? "school" : "work"}`, why: "It’s the break.", needs: ["food"] }
        const why = food < HUNGRY ? "Hungry." : meal ? `Time for ${meal}.` : "Getting hungry."
        if (home) return { now: out ? "Walking home to eat" : `Having ${meal || "a bite"} at home`, why, needs: ["food"] }
        // At a café already, food is on the way up, so it no longer tells what they came for.
        if (!out) return { now: `Eating at ${there}`, why: "A meal out fills you up and cheers you up.", needs: ["food", "joy"] }
        return food >= FULL ? { now: `Off to ${there}`, why: "Not hungry, just in the mood for a treat.", needs: ["joy"] } : { now: `Off to eat at ${there}`, why, needs: ["food"] }
      }
      case DO.play: return { now: home ? out ? "Walking home to relax" : "Having fun at home" : out ? `Off to ${there}` : `Out in ${there}`, why: "In need of some fun.", needs: ["joy"] }
      case DO.visit: {
        if (home && !out) {
          const guest = this.#visitor(i)
          return { now: guest < 0 ? "Has a friend over" : `${this.person(guest)} has come to visit`, why: "Good company.", needs: ["joy"] }
        }
        const friend = p[k + P.friend], name = friend >= 0 ? this.person(friend) : "a friend"
        return { now: out ? `Off to see ${name}` : `Visiting ${name}`, why: "In need of some company.", needs: ["joy"] }
      }
    }
    if (out) return { now: "Walking home", why: p[k + P.energy] < TIRED ? "Tired out." : hour >= 21 || hour < 5 ? "It’s getting late." : "Done for now.", needs: [] }
    if (!home) return { now: `Stuck at ${there}`, why: "The way home is cut.", needs: ["energy"] }
    if (this.asleep(i)) return { now: "Asleep", why: "", needs: ["energy"] }
    return { now: "Resting at home", why: p[k + P.energy] < TIRED ? "Tired out." : "Nowhere to be right now.", needs: ["energy"] }
  }
}
