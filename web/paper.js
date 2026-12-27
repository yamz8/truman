// The newspaper on the page: at six it lands beside the clock, then it lies folded in the clock's plate, and it opens to be read.
// The town goes on meanwhile.
import { picture } from "./look.js"
import { el, prose } from "./panel.js"
import { clock, weekday } from "./words.js"

// How long a new paper lies beside the clock, in milliseconds. In a hurry the days are shorter than that.
const LANDED = 14000

export class Paper {
  // The one that is open, or null.
  #shown = null
  #query = ""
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
      else if (e.target.closest(".archive-toggle")) this.#toggle()
      else if (e.target.closest("[data-edition]")) {
        this.#show(this.papers[Number(e.target.closest("[data-edition]").dataset.edition) - 1])
        root.focus({ preventScroll: true })
      }
      else if (e.target.closest(".away")) this.shut()
    })
    root.addEventListener("keydown", e => {
      if (e.key === "Escape" && !root.querySelector("#archive")?.hidden) {
        e.preventDefault()
        e.stopPropagation()
        this.#toggle()
      }
    })
  }
  get isOpen() { return this.#shown !== null }
  get shown() { return this.#shown }
  get papers() { return this.words.news.papers }
  // Another town, or this one at another time: a paper that isn't written yet can't be read.
  open(city, words) {
    if (city !== this.city) { this.#query = ""; this.#read = 0 }
    Object.assign(this, { city, words })
    this.#read = Math.min(this.#read, city.tick)
    if (this.isOpen && !this.papers.includes(this.#shown)) this.shut()
    if (this.isOpen) this.#turns()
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
  // With no edition specified, open today's paper.
  read(focus, editionNo = null) {
    const paper = editionNo == null ? this.papers.at(-1) : this.papers[editionNo - 1]
    if (!paper) return false
    this.#before = focus && document.activeElement !== document.body ? document.activeElement : null
    this.root.hidden = false
    this.#put(false)
    this.#show(paper)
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
  #beside(button) { return this.papers[this.#shown.no - 1 + Number(button.dataset.turn)] }
  #toggle() {
    const archive = this.root.querySelector("#archive"), button = this.root.querySelector(".archive-toggle")
    archive.hidden = !archive.hidden
    button.setAttribute("aria-expanded", !archive.hidden)
    if (archive.hidden) return button.focus({ preventScroll: true })
    this.#results()
    this.root.scrollTop = 0
    archive.querySelector("input").focus({ preventScroll: true })
  }
  #results() {
    const archive = this.root.querySelector("#archive"), list = archive.querySelector("ol"), matches = this.words.news.search(this.#query)
    const held = document.activeElement?.dataset.edition
    archive.querySelector("p").textContent = matches.length ? `${matches.length} ${matches.length === 1 ? "edition" : "editions"}` : "No editions found"
    list.replaceChildren()
    // Search every edition but only lay out as many rows as a reader asks for.
    let count = 0
    const more = el("button", { type: "button", className: "more" }, "Show more editions")
    const batch = () => {
      const from = count
      for (const { paper, head } of matches.slice(from, from + 40)) {
        const button = el("button", { type: "button" }, el("small", {}, `No. ${paper.no} · ${weekday(paper.tick)}`), head)
        button.dataset.edition = paper.no
        if (paper === this.#shown) button.setAttribute("aria-current", "true")
        list.append(el("li", {}, button))
        count++
      }
      if (count === matches.length) more.remove()
      if (from) list.children[from]?.firstElementChild.focus()
    }
    more.onclick = batch
    archive.querySelector(".more")?.remove()
    archive.append(more)
    batch()
    if (held) (list.querySelector(`[data-edition="${held}"]`) ?? archive.querySelector("input")).focus({ preventScroll: true })
  }
  // The buttons that turn to the paper of the day before or after, as there may be another one by now.
  #turns() {
    if (!this.root.querySelector("#archive").hidden) this.#results()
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
    const photo = ({ scene, faces, ages }) => el("div", { className: "photo", innerHTML: picture(scene, words.seed, faces.map((number, i) => ({ number, age: ages[i] }))) })
    const box = (name, ...rows) => el("section", {}, el("h4", {}, name), ...rows)
    const masthead = el("h2", { id: "news-name" }, paper.name)
    masthead.style.setProperty("--long", paper.name.length)
    const toggle = el("button", { type: "button", className: "archive-toggle" }, "Archive")
    toggle.setAttribute("aria-controls", "archive")
    toggle.setAttribute("aria-expanded", "false")
    const search = el("input", { type: "search", ariaLabel: "Search all editions", placeholder: "Search names, places and stories", value: this.#query })
    search.oninput = () => { this.#query = search.value; this.#results() }
    const archive = el("section", { id: "archive", hidden: true, ariaLabel: "Newspaper archive" }, search, el("p", { role: "status" }), el("ol"))
    search.onkeydown = e => { if (e.key === "Enter") archive.querySelector("[data-edition]")?.click() }
    root.replaceChildren(
      el("div", { className: "turns" }, turn(-1, "The paper of the day before", "‹ "), turn(1, "The next paper", " ›"), toggle,
        el("button", { type: "button", className: "share-paper", ariaHasPopup: "dialog" }, "Share"),
        el("button", { type: "button", className: "away", ariaLabel: "Put the paper away", title: "Put the paper away (N or Escape)" }, "×")),
      archive,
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
