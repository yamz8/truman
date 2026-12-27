// Drives a hidden Chrome with real mouse, touch and key events, and prints whatever the page logs or throws.
// node bin/drive.mjs scenario.mjs, where the scenario is a file that exports `default async page => {}`.
// It gives up after LIMIT seconds. Run one at a time: each is a whole browser.
import { spawn } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { StringDecoder } from "node:string_decoder"
import { pathToFileURL } from "node:url"
const sleep = ms => new Promise(r => setTimeout(r, ms))
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "truman-chrome-"))
// Hosted runners have no GPU. Keep the desktop's normal renderer for local checks.
const graphics = process.env.TRUMAN_SWIFTSHADER === "1" ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] : ["--use-angle=gl-egl"]
const child = spawn(process.env.CHROME_BIN || "google-chrome-stable", ["--headless=new", "--remote-debugging-pipe", `--user-data-dir=${profile}`, ...graphics, "--no-first-run", "--no-default-browser-check", "--hide-scrollbars", "--mute-audio", "--window-size=1400,900", "about:blank"], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] })
const out = child.stdio[4], dec = new StringDecoder("utf8"), wait = new Map(), on = []
let id = 0, buf = "", session
out.on("data", d => { buf += dec.write(d); let e; while ((e = buf.indexOf("\0")) >= 0) { const m = JSON.parse(buf.slice(0, e)); buf = buf.slice(e + 1); if (m.id) { const w = wait.get(m.id); wait.delete(m.id); m.error ? w[1](new Error(m.error.message)) : w[0](m.result) } else on.forEach(f => f(m)) } })
const raw = (method, params = {}, sessionId) => new Promise((a, b) => { wait.set(++id, [a, b]); child.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + "\0") })
const send = (m, p) => raw(m, p, session)
on.push(m => {
  if (m.method === "Runtime.exceptionThrown") {
    console.log("EXCEPTION", m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text)
    code = 1
  }
  if (m.method === "Runtime.consoleAPICalled") console.log("console." + m.params.type, ...m.params.args.map(a => a.value ?? a.description))
  if (m.method === "Log.entryAdded") console.log("log", m.params.entry.text, m.params.entry.url ?? "")
})
const KEYS = { Space: [" ", 32, " "], Enter: ["Enter", 13, "\r"], Escape: ["Escape", 27], Tab: ["Tab", 9], ArrowLeft: ["ArrowLeft", 37], ArrowUp: ["ArrowUp", 38], ArrowRight: ["ArrowRight", 39], ArrowDown: ["ArrowDown", 40] }
const page = {
  send, sleep,
  async size(width, height, mobile = false, dpr = 1) { await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: dpr, mobile }); await send("Emulation.setTouchEmulationEnabled", { enabled: mobile, maxTouchPoints: 5 }) },
  async open(url, after = 1800) { await send("Page.navigate", { url: "about:blank" }); await sleep(100); await send("Page.navigate", { url }); await sleep(1200); await this.wake(); await sleep(after) },
  wake: () => Promise.all([send("Page.bringToFront"), send("Emulation.setFocusEmulationEnabled", { enabled: true })]),
  async eval(expression) { const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value },
  async shot(file, clip) { await this.wake(); const { data } = await send("Page.captureScreenshot", { format: "png", ...(clip ? { clip: { ...clip, scale: 1 } } : {}) }); fs.writeFileSync(file, Buffer.from(data, "base64")); console.log("shot", file) },
  mouse: (type, x, y, more = {}) => send("Input.dispatchMouseEvent", { type, x, y, button: "none", ...more }),
  async move(x, y) { await this.mouse("mouseMoved", x, y); await sleep(60) },
  async click(x, y, clickCount = 1) { await this.mouse("mouseMoved", x, y); for (let n = 1; n <= clickCount; n++) { await this.mouse("mousePressed", x, y, { button: "left", buttons: 1, clickCount: n }); await sleep(30); await this.mouse("mouseReleased", x, y, { button: "left", clickCount: n }); await sleep(50) } },
  async drag(x0, y0, x1, y1, steps = 12) { await this.mouse("mouseMoved", x0, y0); await this.mouse("mousePressed", x0, y0, { button: "left", buttons: 1, clickCount: 1 }); for (let i = 1; i <= steps; i++) { await this.mouse("mouseMoved", x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps, { button: "left", buttons: 1 }); await sleep(16) } await this.mouse("mouseReleased", x1, y1, { button: "left", clickCount: 1 }); await sleep(60) },
  async wheel(x, y, deltaY, modifiers = 0) { await this.mouse("mouseWheel", x, y, { deltaX: 0, deltaY, modifiers }); await sleep(30) },
  touch: (type, points) => send("Input.dispatchTouchEvent", { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) }),
  async tap(x, y) { await this.touch("touchStart", [[x, y]]); await sleep(40); await this.touch("touchEnd", []); await sleep(60) },
  async key(name) { const k = KEYS[name] ?? [name, name.toUpperCase().charCodeAt(0), name], e = { key: k[0], code: KEYS[name] ? name : /\d/.test(name) ? "Digit" + name : "Key" + name.toUpperCase(), windowsVirtualKeyCode: k[1], text: k[2] }; await send("Input.dispatchKeyEvent", { type: k[2] ? "keyDown" : "rawKeyDown", ...e }); await sleep(40); await send("Input.dispatchKeyEvent", { type: "keyUp", ...e, text: undefined }); await sleep(60) },
}
let code = 0
const timer = setTimeout(() => { console.log("timed out"); child.kill("SIGKILL"); process.exit(3) }, Number(process.env.LIMIT ?? 110) * 1000)
try {
  await raw("Browser.getVersion")
  const { targetInfos } = await raw("Target.getTargets")
  session = (await raw("Target.attachToTarget", { targetId: targetInfos.find(t => t.type === "page").targetId, flatten: true })).sessionId
  await Promise.all(["Page", "Runtime", "Log"].map(d => send(d + ".enable")))
  await page.size(1400, 900)
  await (await import(pathToFileURL(path.resolve(process.argv[2])))).default(page, process.argv.slice(3))
} catch (e) { console.log("FAILED", e.stack); code = 1 }
clearTimeout(timer)
const gone = new Promise(r => child.once("exit", r)); child.kill("SIGKILL"); await gone; await sleep(200)
fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 })
process.exit(code)
