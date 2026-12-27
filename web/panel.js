// The panel beside the map: who somebody is, what they're up to and what they remember, or what a building is and who is in it.
import { B, DO, KIND, M, MEMORIES, P, TICKS_PER_DAY } from "./city.js"
import { dayNumber, diary } from "./diary.js"
import { DOING, hex, portrait } from "./look.js"
import { clock, KIND_NAME, weekday } from "./words.js"
import { isStopped, wayAhead } from "./ways.js"

const LISTED = 40
const NEEDS = [["food", "Food"], ["energy", "Energy"], ["joy", "Joy"], ["supplies", "Supplies"]]
const KIND_COLOR = { [KIND.home]: "#c7523f", [KIND.work]: "#5d74a8", [KIND.park]: "#3d8a4e", [KIND.shop]: "#b87908", [KIND.cafe]: "#c94a6c", [KIND.school]: "#7a5ab8" }
export const KIND_ICON = {
  [KIND.home]: "M4 11.5 12 5l8 6.5V20h-5.5v-5h-5v5H4z", [KIND.work]: "M5 21V4h9v4h5v13h-5v-3h-3v3zM8 7v2h2V7zm0 4v2h2v-2zm6 0v2h2v-2zm-6 4v2h2v-2z",
  [KIND.park]: "M12 2a6 6 0 0 1 5.5 8.5A5 5 0 0 1 14 18h-1v4h-2v-4h-1a5 5 0 0 1-3.5-7.5A6 6 0 0 1 12 2z", [KIND.shop]: "M4 4h16l1 6a3 3 0 0 1-2 2.8V20H5v-7.2A3 3 0 0 1 3 10zm3 10v4h6v-4z",
  [KIND.cafe]: "M4 8h13v2h1a3.5 3.5 0 0 1 0 7h-1.5A5 5 0 0 1 12 20H9a5 5 0 0 1-5-5zm13 4v3h1a1.5 1.5 0 0 0 0-3zM8 3h2v3H8zm4 0h2v3h-2z", [KIND.school]: "M12 4 1 9l11 5 8-3.6V16h2V9zM5 13.5V17c2 3 12 3 14 0v-3.5l-7 3.2z",
}

export function el(tag, props = {}, ...children) {
  const made = Object.assign(document.createElement(tag), props)
  made.append(...children)
  return made
}
// Writes a text only when it changed, so that nothing is laid out again for no reason.
const say = (node, text) => { if (node.textContent !== text) node.textContent = text }
const face = html => el("div", { className: "face", innerHTML: html })
// The nodes for what `tell` in words.js made: texts, and names to press. A building that is gone has only its name left.
export const prose = (parts, { buildings: b }) => parts.map(part => {
  if (!part.sort || part.sort === "building" && b[part.number * B.size + B.kind] === KIND.gone) return part.name ?? part
  // No button, as that can't go on in the next line.
  const link = el("span", { className: "name", role: "link", tabIndex: 0 }, part.name)
  link.dataset.pick = part.sort
  link.dataset.number = part.number
  return link
})
// Which day an entry of the diary is about, on the day `today`.
function dayName(tick, today) {
  const ago = today - dayNumber(tick)
  return ago === 0 ? "Today" : ago === 1 ? "Yesterday" : ago < 7 ? weekday(tick) : `${weekday(tick)}, ${ago} days ago`
}

export class Panel {
  // `pick(sort, number)` opens somebody or something, `shut()` closes the panel, `follow()` turns following on or off.
  constructor(root, { pick, shut, follow }) {
    this.root = root
    this.pick = pick
    this.follow = follow
    // What the panel shows of a person: "now", or their "diary".
    this.tab = "now"
    root.addEventListener("click", e => {
      const to = e.target.closest("[data-pick]"), tab = e.target.closest("[role=tab]")
      if (to) pick(to.dataset.pick, Number(to.dataset.number), this.tab)
      else if (tab) this.#turn(tab.dataset.tab)
      else if (e.target.closest("#shut")) shut()
    })
    root.addEventListener("keydown", e => {
      if (e.target.matches("[role=tab]") && ["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) {
        e.preventDefault()
        this.#turn(e.key === "Home" ? "now" : e.key === "End" || this.tab === "now" ? "diary" : "now")
        this.nodes.tabs[this.tab].focus({ preventScroll: true })
      }
    })
  }
  open(city, words, sort, number, tab = "now") {
    Object.assign(this, { city, words, sort, number, tab, face: "" })
    this.root.replaceChildren(...(sort === "person" ? this.#person() : this.#building()))
    this.root.classList.toggle("person", sort === "person")
    this.root.hidden = false
    if (sort === "person") this.#turn(tab)
    this.root.scrollTop = 0
    this.update(false)
  }
  close() {
    this.root.hidden = true
    this.sort = null
  }
  update(following) {
    if (this.sort === "person") {
      this.#look()
      if (this.tab === "now") this.#updatePerson(following)
      else this.#updateDiary()
    }
    else if (this.sort === "building") this.#updateBuilding()
  }

  #plate(picture, name, about) {
    return el("div", { className: "plate" }, picture, el("div", {}, el("h2", { id: "panel-name" }, name), about), el("button", { type: "button", id: "shut", ariaLabel: "Close", title: "Close (Escape)" }, "×"))
  }
  #link(sort, number, name) {
    const made = el("button", { type: "button", className: "link" })
    made.dataset.pick = sort
    made.dataset.number = number
    if (sort === "person") made.append(face(this.#portrait(number)))
    made.append(el("span", {}, name), el("small"))
    return made
  }
  #portrait(i) {
    const p = this.city.people, k = i * P.size
    return portrait(this.words.seed, i, p[k + P.age], DOING[p[k + P.doing]].color)
  }

  #person() {
    const { words, number: i } = this, n = this.nodes = { face: face(""), now: el("span"), dot: el("i", { className: "dot" }), why: el("p", { className: "why" }), needs: {} }
    n.follow = el("button", { type: "button", className: "wide", onclick: () => this.follow() })
    const needs = el("div", { className: "needs" })
    for (const [need, name] of NEEDS) {
      const label = el("b", { id: `need-${need}` }, name), fill = el("i"), bar = el("div", { className: "bar", role: "meter", ariaValueMin: 0, ariaValueMax: 100 }, fill)
      bar.setAttribute("aria-labelledby", label.id)
      n.needs[need] = { label, bar, fill }
      needs.append(label, bar)
    }
    n.ties = el("dl", { className: "ties" })
    n.about = el("p")
    n.diary = el("div", { className: "body diary" })
    n.pages = { now: el("div", { className: "body" }, el("div", {}, el("p", { className: "now" }, n.dot, n.now), n.why), needs, n.ties, n.follow), diary: n.diary }
    n.tabs = {}
    for (const [id, name] of [["now", "Now"], ["diary", "Diary"]]) {
      n.tabs[id] = el("button", { type: "button", id: `tab-${id}`, role: "tab" }, name)
      n.tabs[id].dataset.tab = id
      n.tabs[id].setAttribute("aria-controls", n.pages[id].id = `page-${id}`)
      n.pages[id].role = "tabpanel"
      n.pages[id].setAttribute("aria-labelledby", `tab-${id}`)
    }
    return [el("div", { className: "top" }, this.#plate(n.face, words.person(i), n.about), el("div", { className: "tabs", role: "tablist" }, ...Object.values(n.tabs))), ...Object.values(n.pages)]
  }
  // Turns to what they do now or to their diary.
  #turn(tab) {
    this.tab = tab
    for (const [id, button] of Object.entries(this.nodes.tabs)) {
      button.ariaSelected = id === tab
      button.tabIndex = id === tab ? 0 : -1
      this.nodes.pages[id].hidden = id !== tab
    }
    this.root.scrollTop = 0
    this.update(this.nodes.follow.classList.contains("on"))
  }
  // Their face, in a coat of the colour of what they do.
  #look() {
    const portrait = this.#portrait(this.number), { nodes: n, words, number: i } = this
    if (portrait !== this.face) n.face.innerHTML = this.face = portrait
    say(n.about, `${words.age(i)}, ${words.job(i)}`)
  }
  // Tells it all again when there is something new, when another day has begun, or when a building is gone.
  #updateDiary() {
    const { city, words, number: i, nodes: n } = this, today = dayNumber(city.tick), size = MEMORIES * M.size, known = `${today} ${city.changes.length} ${city.memories.subarray(i * size, (i + 1) * size).join()}`
    if (known === n.told) return
    const entries = diary(city, words, i), first = n.told === undefined, old = new Set(n.entries), keyOf = ({ tick, text }) => `${tick} ${text.map(part => part.name ?? part).join("")}`
    n.told = known
    n.entries = entries.map(keyOf)
    // The focus and what is being read stay where they are when something new comes in above.
    const links = () => [...n.diary.querySelectorAll(".name")], held = links().indexOf(document.activeElement), fromEnd = links().length - held, { scrollHeight, scrollTop } = this.root
    const days = new Map()
    for (const entry of entries) {
      const day = dayNumber(entry.tick)
      if (!days.has(day)) days.set(day, [])
      days.get(day).push(entry)
    }
    n.diary.replaceChildren(...entries.length ? [...days.values()].map(list => el("section", {}, el("h3", {}, dayName(list[0].tick, today)), el("ol", {}, ...list.map(entry =>
      el("li", { className: first || old.has(keyOf(entry)) ? "" : "new" }, el("time", {}, clock(entry.tick)), el("p", {}, ...prose(entry.text, city)))))))
      : [el("p", { className: "blank" }, `Nothing yet. Whatever happens to ${words.given(i)} from now on, you can read here.`)],
      ...entries.length > 11 ? [el("p", { className: "blank" }, "Nobody remembers everything. The small things go first.")] : [])
    if (held >= 0) links().at(-fromEnd)?.focus({ preventScroll: true })
    if (scrollTop > 0) this.root.scrollTop = scrollTop + this.root.scrollHeight - scrollHeight
  }
  // Where they live and work, and with whom. A change to the town can change all of it.
  #tie() {
    const { words, number: i, nodes: n } = this, p = this.city.people, k = i * P.size, home = p[k + P.home], work = p[k + P.work], friend = p[k + P.friend], others = words.household(i)
    const oldFriend = p[k + P.oldFriend], known = [home, work, friend, oldFriend, p[k + P.age], words.hours(i), ...others].join()
    if (n.known === known) return
    n.known = known
    // The focus goes along to whoever or whatever takes its place.
    const at = [...n.ties.querySelectorAll("button")].indexOf(document.activeElement), rows = [], tie = (name, ...links) => rows.push(el("dt", {}, name), el("dd", {}, ...links))
    tie("Home", this.#link("building", home, words.building(home)))
    if (work >= 0) tie(p[k + P.age] < 18 ? "School" : "Work", this.#link("building", work, words.building(work)))
    if (words.hours(i)) tie("Hours", words.hours(i))
    if (friend >= 0 && friend !== i) tie("Friend", this.#link("person", friend, words.person(friend)))
    if (oldFriend >= 0 && oldFriend !== friend && oldFriend !== i) tie("Old friend", this.#link("person", oldFriend, words.person(oldFriend)))
    if (others.length) tie("Lives with", ...others.map(j => this.#link("person", j, words.person(j))))
    n.ties.replaceChildren(...rows)
    const buttons = n.ties.querySelectorAll("button")
    if (at >= 0) buttons[Math.min(at, buttons.length - 1)].focus({ preventScroll: true })
  }
  #updatePerson(following) {
    const { nodes: n, number: i, city, words } = this, p = city.people, k = i * P.size, { now, why, needs } = words.doing(i), doing = p[k + P.doing]
    this.#tie()
    say(n.now, now)
    say(n.why, [why, this.#then()].filter(Boolean).join(" "))
    n.dot.style.setProperty("--c", hex(DOING[doing].color))
    n.dot.style.setProperty("--n", hex(DOING[doing].night))
    for (const [name] of NEEDS) {
      const { label, bar, fill } = n.needs[name], part = Math.round(p[k + P[name]] / 10)
      label.classList.toggle("met", needs.includes(name))
      if (bar.ariaValueNow === String(part)) continue
      bar.ariaValueNow = part
      bar.classList.toggle("low", part < 30)
      fill.style.transform = `scaleX(${part / 100})`
    }
    n.follow.classList.toggle("on", following)
    say(n.follow, following ? "Stop following" : "Follow on the map")
  }

  // When what they're doing ends. Out walking, `until` is only when they would give up, so the way tells instead.
  #then() {
    const { city, words, number: i } = this, p = city.people, k = i * P.size, until = p[k + P.until]
    if (p[k + P.walking]) {
      const way = wayAhead(city, i)
      if (way) return `Around ${clock(city.tick + way.ticks)} ${p[k + P.riding] === p[k + P.street] + 1 ? "at today’s pace" : "on foot"}.`
      return isStopped(city, i) ? `Turns round at about ${clock(until)}.` : "There is no way through, so they stop at the next crossing."
    }
    if (until <= city.tick || until - city.tick > TICKS_PER_DAY) return ""
    if (words.asleep(i)) return `Gets up at about ${clock(until)}.`
    return p[k + P.doing] === DO.rest && words.cutOff(i) ? `Looks again at about ${clock(until)}.` : `Until about ${clock(until)}.`
  }

  #building() {
    const { city, words, number } = this, b = city.buildings, i = number * B.size, kind = b[i + B.kind], home = kind === KIND.home, floors = b[i + B.height]
    const icon = el("div", { className: "face kind", innerHTML: `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill-rule="evenodd" d="${KIND_ICON[kind]}"/></svg>` })
    icon.style.setProperty("--c", KIND_COLOR[kind])
    const about = [home && floors > 2 ? "Flats" : KIND_NAME[kind], home ? "" : words.address(number), floors > 0 && kind !== KIND.park ? `${floors} floor${floors > 1 ? "s" : ""}` : ""].filter(Boolean).join(", ")
    const list = title => {
      const made = { title: el("h3"), list: el("ul"), rest: el("p"), links: new Map() }
      made.root = el("div", { className: "people" }, made.title, made.list, made.rest)
      made.name = title
      return made
    }
    this.nodes = { notice: el("p", { className: "notice" }), inside: list("inside"), belong: list(home ? "Lives here" : kind === KIND.school ? "Works or learns here" : "Works here") }
    return [this.#plate(icon, words.building(number), el("p", {}, about)), el("div", { className: "body" }, this.nodes.notice, this.nodes.inside.root, this.nodes.belong.root)]
  }
  #updateBuilding() {
    const { city, number, nodes: n } = this, p = city.people, tie = city.buildings[number * B.size + B.kind] === KIND.home ? P.home : P.work, inside = [], belong = []
    let belonging = 0
    for (let i = 0, k = 0; i < city.count; i++, k += P.size) {
      if (p[k + P.place] === number && !p[k + P.walking] && inside.length < LISTED) inside.push(i)
      if (p[k + tie] === number && belonging++ < LISTED) belong.push(i)
    }
    const count = city.buildings[number * B.size + B.inside], notice = this.words.notice(number)
    n.notice.hidden = !notice
    say(n.notice, notice)
    say(n.inside.title, count ? `${count.toLocaleString("en")} inside now` : "Nobody inside right now")
    this.#fill(n.inside, inside, count)
    n.belong.root.hidden = !belonging
    say(n.belong.title, `${n.belong.name} (${belonging.toLocaleString("en")})`)
    this.#fill(n.belong, belong, belonging)
  }
  // Adds who came and takes out who left. The rest stay put, so a focused name keeps the focus.
  #fill(to, ids, count) {
    const wanted = new Set(ids), p = this.city.people
    for (const [i, item] of to.links) if (!wanted.has(i)) { item.remove(); to.links.delete(i) }
    for (const i of ids) {
      if (!to.links.has(i)) {
        const item = el("li", {}, this.#link("person", i, this.words.person(i)))
        to.links.set(i, item)
        to.list.append(item)
      }
      const k = i * P.size, state = p[k + P.walking] ? p[k + P.riding] === p[k + P.street] + 1 ? "on a shuttle" : "out walking" : to === this.nodes.inside ? `${p[k + P.age]}` : p[k + P.place] === this.number ? "in" : "elsewhere"
      say(to.links.get(i).querySelector("small"), state)
    }
    say(to.rest, count > ids.length ? `and ${(count - ids.length).toLocaleString("en")} more` : "")
  }
}
