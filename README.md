<!--
SPDX-FileCopyrightText: 2026 Maik-0000FF
SPDX-License-Identifier: MIT
-->

# camera-pointer | Point at the screen with an ordinary webcam

<p align="center"><img height="128" src="docs/assets/logo.svg" alt="camera-pointer"></p>

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![CI](https://github.com/Maik-0000FF/camera-pointer/actions/workflows/ci.yml/badge.svg)](https://github.com/Maik-0000FF/camera-pointer/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/Maik-0000FF/camera-pointer)](https://github.com/Maik-0000FF/camera-pointer/releases/latest)
![status: early development](https://img.shields.io/badge/status-early%20development-yellow)
![Runs in the browser](https://img.shields.io/badge/runs%20in-the%20browser-4ade80)
![Dependencies: none](https://img.shields.io/badge/dependencies-none-555)
![TypeScript types included](https://img.shields.io/badge/types-included-3178C6?logo=typescript&logoColor=white)
[![Sponsor](https://img.shields.io/badge/Sponsor-%E2%9D%A4-pink?logo=github)](https://github.com/sponsors/Maik-0000FF)
[![Ko-fi](https://img.shields.io/badge/Ko--fi-Support%20me-ff5e5b?logo=ko-fi&logoColor=white)](https://ko-fi.com/maik0000ff)

**Hold a webcam in your hand, aim at the screen, and your page knows the spot.** No sensor bar, no special hardware, no installation: four small marks in the corners of the screen are all the library needs.

**[Try the inspector in your browser](https://maik-0000ff.github.io/camera-pointer/)**

![Left the screen with its four marks and the pointer, right the moving camera image with the detected marks outlined in green](docs/assets/demo.gif)

*Left: the screen. Right: what the camera sees. The camera image is simulated here, the detection is real.*

Pointing at a screen usually takes extra hardware: infrared lights, a gyroscope that drifts, or a tracking system. But a camera that looks at the screen already sees everything it takes. camera-pointer finds the four marks in its image, works out where the camera is and how it is held, and returns the point it is aimed at, for games, presentations or anything else that runs in a browser.

![The inspector: test pattern with the error at each dot, camera image, sketches of the camera position and the measured values](docs/assets/inspector.webp)

*The inspector in `examples/inspect.html` shows live what the library measures. The camera is simulated here too, so the errors are smaller than with a real one.*

**Features:**

- Works with an ordinary webcam, no other hardware
- Returns the point on the screen, the roll, the distance and the place of the camera in space
- Keeps going when marks leave the image: two are enough to start, one is enough to continue
- Flat and curved screens
- Measures the lens of the camera and the curve of the screen by itself
- Calculates in a worker, so your page keeps drawing smoothly, and in the page where there is none
- Smooth movement between the camera images, adjustable from direct to calm
- Sets a short exposure time where the browser allows it, so that fast movements stay sharp
- Measures its own error on the screen, in millimeters
- Copes with interruptions: reports a camera that is unplugged or delivers no image, and starts again cleanly
- One file, no dependencies, TypeScript types included
- The camera image never leaves the page

> [!NOTE]
> Browsers allow the camera only on `https` pages and on `localhost`. The library is in early development, and the interface may still change before 1.0.0.

## Documentation

- **[Quick Start](#quick-start)**
- **[How It Works](#how-it-works)**
- **[Interface](docs/API.md)**: every option, member and event
- **[Accuracy](docs/ACCURACY.md)**: screen, lens and exposure, with measurements
- **[Changelog](CHANGELOG.md)**
- **[Contributing](CONTRIBUTING.md)**
- **[Security](SECURITY.md)**

## Quick Start

Download `camera-pointer.mjs` from the [latest release](https://github.com/Maik-0000FF/camera-pointer/releases/latest), put it into your project and use it. Nothing has to be installed or built:

```js
import { createPointer } from './camera-pointer.mjs';

const pointer = createPointer({
  canvas, // should fill the screen
  screen: { inch: 27 }, // diagonal of the visible area
});
await pointer.start(); // asks for the camera

function draw() {
  // draw your own content first
  const aim = pointer.position(); // { x, y, roll, distance, camera } or null
  if (aim) drawCursor(aim.x, aim.y); // your own function
  pointer.drawMarks(); // last, so that nothing covers the marks
  requestAnimationFrame(draw);
}
draw();
```

| File | For |
|---|---|
| `camera-pointer.mjs` | pages and projects with modules |
| `camera-pointer.js` | pages without modules: load it as a plain script, it puts everything into the global `CameraPointer` |
| `camera-pointer.d.mts` | TypeScript: put it next to `camera-pointer.mjs`, the types are then found by themselves |

GitHub signs where the files come from. If you want to check that they were built from this repository, run `gh attestation verify camera-pointer.mjs --repo Maik-0000FF/camera-pointer`.

### Examples

**[Try the inspector in your browser](https://maik-0000ff.github.io/camera-pointer/)**, without installing anything. The camera image stays on your device.

To run the examples on your own computer, you need a web server, because browsers do not load modules from the disk. The project brings a small one. You need [Node.js](https://nodejs.org) and [pnpm](https://pnpm.io):

```bash
git clone https://github.com/Maik-0000FF/camera-pointer.git
cd camera-pointer
pnpm install
pnpm examples
```

Then open <http://127.0.0.1:8000/examples/inspect.html> in the browser. <kbd>Ctrl</kbd>+<kbd>C</kbd> stops the server. It can only be reached from your own computer.

**The inspector** shows live what the library sees and calculates: the error at each of 15 dots in millimeters, the camera image with the detected marks, where the camera stands in front of the screen, and all values.

1. Set the page to full screen (<kbd>F11</kbd>) and 100% zoom.
2. Enter the diagonal and the [shape of your screen](docs/ACCURACY.md#curved-screens). Press **Start the camera** and allow access.
3. Point the camera at the screen. A circle and the error appear at each dot.
4. Press **Calibrate the lens**. Aim at the center and move the whole camera to the left, right, up and down, holding still for a moment in between. The text below the buttons says what is missing.

Two smaller examples show how to use the library in your own page:

| `examples/basic.html` | `examples/calibrate.html` |
|---|---|
| ![Gray background, four marks and a cross](docs/assets/basic.webp) | ![Dots and instructions of the calibration](docs/assets/calibration.webp) |
| The smallest useful page: marks, camera and a cross | Measures the lens and the curve of the screen |

Both share code in `examples/shared.js`. If you copy a page, take this file with you and adjust the path of the library in both.

## Built With It

**[Plink Arena](https://github.com/Maik-0000FF/plink-arena)**: ten arcade games in the browser that you play by aiming a webcam at the screen.

[![Plink Arena: a fairground shooting gallery with the four marks in the corners](docs/assets/plink-arena.webp)](https://github.com/Maik-0000FF/plink-arena)

Built something yourself? [Open an issue](https://github.com/Maik-0000FF/camera-pointer/issues), I would love to link it here.

## How It Works

1. **Mark:** the page draws a white L in each corner of the screen, on a thin black border.
2. **Find:** in each camera image the library looks for these four shapes. Once it has them, it only follows their edges, which is faster and more precise.
3. **Calculate:** from the place, size and tilt of the marks it works out where the camera is. The center of the image then leads to the point on the screen.
4. **Smooth:** a camera delivers about 30 images per second, a screen shows more. In between the pointer moves on smoothly.

If the marks are lost, `state` says why: too dark, too bright, only one mark visible, or none at all.

## Getting It Accurate

Three things decide how well it works. **[Accuracy](docs/ACCURACY.md)** explains them with measurements.

| | What to do |
|---|---|
| **Screen** | Enter the real diagonal, and [how strongly it is curved](docs/ACCURACY.md#curved-screens) |
| **Lens** | Calibrate it once with `examples/calibrate.html` |
| **Exposure** | Keep it short, 8 ms works well. In Chromium based browsers the library does it if the camera supports it |

## Privacy

The camera image stays in the page. The library stores nothing and sends nothing, and the lint rules of this project forbid the usual ways to do so. What counts as a vulnerability and how to report one: [SECURITY.md](SECURITY.md).

## Development

`pnpm check` runs lint, formatting, types and tests, the CI builds the files as well. It needs neither a browser nor a camera, because the tests calculate their own camera images. `pnpm format` formats the code, `pnpm build` creates the files of a release in `dist/`.

## Feedback

Something not working, or a camera that behaves strangely? [Open an issue](https://github.com/Maik-0000FF/camera-pointer/issues) with your browser, the camera, the `VERSION` of the library, and the values of `pointer.state` and `pointer.stats`. Results with other cameras are just as welcome, see [Contributing](CONTRIBUTING.md).

## Support

> If you find camera-pointer useful, you can support its development:
>
> <a href="https://github.com/sponsors/Maik-0000FF">
>   <img src="https://img.shields.io/badge/Sponsors-Support_this_project-ea4aaa?style=for-the-badge&logo=github" alt="GitHub Sponsors">
> </a>
> &nbsp;
> <a href="https://ko-fi.com/maik0000ff">
>   <img src="https://img.shields.io/badge/Ko--fi-Buy_me_a_coffee-ff5e5b?style=for-the-badge&logo=ko-fi&logoColor=white" alt="Ko-fi">
> </a>
>
> A star also helps, it makes this project easier to discover.

## License

MIT. See [LICENSE](LICENSE). The picture of Plink Arena is part of that game and under [GPL-3.0-or-later](LICENSES/GPL-3.0-or-later.txt).

## Author

Created by [Maik-0000FF](https://github.com/Maik-0000FF)
