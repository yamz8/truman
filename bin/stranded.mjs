// Prints the number of a grown-up who sleeps at work because every bridge is closed, for the README's picture.
import { readFile } from "node:fs/promises"
import { City, load, P } from "../web/city.js"
import { Words } from "../web/words.js"

const city = new City(await load(await readFile(new URL("../web/city.wasm", import.meta.url))), "tiny-city", 2000), words = new Words(city)
city.run(10500)
for (const bridge of words.bridges.keys()) if (words.bridges[bridge]) city.setOpen(bridge, false)
city.run(4500)
const p = city.people
for (let i = 0; i < city.count; i++) if (words.asleep(i) && words.cutOff(i) && p[i * P.size + P.place] === p[i * P.size + P.work] && words.household(i).length > 1) { console.log(i); break }
