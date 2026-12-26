// The light over the town at every time of day.
import { TICKS_PER_DAY } from "./city.js"

// By minute of the day: the light from the sky, which reaches the shade too, then what the sun or
// the moon adds where it shines, then how bright the lamps and the lit windows are.
const HOURS = [
  [0, [0.21, 0.25, 0.44], [0.07, 0.09, 0.16], 1],
  [300, [0.22, 0.26, 0.45], [0.05, 0.07, 0.13], 1],
  [330, [0.34, 0.37, 0.56], [0, 0, 0], 0.9],
  [370, [0.55, 0.55, 0.70], [0.40, 0.25, 0.10], 0.45],
  [420, [0.62, 0.62, 0.71], [0.50, 0.38, 0.20], 0],
  [510, [0.63, 0.66, 0.74], [0.45, 0.37, 0.25], 0],
  [720, [0.62, 0.68, 0.75], [0.44, 0.39, 0.29], 0],
  [990, [0.62, 0.64, 0.71], [0.47, 0.38, 0.24], 0],
  [1090, [0.59, 0.58, 0.67], [0.53, 0.38, 0.17], 0],
  [1155, [0.49, 0.48, 0.66], [0.42, 0.25, 0.08], 0.5],
  [1205, [0.35, 0.37, 0.57], [0, 0, 0], 0.9],
  [1260, [0.24, 0.27, 0.46], [0.05, 0.07, 0.13], 1],
  [1440, [0.21, 0.25, 0.44], [0.07, 0.09, 0.16], 1],
]
const SUNRISE = 330, SUNSET = 1205
const mix = (a, b, t) => a + (b - a) * t

// `gloom`, from 0 to 1, is how much cloud a flood brings.
export function lightAt(tick, gloom = 0) {
  const minute = tick % TICKS_PER_DAY / 10, i = HOURS.findIndex(h => h[0] > minute)
  const [m0, sky0, sun0, lamps0] = HOURS[i - 1], [m1, sky1, sun1, lamps1] = HOURS[i], t = (minute - m0) / (m1 - m0)
  // The sun goes round by the top of the map, so shadows fall down the page at noon, where the eye
  // expects them. The moon hangs still: it takes over while neither gives any light.
  const day = minute > SUNRISE && minute < SUNSET, turn = (minute - SUNRISE) / (SUNSET - SUNRISE) * Math.PI
  const x = day ? Math.cos(turn) : 0.6, y = -0.55, z = day ? Math.max(0.46, Math.sin(turn)) : 0.8, long = Math.hypot(x, y, z)
  return {
    sky: sky0.map((v, k) => mix(v, sky1[k], t) * (1 - gloom * [0.1, 0.05, 0][k])),
    sun: sun0.map((v, k) => mix(v, sun1[k], t) * (1 - gloom * 0.6)),
    lamps: mix(lamps0, lamps1, t),
    toSun: [x / long, y / long, z / long],
    // How far a shadow falls, and which way, for every tile of height.
    cast: [-x / z, -y / z],
  }
}

// The day as a strip of sky, for the clock.
export function daySky() {
  const css = ([, sky, sun]) => `rgb(${sky.map((v, k) => Math.round(Math.min(1, (v + sun[k] * 0.9) * [0.86, 0.95, 1.08][k]) * 255)).join(" ")})`
  return `linear-gradient(90deg, ${HOURS.map(h => `${css(h)} ${(h[0] / 14.4).toFixed(1)}%`).join(", ")})`
}
