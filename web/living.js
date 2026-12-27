// The seasons turn with the 56-day year. Weather is a view of the seed and the current six-hour period.
import { B, E, EVENT, KIND, MAP, N, P, S, STATE, TICKS_PER_DAY } from "./city.js"
import { clock, hash, weekday } from "./words.js"

const seasons = ["Spring", "Summer", "Autumn", "Winter"]
const QUARTER_DAY = TICKS_PER_DAY / 4, QUARTERS_PER_SEASON = 14 * 4
const seasonOf = quarter => Math.floor(quarter / QUARTERS_PER_SEASON) % 4
const wetChance = [23, 10, 31, 35]
const rollAt = (seed, quarter) => hash(seed, 401, quarter) % 100

// Each snowfall builds up for six hours, then melts over the next eighteen. Only the
// seed and time matter, so opening a replay halfway through a thaw gives the same snow.
function snowCover(seed, quarter, part) {
  let snow = 0
  for (let ago = 0; ago < 4 && ago <= quarter; ago++) {
    if (seasonOf(quarter - ago) !== 3 || rollAt(seed, quarter - ago) >= wetChance[3]) continue
    snow += ago === 0 ? part : (4 - ago - part) / 3
  }
  return Math.min(1, snow)
}

export function weather(city) {
  const quarter = Math.floor(city.tick / QUARTER_DAY), season = seasonOf(quarter)
  const roll = rollAt(city.seed, quarter), wet = roll < wetChance[season]
  const sky = wet ? season === 3 ? "Snow" : "Rain" : roll < 48 ? "Cloudy" : "Clear"
  const snow = snowCover(city.seed, quarter, city.tick % QUARTER_DAY / QUARTER_DAY)
  return { season, wet, sky, snow, name: seasons[season], gloom: wet ? .72 : sky === "Cloudy" ? .36 : 0 }
}

export function schedule(city, words) {
  const list = [], e = city.events
  for (let k = 0; k < e.length; k += E.size) {
    const kind = e[k + E.kind], place = e[k + E.place], starts = e[k + E.starts]
    if (!kind || e[k + E.state] === STATE.over || e[k + E.told] > city.tick) continue
    if (place >= 0 && city.buildings[place * B.size + B.kind] !== KIND.park) continue
    const what = kind === EVENT.festival ? "Festival" : kind === EVENT.market ? "Market" : "Flood"
    const when = starts <= city.tick ? "Now" : weekday(starts) + " " + clock(starts)
    list.push({ what, when, place, starts, title: place < 0 ? "River rising" : words.building(place) })
  }
  return list.sort((a, b) => a.starts - b.starts)
}

// Compare the actual people on either side of a change. A second closure may strand a different group.
export function beforeChange(city, words, change) {
  const route = ["close", "open", "road"].includes(change[0])
  if (route) return { cut: Uint8Array.from({ length: city.count }, (_, i) => words.cutOff(i)) }
  if (change[0] !== "event") return { people: city.people.slice() }
}

export function affectedBy(city, words, before) {
  if (!before) return null
  const now = city.people
  for (let i = 0, k = 0; i < city.count; i++, k += P.size) {
    if (before.cut) {
      const cut = words.cutOff(i)
      if (cut !== Boolean(before.cut[i])) return { i, why: cut ? "Cut off from home" : "Can get home again" }
    } else {
      for (const [field, why] of ties) {
        if (now[k + field] !== before.people[k + field]) return { i, why }
      }
    }
  }
  return null
}
const ties = [[P.home, "Moved home"], [P.work, "Work or school changed"], [P.place, "Destination changed"],
  [P.cafe, "Café changed"], [P.shop, "Shop changed"], [P.park, "Park changed"]]

// Draw only the visible vehicles. The timetable and the pace of a passenger both come from Blood.
export class StreetView {
  constructor(canvas) {
    this.canvas = canvas
    this.g = canvas.getContext("2d")
  }
  draw(city, camera, sky, seconds, part) {
    const { canvas, g } = this, { width, height, scale } = camera
    const buses = scale >= 14 && city.tick > 0
    if (!buses && !sky.wet) { if (!canvas.hidden) canvas.hidden = true; return }
    if (canvas.hidden) canvas.hidden = false
    const density = Math.min(2, devicePixelRatio)
    if (canvas.width !== Math.round(width * density) || canvas.height !== Math.round(height * density)) {
      canvas.width = Math.round(width * density)
      canvas.height = Math.round(height * density)
    }
    g.setTransform(density, 0, 0, density, 0, 0)
    g.clearRect(0, 0, width, height)
    if (buses) {
      const s = city.streets, nodes = city.nodes
      for (let i = 0, k = 0; i < city.streetCount; i++, k += S.size) {
        if (s[k + S.length] < 12 * MAP.unit) continue
        const a = s[k + S.a] * N.size, b = s[k + S.b] * N.size
        const vertical = nodes[a + N.x] === nodes[b + N.x]
        for (let dir = 0; dir < 2; dir++) {
          const at = city.busPosition(i, Boolean(dir), city.tick - 1)
          if (at < 0) continue
          const last = city.busPosition(i, Boolean(dir), Math.max(0, city.tick - 2))
          const dist = (Math.max(0, last) * (1 - part) + at * part) / MAP.unit * (dir ? -1 : 1)
          const start = dir ? b : a
          const [x, y] = camera.toScreen(nodes[start + N.x] / MAP.unit + (vertical ? 0 : dist), nodes[start + N.y] / MAP.unit + (vertical ? dist : 0))
          if (x < -scale || y < -scale || x > width + scale || y > height + scale) continue
          g.save()
          g.translate(x, y)
          g.rotate(Math.PI * ((Number(vertical) + Number(camera.turned)) / 2 + dir))
          g.scale(scale, scale)
          g.fillStyle = "#192f48"
          g.fillRect(-.4, .01, .8, .29)
          g.fillStyle = "#ffc64a"
          g.fillRect(-.38, .03, .76, .24)
          g.fillStyle = "#25456a"
          g.fillRect(.21, .04, .09, .22)
          g.fillStyle = "#fff4cd"
          g.fillRect(-.28, .08, .39, .13)
          g.restore()
        }
      }
    }
    if (!sky.wet) return
    const snow = sky.sky === "Snow"
    g.strokeStyle = snow ? "#ffffffcc" : "#e4f3ff88"
    g.lineWidth = snow ? 2.2 : 1
    g.beginPath()
    for (let i = 0; i < width * height / 3800; i++) {
      const x = ((hash(city.seed, 402, i) % 10000 / 10000 * width + seconds * (snow ? 14 : 130)) % width)
      const y = ((hash(city.seed, 403, i) % 10000 / 10000 * height + seconds * (snow ? 38 : 600) * (1 + i % 4 / 9)) % height)
      g.moveTo(x, y)
      g.lineTo(x + (snow ? .5 : 2), y + (snow ? 2 : 10))
    }
    g.stroke()
  }
}

// Local sound effects start only after an explicit gesture. No sound source affects the city clock.
export class Sounds {
  enabled = false
  async toggle() {
    this.ctx ??= new AudioContext()
    if (this.enabled) await this.ctx.suspend()
    else await this.ctx.resume()
    this.enabled = !this.enabled
    if (this.enabled) this.chime()
    return this.enabled
  }
  chime(frequency = 720) {
    if (!this.enabled) return
    const c = this.ctx, now = c.currentTime
    for (const ratio of [1, 2.73]) {
      const bell = c.createOscillator(), volume = c.createGain()
      bell.frequency.value = frequency * ratio
      volume.gain.setValueAtTime(.06 / ratio, now)
      volume.gain.exponentialRampToValueAtTime(.0001, now + .68)
      bell.connect(volume).connect(c.destination)
      bell.start()
      bell.stop(now + .7)
    }
  }
  rain(wet) {
    if (!this.enabled) return
    const c = this.ctx
    if (!this.rainGain) {
      const noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate)
      const samples = noise.getChannelData(0)
      for (let i = 0; i < samples.length; i++) samples[i] = hash(90, 405, i) / 2 ** 31 - 1
      const rain = c.createBufferSource(), filter = c.createBiquadFilter()
      this.rainGain = c.createGain()
      this.rainGain.gain.value = 0
      filter.frequency.value = 2800
      rain.buffer = noise
      rain.loop = true
      rain.connect(filter).connect(this.rainGain).connect(c.destination)
      rain.start()
    }
    this.rainGain.gain.setTargetAtTime(wet ? .06 : 0, c.currentTime, .3)
  }
}
