# Tiny City

A town in a browser tab whose people live their own days. Blood simulates it, plain JavaScript draws it. Load the `blood` skill before editing a `.blood` file.

## Who owns what

- `city.blood` (`tinycity`): the town, the people and one tick of time. No input or output.
- `web.blood` (`tinycity.web`): the only functions the page may call, all named `tc_*`.
- `web/city.js`: loads the module and owns its arrays. The only JavaScript that knows how they are laid out.
- `web/draw.js`: draws a city. Reads the arrays and never writes them.
- `web/main.js`: the clock, the controls and the link.

## Rules

- **The same code gives the same city, always.** The simulation uses whole numbers only: no floats, no clock, no `Math.random`. Random numbers come from a person's own `rng` or a stream of the seed, so adding a person never changes another.
- **Speed must not change what happens.** Running 16 ticks at once ends exactly like 16 frames of one tick.
- Blood has no global variables. The page owns the arrays and lends them to every call; anything that lasts goes in a struct in one of them.
- Fields of a shared struct are all 32 bits. Changing one means changing `B` or `P` in `web/city.js`; the page refuses to start when the sizes differ.
- Positions are 256 units to a tile. A tick is 6 seconds of city time; a day is 14,400 ticks.
- People stay on the streets, and are at a door when they arrive.
- With 10,000 people the city and its drawing together stay under 4 ms a frame at 1x.

## Before saying it's done

`blood check`, `blood lint` and `blood test`, then `bin/build`, `node bin/check.mjs`, and look at the page by day and by night. Prove a new test by breaking the code it covers and seeing it fail.
