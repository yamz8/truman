// Draws a city on a canvas: the town once, then its light and its people every frame.
import { B, P, MAP, KIND, TICKS_PER_DAY } from "./city.js"

const SCALE = 10
const GROUND = "#2a303c", STREET = "#3c4453", PARK = ["#3f5a45", "#456349"], HOME = ["#b9654a", "#c47a55", "#a8583f", "#cf9268"], WORK = ["#6f8aa3", "#8099ae", "#5f7a94"], TREE = "#5b7d58"

// A number from 0 to 1 that looks random but is always the same for the same `i`.
function hash(i) {
  let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39)
  return ((h ^ (h >>> 15)) >>> 0) / 2 ** 32
}

function paintTown(city) {
  const c = new OffscreenCanvas(MAP.w * SCALE, MAP.h * SCALE), g = c.getContext("2d")
  g.fillStyle = GROUND
  g.fillRect(0, 0, c.width, c.height)
  g.fillStyle = STREET
  for (let x = 0; x < MAP.w; x += MAP.block) g.fillRect(x * SCALE, 0, SCALE, c.height)
  for (let y = 0; y < MAP.h; y += MAP.block) g.fillRect(0, y * SCALE, c.width, SCALE)
  const b = city.buildings
  for (let n = 0, i = 0; i < b.length; i += B.size, n++) {
    const x = b[i + B.x] * SCALE, y = b[i + B.y] * SCALE, w = b[i + B.w] * SCALE, h = b[i + B.h] * SCALE, kind = b[i + B.kind]
    if (kind === KIND.park) {
      g.fillStyle = PARK[n % 2]
      g.fillRect(x, y, w, h)
      g.fillStyle = TREE
      for (let t = 0; t < 4; t++) {
        g.beginPath()
        g.arc(x + 5 + hash(n * 16 + t) * (w - 10), y + 5 + hash(n * 16 + t + 4) * (h - 10), 2.5 + hash(n * 16 + t + 8) * 2, 0, 7)
        g.fill()
      }
      continue
    }
    const roofs = kind === KIND.home ? HOME : WORK, lift = Math.min(6, b[i + B.height])
    g.fillStyle = "#1b202b"
    g.fillRect(x + 3 + lift, y + 3 + lift, w - 6, h - 6)
    g.fillStyle = roofs[Math.floor(hash(n) * roofs.length)]
    g.fillRect(x + 3, y + 3, w - 6, h - 6)
    g.fillStyle = "#ffffff18"
    g.fillRect(x + 3, y + 3, w - 6, kind === KIND.home ? (h - 6) / 2 : 3)
  }
  return c
}

// Lit windows, shown at night: homes where someone lives, and workplaces with a job.
function paintLights(city) {
  const c = new OffscreenCanvas(MAP.w * SCALE, MAP.h * SCALE), g = c.getContext("2d")
  const b = city.buildings, p = city.people, used = new Set()
  for (let i = 0; i < p.length; i += P.size) used.add(p[i + P.home]).add(p[i + P.work])
  g.fillStyle = "#ffc46b"
  for (const n of used) {
    const i = n * B.size, x = b[i + B.x] * SCALE, y = b[i + B.y] * SCALE
    for (let k = 0; k < 9; k++) if (hash(n * 31 + k) > 0.55) g.fillRect(x + 7 + (k % 3) * 6, y + 7 + Math.floor(k / 3) * 6, 3, 3)
  }
  return c
}

// How dark it is, from 0 at midday to 1 at night, with an hour and a half of dawn and of dusk.
export function darkness(tick) {
  const minute = (tick % TICKS_PER_DAY) / 10
  return 1 - Math.max(0, Math.min(1, (minute - 330) / 90, (1200 - minute) / 90))
}

export class Painter {
  constructor(canvas) {
    this.canvas = canvas
    canvas.width = MAP.w * SCALE
    canvas.height = MAP.h * SCALE
    this.g = canvas.getContext("2d", { alpha: false })
  }
  show(city) {
    this.city = city
    this.town = paintTown(city)
    this.lights = paintLights(city)
  }
  draw() {
    const { g, city } = this, dark = darkness(city.tick)
    g.globalAlpha = 1
    g.drawImage(this.town, 0, 0)
    if (dark > 0) {
      g.fillStyle = `rgba(13, 17, 34, ${dark * 0.72})`
      g.fillRect(0, 0, this.canvas.width, this.canvas.height)
      g.globalAlpha = dark
      g.drawImage(this.lights, 0, 0)
      g.globalAlpha = 1
    }
    const p = city.people, k = SCALE / MAP.unit, size = city.count > 10000 ? 2 : city.count > 1000 ? 3 : 5
    // Each keeps to one side of the street, by the way they're heading, so crowds pass each other.
    for (const [state, color, side] of [[1, "#ffe9b8", -1.6], [3, "#9fd8ff", 1.6]]) {
      g.fillStyle = color
      for (let i = 0; i < p.length; i += P.size)
        if (p[i + P.state] === state) g.fillRect(p[i + P.x] * k - size / 2 + side, p[i + P.y] * k - size / 2 + side, size, size)
    }
  }
}
