<!--
SPDX-FileCopyrightText: 2026 Maik-0000FF
SPDX-License-Identifier: MIT
-->

# Contributing

Thanks for your interest in improving camera-pointer. Contributions of all kinds are welcome. The most valuable one needs no code: **results with other cameras and screens**.

## Sharing results with your camera

1. Start the examples with `pnpm install` and `pnpm examples`, then open <http://127.0.0.1:8000/examples/inspect.html>.
2. Enter your screen, start the camera and run **Calibrate the lens**. The [README](README.md#examples) explains the steps.
3. Open an [issue](https://github.com/Maik-0000FF/camera-pointer/issues) with:
   - camera, browser and operating system
   - size of the screen and radius of its curve
   - field of view, mean and largest error, images per second, and the exposure shown

Results that are bad help just as much as good ones. Please do not post pictures of the camera image that show more than you want to share.

## Submitting a change

1. Fork the repository with all its branches (untick **Copy the `main` branch only**) and create a branch from `dev`.
2. Install the tools. The project uses [pnpm](https://pnpm.io) in the version given in `package.json`:
   ```bash
   pnpm install
   ```
3. Make your change, then run lint, formatting, types and tests:
   ```bash
   pnpm check
   ```
   `pnpm format` fixes the formatting.
4. Open a pull request against the **`dev`** branch and describe what you changed and why. GitHub suggests `main`, so change the base branch. `main` only receives the tested state of `dev`.

## Rules

- **No runtime dependencies.** Whoever uses the library should have to trust only this code.
- **Nothing is stored and nothing is sent.** The lint rules forbid the usual ways to do so.
- **Tunable values** belong in [`src/config.js`](src/config.js), with a comment on their unit.
- **Code that checks input or guards a state** has a table of its cases as a comment, and the tests follow it row by row.
- **The interface** is described in three places that belong together: [`src/index.d.ts`](src/index.d.ts), [`docs/API.md`](docs/API.md) and `tests/types.test.ts`, which compares the types with the real pointer.

The tests calculate their own camera images, see `tests/scene.js`. They show that the calculation is right, but not how it works with a real camera. For changes to the detection please try `examples/inspect.html` as well, and describe what you saw.

## Versioning

camera-pointer follows [Semantic Versioning](https://semver.org/). Before 1.0.0 a minor version may change the interface. The version lives in one place, `package.json`, and the build writes it into the files as `VERSION`.

A release:

1. Set the version in `package.json`, and give its entry in [`CHANGELOG.md`](CHANGELOG.md) the date and a link at the end of the file. Let the link of `[Unreleased]` start at the new version.
2. Merge the change into `main` through `dev`, then tag the commit on `main`, for example `v0.2.0`, and push the tag.
3. The workflow checks everything again, builds the files and signs where they come from. When it is done, create the draft of the release from them:
   ```bash
   gh run list --workflow release.yml
   gh run download <run-id> --name release --dir release
   gh release create v0.2.0 release/camera-pointer.* --verify-tag --draft --title "camera-pointer 0.2.0" --notes-file release/notes.md
   ```
   The first command shows the ID of the run, take the one of the tag.
4. Look at the draft under **Releases** on GitHub and publish it.

The workflow stops if tag, version and changelog disagree, or if the tag is not on `main`.

## Security

Please report vulnerabilities as described in [SECURITY.md](SECURITY.md), not as a public issue.
