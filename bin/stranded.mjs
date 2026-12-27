// Prints the link to a grown-up who sleeps at work because every bridge is closed, for the README's picture.
import { readFile } from "node:fs/promises"
import { pack } from "../web/changes.js"
import { City, load, P } from "../web/city.js"
import { Words } from "../web/words.js"

const city = new City(await load(await readFile(new URL("../web/city.wasm", import.meta.url))), "truman", 2000), words = new Words(city)
city.run(10500)
const bridges = [...words.bridges.keys()].filter(n => words.bridges[n])
for (const bridge of bridges) city.setOpen(bridge, false)
city.run(4500)
const p = city.people, changes = pack({ changes: bridges.map(n => ["close", n]), times: bridges.map(() => 10500) })
for (let i = 0; i < city.count; i++) if (words.asleep(i) && words.cutOff(i) && p[i * P.size + P.place] === p[i * P.size + P.work] && words.household(i).length > 1) { console.log(`code=truman&people=2000&changes=${changes}&skip=15000&person=${i}`); break }
