# Tiny City

A little town in a browser tab. Every dot is a person with a home, a family, a friend and a day of their own: they work or go to school, shop, eat, play, visit each other and sleep. Click one to get to know them.

```sh
bin/build    # compiles the city (needs Blood and wasm-ld, from Arch's lld package)
bin/serve    # then open http://127.0.0.1:8361
```

Type any word as the city code to get another town. The same code always gives the same one, and the page's link carries it.

| Key | Action |
| --- | --- |
| Space | Pause or go on |
| 1, 2, 3 | Normal, 4 times or 16 times the speed |
| M | Meet someone |
| +, -, arrows | Zoom and move the map; the mouse wheel and dragging do too |
| 0 | See the whole town |
| Escape | Close the panel |

`blood test` tests the city, and `node bin/check.mjs` tests the built program and prints its speed.
