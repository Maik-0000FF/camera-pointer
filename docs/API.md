<!--
SPDX-FileCopyrightText: 2026 Maik-0000FF
SPDX-License-Identifier: MIT
-->

# Interface

```js
import { createPointer, DOT_RADIUS, LENS, MARKS, VERSION } from './camera-pointer.mjs';
```

- [Options](#options)
- [Members](#members)
- [Events](#events)
- [States](#states)
- [Keeping values](#keeping-values)
- [Constants](#constants)
- [Content Security Policy](#content-security-policy)

## Options

`createPointer(options)` checks everything at once. It throws a `TypeError` without a canvas and a `RangeError` for any other value that is not allowed. `null` counts as left out, except for `screen.curve`. The canvas must give a 2D context.

Use one running pointer per page: the marks of a second one would be mistaken for those of the first.

| Option | Meaning | Default |
|---|---|---|
| `canvas` | The canvas for the marks. It should fill the screen | needed |
| `screen.inch` | Diagonal of the visible area in inches | needed |
| `screen.curve` | Radius of a curved screen in mm, at least 0.56 times the diagonal. `0` for flat, `null` to estimate it | `0` |
| `camera.fov` | Horizontal field of view in degrees, more than 35 and less than 120 | `70` |
| `camera.k1` | Distortion of the lens, from a calibration. More than -0.4 and less than 0.4 | `0` |
| `camera.exposure` | `'auto'`: the library sets it where it can. `'fixed'`: you have set it outside of the page | `'auto'` |
| `camera.exposureMs` | Wanted exposure time for `'auto'` in ms | `8` |
| `camera.center` | From an earlier `pointer.center` | center of the image |
| `camera.deviceId` | Which camera, from `navigator.mediaDevices.enumerateDevices()` | the browser chooses |
| `smoothing` | From `0` (direct, shows every tremble) to `1` (calm, reacts later) | `0.6` |

## Members

| Member | Meaning |
|---|---|
| `start()` | Asks for the camera. Rejects when it cannot be started, a calibration ends then and `check()` is off. While the pointer runs, a call changes nothing. A second call shares the result of a start that is not done yet. Right after `stop()` it first waits until the camera has its exposure back, 1 s at most, and then opens it again. Such a restart can take more than half a second. When another pointer takes over the same camera, stop the old one first, otherwise the exposure the camera had before may be lost. When the camera does not respond to the exposure setting, it goes on after 1 s. It may wait as long as the camera delivers no image, the state is `none` then. It resolves with the state `off` when the pointer was stopped or the camera ended meanwhile |
| `stop()` | Camera off. Ends a calibration and turns `check()` off |
| `drawMarks()` | Draws the marks. Call it in every frame, after your own content. In a pause you can leave it out, the marks keep their brightness. A `clip()` that is active cuts the marks as well |
| `position(now)` | Where the camera points, or `null` while the marks are not detected, see below. `now` is a time like `performance.now()`, by default the present |
| `setCenter()` | The camera points at the center of the screen now. For cameras that are not mounted straight |
| `calibrate()`, `cancelCalibration()` | Starts or stops measuring the lens. Follow it with the event `calibration` |
| `check(on)` | Shows dots and reports how far the pointer is off at each of them, with the event `check` |
| `on(event, f)` | Adds a listener, returns a function that removes it |
| `state` | See [States](#states) |
| `smoothing` | Can be changed at any time |
| `stats` | `fps`, `ms` per image, `inWorker`, `error` in image pixels, `curve`: how well it works at the moment. The last two are `null` while nothing is detected, `fps` and `ms` are `0` while no images come |
| `mmPerPixel` | Length of a CSS pixel on the screen in mm |
| `video`, `outlines` | The video of the camera and the detected marks in it, for a preview. For each mark its outer corner and the ends of both arms, as shares of the width and height. `null` while there is none |
| `exposure` | `'fixed'` or `'auto'`, how the exposure is really controlled. With a camera that is slow to answer it can become `'fixed'` only after `start()` |
| `background`, `backgroundGray` | Darkest background that keeps an automatic exposure short, as a CSS color and as a gray value from 0 to 255. `null` when any will do. Read it in every frame, it can still become `null` after `start()`, together with `exposure` |
| `lens`, `curve`, `center` | See [Keeping values](#keeping-values) |

`position()` returns:

| Value | Meaning |
|---|---|
| `x`, `y` | The point on the screen in CSS pixels, from the top left corner of the canvas. It can lie outside of the canvas |
| `roll` | Tilt of the camera in degrees, positive when it is turned clockwise. Works up to about 35 degrees to either side. A camera held upside down passes for upright, and the position is mirrored |
| `distance` | From the lens to the screen in mm |
| `camera` | Place of the lens in mm from the center of the canvas: `x` to the right, `y` down, `z` in front of the screen |

## Events

| Event | When | Value |
|---|---|---|
| `state` | The state changes | the new state |
| `ended` | The camera was unplugged or its permission withdrawn. The pointer is `off` then, `start()` tries again | none |
| `calibration` | With every image while the lens is measured, and once when no more images come | progress (`frames`, `needed`, `sides`, `missing`, `side`), and `result` at the end |
| `check` | With every image in which the marks are detected, while `check()` is on | `aim` and `dots` with their error in mm |

`result` of a calibration is `null` while it goes on, then one of these:

| `result` | Meaning |
|---|---|
| `ok` | Done, with `fov`, `k1`, `curve`, the uncertainty `sigma` in degrees and `error` in image pixels. The pointer already uses the values |
| `flat` | The directions were too similar, move further to the sides |
| `poor` | The dots do not fit together, check the diagonal and the radius. With `error` in image pixels |
| `vague` | The field of view is still uncertain, measure from steeper angles. With `fov`, `k1`, `sigma` and `error` |
| `failed` | No solution |
| `stopped` | The pointer was stopped, the camera is gone or could not be started |

A change of the size of the canvas starts the measurement again. The calculation at the end takes about a tenth of a second and runs in the page.

## States

| `state` | Meaning |
|---|---|
| `off` | The camera is off |
| `starting` | Waiting for the camera, then up to a second for its first image |
| `ok` | The marks are detected |
| `none` | No marks in the image, or the camera has delivered none for a second |
| `cut` | Only one mark in the image, not enough to begin |
| `dark`, `bright` | The image is too dark or too bright |

## Keeping values

`lens` and `curve` belong together, a calibration measures all of them. Keep them for the next start, and `center` as well if you have used `setCenter()`:

```js
const kept = { lens: pointer.lens, curve: pointer.curve, center: pointer.center };

createPointer({
  canvas,
  screen: { inch: 27, curve: kept.curve },
  camera: { ...kept.lens, center: kept.center },
});
```

The library stores nothing itself.

## Constants

- `MARKS`: how much room the marks take, to keep your own content clear of them. `inset` and `band` are shares of the shorter side of the canvas, `arm` of the side it runs along.
- `DOT_RADIUS`: radius of the dots that the calibration and `check()` show, as a share of the shorter side of the canvas. The library draws a black disc with four times this radius behind each dot. Keep your own content out of it, the detection needs the dark surroundings.
- `VERSION`: the version of the built files, helpful in bug reports. `'source'` when the source is used directly.
- `LENS`: the limits of the calibration, for showing its progress. `minFrames` and `minSide` are the images needed in total and from each side, `fov` the smallest and largest field of view.

`MARKS` and `LENS` are read only.

## Content Security Policy

The built files carry the worker inside. A page with a strict policy has to allow it with `worker-src blob:`. Without that the calculation runs in the page, and drawing may stutter.

---

Back to the [README](../README.md).
