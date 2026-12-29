<!--
SPDX-FileCopyrightText: 2026 Maik-0000FF
SPDX-License-Identifier: MIT
-->

# Changelog

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), the versions follow [Semantic Versioning](https://semver.org/). Before 1.0.0 a minor version may change the interface.

## [Unreleased]

## [0.2.1] - 2026-12-29

### Added

- `examples/calibrate.html` shows a cross where the camera points

### Fixed

- `start()` no longer waits forever when the camera does not respond to the exposure setting, it goes on after one second. `exposure` is `auto` then, and becomes `fixed` if the camera responds later
- After `stop()` a slow camera has 1 s instead of 0.3 s to get its exposure back, so that it does not stay dark
- `start()` right after `stop()` waits until the camera has its exposure back, 1 s at most. Otherwise a fixed time of its own could be lost, or `exposure` could say `fixed` while the camera controls it. With a camera that takes longer to set it back this can still happen
- `screen.curve` refuses a radius that is too small to calculate with, instead of using a larger one. The limit is 0.56 times the diagonal, usual screens are far above it
- The marks are followed without a new search when the camera image gets darker, and the place stays exact
- `stats.fps` and `stats.ms` become `0` when no more images come
- A calibration reports once more when no more images come, and it ends with `stopped` when the camera cannot be started. `check()` is off then as well
- `examples/inspect.html` and `examples/calibrate.html` draw on `pointer.background` while the camera controls the exposure. On black the exposure became long and the marks were lost during movements
- The cross of the examples is drawn below the marks and dots, above them it moved the measured places. It is thin, black on gray and white on black
- The lines for the errors in `examples/inspect.html` no longer cover the marks
- `examples/calibrate.html` and `examples/basic.html` show readable messages when the camera is lost. The values of a finished calibration stay on the page

## [0.2.0] - 2026-12-28

### Added

- `DOT_RADIUS`, the radius of the dots of the calibration, for drawing around them
- `pointer.backgroundGray`, the gray value of `pointer.background` as a number

### Fixed

- The state becomes `none` when the camera never delivers an image, before it stayed `starting`. The examples say so while they wait
- The function returned by `on()` returns nothing, as its type says
- After a page was closed without `stop()`, the camera gets its automatic exposure back also when it cannot set the wanted time exactly
- An exposure time that the camera rounds a little counts as set
- The camera also gets its automatic exposure back when the browser does not tell the exposure mode
- The examples say so when the diagonal and the radius do not fit together
- With an unknown radius strongly curved screens are found as well, also from close up, at an angle and with one mark covered
- The image after the marks are found again takes less time, no attempt is wasted on a movement that is long over

## [0.1.0] - 2026-12-23

First version.

### Added

- Pointer from four corner marks in the camera image, with position, roll, distance and the place of the camera
- Detection in a worker, in the page where there is none
- Calibration of the lens and of the curve of the screen, check of the accuracy
- Adjustable smoothing
- Short exposure where the browser allows it, set back when the camera is stopped, brightness of the marks adapts otherwise
- Event `ended` when the camera is unplugged or its permission withdrawn
- TypeScript types
- Examples: the smallest page, the calibration, and an inspector that shows everything the library measures

[Unreleased]: https://github.com/Maik-0000FF/camera-pointer/compare/v0.2.1...HEAD
[0.2.1]: https://github.com/Maik-0000FF/camera-pointer/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/Maik-0000FF/camera-pointer/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/Maik-0000FF/camera-pointer/releases/tag/v0.1.0
