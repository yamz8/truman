// Saves and bookmarks belong to this browser. A shared link always contains its own replay.
import { B, P, TICKS_PER_DAY } from "./city.js"
import { el } from "./panel.js"
import { clock, weekday } from "./words.js"
import { schedule, weather } from "./living.js"
import { readLink, RecentSave } from "./replay.js"

const $ = id => document.getElementById(id)
const SAVES = "truman.saves.1"
const bookmarks = city => "truman.stars.1." + city.code
const day = tick => "Day " + (1 + Math.floor(tick / TICKS_PER_DAY)) + " · " + weekday(tick) + " " + clock(tick)
const read = key => {
  const list = JSON.parse(localStorage.getItem(key) || "[]")
  if (!Array.isArray(list)) throw new Error("These saves could not be read.")
  return list
}
const store = (key, list) => localStorage.setItem(key, JSON.stringify(list))

// The compact spelling shares the regular change alphabet. Decode through the same validation as a full link.
export function shorten(hash) {
  const p = new URLSearchParams(hash.slice(1))
  const n = key => p.has(key) ? Number(p.get(key)).toString(36) : ""
  const target = p.has("person") ? (p.has("tab") ? "d" : "p") + n("person") : p.has("building") ? "b" + n("building") : ""
  return ["#t" + p.get("v"), encodeURIComponent(p.get("code")), n("people"), n("skip"), n("speed"), target, n("edition"), p.get("changes")].join("/").replace(/\/+$/, "")
}

export function expand(hash) {
  if (!hash.startsWith("#t") || !hash.includes("/")) return hash
  const [version, code, count, tick, speed, target, edition, changes, extra] = hash.split("/")
  const invalid = () => { throw new Error("Invalid short link.") }
  const n = value => /^[a-z0-9]+$/.test(value) && value ? parseInt(value, 36) : invalid()
  if (version !== "#t1" || !code || extra !== undefined) invalid()
  const p = new URLSearchParams({v: "1", code: decodeURIComponent(code), people: n(count), skip: n(tick)})
  if (speed) p.set("speed", n(speed))
  if (target) {
    if (!"bdp".includes(target[0])) invalid()
    p.set(target[0] === "b" ? "building" : "person", n(target.slice(1)))
    if (target[0] === "d") p.set("tab", "diary")
  }
  if (edition) p.set("edition", n(edition))
  if (changes) p.set("changes", changes)
  return "#" + p
}

export function download(hash) {
  const url = URL.createObjectURL(new Blob([hash], {type: "text/plain"}))
  el("a", {href: url, download: "Truman-replay.txt"}).click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const message = text => { $("book-message").textContent = text }
const action = (name, onclick) => el("button", {type: "button", onclick}, name)

export class Book {
  recent = new RecentSave()

  constructor({ state, visit, restore, sounds, note }) {
    Object.assign(this, { state, visit, restore, sounds, note })
    this.dialog = $("book")
    $("leave").onclick = () => this.dialog.close()
    for (const b of this.dialog.querySelectorAll("[data-sheet]")) b.onclick = () => this.show(b.dataset.sheet)
    $("save").onsubmit = e => {
      e.preventDefault()
      const name = $("save-name").value.trim()
      if (!name) return message("Choose a name for this save.")
      this.access(() => {
        const { hash, city, tools } = state()
        store(SAVES, [{ name, hash, date: day(city.tick) }, ...read(SAVES)])
        this.recent.keep(hash, tools)
        this.show("saved")
        message("Saved " + name)
      })
    }
    $("sound").onclick = async () => {
      try {
        const on = await sounds.toggle()
        $("sound").ariaPressed = on
        $("sound").textContent = on ? "Sound on" : "Sound off"
      } catch { message("Sound is unavailable in this browser.") }
    }
    $("export").onclick = () => download(state().hash)
    $("import").onclick = () => $("file").click()
    $("file").onchange = async () => {
      const file = $("file").files[0]
      $("file").value = ""
      if (!file) return
      try {
        if (file.size > 500000) throw new Error("This replay file is too large.")
        const text = (await file.text()).trim()
        if (!text.startsWith("#")) throw new Error("Choose a Truman replay file.")
        readLink(expand(text))
        this.load(text)
      } catch (error) { message(error.message) }
    }
    $("copy-story").onclick = async () => {
      try { await navigator.clipboard.writeText($("short").value); message("Story link copied") }
      catch { $("short").select(); message("Select and copy the link above.") }
    }
    $("postcard").onclick = () => el("a", {href: $("preview").toDataURL(), download: "Truman.png"}).click()
  }

  access(fn) {
    try { return fn() }
    catch { (this.dialog.open ? message : this.note)("Storage unavailable. You can still export a replay.") }
  }

  load(hash) {
    this.dialog.close()
    this.restore(hash)
  }

  // The resident number stays with them through moves and changes of work.
  star(city, i, button) {
    const key = bookmarks(city)
    const paint = () => {
      // Private browsing may allow visits but prohibit storage. Report it only when asked to save.
      let on = false
      try { on = read(key).includes(i) } catch {}
      button.textContent = on ? "★" : "☆"
      button.ariaPressed = Boolean(on)
      button.title = button.ariaLabel = on ? "Remove bookmark" : "Bookmark resident"
    }
    button.onclick = () => this.access(() => {
      const list = read(key)
      const removing = list.includes(i)
      store(key, removing ? list.filter(n => n !== i) : [...list, i])
      paint()
      this.note(removing ? "Bookmark removed" : "Bookmarked in Town book → Saved")
    })
    paint()
  }

  show(sheet = "today") {
    const { city, words, hash, title } = this.state()
    if (!this.dialog.open) this.dialog.showModal()
    message("")
    for (const b of this.dialog.querySelectorAll("[data-sheet]")) {
      b.ariaPressed = b.dataset.sheet === sheet
      $(b.dataset.sheet).hidden = b.dataset.sheet !== sheet
    }
    this.dialog.scrollTop = 0
    const go = (sort, n) => { this.dialog.close(); this.visit(sort, n) }
    if (sheet === "today") {
      $("today-name").textContent = city.code + " · " + day(city.tick)
      const sky = weather(city)
      $("forecast").textContent = sky.name + " · " + sky.sky + " · Year " + (1 + Math.floor(city.tick / TICKS_PER_DAY / 56))
      const events = schedule(city, words)
      $("events").replaceChildren(...events.map(({what, title, when, place}) =>
        place < 0 ? el("p", {}, what + " · " + when) : action(what + " · " + title + " · " + when, () => go("building", place))))
      if (!events.length) $("events").textContent = "No events announced today."
      let riding = 0, sales = 0
      const p = city.people, b = city.buildings
      for (let k = P.riding; k < p.length; k += P.size) if (p[k]) riding++
      for (let k = B.takings; k < b.length; k += B.size) sales += b[k]
      $("buses").textContent = riding + " riding now. Free yellow shuttles run along long streets from 06:00 to 22:00. Zoom in to see them."
      $("business").textContent = "Local businesses and markets have taken " + sales.toLocaleString("en") + " coins at sites still open. Residents earn wages or an allowance and spend coins on groceries and café meals."
    } else if (sheet === "saved") {
      $("save-name").value = city.code + " · " + day(city.tick)
      $("saves").replaceChildren()
      $("favorites").replaceChildren()
      this.access(() => {
        const people = read(bookmarks(city)).filter(i => i < city.count)
        $("favorites").replaceChildren(...people.map(i => action(words.person(i), () => go("person", i))))
        if (!people.length) $("favorites").textContent = "Use the star on a resident’s panel to find them here."
        const saves = read(SAVES)
        $("saves").replaceChildren(...saves.map(({name, date, hash}, i) => {
          const open = action(name, () => this.load(hash))
          open.append(el("small", {}, date))
          const remove = action("Delete", () => {
            if (!confirm("Delete “" + name + "” from this browser?")) return
            this.access(() => {
              const current = read(SAVES)
              if (current[i]?.hash === hash && current[i].name === name) current.splice(i, 1)
              store(SAVES, current)
              this.recent.forget(hash)
              this.show("saved")
            })
          })
          return el("div", {}, open, remove)
        }))
      })
    } else {
      $("short").value = new URL(shorten(hash), location.href).href
      this.preview = { title, date: day(city.tick), code: city.code }
    }
  }

  // WebGL's drawing buffer is only available in the same frame that drew the map.
  capture(canvas, street, camera) {
    const { title, date, code } = this.preview
    this.preview = null
    const card = $("preview"), g = card.getContext("2d")
    card.ariaLabel = title + " · " + date
    g.fillStyle = "#f6f0e2"
    g.fillRect(0, 0, 960, 600)
    g.fillStyle = "#211d18"
    g.font = "bold 28px Georgia, serif"
    g.fillText("Truman  /  " + code, 30, 46, 480)
    g.textAlign = "right"
    g.font = "22px system-ui"
    g.fillText(date, 930, 46, 400)
    g.textAlign = "left"
    const scale = Math.min(canvas.width / 900, canvas.height / 404)
    // A phone puts the person above their panel, well away from the center of the canvas.
    const crop = (center, size, span) => Math.max(0, Math.min(size - span, center * size - span / 2))
    const x = crop(camera.middle.x / camera.width, canvas.width, scale * 900)
    const y = crop(camera.middle.y / camera.height, canvas.height, scale * 404)
    g.drawImage(canvas, x, y, scale * 900, scale * 404, 30, 68, 900, 404)
    if (!street.hidden) {
      const ratio = street.width / canvas.width
      g.drawImage(street, x * ratio, y * ratio, scale * 900 * ratio, scale * 404 * ratio, 30, 68, 900, 404)
    }
    g.font = "bold 42px Georgia, serif"
    g.fillText(title, 30, 545, 900)
  }
}
