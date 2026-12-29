# Truman

A little town in a browser tab where everybody has a life of their own.

**[Visit the town](https://truman.yamz8.com)**

![The town at the morning rush hour, with thousands of people on their way to work and school](pictures/morning.webp)

Every dot is a person. They have a home, a family, a friend, and a job or a school, and they decide for themselves what to do next: eat when they're hungry, shop when the cupboard is empty, go to the park, visit each other, and sleep. Nothing is scripted. The rush hour is there because thousands of people want to be somewhere at nine.

The first visit opens on Tuesday at 07:30, after the town has lived through Monday. Click **Meet someone** to find a walker with a diary when possible. Use the star beside their name to find them again under **Town book → Saved**. **Go** and **Random** start a fresh town on Monday at 06:30.

![A child at school, with a panel that shows who they are and how they're doing](pictures/person.webp)

At night the lamps come on, and most of the town goes home.

![The town at night, with lit windows and streets](pictures/night.webp)

## Let the camera wander

Press **Cinema** or **V**. The camera visits the bridges, follows people on foot and looks in on markets and festivals. Select a person or building first to start there. Move the pointer or tap the screen to bring the controls back. **Right arrow** moves to another scene. **Escape** returns to your map.

![Echo Bridge at night, with lamplight on the water and smoke over a house](pictures/cinema.webp)

The town keeps its speed, including pause. With reduced motion enabled, each shot stays in place until you choose the next one.

## Read all about it

The diary records who somebody met, where they went and the night they couldn't get home. The first paper arrives on Tuesday at 06:00. Click any name in a story to read their diary. **Archive** searches all published editions by name, place or phrase. A paper keeps the words and portraits it had when it went to print.

![The town's newspaper, with a story about two people who became friends at a festival](pictures/newspaper.webp)

There is a festival now and then, a market most weeks, and sometimes the river rises over the bridges. You can call for each of them yourself. Press the event below the clock to find its park, or open **Town book → Today** for the schedule and optional sound effects.

![A festival in a park at night, with strings of lights and hundreds of guests](pictures/festival.webp)

## Change it and see who it touches

Close a bridge, lay a road, clear a building, or build a home, a workplace, a shop, a café, a school or a park. Then watch what people do about it. Close every bridge in the evening, and whoever is on the wrong side has dinner in a café, stays with a friend or sleeps at the office, until there is a way home again.

![The town at night, with a panel about somebody who is asleep at work because the way home is cut](pictures/cut-off.webp)

If you've changed somebody's home, routine or way home, the tools offer a resident to follow. Try closing the last bridge, then press **Tomorrow’s paper**. The game advances to the next issue and pauses. The editor may choose somebody else's story. **Undo** takes the whole town back to the moment before your last change, including that person's diary and the newspaper archive.

For a ready-made example, load [Orla and the bridges](examples/Orla-and-the-bridges.txt) through **Town book → Saved → Open replay**. The paper reports what happened to Chloé. Check where Orla spent the same night. Undo the closure and see whether she makes it home this time.

## What if the bridge had stayed open?

Open Orla’s replay and press **What if?** or **Q**, then **To morning**. Both towns start on Monday at 17:30, just before the last bridge closes. In one, Orla spends the night at work. In the other, she gets home.

![Orla asleep at Khan Garment Works with Salmon Bridge closed and at home with the bridge open](pictures/futures.webp)

Try it after any change you can undo. The two maps show the same day with and without that change. If you have yet to make one, the game tries closing a crossing. Choose **Follow** to watch one person in both towns, or **Next person** to look for another story. Arrival times are estimates. The diary lines come from events the person remembers.

Each download button saves that side as a replay. **Back to town** brings you back to the moment you left, with your edits and Undo history intact.

## Watch a life unfold

Seasons last 14 days. Each person has a birthday once every 56 days. They can finish school, take a first job at 18, change jobs for a shorter commute and retire at 66. Families can move together from the second week onward. Several households may share a building, each with its own cupboard. People can keep an older friend alongside a new one. The population stays fixed and birthdays stop at 110.

Zoom in to see the yellow shuttles on long streets from 06:00 to 22:00. Walkers near a stop can catch a ride to the next crossing. People earn wages or receive an allowance, spend coins at shops, cafés and markets and cut back on treats when money is tight. You can check a resident's purse and a business's sales in their panels.

Trees blossom in spring and turn gold in autumn. Snow settles on roofs and trees during a winter storm, then melts over the next eighteen hours. Rain and snow are visual effects, and river floods follow their own schedule.

## Every word is a town

**Copy link** records the code, population, exact time, speed, changes and selection. **Town book → Share** or **Share** in the newspaper gives you a compact link and a separate PNG postcard. Links include the whole history, so they grow with each edit. To share beyond your own computer, use a copy of Truman hosted at an address the other person can reach.

**Town book → Saved** keeps named moments and bookmarks in this browser on this site. Export a text replay before clearing browser data or moving to another device. **Open replay** reads that file. Bookmarks, camera position and sound settings are personal and stay out of replays.

The latest named save can reopen quickly in the same tab. If you reload the page, open an older save or run out of room for a copy, the town plays through its history again.

The current rules use version 1. Opening an older unversioned link applies today's simulation rules, so some lives may unfold differently. A long replay shows its progress and keeps every edit at its original tick. A town supports 10,000 changes. Export a replay for histories too long for your messaging app.

If an edit fails, you can save the original replay and continue from the last valid state. When recent edits are missing from Undo, **Replay with Undo** plays through the changes that worked to restore that history.

| Key | Action |
| --- | --- |
| Space | Pause or go on |
| 1, 2, 3 | Normal, 4 times or 16 times the speed |
| M | Meet someone |
| V | Enter or leave Cinema |
| Q | Compare two versions of the town or return to yours |
| N | Open or close the newspaper |
| T | Advance to the next paper and pause |
| B | Open the town book |
| +, -, arrows | Zoom and move the map, as with the mouse wheel and dragging |
| 0 | See the whole town |
| Escape | Put the tool away, or close the panel |
| C, X | Close or open a street, clear a building |
| R | Lay a road by dragging from a street |
| H, W, S, F, O, P | Build a home, workplace, shop, café, school or park |
| E, K, L | Call for a festival or a market in a park, or let the river rise |
| Enter | Use the tool in the middle of the map |
| Ctrl+Z | Undo the last change |

## Run it

The [Omarchy desktop app](app/README.md) runs the same simulation across several towns with up to a million residents.

Use [Blood 0.0.26](https://github.com/anomalyco/blood/releases/tag/v0.0.26), a C compiler, `wasm-ld` from LLVM's `lld`, Python 3 to serve the files and Node.js 24 or newer for the checks. Playing needs a browser with WebGL2 and WebAssembly.

```sh
bin/build    # compiles the city
bin/serve    # then open http://127.0.0.1:8361
bin/pack     # packs it into dist/, to put on any website
```

## How it works

Blood compiles the simulation to WebAssembly. Plain JavaScript draws it with WebGL2 and a canvas overlay. The static site runs locally in your browser with no third-party requests.

The simulation uses only whole numbers and a random number generator of its own, which is why the same code gives the same town everywhere. Every person looks up their way at each crossing, and crowded streets slow them down.

## Verify a change

```sh
blood check && blood lint && blood test
bin/build && node bin/check.mjs
# With the desktop build dependencies and DISPLAY set
app/bin/test
# With bin/serve running in another terminal
node bin/drive.mjs bin/browser-check.mjs http://127.0.0.1:8361/
# Also replay the two-market evening at 50,000 residents
TRUMAN_LARGE=1 LIMIT=240 node bin/drive.mjs bin/browser-check.mjs http://127.0.0.1:8361/
```

The browser check uses a fresh, hidden Chrome profile. Set `CHROME_BIN` if Chrome has another name. On a machine without a GPU, use `TRUMAN_SWIFTSHADER=1 LIMIT=240`. The GitHub Actions workflow checks correctness and prints timing measurements. The local Node check also enforces the 2 ms rush-hour budget for 10,000 people.

[AGENTS.md](AGENTS.md) maps the source files. [PLAYTEST.md](PLAYTEST.md) describes how to test the first minute with new players.

## License

[MIT](LICENSE)
