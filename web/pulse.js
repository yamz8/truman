// How the town is doing, in five numbers, each with what the last change did to it at once.
const READ = [
  { name: "Way to work", about: "The average way to work or school, on foot", read: p => p.commute, unit: " min", good: -1 },
  { name: "Cut off", about: "People who have no way home", read: p => p.cutOff, unit: "", good: -1 },
  { name: "Stuck", about: "People who stand at a crossing with no way on", read: p => p.waiting, unit: "", good: -1 },
  { name: "No work", about: "Grown-ups without work", read: p => p.jobless, unit: "", good: -1 },
  { name: "Joy", about: "How cheerful people are, on average", read: p => Math.round(p.joy / 10), unit: "%", good: 1 },
]

export class Pulse {
  constructor(root) {
    this.rows = READ.map(({ name, about }) => {
      const row = document.createElement("div"), [label, value, change] = ["dt", "dd", "dd"].map(tag => document.createElement(tag))
      label.textContent = name
      row.title = about
      row.append(label, value, change)
      root.append(row)
      return { value, change }
    })
  }
  // `effect` is how it was just before the last change and just after it, or null when that is long ago.
  // What comes later is the time of day as much as the change, so the small numbers don't tell it.
  show(now, effect) {
    READ.forEach(({ read, unit, good }, i) => {
      const { value, change } = this.rows[i], n = read(now), by = effect ? read(effect.after) - read(effect.before) : 0
      const text = `${n.toLocaleString("en")}${unit}`, changed = by ? `${by > 0 ? "+" : "−"}${Math.abs(by).toLocaleString("en")}` : ""
      if (value.textContent !== text) value.textContent = text
      if (change.textContent !== changed) change.textContent = changed
      change.className = by * good > 0 ? "better" : "worse"
    })
  }
}
