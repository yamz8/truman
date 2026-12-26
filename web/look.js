// How people look, on the map and in their portrait: the colour of what they're doing, and hair,
// skin and clothes of their own that never change.
import { hash } from "./words.js"

// What people who are out are on the way to do, in the order of `DO` in city.js: strong enough to read as a dot on a pale street by day, and light by night.
export const DOING = [
  { color: 0x4d5568, night: 0xd5dcec, name: "going home" },
  { color: 0x2447a8, night: 0x9dbaff, name: "to work" },
  { color: 0x7b35b5, night: 0xd3a6ff, name: "to school" },
  { color: 0xb86a00, night: 0xffcb66, name: "to the shop" },
  { color: 0xcf2f2a, night: 0xff9a86, name: "to eat" },
  { color: 0x1c7a3e, night: 0x93e29a, name: "to have fun" },
  { color: 0xc92c80, night: 0xff9fcf, name: "to a friend" },
]
export const SKIN = [0x5b3a29, 0x7d4e33, 0x9d6a46, 0xc08a62, 0xdba981, 0xf0c9a6, 0xf6dac2]
export const HAIR = [0x1c1618, 0x2f2220, 0x5a3825, 0x8a5a32, 0xc98f45, 0xb9462f, 0xe4c987, 0xcfd0d6]
const GREY = HAIR.length - 1
export const hex = c => `#${c.toString(16).padStart(6, "0")}`

// Skin, hair and hair style for person `i`. Hair greys with age.
export function lookOf(seed, i, age) {
  const h = hash(seed, 11, i), skin = h % SKIN.length, tone = (h >>> 6) % 100
  // Fair and red hair goes with paler skin more often than not.
  const hair = age > 48 + tone / 3 ? GREY : skin < 3 ? tone % 3 : skin < 5 ? tone % 4 : tone % (HAIR.length - 1)
  return { skin, hair, style: (h >>> 14) % 6 }
}

// A small portrait in a coat of the given colour, as SVG text. All of it comes from the numbers above.
export function portrait(seed, i, age, coat) {
  const { skin, hair, style } = lookOf(seed, i, age), s = hex(SKIN[skin]), h = hex(HAIR[hair]), young = age < 13
  const back = [
    ``,
    `<path d="M15 30c-2-22 36-22 34 0v16H15z" fill="${h}"/>`,
    `<circle cx="32" cy="9" r="6.5" fill="${h}"/>`,
    `<circle cx="32" cy="24" r="19" fill="${h}"/>`,
    ``,
    `<circle cx="14.5" cy="26" r="6" fill="${h}"/><circle cx="49.5" cy="26" r="6" fill="${h}"/>`,
  ][style]
  const front = [
    `<path d="M19 27c-1-19 27-19 26 0-3-6-7-8-13-8s-10 2-13 8z" fill="${h}"/>`,
    `<path d="M18 29c-1-21 29-21 28 0-2-8-9-11-18-11-4 2-8 5-10 11z" fill="${h}"/>`,
    `<path d="M19 26c0-17 26-17 26 0-4-6-22-6-26 0z" fill="${h}"/>`,
    `<path d="M18 25c4-13 24-13 28 0-6-5-22-5-28 0z" fill="${h}"/>`,
    `<path d="M20 23c2-11 22-11 24 0-7-4-17-4-24 0z" fill="${h}"/>`,
    `<path d="M18 28c-1-20 29-20 28 0-3-7-8-9-14-9s-11 2-14 9z" fill="${h}"/>`,
  ][style]
  const face = `<circle cx="27" cy="31" r="1.7"/><circle cx="37" cy="31" r="1.7"/>`
  return `<svg viewBox="0 0 64 64" aria-hidden="true"><g transform="${young ? "translate(5 8) scale(.84)" : ""}">${back}<path d="M8 66c0-14 10-19 24-19s24 5 24 19z" fill="${hex(coat)}"/>
<path d="M27 40h10v8c-2 4-8 4-10 0z" fill="${s}"/><path d="M19 28c0-18 26-18 26 0 0 11-6 17-13 17s-13-6-13-17z" fill="${s}"/>${front}
<g fill="#1d1a22">${face}</g><path d="M27.5 37.5c2.5 2.600 6.5 2.600 9 0" fill="none" stroke="#1d1a22" stroke-opacity=".65" stroke-width="1.6" stroke-linecap="round"/></g></svg>`
}
