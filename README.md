# Truman

A little town in a browser tab where everybody has a life of their own.

![The town at the morning rush hour, with thousands of people on their way to work and school](pictures/morning.webp)

Every dot is a person. They have a home, a family, a friend, and a job or a school, and they decide for themselves what to do next: eat when they're hungry, shop when the cupboard is empty, go to the park, visit each other, and sleep. Nothing is scripted. The rush hour is there because thousands of people want to be somewhere at nine.

Click anybody to get to know them.

![A child at school, with a panel that shows who they are and how they're doing](pictures/person.webp)

At night the lamps come on, and most of the town goes home.

![The town at night, with lit windows and streets](pictures/night.webp)

## Read all about it

Everybody remembers their life, and you can read it in their diary: who they met, where they went, and the night they couldn't get home. A newspaper comes out every morning at six. It only tells what really happened, and a click on a name in it opens that person's diary.

![The town's newspaper, with a story about two people who became friends at a festival](pictures/newspaper.webp)

There is a festival now and then, a market every week, and sometimes the river rises over the bridges. You can call for each of them yourself.

![A festival in a park at night, with strings of lights and hundreds of guests](pictures/festival.webp)

## Change it and see who it touches

Close a bridge, lay a road, clear a building, or build a home, a workplace, a shop, a café, a school or a park. Then watch what people do about it. Close every bridge in the evening, and whoever is on the wrong side has dinner in a café, stays with a friend or sleeps at the office, until there is a way home again.

![The town at night, with a panel about somebody who is asleep at work because the way home is cut](pictures/cut-off.webp)

Undo takes the whole town back to the moment before your last change, with everybody where they were.

## Every word is a town

Type any word as the city code and you get the town that belongs to it, with its own river, streets and people. The same word always gives the same town, on every computer, so a link is all it takes to show somebody yours. The link holds your changes and when you made them, too, and whoever opens it gets your town at the moment you copied it. Only a town that is very big or very old starts some days earlier, because living all of them again would take too long.

| Key | Action |
| --- | --- |
| Space | Pause or go on |
| 1, 2, 3 | Normal, 4 times or 16 times the speed |
| M | Meet someone |
| N | Open or close the newspaper |
| +, -, arrows | Zoom and move the map; the mouse wheel and dragging do too |
| 0 | See the whole town |
| Escape | Put the tool away, or close the panel |
| C, X | Close or open a street, clear a building |
| R | Lay a road: press on a street and drag |
| H, W, S, F, O, P | Build a home, workplace, shop, café, school or park |
| E, K, L | Call for a festival or a market in a park, or let the river rise |
| Enter | Use the tool in the middle of the map |
| Ctrl+Z | Undo the last change |

## Run it

You need [Blood](https://github.com/anomalyco/blood) and `wasm-ld`, which is in Arch's `lld` package.

```sh
bin/build    # compiles the city
bin/serve    # then open http://127.0.0.1:8361
bin/pack     # packs it into dist/, to put on any website
```

## How it works

The town is simulated in Blood, compiled to WebAssembly, and drawn by plain JavaScript with WebGL2. There are no libraries, and nothing is sent anywhere: it all runs in your browser.

The simulation uses only whole numbers and a random number generator of its own, which is why the same code gives the same town everywhere. Every person looks up their way at each crossing, and crowded streets slow them down.

`blood test` tests the town, and `node bin/check.mjs` tests the compiled program and prints how fast it is. [AGENTS.md](AGENTS.md) says which file does what, and the rules they keep.

## License

[MIT](LICENSE)
