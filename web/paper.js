// The newspaper on the page: at six it lands beside the clock, then it lies folded in the clock's plate, and it opens to be read.
// The town goes on meanwhile.
import { picture } from "./look.js"
import { el, prose } from "./panel.js"
import { clock, weekday } from "./words.js"

// How long a new paper lies beside the clock, in milliseconds. In a hurry the days are shorter than that.
const LANDED = 14000

export class Paper {
  // The one that is open, or null. It may be too old by now to be among those that are kept.
  #shown = null
  // The tick of the newest one that was read.
  #read = 0
  #away
  // What had the keyboard before the paper, when that was opened with a key.
  #before = null
  // `pick(sort, number)` opens somebody or something, and `moved` is called when the paper opens or closes.
  constructor({ root, folded, landed, said, pick, moved }) {
    Object.assign(this, { root, folded, landed, said, pick, moved })
    folded.addEventListener("click", e => this.isOpen ? this.shut() : this.read(!e.detail))
    landed.addEventListener("click", e => this.read(!e.detail))
    root.addEventListener("click", e => {
      const to = e.target.closest("[data-pick]"), turn = e.target.closest("[data-turn]")
      if (to) pick(to.dataset.pick, Number(to.dataset.number))
      else if (turn) this.#show(this.#beside(turn))
      else if (e.target.closest(".away")) this.shut()
    })
  }
  get isOpen() { return this.#shown !== null }
  get papers() { return this.words.news.papers }
  // Another town, or this one at another time: a paper that isn't written yet can't be read.
  open(city, words) {
    Object.assign(this, { city, words })
    this.#read = Math.min(this.#read, city.tick)
    if (this.isOpen && !this.papers.includes(this.#shown)) this.shut()
    this.#put(false)
    this.#fold()
  }
  // The folded one in the plate, and whether there is news in it.
  #fold() {
    const last = this.papers.at(-1), fresh = Boolean(last) && last.tick > this.#read
    this.folded.hidden = !last
    this.folded.classList.toggle("fresh", fresh)
    if (last) this.folded.title = this.folded.ariaLabel = `${last.name}: ${last.lead.head} (N)`
    this.folded.ariaExpanded = this.isOpen
  }
  // There is a new one. It lands where it can be seen, and is soon out of the way again. At `speed` 16 there's one every 15 seconds,
  // so each takes the place of the last and is gone before the next.
  deliver(speed) {
    const last = this.papers.at(-1)
    this.#fold()
    if (this.isOpen) return this.#turns()
    this.landed.replaceChildren(el("b", {}, last.name), el("span", {}, last.lead.head), el("i"))
    this.#put(false)
    // The browser has to see it gone before it can land again.
    void this.landed.offsetWidth
    this.#put(true)
    if (speed <= 4) this.said.textContent = `${last.name} is out: ${last.lead.head}. Press N to read it.`
    this.#away = setTimeout(() => this.#put(false), Math.min(LANDED, 60000 / Math.max(1, speed)))
  }
  #put(there) {
    clearTimeout(this.#away)
    this.landed.classList.toggle("there", there)
  }
  // Opens the newest. With `focus` the keyboard goes there too: whoever opened it with a key wants to scroll it with one.
  read(focus) {
    if (!this.papers.length) return false
    this.#before = focus && document.activeElement !== document.body ? document.activeElement : null
    this.root.hidden = false
    this.#put(false)
    this.#show(this.papers.at(-1))
    if (focus) this.root.focus({ preventScroll: true })
    this.moved()
    return true
  }
  shut() {
    if (!this.isOpen) return false
    const had = this.root.contains(document.activeElement)
    this.#shown = null
    this.root.hidden = true
    this.root.replaceChildren()
    this.#fold()
    if (had) this.#before?.focus({ preventScroll: true })
    this.moved(had && (!this.#before || document.activeElement !== this.#before))
    return true
  }
  // The paper that a button turns to. After one that isn't kept any more comes the oldest that is.
  #beside(button) { return this.papers[this.papers.indexOf(this.#shown) + Number(button.dataset.turn)] }
  // The buttons that turn to the paper of the day before or after, as there may be another one by now.
  #turns() {
    for (const button of this.root.querySelectorAll("[data-turn]")) {
      const to = this.#beside(button)
      button.disabled = !to
      button.querySelector("span").textContent = to ? weekday(to.tick) : ""
    }
  }
  #show(paper) {
    const { root, words, city } = this, { lead, small, numbers, coming, quiz } = paper, held = document.activeElement?.dataset.turn
    this.#shown = paper
    this.#read = Math.max(this.#read, paper.tick)
    const write = parts => prose(parts, city), turn = (by, name, sign) => { const made = el("button", { type: "button", ariaLabel: name }, el("span")); made.dataset.turn = by; made.prepend(by < 0 ? sign : ""); made.append(by > 0 ? sign : ""); return made }
    const photo = ({ scene, faces }) => el("div", { className: "photo", innerHTML: picture(scene, words.seed, faces.map(number => ({ number, age: words.age(number) }))) })
    const box = (name, ...rows) => el("section", {}, el("h4", {}, name), ...rows)
    const masthead = el("h2", { id: "news-name" }, paper.name)
    masthead.style.setProperty("--long", paper.name.length)
    root.replaceChildren(
      el("div", { className: "turns" }, turn(-1, "The paper of the day before", "‹ "), turn(1, "The next paper", " ›"), el("button", { type: "button", className: "away", ariaLabel: "Put the paper away", title: "Put the paper away (N or Escape)" }, "×")),
      masthead,
      el("p", { className: "folio" }, el("span", {}, `No. ${paper.no}`), el("span", {}, `${weekday(paper.tick)}, ${clock(paper.tick)}`), el("span", {}, "Free for everybody")),
      el("div", { className: "leaf" },
        el("article", { className: "lead" }, el("h3", {}, lead.head),
          el("figure", {}, photo(lead), ...lead.faces.length ? [el("figcaption", {}, ...write(lead.faces.flatMap((i, n) => n ? [" and ", words.who(i)] : [words.who(i)])))] : []),
          ...paper.by ? [el("p", { className: "by" }, "By ", ...write(paper.by))] : [],
          el("div", { className: "text" }, el("p", {}, ...write(lead.first)), ...lead.more.map(parts => el("p", {}, ...write(parts))))),
        el("div", { className: "small" }, ...small.map(story => el("article", {}, el("h3", {}, story.head), el("p", {}, ...write(story.first))))),
        el("div", { className: "foot" },
          box("What’s coming", ...coming.map(parts => el("p", {}, ...write(parts)))),
          box("The town in numbers", el("dl", {}, ...numbers.flatMap(([name, value]) => [el("dt", {}, name), el("dd", {}, value)]))),
          ...quiz ? [box("Do you know your town?", el("p", {}, quiz.ask), el("p", { className: "answer" }, quiz.answer))] : [])))
    root.scrollTop = 0
    this.#turns()
    this.#fold()
    // The focus stays on the button that turned the page, or goes to the paper when there is nothing more to turn to.
    if (held) { const button = root.querySelector(`[data-turn="${held}"]`); (button.disabled ? root : button).focus({ preventScroll: true }) }
  }
}
