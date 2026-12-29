// Where the map is looked at from: moving, zooming and following, never losing the town.
import { MAP } from "./city.js"

const CLOSEST = 150
// How far tops lean out at the edge of the view, in tiles for every tile of height.
const LEAN = 0.17
const clamp = (v, low, high) => Math.min(high, Math.max(low, v))

export class Camera {
  // The tile in the middle of the free part of the screen, and how many tiles one CSS pixel covers.
  // Easing the second rather than its inverse is what keeps a zoom still under the pointer.
  x = MAP.w / 2
  y = MAP.h / 2
  span = 0.2
  goal = { x: MAP.w / 2, y: MAP.h / 2, span: 0.2 }
  fitSpan = 0.2
  width = 1
  height = 1
  middle = { x: 0, y: 0 }
  #middleGoal = { x: 0, y: 0 }
  #followed = null
  // Whether the view stood still while the followed went on.
  #behind = false
  #fitted = true

  get scale() { return 1 / this.span }
  // A narrow screen turns the town a quarter, so that its long side runs down the page.
  get turned() { return this.width < this.height * 0.8 }
  // Tile steps along the screen's x and y for one tile along the town's x and y.
  get turn() { return this.turned ? [0, 1, -1, 0] : [1, 0, 0, 1] }

  get lean() { return LEAN / (Math.min(this.width, this.height * 1.6) / 2 * this.span) }

  // `free` is the part of the screen that no panel covers.
  resize(width, height, free, jump) {
    const first = this.width === 1
    Object.assign(this, { width, height, free })
    const w = free.right - free.left, h = free.bottom - free.top
    // Keep the last view while panels cover the map so the next zoom starts at a finite scale.
    if (w <= 0 || h <= 0) return
    this.#middleGoal = { x: (free.left + free.right) / 2, y: (free.top + free.bottom) / 2 }
    this.fitSpan = Math.max((this.turned ? MAP.h : MAP.w) / w, (this.turned ? MAP.w : MAP.h) / h) * 1.02
    if (this.#fitted) this.fit()
    if (first || jump) this.jump()
  }
  fit() {
    this.#followed = null
    this.goal = { x: MAP.w / 2, y: MAP.h / 2, span: this.fitSpan }
    this.#fitted = true
  }
  // Goes to the goal at once.
  jump() {
    this.middle = { ...this.#middleGoal }
    Object.assign(this, this.goal)
  }
  toScreen(x, y) {
    const [a, b, c, d] = this.turn, dx = (x - this.x) * this.scale, dy = (y - this.y) * this.scale
    return [this.middle.x + a * dx + c * dy, this.middle.y + b * dx + d * dy]
  }
  toTown(sx, sy, from = this) {
    const [a, b, c, d] = this.turn, dx = (sx - this.middle.x) * from.span, dy = (sy - this.middle.y) * from.span
    return [from.x + a * dx + b * dy, from.y + c * dx + d * dy]
  }
  // Drags the town by so many pixels, at once: anything slower feels loose under a finger.
  pan(dx, dy, ease = false) {
    const [a, b, c, d] = this.turn, mx = (a * dx + b * dy) * this.goal.span, my = (c * dx + d * dy) * this.goal.span
    this.#followed = null
    this.#fitted = false
    this.goal.x = clamp(this.goal.x - mx, 0, MAP.w)
    this.goal.y = clamp(this.goal.y - my, 0, MAP.h)
    if (!ease) { this.x = this.goal.x; this.y = this.goal.y; this.span = this.goal.span }
  }
  // Zooms so that what is at a point of the screen stays there. While following, the followed stays in the middle.
  zoom(factor, sx = this.middle.x, sy = this.middle.y, ease = true) {
    const { goal } = this, [x, y] = this.toTown(sx, sy, goal)
    const span = clamp(goal.span / factor, 1 / CLOSEST, this.fitSpan * 1.1), part = span / goal.span
    this.#fitted = false
    goal.span = span
    if (!this.#followed) {
      goal.x = clamp(x + (goal.x - x) * part, 0, MAP.w)
      goal.y = clamp(y + (goal.y - y) * part, 0, MAP.h)
    }
    if (!ease) Object.assign(this, goal)
  }
  get following() { return this.#followed !== null }
  follow(x, y, scale) {
    this.#followed = { x, y }
    this.#fitted = false
    this.goal = { x, y, span: Math.min(this.goal.span, 1 / scale) }
  }
  stay() { this.#followed = null }
  // One frame on. `at` is where the followed is now: the view moves along with them exactly, and
  // eases only what is left of the way there. With null it waits, and later eases to where they are by then.
  step(seconds, at, still) {
    if (this.#followed && at) {
      if (!this.#behind) {
        this.x += at[0] - this.goal.x
        this.y += at[1] - this.goal.y
      }
      ;[this.goal.x, this.goal.y] = at
    }
    this.#behind = !at
    const part = still ? 1 : 1 - Math.exp(-seconds * 9), { goal, middle } = this, to = this.#middleGoal
    this.x += (goal.x - this.x) * part
    this.y += (goal.y - this.y) * part
    this.span += (goal.span - this.span) * part
    middle.x += (to.x - middle.x) * part
    middle.y += (to.y - middle.y) * part
  }
}
