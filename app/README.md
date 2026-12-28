# Truman for Omarchy

The town of [truman.yamz8.com](https://truman.yamz8.com) as a desktop app: from a thousand to a million people living their own days in your theme's colors, with what that costs on screen.

A town is full with 50,000 people, so more of them get more towns, side by side along their rivers. The towns run on every thread of the processor, apart from the window: a computer that can't keep up lives slower, says so, and still draws every frame.

The same Blood files run the website, there as WebAssembly and here as machine code. `tests/same_town.mjs` checks that both give the same town.

| Key | Action |
| --- | --- |
| Space | Pause or go on |
| ↑, ↓ | More or fewer people |
| 1, 2, 3 | 1, 4 or 16 times the speed |
| +, − | Look closer or from farther away |
| 0 | See everything |
| ? | Show or hide the shortcuts |
| Q | Quit |

Drag to move around and scroll to look closer.

## Build

From the repository root, build with [Blood](../README.md#run-it), a C++20 compiler, CMake and Qt 6 with its shader tools.

```sh
app/bin/build && app/build/truman
```

The tests use Node.js to compare the desktop simulation with the website. Build the WebAssembly module first and run the tests with `DISPLAY` set.

```sh
bin/build
app/bin/test
```

It draws with Qt's private graphics interface, so it has to be built again for each new version of Qt.
