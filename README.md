# Tiny City

A little town in a browser tab. Every dot is a person with a home, a job and hours of their own.

```sh
bin/build    # compiles the city (needs Blood and wasm-ld, from Arch's lld package)
bin/serve    # then open http://127.0.0.1:8361
```

Type any word as the city code to get another town. The same code always gives the same one, and the page's link carries it.

| Key | Action |
| --- | --- |
| Space | Pause or go on |
| 1, 2, 3 | Normal, 4 times or 16 times the speed |

`blood test` tests the city, and `node bin/check.mjs` tests the built program and prints its speed.
