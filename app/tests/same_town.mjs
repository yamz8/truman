// Lives the same days in the website's WebAssembly and in the app's own machine code.
import { execFileSync } from "node:child_process"
import { existsSync } from "node:fs"
import { readFile } from "node:fs/promises"
import { City, load } from "../../web/city.js"

const wasm = new URL("../../web/city.wasm", import.meta.url)
if (!existsSync(wasm)) throw new Error("There is no web/city.wasm to compare with. Run bin/build in the root of the repository first.")
const e = await load(await readFile(wasm))
for (const [code, people, ticks] of [["truman", 1000, 36000], ["tiny-city", 1000, 36000], ["truman", 10000, 6000]]) {
  const city = new City(e, code, people)
  city.run(ticks)
  const web = city.checksum.toString(16), app = execFileSync(process.argv[2], [code, people, ticks].map(String), { encoding: "utf8" }).trim()
  if (web !== app) throw new Error(`After ${ticks} ticks ${code} with ${people} people is ${web} on the website and ${app} in the app. If the Blood files changed, run bin/build in the root first.`)
  console.log(`${code}, ${people} people, ${ticks} ticks: ${web} in both`)
  city.free()
}
