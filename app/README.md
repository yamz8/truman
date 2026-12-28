# Truman for Omarchy

The town of [truman.yamz8.com](https://truman.yamz8.com) as a desktop app: 50,000 people living their own days in your theme's colors, with what that costs on screen.

The same Blood files run the website, there as WebAssembly and here as machine code. `tests/same_town.mjs` checks that both give the same town.

| Key | Action |
| --- | --- |
| Space | Pause or go on |
| +, − | Look closer or from farther away |
| 0 | See the whole town |
| ? | Show or hide the shortcuts |
| Q | Quit |

Drag to move around and scroll to look closer.

## Build

It needs Blood, CMake, Qt 6 with its shader tools, and for the tests Node.js and the website's `web/city.wasm`, which `bin/build` in the root makes.

```sh
app/bin/build && app/build/truman
app/bin/test
```

It draws with Qt's private graphics interface, so it has to be built again for each new version of Qt.
