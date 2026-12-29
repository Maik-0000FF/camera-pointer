<!--
SPDX-FileCopyrightText: 2026 Maik-0000FF
SPDX-License-Identifier: MIT
-->

# Accuracy

Three things decide how accurately and how reliably the pointer follows the camera.

## Screen

Enter the diagonal of the visible area. All lengths are derived from it. Use fullscreen or keep the browser at 100% zoom: outside of fullscreen some browsers do not tell the page about the zoom, and all millimeters would be wrong. If the screen is curved, its shape matters just as much. In one measurement, entering a curved screen as flat raised the mean error from about 0.4 mm to more than 3 mm.

### Curved screens

Data sheets give the curve as a number with an R, for example **1500R**. It is the radius in millimeters: if you continued the curve to a full circle, its radius would be 1.5 m. **The smaller the number, the stronger the curve.** Common are 1000R, 1500R and 1800R.

![Four screens from above: flat, 1800R, 1500R and 1000R. The smaller the number, the stronger the curve](assets/curve.svg)

| Your screen | `screen.curve` |
|---|---|
| Flat | `0` |
| Curved, radius known | the number before the R, such as `1500` |
| Curved, radius unknown | `null`, the library then estimates it from the camera image. This needs a calibrated lens, because the distortion of a lens looks much like a curve. Prefer the radius from the data sheet if you know it |

A calibration measures the radius as well, unless the screen is entered as flat. After it `pointer.curve` holds the measured value.

## Lens

Every camera sees a different angle. `examples/calibrate.html` measures it, and on a curved screen its radius as well.

![The calibration page with its dots and instructions](assets/calibration.webp)

Move the whole camera to the left, right, up and down while aiming at the center, and hold still for a moment in between. Turning it on the spot is not enough.

At the end the page shows the distance from the lens to the center of the screen. Check it with a tape measure.

## Checking it

`examples/inspect.html` shows how accurate the pointer is on your screen, see [how to start it](../README.md#examples). Aim at the test pattern: each dot shows how far the calculated place is from the real one, green up to 0.5 mm, yellow (brown on the gray background) up to 1.5 mm, red above. The larger the error, the thicker the ring. A short line shows the direction, twenty times longer than the error. It ends at the black edge of the marks.

![The inspector with the error at each dot](assets/inspector.webp)

If the errors grow towards the edges, the diagonal, the curve or the field of view is not right yet.

## A cross that does not disturb

The library measures the marks and dots in the camera image. Whatever covers a part of them moves the place it finds: a cross with a wide edge above a dot moves it by up to 0.35 mm in a calculation, more than the usual error. The cross of the examples is therefore made like this, and a cross of your own should be as well:

- **Below the marks and dots:** draw it before `drawMarks()`. The library then draws the marks and dots with their black surroundings above it.
- **Long arms:** they reach out of the black disc around a dot, so you still see where you aim when the cross is right on it.
- **Thin, black on gray and white on black:** easy to see on both, and it hides little of your content. Inverting the colors would not work, because gray inverted is gray again.

`drawAim()` in `examples/shared.js` draws it.

## Exposure

While the camera takes an image, your hand keeps moving. With a long exposure the marks smear until they are no longer found. **8 ms works well.**

- **Chromium based browsers:** the library sets it, if the camera supports it. `pointer.exposure` is then `'fixed'`. `stop()` gives the camera its own setting back, so that it is not too dark in the next program. Call it when your page is done with the camera. A page that is simply closed cannot do that any more, and the camera keeps the short time. The next `start()` and `stop()` with the same `camera.exposureMs` repair it, or unplugging the camera. If you have set this very time yourself, they cannot tell the difference and turn on the automatic exposure: pass `camera: { exposure: 'fixed' }` then.
- **Other browsers:** set a fixed time in the settings of the camera and pass `camera: { exposure: 'fixed' }`. On Linux, in steps of 0.1 ms:

  ```bash
  v4l2-ctl -d /dev/video0 -c auto_exposure=1 -c exposure_time_absolute=80
  ```

- **If the picture is too dark,** raise the gain, not the time.
- **If the camera keeps controlling the exposure,** dark content leads to long exposures, and the pointer drops out during fast movements. Then use at least the brightness in `pointer.background` behind your content.

### Measurements

Share of camera images with the aim right to within 5 mm, during a fast sweep through all corners from about 1 m, one value per run:

| Exposure | Content | Time used | Within 5 mm |
|---|---|---|---|
| fixed | light | 8 ms | 100%, 100% |
| fixed | 40% gray | 8 ms | 100%, 100% |
| fixed | black | 8 ms | 91%, 93%, 99% |
| automatic | light | 10 ms | 69%, 90% |
| automatic | 40% gray, as in `background` | 10 to 20 ms | 91%, 94%, 96%, 98%, 100% |
| automatic | 5% gray | 20 ms | 88%, 94% |
| automatic | black | 30 ms | 0%, 41% |

These are few runs with one ordinary webcam, made while the detection was still being developed. They show a direction, other cameras may behave differently.

---

Back to the [README](../README.md).
