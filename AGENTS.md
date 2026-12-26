# Tiny City

A town in a browser tab whose people live their own days. Blood simulates it, plain JavaScript draws it. Load the `blood` skill before editing a `.blood` file.

## Files

- `types.blood`: the structs, arrays and constants everything shares. **The contract.**
- `random.blood`, `routes.blood`: random numbers, and the shortest way between every two crossings.
- `town.blood`: `generate` draws plans for a town until one is worth living in.
- `town_river.blood`, `town_streets.blood`, `town_lots.blood`: the river and its bridges, the streets, and what stands along them.
- `walk.blood`: `set_out` and `walk` move a person along the streets, and keep `load` and `inside` right.
- `people.blood`: `step` and `checksum`: everyone through one tick.
- `people_homes.blood`: `populate`: households, their homes, and the places each person goes to.
- `people_needs.blood`: how needs fall with time and rise with what people do, and who is asleep.
- `people_choices.blood`: what people do next, and why.
- `web.blood`: the only functions the page may call, all named `tc_*`.
- `testing.blood`: a whole town in memory, for tests. Each file's tests sit beside it in `*_tests.blood`.
- `web/city.js`: loads the module and owns its arrays. The only JavaScript that knows how they are laid out.
- `web/draw.js`, `web/main.js`, `web/index.html`, `web/style.css`: the picture and the controls. They read the arrays and never write them.

## Rules

- **The same code gives the same city, always.** The simulation uses whole numbers only: no floats, no clock, no `Math.random`. Random numbers come from a person's own `rng` or a stream of the seed (`seed_stream`), so adding a person never changes another's start.
- **Speed must not change what happens.** Running 16 ticks at once ends exactly like 16 frames of one tick.
- A `priv` name still has to be unique among all files of the namespace.
- Blood has no global variables. The page owns the arrays and lends them to every call; anything that lasts goes in a struct in one of them.
- Streets are straight, level or upright, a whole number of tiles long, and run from their west or north end. People stay on them, and are at a door when they arrive.
- With 10,000 people a tick stays under 2 ms (`bin/check.mjs` fails above that), and drawing under 6 ms.
- Comments say why, in full sentences. No dead code and no settings nobody uses.

## Before saying it's done

`blood check`, `blood lint` and `blood test`, then `bin/build` and `node bin/check.mjs`. Prove a new test by breaking the code it covers and seeing it fail. For anything you can see, look at it by day and by night, without opening a window:

```sh
omarchy agent look page "http://127.0.0.1:PORT/#code=tiny-city&people=1000&skip=4900" --size 1400x900 --after 1500 --out /path/shot.png
```

Serve `web/` yourself with `python3 -m http.server PORT --bind 127.0.0.1` on a port of your own, and stop it when you finish. `skip` is the tick to start at: 4900 is 8:10 in the morning, 12600 is 21:00.
