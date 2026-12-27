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

// What stands behind the people in a picture of the newspaper, 300 wide and 180 high, all in greys. Each scene is drawn from a few pieces.
const HILLS = `<path d="M0 118q60-26 120-8t180-10v80H0z" fill="#a9a9a9"/>`
const sky = (low, high) => `<path d="M0 0h300v180H0z" fill="${low}"/><path d="M0 0h300v58H0z" fill="${high}"/>`
const ground = (y, fill) => `<path d="M0 ${y}h300v${180 - y}H0z" fill="${fill}"/>`
const house = (x, w, h, wall, roof, lit = "#e8e8e8", y = 142) => {
  const panes = Array.from({ length: Math.floor((h - 12) / 22) * 2 }, (_, i) => `<path d="M${x + w * (i % 2 ? 0.6 : 0.18)} ${y - h + 12 + Math.floor(i / 2) * 22}h${w * 0.22}v12h-${w * 0.22}z" fill="${lit}"/>`)
  return `<path d="M${x} ${y}v-${h}h${w}v${h}z" fill="${wall}"/><path d="M${x - 5} ${y - h}l${w / 2 + 5}-22 ${w / 2 + 5} 22z" fill="${roof}"/>${panes.join("")}`
}
const tree = (x, y, r, fill = "#6d6d6d") => `<path d="M${x - 2} ${y}v${r * 1.7}h4v-${r * 1.7}z" fill="#444"/><circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`
const waves = (y, fill, line) => `<path d="M0 ${y}h300v${180 - y}H0z" fill="${fill}"/><path d="${[0, 1, 2, 3].map(row => `M${row % 2 * -14} ${y + 9 + row * 13}${"q7-6 14 0t14 0".repeat(12)}`).join("")}" fill="none" stroke="${line}" stroke-width="2"/>`
const bridge = y => `<path fill-rule="evenodd" d="M0 ${y}q150-34 300 0v40H0zM34 ${y + 40}q0-34 36-34t36 34zM120 ${y + 40}q0-40 32-40t32 40zM196 ${y + 40}q0-34 36-34t36 34z" fill="#7c7c7c"/><path d="M0 ${y - 9}q150-34 300 0" fill="none" stroke="#4c4c4c" stroke-width="4"/>`
const lamps = (y, dip) => `<path d="M0 ${y}q75 ${dip} 150 0t150 0" fill="none" stroke="#222" stroke-width="1.5"/>${Array.from({ length: 13 }, (_, i) => `<circle cx="${12 + i * 23}" cy="${y + (i % 6 < 3 ? 1 : -1) * dip * 0.3 + 4}" r="5" fill="#fff"/>`).join("")}`
const stall = (x, dark) => `<path d="M${x} 96h84v46h-84z" fill="#cfcfcf"/><path d="M${x} 118h84v24h-84z" fill="#8a8a8a"/>${[0, 1, 2, 3, 4, 5].map(i => `<path d="M${x - 5 + i * 15.6} 82h15.7v20q-8 8-15.7 0z" fill="${i % 2 ? "#f4f4f4" : dark}"/>`).join("")}${[0, 1, 2, 3, 4].map(i => `<circle cx="${x + 11 + i * 15}" cy="114" r="6" fill="${i % 2 ? "#4b4b4b" : "#767676"}"/>`).join("")}`
const row = `${house(8, 52, 62, "#8b8b8b", "#5a5a5a")}${house(70, 46, 84, "#a3a3a3", "#666")}${house(196, 48, 74, "#939393", "#555")}${house(252, 44, 56, "#adadad", "#6a6a6a")}`
const SCENES = {
  street: () => sky("#e3e3e3", "#d2d2d2") + row + ground(142, "#7d7d7d") + `<path d="M0 161h300" stroke="#e9e9e9" stroke-width="3" stroke-dasharray="22 16"/>`,
  home: () => sky("#e6e6e6", "#d6d6d6") + HILLS + tree(42, 104, 22) + house(96, 104, 70, "#b5b5b5", "#5c5c5c") + tree(258, 96, 26, "#7b7b7b") + ground(142, "#8f8f8f"),
  building: () => sky("#e3e3e3", "#d2d2d2") + house(6, 48, 58, "#a3a3a3", "#6d6d6d") + `<path d="M84 142V34h122v108z" fill="#8a8a8a"/>${Array.from({ length: 16 }, (_, i) => `<path d="M${97 + i % 4 * 27} ${46 + Math.floor(i / 4) * 23}h16v13H${97 + i % 4 * 27}z" fill="#e6e6e6"/>`).join("")}` + house(240, 52, 66, "#9b9b9b", "#5f5f5f") + ground(142, "#7d7d7d"),
  gap: () => sky("#e3e3e3", "#d2d2d2") + house(8, 62, 78, "#8b8b8b", "#5a5a5a") + house(232, 62, 70, "#a3a3a3", "#666") + ground(142, "#8d8d8d") + `<path d="M84 142l14-9 18 5 20-10 26 8 22-7 30 13z" fill="#6a6a6a"/><path d="M78 142v-26M222 142v-26M78 122h144" stroke="#4a4a4a" stroke-width="4" stroke-dasharray="12 7"/>`,
  park: () => sky("#e6e6e6", "#d6d6d6") + HILLS + ground(134, "#9a9a9a") + tree(36, 92, 30) + tree(98, 104, 20, "#808080") + tree(228, 98, 24, "#7a7a7a") + tree(274, 88, 32) + `<path d="M126 128h64v5h-64zm6 5h4v12h-4zm48 0h4v12h-4zM126 114h64v5h-64z" fill="#4f4f4f"/>`,
  door: () => ground(0, "#9c9c9c") + `<path d="M0 22h300M0 50h300M0 78h300M0 106h300M0 134h300" stroke="#8a8a8a" stroke-width="3"/><path d="M104 162V44q46-34 92 0v118z" fill="#dedede"/><path d="M114 162V52q36-26 72 0v110z" fill="#5b5b5b"/><path d="M124 92V60q26-16 52 0v32z" fill="#e9e9e9"/><path d="M28 48h50v56H28zM222 48h50v56h-50z" fill="#ededed"/><path d="M53 48v56M28 76h50M247 48v56M222 76h50" stroke="#6b6b6b" stroke-width="4"/>` + ground(162, "#6f6f6f"),
  bridge: () => sky("#e6e6e6", "#d3d3d3") + HILLS + house(4, 34, 40, "#949494", "#5e5e5e", "#e8e8e8", 112) + house(258, 36, 46, "#a0a0a0", "#666", "#e8e8e8", 112) + bridge(110) + waves(148, "#b9b9b9", "#efefef"),
  barrier: () => SCENES.street() + `<path d="M22 118h256v18H22z" fill="#f1f1f1"/><path d="${Array.from({ length: 8 }, (_, i) => `M${28 + i * 32} 136l12-18h14l-12 18z`).join("")}" fill="#3a3a3a"/><path d="M40 136v26M260 136v26" stroke="#3a3a3a" stroke-width="6"/>`,
  flood: () => sky("#c9c9c9", "#a9a9a9") + house(10, 48, 66, "#7e7e7e", "#4c4c4c") + house(246, 46, 74, "#8a8a8a", "#525252") + bridge(104) + waves(116, "#8f8f8f", "#dcdcdc"),
  festival: () => sky("#4a4a4a", "#2f2f2f") + tree(34, 86, 34, "#3a3a3a") + tree(268, 84, 36, "#363636") + `<path d="M92 142V72q58-34 116 0v70z" fill="#d9d9d9"/><path d="M104 142V80q46-24 92 0v62z" fill="#8f8f8f"/>` + lamps(26, 34) + ground(142, "#6b6b6b"),
  market: () => sky("#e6e6e6", "#d6d6d6") + tree(150, 78, 28, "#8b8b8b") + stall(18, "#585858") + stall(198, "#6a6a6a") + ground(142, "#a4a4a4"),
  night: () => sky("#3f3f3f", "#2a2a2a") + `<circle cx="238" cy="36" r="17" fill="#f2f2f2"/><path d="M40 28h2v2h-2zM92 18h2v2h-2zM150 34h2v2h-2zM186 14h2v2h-2zM118 52h2v2h-2z" fill="#fff"/>` + house(8, 52, 62, "#5a5a5a", "#333", "#3c3c3c") + house(74, 58, 88, "#666", "#3a3a3a", "#f3f3f3") + house(196, 48, 70, "#5c5c5c", "#343434", "#3c3c3c") + house(250, 46, 56, "#686868", "#3b3b3b", "#3c3c3c") + ground(142, "#3a3a3a"),
}
// A picture for the newspaper, as SVG text: up to two people in front of a scene.
export function picture(scene, seed, people) {
  const wide = people.length > 1 ? 104 : 122, coats = [0x565656, 0x8a8a8a], left = people.length > 1 ? [44, 152] : [89]
  return `<svg viewBox="0 0 300 180" preserveAspectRatio="xMidYMax slice" aria-hidden="true">${SCENES[scene]()}${people.map(({ number, age }, i) => portrait(seed, number, age, coats[i]).replace("<svg ", `<svg x="${left[i]}" y="${182 - wide}" width="${wide}" height="${wide}" `)).join("")}</svg>`
}
