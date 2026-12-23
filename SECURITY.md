<!--
SPDX-FileCopyrightText: 2026 Maik-0000FF
SPDX-License-Identifier: MIT
-->

# Security

## Supported versions

Only the latest version receives security fixes.

## Reporting a vulnerability

Please do not open a public issue. Use **Report a vulnerability** on the **Security** tab of this repository. The report is visible only to you and the maintainer.

Please include the version, the browser, the steps to reproduce it and what an attacker could achieve.

## What counts as a vulnerability

The library works on a live camera image. These are its promises, and breaking one of them is a vulnerability:

- The camera image never leaves the page. Nothing is stored and nothing is sent.
- The camera is on only between `start()` and `stop()`. If the library has set the exposure, the camera stays on for up to 0.3 seconds longer to get its own setting back. No image is read any more then.
- The library has no runtime dependencies and loads no code from other places.

The page that uses the library can read the camera image itself. What that page does with it is outside of the library.
