// Draws a city on a canvas: the town once, then its light and its people every frame.
import { B, P, MAP, KIND, TICKS_PER_DAY } from "./city.js"

const SCALE = 10
const TILES = ["#2f3d38", "#3c4453", "#6b5d4a", "#2c4a66", "#2a303c", "#3f5a45"]
const ROOFS = [["#b9654a", "#c47a55", "#a8583f", "#cf9268"], ["#6f8aa3", "#8099ae", "#5f7a94"], [], ["#d9a441"], ["#c9708f"], ["#8f7fc0"]]

// A number from 0 to 1 that looks random but is always the same for the same `i`.
function hash(i) {
  let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39)
  return ((h ^ (h >>> 15)) >>> 0) / 2 ** 32
}

function paintTown(city) {
  const c = new OffscreenCanvas(MAP.w * SCALE, MAP.h * SCALE), g = c.getContext("2d"), tiles = city.tiles
  for (let y = 0; y < MAP.h; y++) for (let x = 0; x < MAP.w; x++) {
    g.fillStyle = TILES[tiles[y * MAP.w + x]]
    g.fillRect(x * SCALE, y * SCALE, SCALE, SCALE)
  }
  const b = city.buildings
  for (let n = 0, i = 0; i < b.length; i += B.size, n++) {
    const x = b[i + B.x] * SCALE, y = b[i + B.y] * SCALE, w = b[i + B.w] * SCALE, h = b[i + B.h] * SCALE, kind = b[i + B.kind]
    if (kind === KIND.park) continue
    const roofs = ROOFS[kind]
    g.fillStyle = "#1b202b"
    g.fillRect(x + 6, y + 6, w - 6, h - 6)
    g.fillStyle = roofs[Math.floor(hash(n) * roofs.length)]
    g.fillRect(x + 3, y + 3, w - 6, h - 6)
  }
  return c
}

// Lit windows, shown at night: homes where someone lives, and workplaces with a job.
function paintLights(city) {
  const c = new OffscreenCanvas(MAP.w * SCALE, MAP.h * SCALE), g = c.getContext("2d")
  const b = city.buildings, p = city.people, used = new Set()
  for (let i = 0; i < p.length; i += P.size) { used.add(p[i + P.home]); if (p[i + P.work] >= 0) used.add(p[i + P.work]) }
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
    g.fillStyle = "#ffe9b8"
    for (let i = 0; i < p.length; i += P.size)
      if (p[i + P.walking]) g.fillRect(p[i + P.x] * k - size / 2, p[i + P.y] * k - size / 2, size, size)
  }
}
