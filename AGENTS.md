# Truman

A town in a browser tab whose people live their own days. Blood simulates it, plain JavaScript draws it. Load the `blood` skill before editing a `.blood` file.

## Files

- `types.blood`: the structs, arrays and constants everything shares. **The contract.**
- `random.blood`, `routes.blood`: random numbers, and the shortest way between every two crossings.
- `town.blood`: `generate` draws plans for a town until one is worth living in.
- `town_river.blood`, `town_streets.blood`, `town_lots.blood`: the river and its bridges, the streets, and what stands along them.
- `walk.blood`: `set_out` and `walk` move a person along the streets, and keep `load` and `inside` right.
- `people.blood`: `pass`, the town through one tick, `step`, everyone through it, and `checksum`.
- `people_homes.blood`: `populate`: households, their homes, and the places each person goes to.
- `people_needs.blood`: how needs fall with time and rise with what people do, and who is asleep.
- `life.blood` handles birthdays at midnight, first jobs, retirement and household moves at 11:00. A year is 56 days.
- `transit.blood` holds the shuttle timetable and boarding rules, wages, allowances and payments.
- `people_choices.blood`: what people do next, and why.
- `lots.blood`: `find_lot`, `build` and `clear`: changes to what stands along the streets.
- `roads.blood`: closing and opening streets, and new roads and bridges. A road that starts or ends in the middle of a street splits it: the first half keeps its number.
- `people_cut_off.blood`: what people do when closed streets cut their way home: where they stay, eat and wait, and how they get out when they're shut in.
- `people_changes.blood`: `welcome` and `farewell`, how people take a new building or the loss of one, and `pulse`, how the town is doing.
- `diary.blood`: `remember`, what people keep of their lives, and what they forget first.
- `events.blood`: festivals, markets and floods: when they come, how they go, and who goes to them.
- `web.blood`: the only functions the page may call, all named `tc_*`.
- `testing.blood`: a whole town in memory, for tests. Each file's tests sit beside it in `*_tests.blood`.
- `web/city.js`: loads the module and owns its arrays. The only JavaScript that knows how they are laid out.
- `web/replay.js` validates versioned links and advances to each change in order. `web/book.js` handles local saves, bookmarks, compact links and postcards. `web/living.js` draws the weather and buses, lists announced events, plays sound effects and finds a resident affected by an edit.
- `web/main.js`, `web/index.html`, `web/style.css`: the frame loop, the controls and the link. `web/camera.js` pans, zooms and follows.
- `web/cinema.js` moves a separate camera through live scenes. `web/futures.js` runs two temporary towns from the latest undo or a trial street edit. `web/compare.js` displays both, and `web/views.css` styles these views.
- `web/draw.js`, `web/shaders.js`, `web/town.js`, `web/fair.js`, `web/light.js`: the picture, in WebGL2. `fair.js` lays out what a festival or a market puts up, and where its guests stand. `SHUT_AT` in `draw.js` repeats when `events.blood` shuts a bridge; change them together. `town.js` lays out what stands still, each lot and street on its own, so a change lays out only what it touched; `light.js` is the time of day.
- `web/diary.js`: a person's memories, told as sentences. `web/news.js`: writes the town's newspaper, one each morning. `web/paper.js`: shows it: thrown beside the clock, folded in its plate, and open to read.
- `web/words.js`, `web/look.js`, `web/panel.js`, `web/ways.js`: names, faces, the sentences about what somebody does, the panel, and the way they will walk. The sentences repeat rules of `people_choices.blood` and `people_needs.blood`; change them together.
- `web/tools.js`, `web/changes.js`, `web/pulse.js`: the tools in the hand and what they would do, making a change and telling about it (and writing it in the link), and the numbers of how the town is doing.
- Only `web/city.js` touches the module. The rest reads its arrays and never writes them.
- `app/`: the Omarchy app, in C++ and Qt Quick, with its own `bin/build` and `bin/test`. `src/city.cpp` owns the arrays of one town and is the only file that runs it, `src/region.cpp` runs several on threads of their own and joins their rivers, `src/backend.cpp` paces them by the frame without ever waiting for them and measures them, and `src/townview.cpp` with `src/shaders/` draws it. `theme` and `translator` are the shared files of every Omarchy app: leave them as they are. Load the `omarchy-make-app` skill before changing it. Offscreen pictures of it need `DISPLAY` set.

## Rules

- **The same code gives the same city, always.** The simulation uses whole numbers only: no floats, no clock, no `Math.random`. Random numbers come from a person's own `rng` or a stream of the seed (`seed_stream`), so adding a person never changes another's start.
- **Speed must not change what happens.** Running 16 ticks at once ends exactly like 16 frames of one tick.
- A `priv` name still has to be unique among all files of the namespace.
- The town can change while it runs. Numbers never move: a cleared building stays in its place as `KIND_GONE`, new ones go at the end, and nobody may be left living in, working at, visiting or walking to a building that's gone. After a change to the streets the page calls `findRoutes`.
- The same changes at the same ticks give the same town, too. Links count on it: opening one lives the town again up to its `skip`, with every change at its own tick. `node bin/check.mjs` tests that.
- A household keeps its `family` number when it moves. Neighbors at the same address may have different cupboards. The page reads shuttle positions and event conflicts from Blood.
- Version 1 includes all changes up to the requested tick. Compact links and exported replays go through the same reader. Keep the original replay available if a change fails. Update the version when changing replay semantics.
- An edit at exactly 06:00 belongs to the following edition. All previous editions remain searchable. `News.run` also observes the first tick at 11:00 from the second week so that names keep track of moves.
- Undo is a copy of the town and its names from before the change (`save` and `restore` in `city.js`, `words.js` and `ways.js`), so it goes back in time. Whatever new thing a town or its names keep has to be in those copies.
- The latest named save can reuse the same copies many times in one tab. Restore mutable data without changing the copies. Replay from the link if any undo is missing or the simulation arrays, including undo, would exceed 64 MiB.
- During a comparison the original town stays still. Advance both copies equally with `News.run`, look for changed plans at fixed simulation times and free both copies on exit. Cinema keeps the original town running at the player's chosen speed and uses a separate camera.
- A name once given never changes. Streets are named by their tiles and not by their number, since a road can split one, and what a change adds gets its name after all the others.
- **Diaries and the newspaper only tell what really happened.** Each `Memory` is written where the thing happens, never made up later, and each sentence is told from memories, events, changes and the arrays. When something can't be told truly from those, it isn't told.
- A memory is written with `remember`, which finds the slot. Memories never change what people do, so a town with or without them has the same checksum.
- `pass_events` runs every tick, before the people. It is the only thing that writes `wet`, and says when the routes have to be built again. `is_open` asks whether a street can be used: `open` belongs to the player and `wet` to the river, and neither touches the other.
- Events come from the seed and the tick, and from `call_event`. An event in a building that is gone is over.
- The newspaper of a day is written at exactly 06:00 (`tick % 14400 === 3600`), from the town as it is at that tick, whatever the speed: a run that goes past it stops there first. `News.run` does that, so the page never calls `city.run` itself. It stops at every full hour too, to see which bridges are under water, as nothing in the town keeps that. A paper once written never changes.
- Blood has no global variables. The page owns the arrays and lends them to every call; anything that lasts goes in a struct in one of them.
- Streets are straight, level or upright, a whole number of tiles long, and run from their west or north end. People stay on them, and are at a door when they arrive.
- With 10,000 people a tick stays under 2 ms (`bin/check.mjs` fails above that), and drawing under 6 ms.
- Comments say why, in full sentences. No dead code and no settings nobody uses.

## Before saying it's done

`blood check`, `blood lint` and `blood test`, then `bin/build` and `node bin/check.mjs`. Prove a new test by breaking the code it covers and seeing it fail. For anything you can see, look at it by day and by night, without opening a window:

```sh
omarchy agent look page "http://127.0.0.1:PORT/#code=truman&people=1000&skip=4900" --size 1400x900 --after 1500 --out /path/shot.png
```

To press, drag, touch and type, write a small scenario and run it with `node bin/drive.mjs scenario.mjs`: it is a hidden Chrome too.

Run `node bin/drive.mjs bin/browser-check.mjs http://127.0.0.1:PORT/` for the interactive regression tests. The normal link accepts `v=1`, `tab=diary` with `person`, and `edition` for a particular paper. A compact link starts with `#t1/`.

Serve `web/` yourself with `python3 -m http.server PORT --bind 127.0.0.1` on a port of your own, and stop it when you finish. The link takes `code`, `people`, `speed`, `skip`, `person`, `building`, `changes` and `stats=1`, which shows frame times. `changes=c3l_1a4.h6xm_a.xg3.r4i3-4ia.e1-2f` closes, builds, clears, lays a road and calls for a festival, in that order: a letter and numbers in base 36, with how many ticks later than the one before after the `_`, as `changes.js` explains. `skip` is the tick to start at: 4900 is 8:10 on Monday, 12600 is 21:00, 18900 is the Tuesday rush hour.
